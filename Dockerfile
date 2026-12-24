FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
ENV NODE_ENV=production OSM_TAGGING_MCP_HOST=0.0.0.0
WORKDIR /app
COPY package.json package-lock.json ./
# Take Alpine's fixes, then drop npm: the server never runs it, and its own
# dependencies show up in vulnerability scans.
RUN apk upgrade --no-cache \
  && npm ci --omit=dev --ignore-scripts && npm cache clean --force \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build /app/dist ./dist
COPY docker/healthcheck.mjs LICENSE ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --start-interval=1s --retries=3 \
  CMD ["node", "healthcheck.mjs"]
ENTRYPOINT ["node", "dist/index.js"]
CMD ["--transport", "http"]
