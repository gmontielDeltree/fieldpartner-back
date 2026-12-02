-- KAN-73 fase 5: gastos de campania. Un gasto por cuenta + campania + zafra + lote, FK a campania,
-- campo, lote y cultivo, y las lineas en tablas normalizadas (decision del usuario, Jira 10041):
-- insumos, cosecha, servicios, maquinaria con sus conceptos y gastos adicionales. Antes era JSON.
-- La tabla estaba vacia (Postgres arranca de cero, sin importador).

-- DropForeignKey
ALTER TABLE "campaign_expenses" DROP CONSTRAINT "campaign_expenses_campaignId_fkey";

-- DropForeignKey
ALTER TABLE "campaign_expenses" DROP CONSTRAINT "campaign_expenses_cropId_fkey";

-- AlterTable
ALTER TABLE "campaign_expenses" DROP COLUMN "altCurrency",
DROP COLUMN "altCurrencyRate",
DROP COLUMN "campaignName",
DROP COLUMN "expenseDetails",
DROP COLUMN "fieldName",
DROP COLUMN "harvestLine",
DROP COLUMN "isClosed",
DROP COLUMN "lotName",
DROP COLUMN "machineryLabors",
DROP COLUMN "serviceLabors",
DROP COLUMN "supplyLabors",
ADD COLUMN     "alternativeCurrency" TEXT,
ADD COLUMN     "alternativeCurrencyRate" DECIMAL(18,4),
ALTER COLUMN "campaignId" SET NOT NULL,
ALTER COLUMN "fieldId" SET NOT NULL,
ALTER COLUMN "lotId" SET NOT NULL,
ALTER COLUMN "hectares" SET DATA TYPE DECIMAL(18,4),
ALTER COLUMN "zafra" SET NOT NULL,
ALTER COLUMN "zafra" SET DEFAULT '';

-- CreateTable
CREATE TABLE "campaign_expense_inputs" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "activityRef" TEXT,
    "sourceLineRef" TEXT,
    "laborRef" TEXT,
    "laborName" TEXT,
    "inputRef" TEXT,
    "inputName" TEXT,
    "quantityPerHa" DECIMAL(18,4),
    "hectares" DECIMAL(18,4),
    "unit" TEXT,
    "companyRef" TEXT,
    "companyName" TEXT,
    "contractRef" TEXT,
    "contractName" TEXT,
    "unitValue" DECIMAL(18,4),
    "totalValue" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "campaign_expense_inputs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_expense_harvests" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "activityRef" TEXT,
    "laborRef" TEXT,
    "cropRef" TEXT,
    "cropName" TEXT,
    "yieldUnit" TEXT,
    "yieldQuantity" DECIMAL(18,4),
    "companyRef" TEXT,
    "companyName" TEXT,
    "contractRef" TEXT,
    "contractName" TEXT,
    "unitValue" DECIMAL(18,4),
    "totalValue" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "campaign_expense_harvests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_expense_services" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "activityRef" TEXT,
    "sourceLineRef" TEXT,
    "date" DATE,
    "laborRef" TEXT,
    "laborName" TEXT,
    "service" TEXT,
    "contractor" TEXT,
    "units" DECIMAL(18,4),
    "unit" TEXT,
    "hectares" DECIMAL(18,4),
    "unitValue" DECIMAL(18,4),
    "totalValue" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "campaign_expense_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_expense_machineries" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "activityRef" TEXT,
    "sourceLineRef" TEXT,
    "date" DATE,
    "laborRef" TEXT,
    "laborName" TEXT,
    "vehicleRef" TEXT,
    "vehicleName" TEXT,
    "hours" DECIMAL(18,4),
    "totalValue" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "campaign_expense_machineries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_expense_machinery_concepts" (
    "id" TEXT NOT NULL,
    "machineryId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "conceptRef" TEXT,
    "conceptCode" TEXT,
    "conceptName" TEXT,
    "costCenter" TEXT,
    "quantity" DECIMAL(18,4),
    "unit" TEXT,
    "unitValue" DECIMAL(18,4),
    "totalValue" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "campaign_expense_machinery_concepts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaign_expense_additionals" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "laborRef" TEXT,
    "laborName" TEXT,
    "companyRef" TEXT,
    "companyName" TEXT,
    "contractRef" TEXT,
    "contractName" TEXT,
    "expenseTypeRef" TEXT,
    "expenseTypeName" TEXT,
    "description" TEXT,
    "amount" DECIMAL(18,4) NOT NULL,
    "reference" TEXT,

    CONSTRAINT "campaign_expense_additionals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "campaign_expense_inputs_expenseId_idx" ON "campaign_expense_inputs"("expenseId");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_expense_harvests_expenseId_key" ON "campaign_expense_harvests"("expenseId");

-- CreateIndex
CREATE INDEX "campaign_expense_services_expenseId_idx" ON "campaign_expense_services"("expenseId");

-- CreateIndex
CREATE INDEX "campaign_expense_machineries_expenseId_idx" ON "campaign_expense_machineries"("expenseId");

-- CreateIndex
CREATE INDEX "campaign_expense_machinery_concepts_machineryId_idx" ON "campaign_expense_machinery_concepts"("machineryId");

-- CreateIndex
CREATE INDEX "campaign_expense_additionals_expenseId_idx" ON "campaign_expense_additionals"("expenseId");

-- CreateIndex
CREATE INDEX "campaign_expenses_accountId_campaignId_idx" ON "campaign_expenses"("accountId", "campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "campaign_expenses_accountId_campaignId_zafra_lotId_key" ON "campaign_expenses"("accountId", "campaignId", "zafra", "lotId");

-- AddForeignKey
ALTER TABLE "campaign_expenses" ADD CONSTRAINT "campaign_expenses_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_expenses" ADD CONSTRAINT "campaign_expenses_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_expense_inputs" ADD CONSTRAINT "campaign_expense_inputs_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "campaign_expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_expense_harvests" ADD CONSTRAINT "campaign_expense_harvests_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "campaign_expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_expense_services" ADD CONSTRAINT "campaign_expense_services_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "campaign_expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_expense_machineries" ADD CONSTRAINT "campaign_expense_machineries_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "campaign_expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_expense_machinery_concepts" ADD CONSTRAINT "campaign_expense_machinery_concepts_machineryId_fkey" FOREIGN KEY ("machineryId") REFERENCES "campaign_expense_machineries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_expense_additionals" ADD CONSTRAINT "campaign_expense_additionals_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "campaign_expenses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

