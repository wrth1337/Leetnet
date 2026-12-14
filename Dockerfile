FROM node:24.14.0-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24.14.0-alpine AS production-dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24.14.0-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
# The version the release script builds; without it the one of package.json applies.
ARG LEETNET_VERSION
ENV LEETNET_VERSION=$LEETNET_VERSION
RUN npm run build && rm -rf .next/cache

FROM node:24.14.0-alpine AS runtime
# Links the published package to the repository on GitHub.
LABEL org.opencontainers.image.source=https://github.com/wrth1337/leetnet
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/package.json /app/next.config.mjs ./
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build /app/build ./build
COPY --from=build /app/public ./public
RUN mkdir -p .next/cache && chown -R node:node .next
# A new named volume takes over the owner of this directory.
RUN mkdir -p /var/lib/leetnet/files && chown node:node /var/lib/leetnet/files
USER node
EXPOSE 3000
CMD ["node", "build/server.mjs"]
