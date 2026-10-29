FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run check && npm run test:platform && npm run build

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
