# ViewTube

An alternative YouTube web client built with SvelteKit (`@sveltejs/adapter-node`), designed to pair with optional proxy workers that route YouTube and `googlevideo.com` traffic from behind NAT.

## Contents

- [Quick Start](#quick-start)
- [Project Setup & Scripts](#project-setup--scripts)
- [Proxy Worker](#proxy-worker)
  - [Run a worker](#run-a-worker)
  - [Run a worker on Cloudflare Workers](#run-a-worker-on-cloudflare-workers)
  - [Worker settings](#worker-settings)
- [Environment Reference](#environment-reference)
- [Troubleshooting](#troubleshooting)

## Quick Start

```sh
npm install
npm run dev
```

For container deployments, see `compose.yml`. To route YouTube traffic from another network, run a [proxy worker](#proxy-worker).

## Project Setup & Scripts

This project is powered by [`sv`](https://github.com/sveltejs/cli) with SvelteKit and `adapter-node`.

### Recreating the project skeleton

```sh
npx sv@1.10.0 create --template minimal --types jsdoc --add sveltekit-adapter="adapter:node" --install npm .
```

### Adding features

```sh
npx sv add

# Example: add Tailwind CSS
npx sv add tailwindcss
```

### Development

```sh
npm run dev

# Or start the server and open the app in a new browser tab
npm run dev -- --open
```

### Building & previewing

```sh
npm run build
npm run preview
```

## Proxy Worker

ViewTube can send its YouTube and `googlevideo.com` traffic through a **Rust proxy worker** running behind NAT, so requests leave from a clean residential IP without opening any inbound ports.

```text
Rust Proxy Worker (behind NAT) --(HTTPS poll)--> ViewTube --(job)--> worker --(HTTPS)--> YouTube / googlevideo
```

* **No relay, no open ports**: the worker polls ViewTube itself over plain HTTPS (`/api/v1/proxy/poll`), fetches the upstream URL and streams the response back.
* **Automatic**: as soon as a worker is online, ViewTube routes YouTube traffic through it. When no worker has checked in for 45 seconds, traffic goes direct again (or through `VIEWTUBE_PROXY` / IPv6 rotation if configured).
* **Fails over fast**: if a worker does not answer within `VIEWTUBE_PROXY_TIMEOUT_MS`, the request is retried directly. Requests that change state (POST and friends) are only retried when no worker picked them up yet, so nothing gets sent twice.
* **No auth**: workers need no token. Anyone can register a worker, so only run this on an instance where that is acceptable.
* **Any architecture**: `proxy-worker/Dockerfile` builds a static Rust binary from source into a `scratch` image for the host (`amd64`, `arm64`, and so on).

### Run a worker

One line, no `git clone` needed. It connects to `https://viewtu.be` and prefers `podman compose` over `podman-compose` / `docker compose` / `docker-compose`:

```sh
curl -fsSL https://codeberg.org/koyuspace/viewtube/raw/branch/main/proxy-worker/setup.sh | sh
```

Point it at another instance with `WORKER_URL`:

```sh
curl -fsSL https://codeberg.org/koyuspace/viewtube/raw/branch/main/proxy-worker/setup.sh | WORKER_URL=https://example.com sh
```

Check that ViewTube sees the worker:

```sh
curl https://viewtu.be/proxy-health
```

### Run a worker on Cloudflare Workers

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/koyuawsmbrtn/viewtube/tree/main/proxy-worker/cloudflare)

`proxy-worker/cloudflare` is a JavaScript port of the worker for Cloudflare Workers that fits the free plan. The button forks it from the GitHub mirror into your account and deploys it. Set `WORKER_URL` during setup to serve another instance than `https://viewtu.be`, or change it later under the worker's Settings, Variables and Secrets.

* Durable Objects keep `POLLERS` poll loops running through alarms, and every job runs in its own Durable Object so each stays within the free plan's 50 subrequests per invocation.
* A cron trigger every minute restarts any loop that stopped, for example after a redeploy. Opening the worker's own URL starts it right away and shows its status.
* Cloudflare's addresses are data center addresses, so a worker at home still helps more against bot checks.

Without the button:

```sh
cd proxy-worker/cloudflare
npm install
npx wrangler deploy
```

ViewTube also explains all of this to visitors at `/proxy`, linked as "Run a proxy" in the sidebar.

### Worker settings

| Variable | Default | Description |
| --- | --- | --- |
| `WORKER_URL` | `https://viewtu.be` | Base URL of the ViewTube instance to poll. |
| `WORKER_ID` | container hostname | Name shown in `/proxy-health`. |
| `MAX_CONCURRENT` | `64` | Most requests handled at once. |
| `POLLERS` | `4` | Parallel polls waiting for jobs. |
| `REQUEST_TIMEOUT_MS` | `10000` | Timeout for upstream response headers. |
| `IDLE_TIMEOUT_MS` | `30000` | Upstream stream idle timeout per chunk. |
| `HEARTBEAT_INTERVAL_MS` | `15000` | How often the worker checks in and picks up cancellations. |

## Environment Reference

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VIEWTUBE_PROXY_TIMEOUT_MS` | No | `15000` | How long (ms) to wait for a worker to send response headers before going direct. |
| `VIEWTUBE_PROXY_FALLBACK` | No | `1` | `1` sends traffic direct when no worker is online; `0` fails YouTube requests instead. |
| `VIEWTUBE_PROXY` | No | | Outbound HTTP proxy used when no worker is online. |
| `VIEWTUBE_IPV6_ROTATION` | No | `0` | `1` spreads direct traffic across the server's IPv6 /64. |
| `BODY_SIZE_LIMIT` | No | `Infinity` in the Docker image | Must stay large, since workers upload whole upstream responses. |

## Troubleshooting

* **`/proxy-health` shows no workers**: Check the worker logs for `connected to ...`. A reverse proxy in front of ViewTube must allow request bodies of any size and long running requests (about 40 seconds) on `/api/v1/proxy/`.
* **Requests take about 15 seconds**: A worker took a job but never answered, so ViewTube waited for `VIEWTUBE_PROXY_TIMEOUT_MS` and went direct. Check the worker logs.
* **Streams stall mid playback**: Raise `IDLE_TIMEOUT_MS` on the worker and check the upload stability of the NAT host.
