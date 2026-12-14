FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# Type check and build only. The platform test suite runs in GitHub Actions
# (Website checks -> scripts/platform-ci.mjs) and the local Dagger checks before
# merge; running it here exceeded Render's 8 GiB build memory limit.
RUN npm run check && npm run build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 API_PORT=3001 SERVE_WEBSITE=1
COPY package*.json ./
RUN npm ci --omit=dev && mkdir -p /app/.platform-data/media && chown -R node:node /app/.platform-data
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY vercel.json ./vercel.json
USER node
EXPOSE 3001
CMD ["node", "server/index.mjs"]
