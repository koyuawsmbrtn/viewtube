# ViewTube

An alternative YouTube web client built with SvelteKit (`@sveltejs/adapter-node`), designed to pair with an optional NAT-friendly proxy relay for routing YouTube and `googlevideo.com` traffic.

## Contents

- [Quick Start](#quick-start)
- [Project Setup & Scripts](#project-setup--scripts)
- [Proxy Worker (NAT-friendly)](#proxy-worker-nat-friendly)
  - [1. Deploy the Cloudflare Worker relay](#1-deploy-the-cloudflare-worker-relay)
  - [2. Spin up the Rust proxy worker (behind NAT)](#2-spin-up-the-rust-proxy-worker-behind-nat)
  - [3. Configure ViewTube](#3-configure-viewtube)
- [Environment Reference](#environment-reference)
- [Troubleshooting](#troubleshooting)

## Quick Start

```sh
npm install
npm run dev
```

For container deployments, see `compose.yml` and configure `VIEWTUBE_PROXY_TOKEN` as described in [Configure ViewTube](https://www.google.com/search?q=%233-configure-viewtube).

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

## Proxy Worker (NAT-friendly)

ViewTube can route YouTube and `googlevideo.com` traffic through a **Rust proxy worker** running behind a NAT firewall so requests use a clean residential IP and matching session without exposing any inbound ports.

```text
ViewTube Server --(HTTPS)--> Cloudflare Worker Relay <--(outbound WSS)-- Rust Proxy Worker (behind NAT) --(HTTPS)--> googlevideo / YouTube
```

* **Resilient & non-blocking**: ViewTube uses fast header/connect timeouts and a circuit breaker (`VIEWTUBE_PROXY_FALLBACK=1` by default) so slow or offline workers never hang or crash the server.
* **Architecture-independent build**: `proxy-worker/Dockerfile` builds a static Rust binary from source into a `scratch` image for the host architecture (`amd64`, `arm64`, etc.).
* **Zero open ports**: The Rust worker connects *outbound* over `wss://` to the Cloudflare Worker Durable Object.

### 1. Deploy the Cloudflare Worker relay

> **Prerequisite:** In Cloudflare → **DNS → Records**, set the `viewtu.be` `A` record to **Proxied** (orange cloud) with SSL/TLS mode **Full (strict)**. Worker routes (`viewtu.be/connect*`, `viewtu.be/proxy*`, `viewtu.be/proxy-health*`) do not run on DNS-only (grey cloud) records — traffic goes straight to Caddy and returns `404`.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/koyuawsmbrtn/viewtube/tree/main/cloudflare-worker)

Optional settings in `cloudflare-worker/wrangler.toml`:

| Variable | Default | Description |
| --- | --- | --- |
| `ALLOW_DIRECT` | `"false"` | Set `"true"` to proxy directly from Cloudflare when no NAT worker is connected. |
| `HEADER_TIMEOUT_MS` | `"8000"` | Timeout waiting for a worker to send response headers before failing over. |
| `IDLE_TIMEOUT_MS` | `"30000"` | Stream idle timeout per chunk. |
| `MAX_PENDING` | `"128"` | Maximum concurrent proxied requests before returning `429`. |

### 2. Spin up the Rust proxy worker (behind NAT)

One-liner (no `git clone` required; connects directly to `https://viewtu.be`, auto-generates `PROXY_TOKEN` if omitted, prefers `podman compose` over `podman-compose` / `docker compose` / `docker-compose`, and builds the image from scratch):

```sh
curl -fsSL https://codeberg.org/koyuspace/viewtube/raw/branch/main/proxy-worker/setup.sh | sh
```

To pass the secret generated in step 1:

```sh
curl -fsSL https://codeberg.org/koyuspace/viewtube/raw/branch/main/proxy-worker/setup.sh | PROXY_TOKEN="<your-secret>" sh
```

Verify the relay sees the worker:

```sh
curl -H "X-Proxy-Token: <your-secret>" https://viewtu.be/proxy-health
```

### 3. Configure ViewTube

Set `VIEWTUBE_PROXY_TOKEN` on your ViewTube server (see `compose.yml`; defaults to `https://viewtu.be` when `VIEWTUBE_PROXY_WORKER` is omitted):

```yaml
VIEWTUBE_PROXY_TOKEN: "<your-secret>"
# Optional:
# VIEWTUBE_PROXY_WORKER: "[https://viewtu.be](https://viewtu.be)"
# VIEWTUBE_PROXY_TIMEOUT_MS: "8000"    # fast timeout waiting for proxy headers
# VIEWTUBE_PROXY_COOLDOWN_MS: "15000"  # circuit-breaker pause after failures
# VIEWTUBE_PROXY_FALLBACK: "1"         # "0" disables direct fallback when worker is down
```

## Environment Reference

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VIEWTUBE_PROXY_TOKEN` | Yes (for proxy relay) | — | Shared secret authenticating ViewTube, the Cloudflare relay, and the Rust worker. |
| `VIEWTUBE_PROXY_WORKER` | No | `https://viewtu.be` | Base URL of the Cloudflare Worker relay. |
| `VIEWTUBE_PROXY_TIMEOUT_MS` | No | `8000` | Header/connect timeout (ms) before circuit-breaker failover. |
| `VIEWTUBE_PROXY_COOLDOWN_MS` | No | `15000` | Cooldown window (ms) after proxy failures. |
| `VIEWTUBE_PROXY_FALLBACK` | No | `1` | Allows direct fallback (`1`) or strictly requires the proxy (`0`). |

## Troubleshooting

* **`/proxy-health` fails or returns unauthorized**: Confirm `PROXY_TOKEN` matches across the Cloudflare Worker secret, the NAT worker environment, and `VIEWTUBE_PROXY_TOKEN`.
* **Frequent `429` responses**: Raise `MAX_PENDING` in `cloudflare-worker/wrangler.toml` or check for retry storms from clients.
* **Streams stall mid-playback**: Check `IDLE_TIMEOUT_MS` in `cloudflare-worker/wrangler.toml` and verify outbound `wss://` stability from the NAT host.
* **Server hangs when the worker is offline**: Keep `VIEWTUBE_PROXY_FALLBACK="1"` and tune `VIEWTUBE_PROXY_TIMEOUT_MS` / `VIEWTUBE_PROXY_COOLDOWN_MS` so the circuit breaker trips quickly.
