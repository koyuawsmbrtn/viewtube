use std::collections::HashMap;
use std::env;
use std::io;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use bytes::Bytes;
use futures_util::StreamExt;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue, CONTENT_TYPE, LOCATION};
use reqwest::redirect::Policy;
use reqwest::{Body, Client, Method, Response, StatusCode};
use serde::{Deserialize, Serialize};
use tokio::sync::{watch, OwnedSemaphorePermit, Semaphore};
use tokio::task::AbortHandle;
use tokio::time::{sleep, timeout};
use url::Url;

const DEFAULT_WORKER_URL: &str = "https://viewtu.be";
const MAX_REDIRECTS: usize = 5;
const POLL_TIMEOUT: Duration = Duration::from_secs(40);
const CONTROL_TIMEOUT: Duration = Duration::from_secs(10);
const VERSION: &str = env!("CARGO_PKG_VERSION");

const ALLOWED_SUFFIXES: &[&str] = &[
    "youtube.com",
    "youtu.be",
    "youtube-nocookie.com",
    "googlevideo.com",
    "ytimg.com",
    "ggpht.com",
    "google.com",
    "googleapis.com",
    "googleusercontent.com",
];

const DROP_REQUEST_HEADERS: &[&str] = &[
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "host",
    "x-proxy-token",
    "content-length",
];

const DROP_RESPONSE_HEADERS: &[&str] = &[
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
];

struct Config {
    base_url: Url,
    worker_id: String,
    hostname: String,
    max_concurrent: usize,
    pollers: usize,
    request_timeout: Duration,
    idle_timeout: Duration,
    heartbeat_interval: Duration,
    reconnect_min: Duration,
    reconnect_max: Duration,
    allow_http_for_tests: bool,
}

impl Config {
    fn from_env() -> Result<Self, String> {
        let raw_url = env::var("WORKER_URL")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| DEFAULT_WORKER_URL.to_string());
        let base_url = normalize_base_url(&raw_url)?;
        let hostname = env::var("HOSTNAME").unwrap_or_default().trim().to_string();
        let worker_id = env::var("WORKER_ID")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| {
                if hostname.is_empty() {
                    format!("worker-{:x}", nanos())
                } else {
                    hostname.clone()
                }
            });
        let max_concurrent = env_u64("MAX_CONCURRENT", 64).max(1) as usize;

        Ok(Self {
            base_url,
            worker_id,
            hostname,
            max_concurrent,
            pollers: (env_u64("POLLERS", 4).max(1) as usize).min(max_concurrent),
            request_timeout: Duration::from_millis(env_u64("REQUEST_TIMEOUT_MS", 10_000).max(500)),
            idle_timeout: Duration::from_millis(env_u64("IDLE_TIMEOUT_MS", 30_000).max(1_000)),
            heartbeat_interval: Duration::from_millis(env_u64("HEARTBEAT_INTERVAL_MS", 15_000).clamp(1_000, 40_000)),
            reconnect_min: Duration::from_millis(env_u64("RECONNECT_MIN_MS", 1_000).max(200)),
            reconnect_max: Duration::from_millis(env_u64("RECONNECT_MAX_MS", 30_000).max(1_000)),
            allow_http_for_tests: false,
        })
    }

    fn endpoint(&self, path: &str) -> Url {
        let mut url = self.base_url.clone();
        let base = url.path().trim_end_matches('/').to_string();
        url.set_path(&format!("{base}{path}"));
        url
    }
}

fn env_u64(key: &str, default: u64) -> u64 {
    env::var(key)
        .ok()
        .and_then(|v| v.trim().parse().ok())
        .unwrap_or(default)
}

fn nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0)
}

fn normalize_base_url(raw: &str) -> Result<Url, String> {
    let mut url =
        Url::parse(raw.trim()).map_err(|e| format!("Invalid WORKER_URL '{raw}': {e}"))?;
    match url.scheme() {
        "https" | "http" => {}
        "wss" => {
            url.set_scheme("https")
                .map_err(|_| "Failed to switch scheme to https".to_string())?;
        }
        "ws" => {
            url.set_scheme("http")
                .map_err(|_| "Failed to switch scheme to http".to_string())?;
        }
        other => return Err(format!("Unsupported WORKER_URL scheme: {other}")),
    }
    url.set_query(None);
    url.set_fragment(None);
    Ok(url)
}

