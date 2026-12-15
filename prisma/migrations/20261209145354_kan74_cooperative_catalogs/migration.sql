-- kan74_cooperative_catalogs: zonas y categorías de las cooperativas (cuentas B/C) para clasificar a
-- sus licenciados (KAN-74, fase 1 de KAN-60). Antes, las bases CouchDB zonas-cooperat / categ-cooperat.

-- CreateTable
CREATE TABLE "cooperative_zones" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "code" VARCHAR(6) NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cooperative_zones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cooperative_categories" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "code" VARCHAR(6) NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cooperative_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cooperative_zones_accountId_code_key" ON "cooperative_zones"("accountId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "cooperative_categories_accountId_code_key" ON "cooperative_categories"("accountId", "code");

-- AddForeignKey
ALTER TABLE "cooperative_zones" ADD CONSTRAINT "cooperative_zones_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cooperative_categories" ADD CONSTRAINT "cooperative_categories_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Código en mayúsculas, alfanumérico, de 1 a 6 caracteres (Prisma no expresa CHECK).
ALTER TABLE "cooperative_zones" ADD CONSTRAINT "cooperative_zones_code_check" CHECK ("code" ~ '^[A-Z0-9]{1,6}$');
ALTER TABLE "cooperative_categories" ADD CONSTRAINT "cooperative_categories_code_check" CHECK ("code" ~ '^[A-Z0-9]{1,6}$');
