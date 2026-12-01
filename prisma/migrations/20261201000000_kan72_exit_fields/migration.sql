-- KAN-72 fase 5: salida de campo sobre el back. Arranca de cero (la tabla está vacía).
-- El destino pasa a ser texto (el front lo escribe libre); los pesos, Decimal; la fecha, DATE.
-- Campaña, cultivo y depósito son obligatorios (son la fila de stock que descuenta la salida).

-- DropForeignKey
ALTER TABLE "exit_fields" DROP CONSTRAINT "exit_fields_campaignId_fkey";

-- DropForeignKey
ALTER TABLE "exit_fields" DROP CONSTRAINT "exit_fields_cropId_fkey";

-- DropForeignKey
ALTER TABLE "exit_fields" DROP CONSTRAINT "exit_fields_depositId_fkey";

-- DropForeignKey
ALTER TABLE "exit_fields" DROP CONSTRAINT "exit_fields_destinationId_fkey";

-- DropForeignKey
ALTER TABLE "exit_fields" DROP CONSTRAINT "exit_fields_truckTrailerId_fkey";

-- DropForeignKey
ALTER TABLE "exit_fields" DROP CONSTRAINT "exit_fields_vehicleId_fkey";

-- AlterTable
ALTER TABLE "exit_fields" DROP COLUMN "destinationId",
DROP COLUMN "location",
ADD COLUMN     "destination" TEXT,
ADD COLUMN     "userId" TEXT,
ALTER COLUMN "campaignId" SET NOT NULL,
ALTER COLUMN "cropId" SET NOT NULL,
ALTER COLUMN "depositId" SET NOT NULL,
ALTER COLUMN "zafra" SET NOT NULL,
ALTER COLUMN "zafra" SET DEFAULT '',
ALTER COLUMN "grossWeight" SET NOT NULL,
ALTER COLUMN "grossWeight" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "tareWeight" SET NOT NULL,
ALTER COLUMN "tareWeight" SET DEFAULT 0,
ALTER COLUMN "tareWeight" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "netWeight" SET NOT NULL,
ALTER COLUMN "netWeight" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "humidityPercentage" SET NOT NULL,
ALTER COLUMN "humidityPercentage" SET DEFAULT 0,
ALTER COLUMN "humidityPercentage" SET DATA TYPE DECIMAL(7,4),
ALTER COLUMN "mermaPercentage" SET NOT NULL,
ALTER COLUMN "mermaPercentage" SET DEFAULT 0,
ALTER COLUMN "mermaPercentage" SET DATA TYPE DECIMAL(7,4),
ALTER COLUMN "volatilePercentage" SET NOT NULL,
ALTER COLUMN "volatilePercentage" SET DEFAULT 0,
ALTER COLUMN "volatilePercentage" SET DATA TYPE DECIMAL(7,4),
ALTER COLUMN "otherPercentage" SET NOT NULL,
ALTER COLUMN "otherPercentage" SET DEFAULT 0,
ALTER COLUMN "otherPercentage" SET DATA TYPE DECIMAL(7,4),
ALTER COLUMN "totalMerma" SET NOT NULL,
ALTER COLUMN "totalMerma" SET DEFAULT 0,
ALTER COLUMN "totalMerma" SET DATA TYPE DECIMAL(7,4),
ALTER COLUMN "kgNet" SET NOT NULL,
ALTER COLUMN "kgNet" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "creationDate" SET NOT NULL,
ALTER COLUMN "creationDate" SET DATA TYPE DATE;

-- CreateIndex
CREATE INDEX "exit_fields_accountId_creationDate_idx" ON "exit_fields"("accountId", "creationDate");

-- AddForeignKey
ALTER TABLE "exit_fields" ADD CONSTRAINT "exit_fields_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exit_fields" ADD CONSTRAINT "exit_fields_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exit_fields" ADD CONSTRAINT "exit_fields_depositId_fkey" FOREIGN KEY ("depositId") REFERENCES "deposits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exit_fields" ADD CONSTRAINT "exit_fields_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exit_fields" ADD CONSTRAINT "exit_fields_truckTrailerId_fkey" FOREIGN KEY ("truckTrailerId") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exit_fields" ADD CONSTRAINT "exit_fields_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