fn is_allowed_host(host: &str) -> bool {
    let h = host.trim_end_matches('.').to_ascii_lowercase();
    if h.is_empty() || h == "localhost" {
        return false;
    }
    ALLOWED_SUFFIXES.iter().any(|suffix| {
        h == *suffix
            || (h.len() > suffix.len()
                && h.ends_with(suffix)
                && h.as_bytes()[h.len() - suffix.len() - 1] == b'.')
    })
}

fn is_allowed_url(raw: &str, allow_http: bool) -> Result<Url, String> {
    let url = Url::parse(raw).map_err(|_| "Invalid target URL".to_string())?;
    let scheme_ok = url.scheme() == "https" || (allow_http && url.scheme() == "http");
    if !scheme_ok {
        return Err("Only https URLs are allowed".to_string());
    }
    if !allow_http {
        if let Some(port) = url.port() {
            if port != 443 {
                return Err("Disallowed target port".to_string());
            }
        }
    }
    let host = url
        .host_str()
        .ok_or_else(|| "Missing target host".to_string())?;
    if !allow_http && !is_allowed_host(host) {
        return Err("Disallowed target host".to_string());
    }
    Ok(url)
}

#[derive(Debug, Deserialize)]
struct Job {
    id: String,
    method: String,
    url: String,
    #[serde(default)]
    headers: Vec<(String, String)>,
    #[serde(default, rename = "hasBody")]
    has_body: bool,
}

#[derive(Serialize)]
struct Status<'a> {
    id: &'a str,
    hostname: &'a str,
    arch: &'a str,
    version: &'a str,
    concurrency: usize,
    #[serde(rename = "inFlight")]
    in_flight: usize,
}

#[derive(Debug, Default, Deserialize)]
struct HeartbeatReply {
    #[serde(default, rename = "cancelJobIds")]
    cancel_job_ids: Vec<String>,
}

#[derive(Serialize)]
struct JobError<'a> {
    status: u16,
    message: &'a str,
}

struct Worker {
    cfg: Config,
    relay: Client,
    upstream: Client,
    sem: Arc<Semaphore>,
    active: Mutex<HashMap<String, AbortHandle>>,
}

