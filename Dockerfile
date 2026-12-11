# fieldpartner-backend — imagen para el despliegue en Gitea QTSAgro-BR (KAN-82).
# La app escucha en el puerto 3000. La configuración llega por variables de entorno
# (ver docker-entrypoint.sh y .env.example); nada de .env entra en la imagen.

# ---------- build ----------
FROM node:22-bookworm-slim AS build
WORKDIR /app

# prisma-erd-generator (dev) necesita un navegador para dibujar ERD.md: en la imagen no hace falta.
ENV DISABLE_ERD=true \
    PUPPETEER_SKIP_DOWNLOAD=true

RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

COPY . .
RUN npx prisma generate \
 && npm run build \
 && node -p "require('prisma/package.json').version" > .prisma-version \
 && npm prune --omit=dev

# ---------- runtime ----------
FROM node:22-bookworm-slim
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000

RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl \
 && rm -rf /var/lib/apt/lists/*

# La CLI de Prisma es dependencia de desarrollo; hace falta solo para `migrate deploy`
# al arrancar. Se instala la misma versión que fija el package-lock.
COPY --from=build /app/.prisma-version ./
RUN npm install -g "prisma@$(cat .prisma-version)" && npm cache clean --force

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

USER node
EXPOSE 3000
ENTRYPOINT ["docker-entrypoint.sh"]
