use std::collections::HashMap;
use std::env;
use std::io;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use bytes::{BufMut, Bytes, BytesMut};
use futures_util::{SinkExt, StreamExt};
use reqwest::header::{HeaderMap, HeaderName, HeaderValue, LOCATION};
use reqwest::redirect::Policy;
use reqwest::{Body, Client, Method, StatusCode};
use serde::{Deserialize, Serialize};
use tokio::sync::{mpsc, watch, Mutex, Semaphore};
use tokio::task::JoinHandle;
use tokio::time::{interval, timeout, Instant};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::Message;
use url::Url;

const DEFAULT_WORKER_URL: &str = "https://viewtu.be";
const MAX_CHUNK_BYTES: usize = 256 * 1024;
const MAX_REDIRECTS: usize = 5;
const OUTBOUND_QUEUE: usize = 256;
const BODY_QUEUE: usize = 32;
const SEND_TIMEOUT: Duration = Duration::from_secs(10);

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

#[derive(Clone)]
struct Config {
    ws_url: Url,
    token: String,
    max_concurrent: usize,
    connect_timeout: Duration,
    request_timeout: Duration,
    idle_timeout: Duration,
    ping_interval: Duration,
    pong_timeout: Duration,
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
        let token = env::var("PROXY_TOKEN")
            .map_err(|_| "PROXY_TOKEN environment variable is required".to_string())?;
        if token.trim().is_empty() {
            return Err("PROXY_TOKEN cannot be empty".to_string());
        }

        let mut ws_url = normalize_ws_url(&raw_url)?;
        if let Ok(id) = env::var("WORKER_ID") {
            let trimmed = id.trim();
            if !trimmed.is_empty() {
                ws_url.query_pairs_mut().append_pair("id", trimmed);
            }
        }

        Ok(Self {
            ws_url,
            token,
            max_concurrent: env_usize("MAX_CONCURRENT", 64).max(1),
            connect_timeout: Duration::from_millis(env_u64("CONNECT_TIMEOUT_MS", 5_000).max(500)),
            request_timeout: Duration::from_millis(env_u64("REQUEST_TIMEOUT_MS", 10_000).max(500)),
            idle_timeout: Duration::from_millis(env_u64("IDLE_TIMEOUT_MS", 30_000).max(1_000)),
            ping_interval: Duration::from_millis(env_u64("PING_INTERVAL_MS", 25_000).max(5_000)),
            pong_timeout: Duration::from_millis(env_u64("PONG_TIMEOUT_MS", 55_000).max(10_000)),
            reconnect_min: Duration::from_millis(env_u64("RECONNECT_MIN_MS", 1_000).max(200)),
            reconnect_max: Duration::from_millis(env_u64("RECONNECT_MAX_MS", 30_000).max(1_000)),
            allow_http_for_tests: false,
        })
    }
}

fn env_u64(key: &str, default: u64) -> u64 {
    env::var(key)
        .ok()
        .and_then(|v| v.trim().parse().ok())
        .unwrap_or(default)
}

fn env_usize(key: &str, default: usize) -> usize {
    env::var(key)
        .ok()
        .and_then(|v| v.trim().parse().ok())
        .unwrap_or(default)
}

