-- KAN-73 fase 4: certificados de deposito. COE unico por cuenta, columnas planas (antes JSON),
-- importes y kg en Decimal, cada renglon es una carta de porte de la cuenta (unica: una carta se
-- certifica una sola vez). La tabla estaba vacia (Postgres arranca de cero, sin importador).

-- DropForeignKey
ALTER TABLE "certificate_deposits" DROP CONSTRAINT "certificate_deposits_campaignId_fkey";

-- DropForeignKey
ALTER TABLE "certificate_deposits" DROP CONSTRAINT "certificate_deposits_cropId_fkey";

-- AlterTable
ALTER TABLE "certificate_deposit_transports" DROP COLUMN "billDate",
DROP COLUMN "billNumber",
DROP COLUMN "certificateNumber",
DROP COLUMN "humidityDrying",
ADD COLUMN     "documentDate" DATE,
ADD COLUMN     "dryingHumidity" DECIMAL(18,4),
ALTER COLUMN "netKg" SET NOT NULL,
ALTER COLUMN "netKg" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "mermaScreeningKg" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "screeningRate" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "screeningAmount" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "mermaDryingKg" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "dryingRate" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "dryingAmount" SET DATA TYPE DECIMAL(18,4);

-- AlterTable
ALTER TABLE "certificate_deposits" DROP COLUMN "creationDate",
DROP COLUMN "cropId",
DROP COLUMN "depositary",
DROP COLUMN "depositor",
DROP COLUMN "electronicCertification",
DROP COLUMN "services",
ADD COLUMN     "additionalData" TEXT,
ADD COLUMN     "campaignYear" INTEGER,
ADD COLUMN     "certificateType" TEXT,
ADD COLUMN     "coe" TEXT NOT NULL,
ADD COLUMN     "depositaryAddress" TEXT,
ADD COLUMN     "depositaryBusinessName" TEXT,
ADD COLUMN     "depositaryLocality" TEXT,
ADD COLUMN     "depositaryProvince" TEXT,
ADD COLUMN     "depositaryTaxCode" TEXT,
ADD COLUMN     "depositaryVatCondition" TEXT,
ADD COLUMN     "depositorAddress" TEXT,
ADD COLUMN     "depositorBusinessName" TEXT,
ADD COLUMN     "depositorGrossIncomeNumber" TEXT,
ADD COLUMN     "depositorLocality" TEXT,
ADD COLUMN     "depositorProvince" TEXT,
ADD COLUMN     "depositorTaxCode" TEXT,
ADD COLUMN     "depositorVatCondition" TEXT,
ADD COLUMN     "dryingAmount" DECIMAL(18,4),
ADD COLUMN     "dryingFromPercentage" DECIMAL(18,4),
ADD COLUMN     "dryingRate" DECIMAL(18,4),
ADD COLUMN     "dryingToPercentage" DECIMAL(18,4),
ADD COLUMN     "excessRate" DECIMAL(18,4),
ADD COLUMN     "factor" TEXT,
ADD COLUMN     "generalExpensesAmount" DECIMAL(18,4),
ADD COLUMN     "generalExpensesRate" DECIMAL(18,4),
ADD COLUMN     "grainAndType" TEXT,
ADD COLUMN     "haulageRate" DECIMAL(18,4),
ADD COLUMN     "issueDate" DATE,
ADD COLUMN     "nonTaxedAmount" DECIMAL(18,4),
ADD COLUMN     "otherAmount" DECIMAL(18,4),
ADD COLUMN     "otherPerceptions" DECIMAL(18,4),
ADD COLUMN     "otherRate" DECIMAL(18,4),
ADD COLUMN     "paymentMethod" TEXT,
ADD COLUMN     "plantNumber" TEXT,
ADD COLUMN     "proteinContent" TEXT,
ADD COLUMN     "ratesObservations" TEXT,
ADD COLUMN     "screeningAmount" DECIMAL(18,4),
ADD COLUMN     "screeningRate" DECIMAL(18,4),
ADD COLUMN     "storageRate" DECIMAL(18,4),
ADD COLUMN     "totalAmount" DECIMAL(18,4),
ADD COLUMN     "vatAmount" DECIMAL(18,4),
ADD COLUMN     "vatPerceptions" DECIMAL(18,4),
ADD COLUMN     "vatRate" TEXT,
ALTER COLUMN "grossWeight" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "netWeight" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "mermaVolatile" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "mermaDrying" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "mermaScreening" SET DATA TYPE DECIMAL(18,4);

-- CreateIndex
CREATE UNIQUE INDEX "certificate_deposit_transports_transportDocumentId_key" ON "certificate_deposit_transports"("transportDocumentId");

-- CreateIndex
CREATE INDEX "certificate_deposit_transports_certificateId_idx" ON "certificate_deposit_transports"("certificateId");

-- CreateIndex
CREATE INDEX "certificate_deposits_accountId_issueDate_idx" ON "certificate_deposits"("accountId", "issueDate");

-- CreateIndex
CREATE UNIQUE INDEX "certificate_deposits_accountId_coe_key" ON "certificate_deposits"("accountId", "coe");

-- AddForeignKey
ALTER TABLE "certificate_deposits" ADD CONSTRAINT "certificate_deposits_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

