# The storefront and admin dashboard.
#
#   docker build -f infrastructure/docker/web.Dockerfile \
#     --build-arg API_ORIGIN=http://api:4000 --build-arg WEB_URL=https://www.example.com -t luxora-web .
#
# Next.js writes these three addresses into the build, so changing one means building again.

FROM node:26-alpine AS build
WORKDIR /repo
ENV CI=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm fetch
COPY packages packages
COPY apps/web apps/web
RUN pnpm install --offline --frozen-lockfile --filter "@luxora/web..." && pnpm --filter "@luxora/web^..." build
# Where the web server reaches the API. Browsers never use this address.
ARG API_ORIGIN=http://api:4000
# The public address of the shop, used in links, the sitemap and share previews.
ARG WEB_URL=http://localhost:3000
# The public address of uploaded images, when they live in a bucket or on a CDN.
ARG MEDIA_ORIGIN=
RUN NEXT_STANDALONE=1 API_ORIGIN=$API_ORIGIN WEB_URL=$WEB_URL MEDIA_ORIGIN=$MEDIA_ORIGIN pnpm --filter @luxora/web build

FROM node:26-alpine
ARG API_ORIGIN=http://api:4000
ARG WEB_URL=http://localhost:3000
ARG MEDIA_ORIGIN=
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 API_ORIGIN=$API_ORIGIN WEB_URL=$WEB_URL MEDIA_ORIGIN=$MEDIA_ORIGIN
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static apps/web/.next/static
COPY --from=build /repo/apps/web/public apps/web/public
# The only folder the server writes to: resized images.
RUN mkdir -p apps/web/.next/cache && chown node:node apps/web/.next/cache
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=4s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/icon.png`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/web/server.js"]
