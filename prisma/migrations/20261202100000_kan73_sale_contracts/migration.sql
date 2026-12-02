-- KAN-73 fase 2: contratos de venta de cereal en el back.
-- Número del numerador (único por cuenta), fecha del contrato y kg obligatorios, montos en
-- numeric, campaña/sociedad/cultivo obligatorios con FK RESTRICT. El entregado no se guarda
-- (sale de los certificados). Las tablas están vacías: Postgres arranca de cero.

-- DropForeignKey
ALTER TABLE "contract_sale_cereals" DROP CONSTRAINT "contract_sale_cereals_campaignId_fkey";

-- DropForeignKey
ALTER TABLE "contract_sale_cereals" DROP CONSTRAINT "contract_sale_cereals_companyId_fkey";

-- DropForeignKey
ALTER TABLE "contract_sale_cereals" DROP CONSTRAINT "contract_sale_cereals_cropId_fkey";

-- DropForeignKey
ALTER TABLE "contract_sale_cereals" DROP CONSTRAINT "contract_sale_cereals_destinationId_fkey";

-- AlterTable
ALTER TABLE "contract_delivery_dates" DROP COLUMN "dateCreated",
ALTER COLUMN "deliveryDate" SET NOT NULL,
ALTER COLUMN "deliveryDate" SET DATA TYPE DATE,
ALTER COLUMN "kg" SET NOT NULL,
ALTER COLUMN "kg" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "deliveredKg" SET DATA TYPE DECIMAL(18,4);

-- AlterTable
ALTER TABLE "contract_sale_cereals" DROP COLUMN "contractSaleNumber",
DROP COLUMN "dateCreated",
DROP COLUMN "kgDelivered",
DROP COLUMN "status",
ADD COLUMN     "contractDate" DATE NOT NULL,
ADD COLUMN     "contractNumber" INTEGER NOT NULL,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "zafra" TEXT NOT NULL DEFAULT '',
ALTER COLUMN "campaignId" SET NOT NULL,
ALTER COLUMN "companyId" SET NOT NULL,
ALTER COLUMN "cropId" SET NOT NULL,
ALTER COLUMN "brokerPercentage" SET DATA TYPE DECIMAL(7,4),
ALTER COLUMN "brokerAmountValue" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "commissionAgentPercentage" SET DATA TYPE DECIMAL(7,4),
ALTER COLUMN "commissionAgentAmountValue" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "isOpenContract" SET DEFAULT true,
ALTER COLUMN "kg" SET NOT NULL,
ALTER COLUMN "kg" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "kms" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "quintalQuote" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "valueQuote" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "usdQuote" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "valueUsdQuote" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "currency" SET NOT NULL,
ALTER COLUMN "amountValue" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "valueCollected" SET DATA TYPE DECIMAL(18,4);

-- CreateIndex
CREATE INDEX "contract_delivery_dates_contractId_idx" ON "contract_delivery_dates"("contractId");

-- CreateIndex
CREATE INDEX "contract_sale_cereals_accountId_campaignId_idx" ON "contract_sale_cereals"("accountId", "campaignId");

-- CreateIndex
CREATE INDEX "contract_sale_cereals_companyId_idx" ON "contract_sale_cereals"("companyId");

-- CreateIndex
CREATE INDEX "contract_sale_cereals_cropId_idx" ON "contract_sale_cereals"("cropId");

-- CreateIndex
CREATE UNIQUE INDEX "contract_sale_cereals_accountId_contractNumber_key" ON "contract_sale_cereals"("accountId", "contractNumber");

-- AddForeignKey
ALTER TABLE "contract_sale_cereals" ADD CONSTRAINT "contract_sale_cereals_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sale_cereals" ADD CONSTRAINT "contract_sale_cereals_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sale_cereals" ADD CONSTRAINT "contract_sale_cereals_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sale_cereals" ADD CONSTRAINT "contract_sale_cereals_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "origin_destinations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

