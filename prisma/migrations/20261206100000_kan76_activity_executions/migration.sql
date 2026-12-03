-- KAN-76 fase 3: ejecución de las labores (1:1 con la labor) y sus líneas reales.
-- La escribe POST /activities/:id/execute en la misma transacción que los egresos de stock,
-- la orden de retiro completada, el ingreso de la cosecha y el estado EXECUTED.

-- CreateTable
CREATE TABLE "activity_executions" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "startTime" TIMESTAMP(3),
    "endTime" TIMESTAMP(3),
    "hectares" DECIMAL(18,4),
    "contractorId" TEXT,
    "engineerId" TEXT,
    "comment" TEXT,
    "temperatureMin" DECIMAL(18,4),
    "temperatureMax" DECIMAL(18,4),
    "humidityMin" DECIMAL(18,4),
    "humidityMax" DECIMAL(18,4),
    "windMin" DECIMAL(18,4),
    "windMax" DECIMAL(18,4),
    "harvestYield" DECIMAL(18,4),
    "harvestMoisture" DECIMAL(18,4),
    "harvestKg" DECIMAL(18,4),
    "harvestDepositId" TEXT,
    "totalCost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "quick" BOOLEAN NOT NULL DEFAULT false,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activity_executions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "execution_supplies" (
    "id" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "inputId" TEXT NOT NULL,
    "dosePerHa" DECIMAL(18,4) NOT NULL,
    "totalQuantity" DECIMAL(18,4) NOT NULL,
    "unitPrice" DECIMAL(18,4),
    "totalCost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "depositId" TEXT NOT NULL,
    "location" TEXT,
    "lotNumber" TEXT,
    "stockAmount" DECIMAL(18,4) NOT NULL DEFAULT 0,

    CONSTRAINT "execution_supplies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "execution_services" (
    "id" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "laborServiceId" TEXT,
    "description" TEXT,
    "contractorId" TEXT,
    "units" DECIMAL(18,4) NOT NULL,
    "unitPrice" DECIMAL(18,4) NOT NULL,
    "totalCost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "comment" TEXT,

    CONSTRAINT "execution_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "execution_vehicles" (
    "id" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "hours" DECIMAL(18,4),

    CONSTRAINT "execution_vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "activity_executions_activityId_key" ON "activity_executions"("activityId");

-- CreateIndex
CREATE INDEX "activity_executions_accountId_idx" ON "activity_executions"("accountId");

-- CreateIndex
CREATE INDEX "execution_supplies_executionId_idx" ON "execution_supplies"("executionId");

-- CreateIndex
CREATE INDEX "execution_services_executionId_idx" ON "execution_services"("executionId");

-- CreateIndex
CREATE INDEX "execution_vehicles_executionId_idx" ON "execution_vehicles"("executionId");

-- AddForeignKey
ALTER TABLE "activity_executions" ADD CONSTRAINT "activity_executions_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_executions" ADD CONSTRAINT "activity_executions_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_executions" ADD CONSTRAINT "activity_executions_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_executions" ADD CONSTRAINT "activity_executions_engineerId_fkey" FOREIGN KEY ("engineerId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_executions" ADD CONSTRAINT "activity_executions_harvestDepositId_fkey" FOREIGN KEY ("harvestDepositId") REFERENCES "deposits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_executions" ADD CONSTRAINT "activity_executions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_supplies" ADD CONSTRAINT "execution_supplies_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "activity_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_supplies" ADD CONSTRAINT "execution_supplies_inputId_fkey" FOREIGN KEY ("inputId") REFERENCES "inputs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_supplies" ADD CONSTRAINT "execution_supplies_depositId_fkey" FOREIGN KEY ("depositId") REFERENCES "deposits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_services" ADD CONSTRAINT "execution_services_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "activity_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_services" ADD CONSTRAINT "execution_services_laborServiceId_fkey" FOREIGN KEY ("laborServiceId") REFERENCES "labor_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_services" ADD CONSTRAINT "execution_services_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_vehicles" ADD CONSTRAINT "execution_vehicles_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "activity_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_vehicles" ADD CONSTRAINT "execution_vehicles_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

