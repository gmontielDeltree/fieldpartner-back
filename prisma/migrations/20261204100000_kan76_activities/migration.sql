-- KAN-76 fase 1: ciclos de cultivo (con la valorizacion del plan) y labores en tablas normalizadas.
-- Una sola fila por labor desde el plan hasta la ejecucion (PLANNED -> SCHEDULED -> EXECUTED), con
-- su detalle de siembra y sus lineas de insumos, servicios y vehiculos. Sin importador.

-- CreateEnum
CREATE TYPE "ActivityType" AS ENUM ('PREPARATION', 'SOWING', 'APPLICATION', 'HARVEST', 'OTHER');

-- CreateEnum
CREATE TYPE "ActivityStatus" AS ENUM ('PLANNED', 'SCHEDULED', 'EXECUTED');

-- CreateEnum
CREATE TYPE "CurrencyOperation" AS ENUM ('MULTIPLY', 'DIVIDE');

-- CreateTable
CREATE TABLE "crop_cycles" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "zafra" TEXT NOT NULL DEFAULT '',
    "lotId" TEXT NOT NULL,
    "cropId" TEXT,
    "startDate" DATE,
    "endDate" DATE,
    "historicalYield" DECIMAL(18,4),
    "alternativeCurrency" TEXT,
    "alternativeRate" DECIMAL(18,4),
    "alternativeOperation" "CurrencyOperation",
    "futurePrice" DECIMAL(18,4),
    "isValued" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "crop_cycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crop_cycle_supply_prices" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "inputId" TEXT NOT NULL,
    "unitPrice" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "crop_cycle_supply_prices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "crop_cycle_service_prices" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "laborServiceId" TEXT NOT NULL,
    "unitPrice" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "crop_cycle_service_prices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activities" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "type" "ActivityType" NOT NULL,
    "status" "ActivityStatus" NOT NULL DEFAULT 'PLANNED',
    "date" DATE NOT NULL,
    "hectares" DECIMAL(18,4),
    "contractorId" TEXT,
    "engineerId" TEXT,
    "comment" TEXT,
    "estimatedYield" DECIMAL(18,4),
    "estimatedYieldTotal" DECIMAL(18,4),
    "estimatedHarvestPrice" DECIMAL(18,4),
    "fertilization" BOOLEAN,
    "phytosanitary" BOOLEAN,
    "temperatureMin" DECIMAL(18,4),
    "temperatureMax" DECIMAL(18,4),
    "humidityMin" DECIMAL(18,4),
    "humidityMax" DECIMAL(18,4),
    "windMin" DECIMAL(18,4),
    "windMax" DECIMAL(18,4),
    "totalCost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_sowing_details" (
    "activityId" TEXT NOT NULL,
    "seedWeight1000" DECIMAL(18,4),
    "targetDensity" DECIMAL(18,4),
    "totalSeeds" DECIMAL(18,4),
    "rowSpacing" DECIMAL(18,4),
    "sowingType" TEXT,
    "depth" DECIMAL(18,4),
    "inoculantBrand" TEXT,
    "inoculantFormulation" TEXT,

    CONSTRAINT "activity_sowing_details_pkey" PRIMARY KEY ("activityId")
);

-- CreateTable
CREATE TABLE "activity_supplies" (
    "id" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "inputId" TEXT NOT NULL,
    "dosePerHa" DECIMAL(18,4) NOT NULL,
    "totalQuantity" DECIMAL(18,4) NOT NULL,
    "hectares" DECIMAL(18,4),
    "unitPrice" DECIMAL(18,4),
    "totalCost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "depositId" TEXT,
    "location" TEXT,
    "lotNumber" TEXT,

    CONSTRAINT "activity_supplies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_services" (
    "id" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "laborServiceId" TEXT,
    "description" TEXT,
    "contractorId" TEXT,
    "units" DECIMAL(18,4) NOT NULL,
    "unitPrice" DECIMAL(18,4) NOT NULL,
    "totalCost" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "comment" TEXT,

    CONSTRAINT "activity_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activity_vehicles" (
    "id" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "hours" DECIMAL(18,4),

    CONSTRAINT "activity_vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "crop_cycles_accountId_campaignId_idx" ON "crop_cycles"("accountId", "campaignId");

-- CreateIndex
CREATE INDEX "crop_cycles_lotId_idx" ON "crop_cycles"("lotId");

-- CreateIndex
CREATE UNIQUE INDEX "crop_cycle_supply_prices_cycleId_inputId_key" ON "crop_cycle_supply_prices"("cycleId", "inputId");

-- CreateIndex
CREATE UNIQUE INDEX "crop_cycle_service_prices_cycleId_laborServiceId_key" ON "crop_cycle_service_prices"("cycleId", "laborServiceId");

-- CreateIndex
CREATE INDEX "activities_accountId_status_idx" ON "activities"("accountId", "status");

-- CreateIndex
CREATE INDEX "activities_cycleId_idx" ON "activities"("cycleId");

-- CreateIndex
CREATE INDEX "activity_supplies_activityId_idx" ON "activity_supplies"("activityId");

-- CreateIndex
CREATE INDEX "activity_services_activityId_idx" ON "activity_services"("activityId");

-- CreateIndex
CREATE INDEX "activity_vehicles_activityId_idx" ON "activity_vehicles"("activityId");

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycles" ADD CONSTRAINT "crop_cycles_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "crops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycle_supply_prices" ADD CONSTRAINT "crop_cycle_supply_prices_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "crop_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycle_supply_prices" ADD CONSTRAINT "crop_cycle_supply_prices_inputId_fkey" FOREIGN KEY ("inputId") REFERENCES "inputs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycle_service_prices" ADD CONSTRAINT "crop_cycle_service_prices_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "crop_cycles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "crop_cycle_service_prices" ADD CONSTRAINT "crop_cycle_service_prices_laborServiceId_fkey" FOREIGN KEY ("laborServiceId") REFERENCES "labor_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "crop_cycles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_engineerId_fkey" FOREIGN KEY ("engineerId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_sowing_details" ADD CONSTRAINT "activity_sowing_details_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_supplies" ADD CONSTRAINT "activity_supplies_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_supplies" ADD CONSTRAINT "activity_supplies_inputId_fkey" FOREIGN KEY ("inputId") REFERENCES "inputs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_supplies" ADD CONSTRAINT "activity_supplies_depositId_fkey" FOREIGN KEY ("depositId") REFERENCES "deposits"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_services" ADD CONSTRAINT "activity_services_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_services" ADD CONSTRAINT "activity_services_laborServiceId_fkey" FOREIGN KEY ("laborServiceId") REFERENCES "labor_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_services" ADD CONSTRAINT "activity_services_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_vehicles" ADD CONSTRAINT "activity_vehicles_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "activities"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_vehicles" ADD CONSTRAINT "activity_vehicles_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

