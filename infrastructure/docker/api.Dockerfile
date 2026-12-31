# The API. The same image also applies migrations, fills an empty store and creates the first admin, so the
# code and the database schema always travel together. See api.sh for the commands.
#
#   docker build -f infrastructure/docker/api.Dockerfile -t luxora-api .

FROM node:26-alpine AS build
WORKDIR /repo
ENV CI=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
# Downloads depend on the lockfile alone, so this layer is reused until a dependency changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm fetch
COPY packages packages
COPY prisma prisma
COPY apps/api apps/api
COPY tools/razorpay-sandbox tools/razorpay-sandbox
RUN pnpm install --offline --frozen-lockfile --filter "@luxora/api..." \
 && pnpm --filter "@luxora/api..." build \
 && pnpm --config.inject-workspace-packages=true --filter @luxora/api --prod --offline deploy /out

FROM node:26-alpine
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build /out ./
COPY infrastructure/docker/api.sh ./
# The code belongs to root and the process does not, so a break-in cannot rewrite it.
# Render opens a shell in the running container through SSH, which wants the .ssh folder.
RUN mkdir -p storage /home/node/.ssh && chmod 700 /home/node/.ssh && chown node:node storage /home/node/.ssh
USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=4s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/api/v1/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["sh", "/app/api.sh"]
CMD ["serve"]