fn normalize_ws_url(raw: &str) -> Result<Url, String> {
    let mut url =
        Url::parse(raw.trim()).map_err(|e| format!("Invalid WORKER_URL '{raw}': {e}"))?;
    match url.scheme() {
        "https" => {
            url.set_scheme("wss")
                .map_err(|_| "Failed to switch scheme to wss".to_string())?;
        }
        "http" => {
            url.set_scheme("ws")
                .map_err(|_| "Failed to switch scheme to ws".to_string())?;
        }
        "ws" | "wss" => {}
        other => return Err(format!("Unsupported WORKER_URL scheme: {other}")),
    }
    if url.path().is_empty() || url.path() == "/" {
        url.set_path("/connect");
    }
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
#[serde(tag = "type")]
enum RelayFrame {
    #[serde(rename = "req")]
    Req {
        id: String,
        method: String,
        url: String,
        #[serde(default)]
        headers: Vec<(String, String)>,
        #[serde(default, rename = "hasBody")]
        has_body: bool,
    },
    #[serde(rename = "req_end")]
    ReqEnd { id: String },
    #[serde(rename = "cancel")]
    Cancel { id: String },
}

#[derive(Debug, Serialize)]
#[serde(tag = "type")]
enum WorkerFrame<'a> {
    #[serde(rename = "res")]
    Res {
        id: &'a str,
        status: u16,
        #[serde(rename = "statusText")]
        status_text: &'a str,
        headers: Vec<(String, String)>,
    },
    #[serde(rename = "end")]
    End { id: &'a str },
    #[serde(rename = "error")]
    Error {
        id: &'a str,
        status: u16,
        message: &'a str,
    },
}

fn encode_data_frame(id: &str, payload: &[u8]) -> Option<Vec<u8>> {
    let id_bytes = id.as_bytes();
    let id_len = u8::try_from(id_bytes.len()).ok()?;
    let mut buf = BytesMut::with_capacity(1 + id_bytes.len() + payload.len());
    buf.put_u8(id_len);
    buf.put_slice(id_bytes);
    buf.put_slice(payload);
    Some(buf.to_vec())
}

fn decode_data_frame(raw: &[u8]) -> Option<(String, Bytes)> {
    let &id_len = raw.first()?;
    let len = id_len as usize;
    if raw.len() < 1 + len {
        return None;
    }
    let id = std::str::from_utf8(&raw[1..1 + len]).ok()?.to_string();
    let payload = Bytes::copy_from_slice(&raw[1 + len..]);
    Some((id, payload))
}

struct ActiveTask {
    handle: JoinHandle<()>,
    body_tx: Option<mpsc::Sender<Result<Bytes, io::Error>>>,
}

type ActiveMap = Arc<Mutex<HashMap<String, ActiveTask>>>;

async fn send_msg(tx: &mpsc::Sender<Message>, msg: Message) -> bool {
    timeout(SEND_TIMEOUT, tx.send(msg)).await.is_ok_and(|r| r.is_ok())
}

async fn send_json(tx: &mpsc::Sender<Message>, frame: &WorkerFrame<'_>) -> bool {
    match serde_json::to_string(frame) {
        Ok(text) => send_msg(tx, Message::Text(text.into())).await,
        Err(_) => false,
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

#[allow(clippy::too_many_arguments)]
async fn handle_request(
    client: Client,
    cfg: Arc<Config>,
    tx: mpsc::Sender<Message>,
    active: ActiveMap,
    id: String,
    method_str: String,
    raw_url: String,
    raw_headers: Vec<(String, String)>,
    body_rx: Option<mpsc::Receiver<Result<Bytes, io::Error>>>,
    _permit: tokio::sync::OwnedSemaphorePermit,
) {
    let result = execute_and_stream(
        &client,
        &cfg,
        &tx,
        &id,
        &method_str,
        &raw_url,
        &raw_headers,
        body_rx,
    )
    .await;

    if let Err((status, message)) = result {
        let _ = send_json(
            &tx,
            &WorkerFrame::Error {
                id: &id,
                status,
                message: &message,
            },
        )
        .await;
    }

    active.lock().await.remove(&id);
}

#[allow(clippy::too_many_arguments)]
async fn execute_and_stream(
    client: &Client,
    cfg: &Config,
    tx: &mpsc::Sender<Message>,
    id: &str,
    method_str: &str,
    raw_url: &str,
    raw_headers: &[(String, String)],
    mut body_rx: Option<mpsc::Receiver<Result<Bytes, io::Error>>>,
) -> Result<(), (u16, String)> {
    let mut method =
        Method::from_bytes(method_str.as_bytes()).map_err(|_| (400, "Invalid HTTP method".into()))?;
    let mut current_url = is_allowed_url(raw_url, cfg.allow_http_for_tests).map_err(|e| (400, e))?;
    let mut headers = build_request_headers(raw_headers);

    let mut response = None;
    for hop in 0..=MAX_REDIRECTS {
        let mut builder = client.request(method.clone(), current_url.clone()).headers(headers.clone());
        if let Some(rx) = body_rx.take() {
            let stream = futures_util::stream::unfold(rx, |mut r| async move {
                r.recv().await.map(|item| (item, r))
            });
            builder = builder.body(Body::wrap_stream(stream));
        }

        let res = timeout(cfg.request_timeout, builder.send())
            .await
            .map_err(|_| (504, "Upstream request timed out".into()))?
            .map_err(|e| (502, format!("Upstream request failed: {e}")))?;

        let status = res.status();
        if is_redirect_status(status) && hop < MAX_REDIRECTS {
            if let Some(loc) = res.headers().get(LOCATION).and_then(|v| v.to_str().ok()) {
                if let Ok(next_url) = current_url.join(loc) {
                    if is_allowed_url(next_url.as_str(), cfg.allow_http_for_tests).is_ok() {
                        let same_host = next_url.host_str() == current_url.host_str();
                        if !same_host {
                            headers.remove("authorization");
                            headers.remove("cookie");
                        }
                        if status == StatusCode::SEE_OTHER
                            || ((status == StatusCode::MOVED_PERMANENTLY
                                || status == StatusCode::FOUND)
                                && method == Method::POST)
                        {
                            method = Method::GET;
                            body_rx = None;
                        } else if body_rx.is_none() && (method == Method::POST || method == Method::PUT) {
                            // Streaming body was already consumed; let caller handle the redirect.
                            response = Some(res);
                            break;
                        }
                        current_url = next_url;
                        continue;
                    }
                }
            }
        }

        response = Some(res);
        break;
    }

    let res = response.ok_or_else(|| (502, "Too many redirects".into()))?;
    let status = res.status();
    let status_text = status.canonical_reason().unwrap_or("");
    let res_headers = collect_response_headers(res.headers());

    if !send_json(
        tx,
        &WorkerFrame::Res {
            id,
            status: status.as_u16(),
            status_text,
            headers: res_headers,
        },
    )
    .await
    {
        return Ok(());
    }

    if method == Method::HEAD || status == StatusCode::NO_CONTENT || status == StatusCode::NOT_MODIFIED {
        let _ = send_json(tx, &WorkerFrame::End { id }).await;
        return Ok(());
    }

    let mut stream = res.bytes_stream();
    loop {
        let next = timeout(cfg.idle_timeout, stream.next()).await;
        match next {
            Ok(Some(Ok(chunk))) => {
                if chunk.is_empty() {
                    continue;
                }
                for slice in chunk.chunks(MAX_CHUNK_BYTES) {
                    let Some(frame) = encode_data_frame(id, slice) else {
                        return Ok(());
                    };
                    if !send_msg(tx, Message::Binary(frame.into())).await {
                        return Ok(());
                    }
                }
            }
            Ok(Some(Err(e))) => {
                return Err((502, format!("Upstream stream error: {e}")));
            }
            Ok(None) => {
                let _ = send_json(tx, &WorkerFrame::End { id }).await;
                return Ok(());
            }
            Err(_) => {
                return Err((504, "Upstream stream timed out".into()));
            }
        }
    }
}

async fn run_session(
    cfg: Arc<Config>,
    client: Client,
    sem: Arc<Semaphore>,
    mut shutdown: watch::Receiver<bool>,
) -> Result<(), String> {
    let mut req = cfg
        .ws_url
        .as_str()
        .into_client_request()
        .map_err(|e| format!("Invalid WebSocket request: {e}"))?;
    req.headers_mut().insert(
        "x-proxy-token",
        HeaderValue::from_str(&cfg.token).map_err(|_| "Invalid PROXY_TOKEN characters".to_string())?,
    );

    let (ws_stream, _) = timeout(cfg.connect_timeout, connect_async(req))
        .await
        .map_err(|_| "WebSocket connect timed out".to_string())?
        .map_err(|e| format!("WebSocket connect failed: {e}"))?;

    eprintln!("[proxy-worker] connected to {}", cfg.ws_url.origin().ascii_serialization());

    let (mut ws_sink, mut ws_source) = ws_stream.split();
    let (out_tx, mut out_rx) = mpsc::channel::<Message>(OUTBOUND_QUEUE);
    let active: ActiveMap = Arc::new(Mutex::new(HashMap::new()));

    let writer_handle = tokio::spawn(async move {
        while let Some(msg) = out_rx.recv().await {
            if timeout(SEND_TIMEOUT, ws_sink.send(msg))
                .await
                .is_err_and(|_| true)
            {
                break;
            }
            // Flush already runs inside SinkExt::send.
        }
        let _ = timeout(Duration::from_secs(2), ws_sink.close()).await;
    });

    let mut ping_tick = interval(cfg.ping_interval);
    ping_tick.tick().await;
    let mut last_activity = Instant::now();
    let mut exit_reason: Result<(), String> = Ok(());

    loop {
        tokio::select! {
            _ = shutdown.changed() => {
                if *shutdown.borrow() {
                    break;
                }
            }
            _ = ping_tick.tick() => {
                if last_activity.elapsed() > cfg.pong_timeout {
                    exit_reason = Err("Keepalive pong timed out".to_string());
                    break;
                }
                if out_tx.try_send(Message::Text("ping".into())).is_err() {
                    exit_reason = Err("Outbound queue saturated during ping".to_string());
                    break;
                }
            }
            incoming = ws_source.next() => {
                let Some(frame_res) = incoming else {
                    exit_reason = Err("WebSocket closed by relay".to_string());
                    break;
                };
                let frame = match frame_res {
                    Ok(f) => f,
                    Err(e) => {
                        exit_reason = Err(format!("WebSocket read error: {e}"));
                        break;
                    }
                };
                last_activity = Instant::now();

                match frame {
                    Message::Text(text) => {
                        if text == "pong" {
                            continue;
                        }
                        if text == "ping" {
                            let _ = out_tx.try_send(Message::Text("pong".into()));
                            continue;
                        }
                        let Ok(parsed) = serde_json::from_str::<RelayFrame>(&text) else {
                            continue;
                        };
                        match parsed {
                            RelayFrame::Req { id, method, url, headers, has_body } => {
                                let permit = match sem.clone().try_acquire_owned() {
                                    Ok(p) => p,
                                    Err(_) => {
                                        let _ = send_json(&out_tx, &WorkerFrame::Error {
                                            id: &id,
                                            status: 429,
                                            message: "Worker at concurrency limit",
                                        }).await;
                                        continue;
                                    }
                                };

                                let (body_tx, body_rx) = if has_body {
                                    let (btx, brx) = mpsc::channel(BODY_QUEUE);
                                    (Some(btx), Some(brx))
                                } else {
                                    (None, None)
                                };

                                let mut map = active.lock().await;
                                let handle = tokio::spawn(handle_request(
                                    client.clone(),
                                    cfg.clone(),
                                    out_tx.clone(),
                                    active.clone(),
                                    id.clone(),
                                    method,
                                    url,
                                    headers,
                                    body_rx,
                                    permit,
                                ));

                                if let Some(old) = map.insert(id, ActiveTask { handle, body_tx }) {
                                    old.handle.abort();
                                }
                                drop(map);
                            }
                            RelayFrame::ReqEnd { id } => {
                                if let Some(task) = active.lock().await.get_mut(&id) {
                                    task.body_tx.take();
                                }
                            }
                            RelayFrame::Cancel { id } => {
                                if let Some(task) = active.lock().await.remove(&id) {
                                    task.handle.abort();
                                }
                            }
                        }
                    }
                    Message::Binary(data) => {
                        if let Some((id, payload)) = decode_data_frame(&data) {
                            let maybe_tx = active.lock().await.get(&id).and_then(|t| t.body_tx.clone());
                            if let Some(body_tx) = maybe_tx {
                                if body_tx.try_send(Ok(payload)).is_err() {
                                    // Body queue full or receiver closed: cancel the request cleanly.
                                    if let Some(task) = active.lock().await.remove(&id) {
                                        task.handle.abort();
                                    }
                                    let _ = out_tx.try_send(Message::Text(
                                        serde_json::to_string(&WorkerFrame::Error {
                                            id: &id,
                                            status: 413,
                                            message: "Request body exceeded buffer capacity",
                                        })
                                        .unwrap_or_default()
                                        .into(),
                                    ));
                                }
                            }
                        }
                    }
                    Message::Ping(payload) => {
                        let _ = out_tx.try_send(Message::Pong(payload));
                    }
                    Message::Close(_) => {
                        exit_reason = Err("WebSocket close frame received".to_string());
                        break;
                    }
                    _ => {}
                }
            }
        }
    }

    for (_, task) in active.lock().await.drain() {
        task.handle.abort();
    }
    drop(out_tx);
    let _ = timeout(Duration::from_secs(3), writer_handle).await;
    exit_reason
}

fn jitter_ms(max_jitter: u64) -> u64 {
    if max_jitter == 0 {
        return 0;
    }
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos() as u64)
        .unwrap_or(0);
    nanos % max_jitter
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
        Ok(c) => Arc::new(c),
        Err(err) => {
            eprintln!("[proxy-worker] config error: {err}");
            std::process::exit(1);
        }
    };

    let client = match Client::builder()
        .redirect(Policy::none())
        .connect_timeout(cfg.connect_timeout)
        .pool_idle_timeout(Duration::from_secs(60))
        .tcp_keepalive(Duration::from_secs(30))
        .build()
    {
        Ok(c) => c,
        Err(err) => {
            eprintln!("[proxy-worker] failed to build HTTP client: {err}");
            std::process::exit(1);
        }
    };

    let sem = Arc::new(Semaphore::new(cfg.max_concurrent));
    let (shutdown_tx, shutdown_rx) = watch::channel(false);

    tokio::spawn(async move {
        wait_shutdown().await;
        eprintln!("[proxy-worker] shutting down");
        let _ = shutdown_tx.send(true);
    });

    let mut backoff = cfg.reconnect_min;
    loop {
        if *shutdown_rx.borrow() {
            break;
        }
        let started = Instant::now();
        if let Err(err) = run_session(cfg.clone(), client.clone(), sem.clone(), shutdown_rx.clone()).await {
            if *shutdown_rx.borrow() {
                break;
            }
            if started.elapsed() > Duration::from_secs(30) {
                backoff = cfg.reconnect_min;
            }
            let jitter = jitter_ms((backoff.as_millis() as u64 / 4).max(1));
            let wait = backoff + Duration::from_millis(jitter);
            eprintln!("[proxy-worker] disconnected ({err}); reconnecting in {}ms", wait.as_millis());
            let mut rx = shutdown_rx.clone();
            tokio::select! {
                _ = tokio::time::sleep(wait) => {}
                _ = rx.changed() => break,
            }
            backoff = (backoff * 2).min(cfg.reconnect_max);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_worker_urls() {
        assert_eq!(
            normalize_ws_url(DEFAULT_WORKER_URL).unwrap().as_str(),
            "wss://viewtu.be/connect"
        );
        assert_eq!(
            normalize_ws_url("https://relay.example.workers.dev").unwrap().as_str(),
            "wss://relay.example.workers.dev/connect"
        );
        assert_eq!(
            normalize_ws_url("http://127.0.0.1:8787").unwrap().as_str(),
            "ws://127.0.0.1:8787/connect"
        );
        assert_eq!(
            normalize_ws_url("wss://relay.example.workers.dev/custom").unwrap().as_str(),
            "wss://relay.example.workers.dev/custom"
        );
        assert!(normalize_ws_url("ftp://example.com").is_err());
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

    #[test]
    fn roundtrips_binary_frames() {
        let id = "req-12345";
        let payload = b"video-bytes-012345";
        let encoded = encode_data_frame(id, payload).unwrap();
        let (decoded_id, decoded_payload) = decode_data_frame(&encoded).unwrap();
        assert_eq!(decoded_id, id);
        assert_eq!(decoded_payload.as_ref(), payload);
    }
}
