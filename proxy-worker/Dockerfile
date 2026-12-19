FROM rust:1-alpine AS build
RUN apk add --no-cache musl-dev ca-certificates
WORKDIR /src

# Cache dependency compilation separately from source edits.
COPY Cargo.toml Cargo.lock* ./
RUN mkdir -p src \
	&& echo 'fn main() {}' > src/main.rs \
	&& TARGET="$(rustc -vV | sed -n 's/^host: //p')" \
	&& RUSTFLAGS="-C target-feature=+crt-static" cargo build --release --target "$TARGET" \
	&& rm -rf src

COPY src ./src
RUN TARGET="$(rustc -vV | sed -n 's/^host: //p')" \
	&& touch src/main.rs \
	&& RUSTFLAGS="-C target-feature=+crt-static" cargo build --release --target "$TARGET" \
	&& cp "target/$TARGET/release/viewtube-proxy-worker" /viewtube-proxy-worker

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /viewtube-proxy-worker /viewtube-proxy-worker
ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
USER 65534:65534
ENTRYPOINT ["/viewtube-proxy-worker"]
