FROM oven/bun:1.3.12-slim
WORKDIR /app
ENV NODE_ENV=production

COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN bun install --frozen-lockfile --production --ignore-scripts && rm -rf /root/.bun/install/cache

COPY drizzle drizzle
COPY apps/api apps/api

WORKDIR /app/apps/api
ENV PORT=3001
EXPOSE 3001
CMD ["sh", "-c", "bun src/db/migrate.ts && bun src/index.ts"]
