-- e2e_zone_name_unique: una zona no repite nombre en la misma cuenta, sin distinguir mayúsculas
-- (la API responde 409 DUPLICATE_ENTRY). Índice sobre lower(name): Prisma no lo expresa, se
-- escribe a mano (ver CLAUDE.md § Prisma).
CREATE UNIQUE INDEX "zones_accountId_name_key" ON "zones" ("accountId", lower("name"));