impl Worker {
    fn status(&self) -> Status<'_> {
        Status {
            id: &self.cfg.worker_id,
            hostname: &self.cfg.hostname,
            arch: env::consts::ARCH,
            version: VERSION,
            concurrency: self.cfg.max_concurrent,
            in_flight: self.active.lock().unwrap().len(),
        }
    }

    async fn poll(&self) -> Result<Option<Job>, String> {
        let res = self
            .relay
            .post(self.cfg.endpoint("/api/v1/proxy/poll"))
            .timeout(POLL_TIMEOUT)
            .json(&self.status())
            .send()
            .await
            .map_err(|e| format!("poll failed: {e}"))?;
        match res.status() {
            StatusCode::NO_CONTENT => Ok(None),
            StatusCode::OK => res
                .json::<Job>()
                .await
                .map(Some)
                .map_err(|e| format!("invalid job: {e}")),
            other => Err(format!("poll answered HTTP {other}")),
        }
    }

    async fn heartbeat(&self) -> Result<(), String> {
        let reply = self
            .relay
            .post(self.cfg.endpoint("/api/v1/proxy/heartbeat"))
            .timeout(CONTROL_TIMEOUT)
            .json(&self.status())
            .send()
            .await
            .map_err(|e| format!("heartbeat failed: {e}"))?
            .error_for_status()
            .map_err(|e| format!("heartbeat rejected: {e}"))?
            .json::<HeartbeatReply>()
            .await
            .unwrap_or_default();
        let mut active = self.active.lock().unwrap();
        for id in reply.cancel_job_ids {
            if let Some(handle) = active.remove(&id) {
                handle.abort();
            }
        }
        Ok(())
    }

    async fn fetch_body(&self, id: &str) -> Result<Bytes, (u16, String)> {
        let res = self
            .relay
            .get(self.cfg.endpoint(&format!("/api/v1/proxy/jobs/{id}/body")))
            .timeout(CONTROL_TIMEOUT)
            .send()
            .await
            .map_err(|e| (502, format!("Could not read request body: {e}")))?;
        if !res.status().is_success() {
            return Err((502, format!("Request body answered HTTP {}", res.status())));
        }
        res.bytes()
            .await
            .map_err(|e| (502, format!("Could not read request body: {e}")))
    }

    async fn report_error(&self, id: &str, status: u16, message: &str) {
        let _ = self
            .relay
            .post(self.cfg.endpoint(&format!("/api/v1/proxy/jobs/{id}/error")))
            .timeout(CONTROL_TIMEOUT)
            .json(&JobError { status, message })
            .send()
            .await;
    }

    async fn run_job(&self, job: Job) {
        if let Err((status, message)) = self.execute(&job).await {
            self.report_error(&job.id, status, &message).await;
        }
    }

    async fn execute(&self, job: &Job) -> Result<(), (u16, String)> {
        let mut method =
            Method::from_bytes(job.method.as_bytes()).map_err(|_| (400, "Invalid HTTP method".into()))?;
        let mut current_url =
            is_allowed_url(&job.url, self.cfg.allow_http_for_tests).map_err(|e| (400, e))?;
        let mut headers = build_request_headers(&job.headers);
        let mut body = if job.has_body {
            Some(self.fetch_body(&job.id).await?)
        } else {
            None
        };

        let mut response: Option<Response> = None;
        for hop in 0..=MAX_REDIRECTS {
            let mut builder = self
                .upstream
                .request(method.clone(), current_url.clone())
                .headers(headers.clone());
            if let Some(b) = &body {
                builder = builder.body(b.clone());
            }

            let res = timeout(self.cfg.request_timeout, builder.send())
                .await
                .map_err(|_| (504, "Upstream request timed out".to_string()))?
                .map_err(|e| (502, format!("Upstream request failed: {e}")))?;

            let status = res.status();
            if is_redirect_status(status) && hop < MAX_REDIRECTS {
                let next = res
                    .headers()
                    .get(LOCATION)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|loc| current_url.join(loc).ok())
                    .filter(|u| is_allowed_url(u.as_str(), self.cfg.allow_http_for_tests).is_ok());
                if let Some(next_url) = next {
                    if next_url.host_str() != current_url.host_str() {
                        headers.remove("authorization");
                        headers.remove("cookie");
                    }
                    if status == StatusCode::SEE_OTHER
                        || ((status == StatusCode::MOVED_PERMANENTLY || status == StatusCode::FOUND)
                            && method == Method::POST)
                    {
                        method = Method::GET;
                        body = None;
                        headers.remove(CONTENT_TYPE);
                    }
                    current_url = next_url;
                    continue;
                }
            }

            response = Some(res);
            break;
        }

        let res = response.ok_or_else(|| (502, "Too many redirects".to_string()))?;
        self.deliver(&job.id, &method, res).await
    }

    async fn deliver(&self, id: &str, method: &Method, res: Response) -> Result<(), (u16, String)> {
        let status = res.status();
        let pairs = collect_response_headers(res.headers());
        let encoded = serde_json::to_vec(&pairs)
            .map(|json| URL_SAFE_NO_PAD.encode(json))
            .map_err(|_| (502, "Could not encode response headers".to_string()))?;

        let empty = *method == Method::HEAD
            || status == StatusCode::NO_CONTENT
            || status == StatusCode::NOT_MODIFIED;
        let body = if empty {
            Body::from(Bytes::new())
        } else {
            let idle = self.cfg.idle_timeout;
            let stream = futures_util::stream::unfold(Box::pin(res.bytes_stream()), move |mut s| async move {
                match timeout(idle, s.next()).await {
                    Ok(Some(Ok(chunk))) => Some((Ok(chunk), s)),
                    Ok(Some(Err(e))) => Some((Err(io::Error::other(e)), s)),
                    Ok(None) => None,
                    Err(_) => Some((Err(io::Error::new(io::ErrorKind::TimedOut, "Upstream stream timed out")), s)),
                }
            });
            Body::wrap_stream(stream)
        };

        let posted = self
            .relay
            .post(self.cfg.endpoint(&format!("/api/v1/proxy/jobs/{id}/response")))
            .header(CONTENT_TYPE, "application/octet-stream")
            .header("x-proxy-status", status.as_u16().to_string())
            .header("x-proxy-status-text", status.canonical_reason().unwrap_or(""))
            .header("x-proxy-headers", encoded)
            .body(body)
            .send()
            .await;
        match posted {
            Ok(r) if !r.status().is_success() && r.status() != StatusCode::NOT_FOUND && r.status() != StatusCode::CONFLICT => {
                eprintln!("[proxy-worker] relay refused response for {id}: HTTP {}", r.status());
            }
            Err(e) => eprintln!("[proxy-worker] could not deliver response for {id}: {e}"),
            _ => {}
        }
        Ok(())
    }
}

