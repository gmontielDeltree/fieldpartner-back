-- KAN-73 fase 1: sociedades (N por cuenta, CUIT único por cuenta),
-- contratos societarios con sus sociedades y unidades productivas con sus campos.
-- Las tablas no tenían escritores (Postgres arranca de cero, sin importador).

-- DropForeignKey
ALTER TABLE "company_contracts" DROP CONSTRAINT "company_contracts_companyId_fkey";

-- DropForeignKey
ALTER TABLE "company_contracts" DROP CONSTRAINT "company_contracts_contractId_fkey";

-- DropForeignKey
ALTER TABLE "contracts_corporate" DROP CONSTRAINT "contracts_corporate_accountId_fkey";

-- DropForeignKey
ALTER TABLE "contracts_corporate" DROP CONSTRAINT "contracts_corporate_campaignId_fkey";

-- DropForeignKey
ALTER TABLE "productive_unit_fields" DROP CONSTRAINT "productive_unit_fields_lotId_fkey";

-- DropIndex
DROP INDEX "companies_accountId_key";

-- AlterTable
ALTER TABLE "companies" ALTER COLUMN "address" DROP NOT NULL,
ALTER COLUMN "phone" DROP NOT NULL,
ALTER COLUMN "email" DROP NOT NULL;

-- AlterTable
ALTER TABLE "productive_unit_fields" DROP COLUMN "createdAt",
DROP COLUMN "fieldName",
DROP COLUMN "hectares",
DROP COLUMN "lotId",
ALTER COLUMN "fieldId" SET NOT NULL;

-- AlterTable
ALTER TABLE "productive_units" DROP COLUMN "units",
ADD COLUMN     "name" TEXT NOT NULL;

-- DropTable
DROP TABLE "company_contracts";

-- DropTable
DROP TABLE "contracts_corporate";

-- CreateTable
CREATE TABLE "corporate_contracts" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "campaignId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "corporate_contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporate_contract_companies" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "participationPercentage" DECIMAL(7,4) NOT NULL,
    "activity" TEXT,

    CONSTRAINT "corporate_contract_companies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "corporate_contracts_accountId_code_key" ON "corporate_contracts"("accountId", "code");

-- CreateIndex
CREATE INDEX "corporate_contract_companies_companyId_idx" ON "corporate_contract_companies"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "corporate_contract_companies_contractId_companyId_key" ON "corporate_contract_companies"("contractId", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "companies_accountId_tributaryCode_key" ON "companies"("accountId", "tributaryCode");

-- CreateIndex
CREATE INDEX "productive_unit_fields_fieldId_idx" ON "productive_unit_fields"("fieldId");

-- CreateIndex
CREATE UNIQUE INDEX "productive_unit_fields_productiveUnitId_fieldId_key" ON "productive_unit_fields"("productiveUnitId", "fieldId");

-- CreateIndex
CREATE INDEX "productive_units_accountId_idx" ON "productive_units"("accountId");

-- AddForeignKey
ALTER TABLE "corporate_contracts" ADD CONSTRAINT "corporate_contracts_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_contracts" ADD CONSTRAINT "corporate_contracts_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_contract_companies" ADD CONSTRAINT "corporate_contract_companies_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "corporate_contracts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporate_contract_companies" ADD CONSTRAINT "corporate_contract_companies_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

