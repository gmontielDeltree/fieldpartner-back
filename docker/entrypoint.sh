#!/bin/sh
# Arranque del contenedor del back (docs/despliegue.md):
#  1. arma DATABASE_URL desde POSTGRES_* si no viene dada;
#  2. corre `prisma migrate deploy` (salvo RUN_MIGRATIONS=false);
#  3. levanta la app.
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  : "${POSTGRES_HOST:?Falta DATABASE_URL o POSTGRES_HOST}"
  : "${POSTGRES_USER:?Falta POSTGRES_USER}"
  : "${POSTGRES_PASSWORD:?Falta POSTGRES_PASSWORD}"
  : "${POSTGRES_DB:?Falta POSTGRES_DB}"
  # Usuario y contraseña codificados para la URL (una contraseña con @ / : # rompería el armado a mano).
  DATABASE_URL=$(node -e '
    const e = process.env, enc = encodeURIComponent;
    const params = new URLSearchParams({ schema: e.POSTGRES_SCHEMA || "public" });
    if (e.POSTGRES_SSLMODE) params.set("sslmode", e.POSTGRES_SSLMODE);
    process.stdout.write(`postgresql://${enc(e.POSTGRES_USER)}:${enc(e.POSTGRES_PASSWORD)}@${e.POSTGRES_HOST}:${e.POSTGRES_PORT || 5432}/${enc(e.POSTGRES_DB)}?${params}`);
  ')
  export DATABASE_URL
fi

if [ "${RUN_MIGRATIONS:-true}" != "false" ]; then
  # Prisma toma un advisory lock de Postgres: si dos réplicas arrancan juntas, una migra y la
  # otra espera; si la espera pasa de ~10 s, Prisma corta y acá se reintenta. Los reintentos
  # cubren también una base que todavía no acepta conexiones.
  attempts=${MIGRATE_ATTEMPTS:-10}
  n=1
  until node node_modules/prisma/build/index.js migrate deploy; do
    if [ "$n" -ge "$attempts" ]; then
      echo "prisma migrate deploy falló $n veces; no se levanta la app" >&2
      exit 1
    fi
    echo "prisma migrate deploy falló (intento $n/$attempts); reintento en 5 s" >&2
    n=$((n + 1))
    sleep 5
  done
fi

exec "$@"
