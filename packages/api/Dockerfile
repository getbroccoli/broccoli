# The Broccoli image: the server with the API, the built web app and the migrations.
# Build from the repository root: docker build -f packages/api/Dockerfile .

FROM node:24.21.0-bookworm AS build
WORKDIR /repo
# Corepack installs the pnpm version pinned in package.json. `deploy --legacy`
# copies the server's workspace dependencies, such as the API and the SDK, with their build.
RUN corepack enable
COPY . .
# The link keeps the external agent code command at the path its instructions give.
RUN pnpm install --frozen-lockfile \
  && pnpm build \
  && pnpm --filter @broccoli/server deploy --legacy --prod /out/server \
  && ln -s ../node_modules/@broccoli/api/dist/externalAgentCode.js /out/server/dist/externalAgentCode.js

FROM node:24.21.0-bookworm-slim
ENV NODE_ENV=production PORT=3000 WEB_DIR=/app/web
WORKDIR /app/server
COPY --from=build /out/server ./
COPY --from=build /repo/packages/web/dist /app/web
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
