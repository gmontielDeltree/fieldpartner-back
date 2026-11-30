-- KAN-72 fase 4: órdenes de retiro sobre el back. Las tablas viejas (CouchDB-shaped) estaban
-- vacías: Postgres arranca de cero, sin importador. orderNumber pasa a entero único por cuenta.
-- migrate diff propone borrar stocks_identity_key (índice a mano de KAN-71): se sacó a mano.

-- DropForeignKey
ALTER TABLE "deposit_supply_orders" DROP CONSTRAINT "deposit_supply_orders_accountId_fkey";

-- DropForeignKey
ALTER TABLE "deposit_supply_orders" DROP CONSTRAINT "deposit_supply_orders_depositId_fkey";

-- DropForeignKey
ALTER TABLE "deposit_supply_orders" DROP CONSTRAINT "deposit_supply_orders_inputId_fkey";

-- DropForeignKey
ALTER TABLE "deposit_supply_orders" DROP CONSTRAINT "deposit_supply_orders_withdrawalOrderId_fkey";

-- DropForeignKey
ALTER TABLE "deposit_supply_withdrawals" DROP CONSTRAINT "deposit_supply_withdrawals_depositSupplyOrderId_fkey";

-- DropForeignKey
ALTER TABLE "withdrawal_orders" DROP CONSTRAINT "withdrawal_orders_campaignId_fkey";

-- AlterTable
ALTER TABLE "withdrawal_orders" ADD COLUMN     "creationDate" DATE,
ADD COLUMN     "fieldName" TEXT,
DROP COLUMN "orderNumber",
ADD COLUMN     "orderNumber" INTEGER NOT NULL;

-- DropTable
DROP TABLE "deposit_supply_orders";

-- DropTable
DROP TABLE "deposit_supply_withdrawals";

-- CreateTable
CREATE TABLE "withdrawal_order_items" (
    "id" TEXT NOT NULL,
    "withdrawalOrderId" TEXT NOT NULL,
    "inputId" TEXT NOT NULL,
    "depositId" TEXT NOT NULL,
    "location" TEXT NOT NULL DEFAULT '',
    "nroLot" TEXT NOT NULL DEFAULT '',
    "originalAmount" DECIMAL(18,4) NOT NULL,
    "withdrawnAmount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "withdrawal_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "withdrawal_order_withdrawals" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "withdrawalDate" TIMESTAMP(3) NOT NULL,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "withdrawal_order_withdrawals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "withdrawal_order_items_withdrawalOrderId_idx" ON "withdrawal_order_items"("withdrawalOrderId");

-- CreateIndex
CREATE INDEX "withdrawal_order_withdrawals_itemId_idx" ON "withdrawal_order_withdrawals"("itemId");

-- CreateIndex
CREATE INDEX "withdrawal_orders_accountId_campaignId_idx" ON "withdrawal_orders"("accountId", "campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "withdrawal_orders_accountId_orderNumber_key" ON "withdrawal_orders"("accountId", "orderNumber");

-- AddForeignKey
ALTER TABLE "withdrawal_orders" ADD CONSTRAINT "withdrawal_orders_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal_orders" ADD CONSTRAINT "withdrawal_orders_withdrawId_fkey" FOREIGN KEY ("withdrawId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal_order_items" ADD CONSTRAINT "withdrawal_order_items_withdrawalOrderId_fkey" FOREIGN KEY ("withdrawalOrderId") REFERENCES "withdrawal_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal_order_items" ADD CONSTRAINT "withdrawal_order_items_inputId_fkey" FOREIGN KEY ("inputId") REFERENCES "inputs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal_order_items" ADD CONSTRAINT "withdrawal_order_items_depositId_fkey" FOREIGN KEY ("depositId") REFERENCES "deposits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal_order_withdrawals" ADD CONSTRAINT "withdrawal_order_withdrawals_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "withdrawal_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "withdrawal_order_withdrawals" ADD CONSTRAINT "withdrawal_order_withdrawals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

