-- KAN-72 fase 1: recursos de la cuenta (labores, orígenes/destinos, costos y gastos, tipos de
-- vehículo y vehículos). Costos y tipos de vehículo pasan a ser por cuenta. Las tablas están
-- vacías (Postgres arranca de cero), así que las columnas nuevas NOT NULL no necesitan default.
-- Ojo: migrate diff propone borrar stocks_identity_key (índice escrito a mano en KAN-71); no va.

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FuelType" ADD VALUE 'ALCOHOL';
ALTER TYPE "FuelType" ADD VALUE 'ELECTRIC';

-- DropForeignKey
ALTER TABLE "vehicles" DROP CONSTRAINT "vehicles_vehicleTypeId_fkey";

-- DropIndex
DROP INDEX "cost_expenses_costCode_key";

-- DropIndex
DROP INDEX "vehicle_types_name_key";

-- AlterTable
ALTER TABLE "cost_expenses" ADD COLUMN     "accountId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "origin_destinations" DROP COLUMN "isProcedure",
ADD COLUMN     "isOrigin" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "vehicle_maintenances" ADD COLUMN     "done" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "nextMaintenanceDate" DATE,
ADD COLUMN     "observation" TEXT,
ALTER COLUMN "date" SET DATA TYPE DATE;

-- AlterTable
ALTER TABLE "vehicle_specifications" DROP COLUMN "specification",
ADD COLUMN     "name" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "vehicle_types" ADD COLUMN     "accountId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "vehicles" DROP COLUMN "insurence",
DROP COLUMN "insurenceDueDate",
DROP COLUMN "insurenceStartDate",
DROP COLUMN "vehicleTypeId",
ADD COLUMN     "documentFile" JSONB,
ADD COLUMN     "insuranceDueDate" DATE,
ADD COLUMN     "insurancePolicyFile" JSONB,
ADD COLUMN     "insuranceStartDate" DATE,
ADD COLUMN     "insurer" TEXT,
ADD COLUMN     "lastMaintenance" DATE,
ADD COLUMN     "photoFile" JSONB,
ADD COLUMN     "vehicleType" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "cost_expenses_accountId_costCode_key" ON "cost_expenses"("accountId", "costCode");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_types_accountId_name_key" ON "vehicle_types"("accountId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_accountId_patent_key" ON "vehicles"("accountId", "patent");

-- AddForeignKey
ALTER TABLE "cost_expenses" ADD CONSTRAINT "cost_expenses_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_types" ADD CONSTRAINT "vehicle_types_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

