FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
RUN npm ci -w api --ignore-scripts
COPY api api
RUN npm run build -w api && npm prune -w api --omit=dev --ignore-scripts

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app/api
COPY --from=build /app/node_modules /app/node_modules
COPY --from=build /app/api/package.json /app/api/openapi.yaml ./
COPY --from=build /app/api/dist dist
COPY --from=build /app/api/migrations migrations
COPY --from=build /app/api/files files
USER node
EXPOSE 3333
CMD ["node", "dist/server.js"]
