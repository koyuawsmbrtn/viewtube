FROM rust:1-alpine AS build
RUN apk add --no-cache musl-dev ca-certificates
WORKDIR /src

# Cache dependency compilation separately from source edits.
COPY Cargo.toml Cargo.lock* ./
RUN mkdir -p src \
	&& echo 'fn main() {}' > src/main.rs \
	&& RUSTFLAGS="-C target-feature=+crt-static" cargo build --release \
	&& rm -rf src

COPY src ./src
RUN touch src/main.rs \
	&& RUSTFLAGS="-C target-feature=+crt-static" cargo build --release

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /src/target/release/viewtube-proxy-worker /viewtube-proxy-worker
ENV SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
USER 65534:65534
ENTRYPOINT ["/viewtube-proxy-worker"]