fn build_request_headers(pairs: &[(String, String)]) -> HeaderMap {
    let mut headers = HeaderMap::new();
    for (k, v) in pairs {
        let lower = k.to_ascii_lowercase();
        if DROP_REQUEST_HEADERS.contains(&lower.as_str()) {
            continue;
        }
        if let (Ok(name), Ok(val)) = (
            HeaderName::from_bytes(k.as_bytes()),
            HeaderValue::from_str(v),
        ) {
            headers.append(name, val);
        }
    }
    headers
}

fn collect_response_headers(headers: &HeaderMap) -> Vec<(String, String)> {
    let mut out = Vec::with_capacity(headers.len());
    for (k, v) in headers {
        let lower = k.as_str().to_ascii_lowercase();
        if DROP_RESPONSE_HEADERS.contains(&lower.as_str()) {
            continue;
        }
        if let Ok(val) = v.to_str() {
            out.push((k.as_str().to_string(), val.to_string()));
        }
    }
    out
}

fn is_redirect_status(status: StatusCode) -> bool {
    matches!(
        status,
        StatusCode::MOVED_PERMANENTLY
            | StatusCode::FOUND
            | StatusCode::SEE_OTHER
            | StatusCode::TEMPORARY_REDIRECT
            | StatusCode::PERMANENT_REDIRECT
    )
}

fn jitter(base: Duration) -> Duration {
    let max = (base.as_millis() as u64 / 4).max(1);
    base + Duration::from_millis((nanos() % max as u128) as u64)
}

async fn poll_loop(worker: Arc<Worker>, mut shutdown: watch::Receiver<bool>) {
    let mut backoff = worker.cfg.reconnect_min;
    loop {
        let permit: OwnedSemaphorePermit = tokio::select! {
            p = worker.sem.clone().acquire_owned() => match p {
                Ok(p) => p,
                Err(_) => return,
            },
            _ = shutdown.changed() => return,
        };
        let polled = tokio::select! {
            r = worker.poll() => r,
            _ = shutdown.changed() => return,
        };
        match polled {
            Ok(Some(job)) => {
                backoff = worker.cfg.reconnect_min;
                let id = job.id.clone();
                let w = worker.clone();
                let mut active = worker.active.lock().unwrap();
                let handle = tokio::spawn(async move {
                    let job_id = job.id.clone();
                    w.run_job(job).await;
                    w.active.lock().unwrap().remove(&job_id);
                    drop(permit);
                });
                active.insert(id, handle.abort_handle());
                drop(active);
            }
            Ok(None) => {
                backoff = worker.cfg.reconnect_min;
            }
            Err(err) => {
                drop(permit);
                let wait = jitter(backoff);
                eprintln!("[proxy-worker] {err}; retrying in {}ms", wait.as_millis());
                tokio::select! {
                    _ = sleep(wait) => {}
                    _ = shutdown.changed() => return,
                }
                backoff = (backoff * 2).min(worker.cfg.reconnect_max);
            }
        }
    }
}

async fn heartbeat_loop(worker: Arc<Worker>, mut shutdown: watch::Receiver<bool>) {
    let mut online = false;
    loop {
        match worker.heartbeat().await {
            Ok(()) if !online => {
                online = true;
                eprintln!("[proxy-worker] connected to {} as {}", worker.cfg.base_url.origin().ascii_serialization(), worker.cfg.worker_id);
            }
            Err(err) if online => {
                online = false;
                eprintln!("[proxy-worker] {err}");
            }
            _ => {}
        }
        tokio::select! {
            _ = sleep(worker.cfg.heartbeat_interval) => {}
            _ = shutdown.changed() => return,
        }
    }
}

