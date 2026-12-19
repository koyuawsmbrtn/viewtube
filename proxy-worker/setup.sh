#!/bin/sh
set -eu

REPO_ARCHIVE="${REPO_ARCHIVE:-https://codeberg.org/koyuspace/viewtube/archive/main.tar.gz}"
WORKER_URL="${WORKER_URL:-https://viewtu.be}"
INSTALL_DIR="${INSTALL_DIR:-./viewtube-proxy-worker}"

detect_compose() {
	if command -v podman >/dev/null 2>&1 && podman compose version >/dev/null 2>&1; then
		COMPOSE_CMD="podman compose"
	elif command -v podman-compose >/dev/null 2>&1; then
		COMPOSE_CMD="podman-compose"
	elif command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
		COMPOSE_CMD="docker compose"
	elif command -v docker-compose >/dev/null 2>&1; then
		COMPOSE_CMD="docker-compose"
	else
		echo "[setup] error: no podman compose, podman-compose, docker compose, or docker-compose found" >&2
		exit 1
	fi
}

detect_compose
echo "[setup] using: $COMPOSE_CMD"

if [ -f "./compose.yml" ] && [ -f "./Dockerfile" ] && [ -f "./Cargo.toml" ]; then
	WORK_DIR="."
elif [ -f "./proxy-worker/compose.yml" ] && [ -f "./proxy-worker/Dockerfile" ]; then
	WORK_DIR="./proxy-worker"
else
	command -v curl >/dev/null 2>&1 || { echo "[setup] error: curl is required" >&2; exit 1; }
	command -v tar >/dev/null 2>&1 || { echo "[setup] error: tar is required" >&2; exit 1; }
	tmp="$(mktemp -d)"
	trap 'rm -rf "$tmp"' EXIT INT TERM
	echo "[setup] fetching proxy-worker from $REPO_ARCHIVE"
	curl -fsSL "$REPO_ARCHIVE" | tar -xzf - -C "$tmp"
	src_dir="$(find "$tmp" -maxdepth 2 -type d -name proxy-worker | head -n 1)"
	if [ -z "$src_dir" ] || [ ! -f "$src_dir/compose.yml" ]; then
		echo "[setup] error: proxy-worker directory not found in archive" >&2
		exit 1
	fi
	mkdir -p "$INSTALL_DIR"
	# Preserve existing .env if re-running in place.
	cp -R "$src_dir"/. "$INSTALL_DIR"/
	WORK_DIR="$INSTALL_DIR"
fi

cd "$WORK_DIR"

umask 077
cat > .env <<EOF
WORKER_URL=$WORKER_URL
PROXY_TOKEN=$PROXY_TOKEN
EOF
chmod 600 .env

export WORKER_URL PROXY_TOKEN

echo "[setup] building and starting viewtube-proxy-worker (from scratch for $(uname -m))..."
# shellcheck disable=SC2086
$COMPOSE_CMD -f compose.yml up -d --build

echo ""
echo "================================================================"
echo "ViewTube proxy worker is starting!"
echo "  Directory:  $(pwd)"
echo "  Relay URL:  $WORKER_URL"
echo ""
echo "Check relay health:"
echo "  curl $WORKER_URL/proxy-health
echo "================================================================"
