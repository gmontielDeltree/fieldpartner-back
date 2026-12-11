#!/bin/sh
# Arranque del contenedor (KAN-82): arma DATABASE_URL, aplica migraciones y levanta Nest.
set -e

# El servidor entrega POSTGRES_*; Prisma lee DATABASE_URL. Si DATABASE_URL ya viene
# definida, se respeta. Usuario y clave se codifican para que caracteres como @ : / no
# rompan la URL.
if [ -z "${DATABASE_URL:-}" ]; then
  if [ -z "${POSTGRES_HOST:-}" ] || [ -z "${POSTGRES_USER:-}" ] || [ -z "${POSTGRES_DB:-}" ]; then
    echo "[entrypoint] Falta DATABASE_URL o POSTGRES_HOST / POSTGRES_USER / POSTGRES_DB" >&2
    exit 1
  fi
  DATABASE_URL=$(node -e '
    const e = process.env, enc = encodeURIComponent;
    const auth = enc(e.POSTGRES_USER) + (e.POSTGRES_PASSWORD ? ":" + enc(e.POSTGRES_PASSWORD) : "");
    const qs = e.POSTGRES_SCHEMA ? "?schema=" + enc(e.POSTGRES_SCHEMA) : "";
    process.stdout.write(`postgresql://${auth}@${e.POSTGRES_HOST}:${e.POSTGRES_PORT || 5432}/${enc(e.POSTGRES_DB)}${qs}`);
  ')
  export DATABASE_URL
fi

if [ "${SKIP_MIGRATIONS:-false}" != "true" ]; then
  echo "[entrypoint] prisma migrate deploy"
  prisma migrate deploy --schema prisma/schema.prisma
fi

echo "[entrypoint] node dist/main (PORT=${PORT:-3000})"
exec node dist/main
