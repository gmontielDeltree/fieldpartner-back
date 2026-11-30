-- KAN-72 fase 2: terceros de la cuenta (social_entities).
-- Logo y nombre del contacto secundario; CUIT y documento únicos por cuenta;
-- los documentos que apuntan a un tercero impiden borrarlo (RESTRICT en vez de SET NULL).
-- (Se quitó el DROP INDEX stocks_identity_key que propone migrate diff: ese índice es manual, KAN-71.)

-- DropForeignKey
ALTER TABLE "contract_sale_cereals" DROP CONSTRAINT "contract_sale_cereals_brokerId_fkey";

-- DropForeignKey
ALTER TABLE "contract_sale_cereals" DROP CONSTRAINT "contract_sale_cereals_buyerId_fkey";

-- DropForeignKey
ALTER TABLE "contract_sale_cereals" DROP CONSTRAINT "contract_sale_cereals_commissionAgentId_fkey";

-- DropForeignKey
ALTER TABLE "contract_sale_cereals" DROP CONSTRAINT "contract_sale_cereals_delivererId_fkey";

-- DropForeignKey
ALTER TABLE "contract_sale_cereals" DROP CONSTRAINT "contract_sale_cereals_producerId_fkey";

-- DropForeignKey
ALTER TABLE "exit_fields" DROP CONSTRAINT "exit_fields_harvesterId_fkey";

-- DropForeignKey
ALTER TABLE "exit_fields" DROP CONSTRAINT "exit_fields_transportId_fkey";

-- DropForeignKey
ALTER TABLE "exit_fields" DROP CONSTRAINT "exit_fields_truckerId_fkey";

-- DropForeignKey
ALTER TABLE "purchase_orders" DROP CONSTRAINT "purchase_orders_businessId_fkey";

-- DropForeignKey
ALTER TABLE "withdrawal_orders" DROP CONSTRAINT "withdrawal_orders_contractorId_fkey";


-- AlterTable
ALTER TABLE "social_entities" ADD COLUMN     "logoFile" JSONB,
ADD COLUMN     "secondaryContactName" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "social_entities_accountId_taxCode_key" ON "social_entities"("accountId", "taxCode");

-- CreateIndex
CREATE UNIQUE INDEX "social_entities_accountId_document_key" ON "social_entities"("accountId", "document");

-- AddForeignKey
ALTER TABLE "exit_fields" ADD CONSTRAINT "exit_fields_transportId_fkey" FOREIGN KEY ("transportId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exit_fields" ADD CONSTRAINT "exit_fields_truckerId_fkey" FOREIGN KEY ("truckerId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exit_fields" ADD CONSTRAINT "exit_fields_harvesterId_fkey" FOREIGN KEY ("harvesterId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal_orders" ADD CONSTRAINT "withdrawal_orders_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sale_cereals" ADD CONSTRAINT "contract_sale_cereals_producerId_fkey" FOREIGN KEY ("producerId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sale_cereals" ADD CONSTRAINT "contract_sale_cereals_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sale_cereals" ADD CONSTRAINT "contract_sale_cereals_delivererId_fkey" FOREIGN KEY ("delivererId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sale_cereals" ADD CONSTRAINT "contract_sale_cereals_brokerId_fkey" FOREIGN KEY ("brokerId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_sale_cereals" ADD CONSTRAINT "contract_sale_cereals_commissionAgentId_fkey" FOREIGN KEY ("commissionAgentId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

