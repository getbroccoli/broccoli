# The Broccoli image: the server with the API, the built web app and the migrations.
# Build from the repository root: docker build -f packages/api/Dockerfile .
# Pass --build-arg BROCCOLI_VERSION=<server version>[+<commit>] to report that release;
# without it the image reports the server package's own version.

ARG BROCCOLI_RUNTIME_BASE=node:26.15.0-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f

FROM node:26.15.0-bookworm AS build
ARG TARGETARCH
WORKDIR /repo
# Application changes leave the checksum-pinned tool download cache intact.
COPY packages/api/image/fetchPostgresTools.sh /tmp/fetchPostgresTools.sh
RUN sh /tmp/fetchPostgresTools.sh "$TARGETARCH" /out/postgres-tools
# Corepack, no longer part of Node 26, installs the pnpm version pinned in package.json. `deploy --legacy`
# copies the server's workspace dependencies, such as the API and the SDK, with their build.
RUN npm install -g corepack@0.37.0 && corepack enable
COPY . .
# The link keeps the external agent code command at the path its instructions give.
RUN pnpm install --frozen-lockfile \
  && pnpm build \
  && pnpm --filter @getbroccoli/server deploy --legacy --prod /out/server \
  && ln -s ../node_modules/@getbroccoli/api/dist/externalAgentCode.js /out/server/dist/externalAgentCode.js
# The deploy's self alias points back to the build checkout, which is absent in the runtime image.
RUN unlink /out/server/node_modules/.pnpm/node_modules/@getbroccoli/server

FROM ${BROCCOLI_RUNTIME_BASE}
ARG BROCCOLI_RUNTIME_BASE
ARG TARGETPLATFORM
ARG BROCCOLI_VERSION
ENV NODE_ENV=production PORT=3000 WEB_DIR=/app/web
ENV BROCCOLI_VERSION=$BROCCOLI_VERSION
WORKDIR /app/server
RUN --mount=type=bind,from=build,source=/out/postgres-tools,target=/tmp/postgres-tools \
  --mount=type=bind,from=build,source=/etc/ssl/certs/ca-certificates.crt,target=/tmp/packaging-cas.pem \
  --mount=type=bind,source=packages/api/image/bookworm.sources,target=/tmp/bookworm.sources \
  apt-get -o Dir::Etc::sourcelist=/tmp/bookworm.sources -o Dir::Etc::sourceparts=- \
    -o Acquire::https::CaInfo=/tmp/packaging-cas.pem update \
  && apt-get -o Dir::Etc::sourcelist=/tmp/bookworm.sources -o Dir::Etc::sourceparts=- \
    -o Acquire::https::CaInfo=/tmp/packaging-cas.pem install -y --no-install-recommends \
    /tmp/postgres-tools/*.deb libzstd1=1.5.4+dfsg2-5+deb12u1 zlib1g=1:1.2.13.dfsg-1+deb12u1 \
  && rm -rf /var/lib/apt/lists/*
COPY LICENSE /app/LICENSE
COPY --from=build /out/server ./
COPY --from=build /repo/packages/web/dist /app/web
RUN --mount=type=bind,source=packages/api/image/releaseIdentity.mjs,target=/tmp/releaseIdentity.mjs \
  node /tmp/releaseIdentity.mjs "$TARGETPLATFORM" "$BROCCOLI_RUNTIME_BASE" \
    "$(dpkg-query -W -f='${Package}=${Version}\n' postgresql-client-18 libpq5 postgresql-client-common libzstd1 zlib1g)"
# A new named volume copies this folder's owner, so the app can write its secrets.
RUN mkdir /data && chown node:node /data
# Each slot's sockets: live (group node) and the slot's runner (root) meet here; a sandbox's uid can't.
RUN mkdir -p -m 0770 /run/broccoli/slots/agent /run/broccoli/slots/people \
  && chown root:node /run/broccoli/slots/agent /run/broccoli/slots/people
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s \
  CMD ["node", "-e", "fetch('http://localhost:3000/readyz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/main.js"]
