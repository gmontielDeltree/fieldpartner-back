-- KAN-72 fase 3: órdenes de compra.
-- Número entero del numerador PURCHASE_ORDER, único por cuenta; fecha como DATE; las líneas
-- exigen insumo, cantidad y precio, y un insumo usado en una orden no se puede borrar.
-- Las tablas arrancan vacías (sin importador), por eso orderNumber pasa a NOT NULL sin default.
-- (Se quitó el DROP INDEX stocks_identity_key que propone migrate diff: ese índice es manual, KAN-71.)

-- DropForeignKey
ALTER TABLE "purchase_order_items" DROP CONSTRAINT "purchase_order_items_inputId_fkey";


-- AlterTable
ALTER TABLE "purchase_order_items" ALTER COLUMN "inputId" SET NOT NULL,
ALTER COLUMN "supplyAmount" SET NOT NULL,
ALTER COLUMN "unitPrice" SET NOT NULL;

-- AlterTable
ALTER TABLE "purchase_orders" DROP COLUMN "orderNumber",
ADD COLUMN     "orderNumber" INTEGER NOT NULL,
ALTER COLUMN "creationDate" SET DATA TYPE DATE;

-- CreateIndex
CREATE INDEX "purchase_order_items_purchaseOrderId_idx" ON "purchase_order_items"("purchaseOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_accountId_orderNumber_key" ON "purchase_orders"("accountId", "orderNumber");

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_inputId_fkey" FOREIGN KEY ("inputId") REFERENCES "inputs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

