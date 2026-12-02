-- KAN-73 fase 3: cartas de porte. Numero unico por cuenta, FK a sociedad, salida de campo,
-- contrato de venta y vehiculos (RESTRICT), kg en Decimal, fechas DATE y estado como enum.
-- La tabla estaba vacia (Postgres arranca de cero, sin importador).

-- CreateEnum
CREATE TYPE "TransportDocumentStatus" AS ENUM ('GENERATED', 'ISSUED', 'DELIVERED');

-- DropForeignKey
ALTER TABLE "transport_documents" DROP CONSTRAINT "transport_documents_campaignId_fkey";

-- DropForeignKey
ALTER TABLE "transport_documents" DROP CONSTRAINT "transport_documents_contractId_fkey";

-- DropForeignKey
ALTER TABLE "transport_documents" DROP CONSTRAINT "transport_documents_exitFieldId_fkey";

-- DropForeignKey
ALTER TABLE "transport_documents" DROP CONSTRAINT "transport_documents_vehicleChasisId_fkey";

-- DropForeignKey
ALTER TABLE "transport_documents" DROP CONSTRAINT "transport_documents_vehicleTrailer1Id_fkey";

-- DropForeignKey
ALTER TABLE "transport_documents" DROP CONSTRAINT "transport_documents_vehicleTrailer2Id_fkey";

-- AlterTable
ALTER TABLE "transport_documents" DROP COLUMN "billNumber",
DROP COLUMN "campaignId",
DROP COLUMN "contractSaleNumber",
DROP COLUMN "taraKg",
DROP COLUMN "vehicleChasisId",
ADD COLUMN     "buyerTaxCode" TEXT,
ADD COLUMN     "companyId" TEXT NOT NULL,
ADD COLUMN     "deliveryRepresentativeTaxCode" TEXT,
ADD COLUMN     "destinationAddress" TEXT,
ADD COLUMN     "destinationLocality" TEXT,
ADD COLUMN     "destinationProvince" TEXT,
ADD COLUMN     "destinationTaxCode" TEXT,
ADD COLUMN     "destinationZipCode" TEXT,
ADD COLUMN     "documentNumber" TEXT NOT NULL,
ADD COLUMN     "driverBusinessName" TEXT,
ADD COLUMN     "entityCategoryCode" TEXT,
ADD COLUMN     "exitFieldZipCode" TEXT,
ADD COLUMN     "freightIntermediaryTaxCode" TEXT,
ADD COLUMN     "freightPayerTaxCode" TEXT,
ADD COLUMN     "generatorZipCode" TEXT,
ADD COLUMN     "isField" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "matTaxCode" TEXT,
ADD COLUMN     "observations" TEXT,
ADD COLUMN     "onccaOperatorNumber" TEXT,
ADD COLUMN     "onccaPlantNumber" TEXT,
ADD COLUMN     "packaging" TEXT,
ADD COLUMN     "primarySaleBrokerTaxCode" TEXT,
ADD COLUMN     "primarySenderTaxCode" TEXT,
ADD COLUMN     "quality" TEXT,
ADD COLUMN     "quotaAssignerTaxCode" TEXT,
ADD COLUMN     "quotaDate" DATE,
ADD COLUMN     "quotaNumber" TEXT,
ADD COLUMN     "rateTT" DECIMAL(18,4),
ADD COLUMN     "receiverRepresentativeTaxCode" TEXT,
ADD COLUMN     "recipientField" TEXT,
ADD COLUMN     "recipientLot" TEXT,
ADD COLUMN     "recipientTaxCode" TEXT,
ADD COLUMN     "secondarySaleBrokerTaxCode" TEXT,
ADD COLUMN     "secondarySender2TaxCode" TEXT,
ADD COLUMN     "secondarySenderTaxCode" TEXT,
ADD COLUMN     "tareKg" DECIMAL(18,4) NOT NULL DEFAULT 0,
ADD COLUMN     "vehicleChassisId" TEXT,
ALTER COLUMN "contractId" SET NOT NULL,
ALTER COLUMN "exitFieldId" SET NOT NULL,
ALTER COLUMN "issueDate" SET NOT NULL,
ALTER COLUMN "issueDate" SET DATA TYPE DATE,
ALTER COLUMN "expirationDate" SET DATA TYPE DATE,
ALTER COLUMN "tariff" SET DATA TYPE TEXT,
ALTER COLUMN "estimatedKg" SET NOT NULL,
ALTER COLUMN "estimatedKg" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "grossKg" SET NOT NULL,
ALTER COLUMN "grossKg" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "netKg" SET NOT NULL,
ALTER COLUMN "netKg" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "kmToTravel" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "referenceRate" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "departureDate" SET DATA TYPE DATE,
DROP COLUMN "status",
ADD COLUMN     "status" "TransportDocumentStatus" NOT NULL DEFAULT 'GENERATED';

-- CreateIndex
CREATE INDEX "transport_documents_contractId_idx" ON "transport_documents"("contractId");

-- CreateIndex
CREATE INDEX "transport_documents_exitFieldId_idx" ON "transport_documents"("exitFieldId");

-- CreateIndex
CREATE INDEX "transport_documents_companyId_idx" ON "transport_documents"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "transport_documents_accountId_documentNumber_key" ON "transport_documents"("accountId", "documentNumber");

-- AddForeignKey
ALTER TABLE "transport_documents" ADD CONSTRAINT "transport_documents_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_documents" ADD CONSTRAINT "transport_documents_exitFieldId_fkey" FOREIGN KEY ("exitFieldId") REFERENCES "exit_fields"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_documents" ADD CONSTRAINT "transport_documents_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "contract_sale_cereals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_documents" ADD CONSTRAINT "transport_documents_vehicleChassisId_fkey" FOREIGN KEY ("vehicleChassisId") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_documents" ADD CONSTRAINT "transport_documents_vehicleTrailer1Id_fkey" FOREIGN KEY ("vehicleTrailer1Id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_documents" ADD CONSTRAINT "transport_documents_vehicleTrailer2Id_fkey" FOREIGN KEY ("vehicleTrailer2Id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

