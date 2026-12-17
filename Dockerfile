FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:24-alpine
RUN apk add --no-cache curl iproute2-minimal su-exec
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    VIEWTUBE_DATA=/data \
    PROTOCOL_HEADER=x-forwarded-proto \
    HOST_HEADER=x-forwarded-host \
    ADDRESS_HEADER=x-forwarded-for \
    XFF_DEPTH=1 \
    BODY_SIZE_LIMIT=16M \
    SHUTDOWN_TIMEOUT=3
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY extension ./extension
COPY blocked-videos.json ./blocked-videos.json
COPY docker/entrypoint.sh /usr/local/bin/viewtube-entrypoint
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 3000
ENTRYPOINT ["viewtube-entrypoint"]
CMD ["node", "build"]