async fn wait_shutdown() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        let mut term = signal(SignalKind::terminate()).ok();
        let mut interrupt = signal(SignalKind::interrupt()).ok();
        tokio::select! {
            _ = async {
                if let Some(ref mut s) = term { s.recv().await; }
                else { std::future::pending::<()>().await; }
            } => {}
            _ = async {
                if let Some(ref mut s) = interrupt { s.recv().await; }
                else { std::future::pending::<()>().await; }
            } => {}
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}

#[tokio::main]
async fn main() {
    let cfg = match Config::from_env() {
        Ok(c) => c,
        Err(err) => {
            eprintln!("[proxy-worker] config error: {err}");
            std::process::exit(1);
        }
    };

    let connect_timeout = Duration::from_millis(env_u64("CONNECT_TIMEOUT_MS", 5_000).max(500));
    let build = |redirects: Policy| {
        Client::builder()
            .redirect(redirects)
            .connect_timeout(connect_timeout)
            .pool_idle_timeout(Duration::from_secs(60))
            .tcp_keepalive(Duration::from_secs(30))
            .build()
    };
    let (relay, upstream) = match (build(Policy::limited(5)), build(Policy::none())) {
        (Ok(r), Ok(u)) => (r, u),
        (Err(err), _) | (_, Err(err)) => {
            eprintln!("[proxy-worker] failed to build HTTP client: {err}");
            std::process::exit(1);
        }
    };

    let worker = Arc::new(Worker {
        sem: Arc::new(Semaphore::new(cfg.max_concurrent)),
        active: Mutex::new(HashMap::new()),
        relay,
        upstream,
        cfg,
    });

    eprintln!(
        "[proxy-worker] polling {} with {} pollers, up to {} requests at once",
        worker.cfg.base_url.origin().ascii_serialization(),
        worker.cfg.pollers,
        worker.cfg.max_concurrent
    );

    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    let mut tasks = vec![tokio::spawn(heartbeat_loop(worker.clone(), shutdown_rx.clone()))];
    for _ in 0..worker.cfg.pollers {
        tasks.push(tokio::spawn(poll_loop(worker.clone(), shutdown_rx.clone())));
    }

    wait_shutdown().await;
    eprintln!("[proxy-worker] shutting down");
    let _ = shutdown_tx.send(true);
    for (_, handle) in worker.active.lock().unwrap().drain() {
        handle.abort();
    }
    for task in tasks {
        let _ = timeout(Duration::from_secs(3), task).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_worker_urls() {
        assert_eq!(
            normalize_base_url(DEFAULT_WORKER_URL).unwrap().as_str(),
            "https://viewtu.be/"
        );
        assert_eq!(
            normalize_base_url("wss://viewtu.be/connect").unwrap().as_str(),
            "https://viewtu.be/connect"
        );
        assert_eq!(
            normalize_base_url("http://127.0.0.1:3000").unwrap().as_str(),
            "http://127.0.0.1:3000/"
        );
        assert!(normalize_base_url("ftp://example.com").is_err());
    }

    #[test]
    fn builds_endpoints() {
        let mut cfg = Config::from_env().unwrap();
        cfg.base_url = normalize_base_url("https://viewtu.be").unwrap();
        assert_eq!(
            cfg.endpoint("/api/v1/proxy/poll").as_str(),
            "https://viewtu.be/api/v1/proxy/poll"
        );
        cfg.base_url = normalize_base_url("https://example.com/tube/").unwrap();
        assert_eq!(
            cfg.endpoint("/api/v1/proxy/jobs/abc/body").as_str(),
            "https://example.com/tube/api/v1/proxy/jobs/abc/body"
        );
    }

    #[test]
    fn validates_allowed_hosts() {
        assert!(is_allowed_url("https://rr1---sn-abc.googlevideo.com/videoplayback?expire=1", false).is_ok());
        assert!(is_allowed_url("https://www.youtube.com/youtubei/v1/player", false).is_ok());
        assert!(is_allowed_url("https://youtubei.googleapis.com/youtubei/v1/player", false).is_ok());

        assert!(is_allowed_url("http://www.youtube.com/", false).is_err());
        assert!(is_allowed_url("https://evilgooglevideo.com/", false).is_err());
        assert!(is_allowed_url("https://googlevideo.com.evil.example/", false).is_err());
        assert!(is_allowed_url("https://127.0.0.1/", false).is_err());
        assert!(is_allowed_url("https://localhost/", false).is_err());
        assert!(is_allowed_url("https://www.youtube.com:8443/", false).is_err());
    }
}
