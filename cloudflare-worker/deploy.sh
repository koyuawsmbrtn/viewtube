#!/bin/sh
set -eu

REPO_ARCHIVE="${REPO_ARCHIVE:-https://codeberg.org/koyuspace/viewtube/archive/main.tar.gz}"
WORKER_URL="${WORKER_URL:-https://viewtu.be}"

generate_secret() {
	if command -v openssl >/dev/null 2>&1; then
		openssl rand -hex 32
	elif [ -r /dev/urandom ] && command -v od >/dev/null 2>&1; then
		od -An -tx1 -N32 /dev/urandom | tr -d ' \n'
	elif command -v python3 >/dev/null 2>&1; then
		python3 -c 'import secrets; print(secrets.token_hex(32))'
	else
		echo "[deploy] error: need openssl, od, or python3 to generate PROXY_TOKEN" >&2
		exit 1
	fi
}

if ! command -v npm >/dev/null 2>&1 || ! command -v npx >/dev/null 2>&1; then
	echo "[deploy] error: Node.js (npm/npx) is required to deploy the Cloudflare Worker" >&2
	exit 1
fi

GENERATED=0
if [ -z "${PROXY_TOKEN:-}" ]; then
	PROXY_TOKEN="$(generate_secret)"
	GENERATED=1
fi

cleanup=""
if [ -f "./wrangler.toml" ] && [ -f "./src/index.js" ]; then
	WORK_DIR="."
elif [ -f "./cloudflare-worker/wrangler.toml" ] && [ -f "./cloudflare-worker/src/index.js" ]; then
	WORK_DIR="./cloudflare-worker"
else
	command -v curl >/dev/null 2>&1 || { echo "[deploy] error: curl is required" >&2; exit 1; }
	command -v tar >/dev/null 2>&1 || { echo "[deploy] error: tar is required" >&2; exit 1; }
	cleanup="$(mktemp -d)"
	trap 'rm -rf "$cleanup"' EXIT INT TERM
	echo "[deploy] fetching cloudflare-worker from $REPO_ARCHIVE"
	curl -fsSL "$REPO_ARCHIVE" | tar -xzf - -C "$cleanup"
	WORK_DIR="$(find "$cleanup" -maxdepth 2 -type d -name cloudflare-worker | head -n 1)"
	if [ -z "$WORK_DIR" ] || [ ! -f "$WORK_DIR/wrangler.toml" ]; then
		echo "[deploy] error: cloudflare-worker directory not found in archive" >&2
		exit 1
	fi
fi

cd "$WORK_DIR"
if [ ! -d node_modules ]; then
	if [ -f package-lock.json ]; then
		npm ci
	else
		npm install
	fi
fi

if ! npx wrangler whoami >/dev/null 2>&1; then
	if [ -r /dev/tty ]; then
		echo "[deploy] authenticating with Cloudflare..."
		npx wrangler login </dev/tty
	else
		echo "[deploy] error: run 'npx wrangler login' first, then re-run this script" >&2
		exit 1
	fi
fi

echo "[deploy] deploying Cloudflare Worker relay to $WORKER_URL..."
npx wrangler deploy

echo "[deploy] uploading PROXY_TOKEN secret..."
printf '%s' "$PROXY_TOKEN" | npx wrangler secret put PROXY_TOKEN

echo ""
echo "================================================================"
echo "Cloudflare Worker relay deployed!"
if [ "$GENERATED" -eq 1 ]; then
	echo "Generated PROXY_TOKEN (save this!):"
	echo "  $PROXY_TOKEN"
fi
echo ""
echo "1) Set on your ViewTube server:"
echo "   VIEWTUBE_PROXY_TOKEN=$PROXY_TOKEN"
echo ""
echo "2) Start the Rust proxy worker behind NAT:"
echo "   curl -fsSL https://codeberg.org/koyuspace/viewtube/raw/branch/main/proxy-worker/setup.sh | PROXY_TOKEN=\"$PROXY_TOKEN\" sh"
echo ""
echo "3) Check health:"
echo "   curl -H \"X-Proxy-Token: $PROXY_TOKEN\" $WORKER_URL/proxy-health"
echo "================================================================"
