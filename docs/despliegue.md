# Despliegue (QTSAGRO-BR)

El back se despliega como imagen Docker en la infraestructura de QTSAGRO-BR. Cada push a
`develop`, `test` o `main` del repo en Gitea dispara `.gitea/workflows/desplegar.yml`, que le
pide el despliegue al repo `qtsagrobr/despliegue` (ambientes develop / test / prod).

El proxy publica app, backoffice y licenciador en un mismo dominio por ambiente
(`https://developbr.qtsagro.net`, `https://testbr.qtsagro.net`, `https://fieldpartner.qtsagro.net`)
y el back en ese mismo dominio bajo `/api/`.

- **Prefijo `/api`:** no hace falta saber si el proxy lo recorta o lo deja pasar. El back saca un
  `/api` inicial antes de rutear (`src/common/http/api-prefix.ts`), así que cada ruta responde
  igual en `/api/<ruta>` y en `/<ruta>` (`/api/health` y `/health`) sin configurar nada. Ninguna
  ruta del back empieza con `/api`.
- **CORS:** con los fronts y el back en el mismo dominio el navegador no lo necesita; igual, el
  valor por defecto ya incluye los tres dominios (ver `CORS_ORIGINS`).

> **Pendiente con infraestructura:** su guía lista tres repos (app, licenciador, backoffice) y no
> menciona el back. Falta definir en qué repo de Gitea vive.

## Imagen

```bash
docker build -t fieldpartner-back .
docker run --rm -p 3000:3000 --env-file <archivo-con-las-variables> fieldpartner-back
```

- Multi-etapa sobre `node:22-bookworm-slim`: `npm ci`, `prisma generate`, `nest build`; la
  imagen final lleva solo las dependencias de producción, el cliente y el CLI de Prisma
  (para migrar), `dist/` y `prisma/`. Corre como usuario `node` (no root), con `tini`.
- Escucha en el **3000** (`PORT`). `GET /health` (o `/api/health`) es público: 200
  `{"status":"ok","database":"up"}` o 503 si la base no responde. La imagen trae un `HEALTHCHECK`
  que lo usa.
- Ningún `.env` entra en la imagen (`.dockerignore`): todo llega por variables de entorno.

## Variables

| Variable | Obligatoria | Uso |
|---|---|---|
| `POSTGRES_HOST` | sí, si no hay `DATABASE_URL` | host de Postgres |
| `POSTGRES_PORT` | no (5432) | puerto |
| `POSTGRES_USER` | sí, si no hay `DATABASE_URL` | usuario |
| `POSTGRES_PASSWORD` | sí, si no hay `DATABASE_URL` | contraseña (se codifica para la URL) |
| `POSTGRES_DB` | sí, si no hay `DATABASE_URL` | base |
| `POSTGRES_SCHEMA` | no (`public`) | schema |
| `POSTGRES_SSLMODE` | no | `require`, `verify-full`… si la base exige TLS |
| `DATABASE_URL` | no | si viene, se usa tal cual e ignora `POSTGRES_*` |
| `AWS_REGION`, `AWS_COGNITO_USER_POOL_ID`, `AWS_COGNITO_CLIENT_ID` | sí | user pool de Cognito |
| `AWS_ACCESSKEYID`, `AWS_SECRETACCESSKEY` | sí | credenciales IAM para la API de administración de Cognito |
| `AWS_COGNITO_CLIENT_ID_FIELDPARTNER_FRONT`, `_LICENCE_FRONT`, `_BACKOFFICE` | no | un app client por front (canal firmado, ver `CLAUDE.md` § 2.7) |
| `CORS_ORIGINS` | no | orígenes permitidos, separados por coma; si viene, **reemplaza** al valor por defecto. Por defecto (`src/common/http/cors-origins.ts`): `https://developbr.qtsagro.net`, `https://testbr.qtsagro.net`, `https://fieldpartner.qtsagro.net` y los `http://localhost` de desarrollo (5173, 5174, 5175 y 8081). Para dejar solo el dominio del ambiente, cargarla con ese único origen |
| `PORT` | no (3000) | puerto interno |
| `TRUST_PROXY` | no (1 en la imagen) | proxies delante; sin esto el límite de 100 pedidos/min por IP contaría a todos los usuarios como la IP del proxy |
| `API_PREFIX` | no | **no hace falta para `/api`** (ya responde con y sin él). Solo si el proxy publica el back bajo otra ruta sin recortarla: `API_PREFIX=back` deja las rutas en `/back/<ruta>` (y `/api/back/<ruta>`) |
| `RUN_MIGRATIONS` | no (`true`) | `false` para no migrar al arrancar |
| `MIGRATE_ATTEMPTS` | no (10) | reintentos de la migración (cada 5 s) |

Las variables de CouchDB (`COUCHDB_URL`, `COUCHDB_USER`, `COUCHDB_PASSWORD`) **no** las usa el
back en ejecución: solo los importadores (`npm run import:couch-*`), que se corren a mano.

## Migraciones

Al arrancar, `docker/entrypoint.sh` arma `DATABASE_URL` (si no viene), corre
`prisma migrate deploy` y recién después levanta la app. Si la migración falla, el contenedor
sale con error y la versión anterior sigue atendiendo.

- **Por qué en el arranque y no en un paso aparte:** la infraestructura solo pide un
  `Dockerfile` y variables; no hay un job previo al despliegue donde correrla. Así cada versión
  llega con su base al día sin depender de nadie.
- **Dos réplicas a la vez:** Prisma toma un *advisory lock* de Postgres durante la migración; la
  segunda réplica espera y, cuando entra, no tiene nada pendiente. Si la espera supera los ~10 s
  de Prisma, el entrypoint reintenta (`MIGRATE_ATTEMPTS`). Probado con dos contenedores contra
  una base vacía: uno aplicó las 31 migraciones y el otro respondió `No pending migrations`.
- Si más adelante prefieren un paso separado: `RUN_MIGRATIONS=false` en la app y un job con la
  misma imagen: `docker run --rm --env-file … --entrypoint sh fieldpartner-back -c "/usr/local/bin/entrypoint.sh true"`.
- La base necesita la extensión **PostGIS** y la migración `kan65_fields_lots_postgis` corre
  `CREATE EXTENSION`: el usuario de `POSTGRES_USER` tiene que poder crearla, o un superusuario
  la crea antes (`CREATE EXTENSION IF NOT EXISTS postgis;`).
- Datos de referencia: `prisma/seed.sql` no corre solo. Primera vez en una base nueva:
  `psql … -v ON_ERROR_STOP=1 -f prisma/seed.sql` (es idempotente). Menús y primer
  `GENERAL_ADMIN`: ver `CONTRIBUTING.md` § 1.

## Primera copia a Gitea

Lo hace una persona con acceso a los dos remotos, una sola vez (copia completa, con historia y
todas las ramas). **Solo documentado: no se corrió.**

```bash
git clone --mirror https://github.com/gmontielDeltree/fieldpartner-back.git
cd fieldpartner-back.git
git push --mirror http://10.200.76.2:3000/qtsagrobr/<repo-del-back>.git   # nombre a confirmar

# ramas de despliegue: develop / test / main (main ya existe)
git clone http://10.200.76.2:3000/qtsagrobr/<repo-del-back>.git && cd <repo-del-back>
git push origin main:develop main:test
```

Antes de copiar: que el repo de Gitea exista vacío, que tenga el secreto `DEPLOY_TOKEN` y que
`.gitea/workflows/desplegar.yml` esté en las tres ramas (viene con esta rama una vez mergeada).
Hace falta la VPN para llegar a `10.200.76.2`.
