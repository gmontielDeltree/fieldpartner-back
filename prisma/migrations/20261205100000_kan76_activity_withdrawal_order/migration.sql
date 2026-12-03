-- KAN-76 fase 2: agenda del lote. Una labor programada (SCHEDULED) reserva sus insumos con una
-- sola orden de retiro (una línea por insumo); si la orden se borra desde Órdenes de retiro, la
-- labor queda sin reserva (SET NULL).

-- AlterTable
ALTER TABLE "activities" ADD COLUMN     "withdrawalOrderId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "activities_withdrawalOrderId_key" ON "activities"("withdrawalOrderId");

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_withdrawalOrderId_fkey" FOREIGN KEY ("withdrawalOrderId") REFERENCES "withdrawal_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
