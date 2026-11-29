# ---- Build ----
# node:sqlite (builtin) é usado no servidor; disponível sem flag no Node 23.4+.
FROM node:24-alpine AS build
WORKDIR /app

# Instala dependências (sem módulos nativos — build rápido e portátil).
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN npm ci

# Copia o código e compila engine, server e client.
COPY tsconfig.base.json ./
COPY packages ./packages
RUN npm run build

# ---- Runtime ----
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Só o necessário para rodar.
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN npm ci --omit=dev

COPY --from=build /app/packages/engine/dist packages/engine/dist
COPY --from=build /app/packages/server/dist packages/server/dist
COPY --from=build /app/packages/client/dist packages/client/dist

# Banco persistido em volume.
RUN mkdir -p /app/data
VOLUME /app/data
ENV DATABASE_PATH=/app/data/gomen.sqlite

EXPOSE 3000
CMD ["node", "packages/server/dist/index.js"]
