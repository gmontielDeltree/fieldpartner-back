-- licenciador_licence_seats: lugares de una licencia Cat B/C (licences-use de CouchDB) con los datos del licenciado y su administrador, y categorías de licenciados por cuenta (categ-cooperat).

-- CreateEnum
CREATE TYPE "LicenceSeatStatus" AS ENUM ('ASSIGNED', 'RELEASED');


-- CreateTable
CREATE TABLE "licence_seats" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "licenceId" TEXT NOT NULL,
    "seatNumber" INTEGER NOT NULL,
    "status" "LicenceSeatStatus" NOT NULL DEFAULT 'ASSIGNED',
    "adminUserId" TEXT,
    "zoneId" TEXT,
    "cooperativeCategoryId" TEXT,
    "fantasyName" TEXT,
    "socialReason" TEXT,
    "tributaryCode" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "locality" TEXT,
    "province" TEXT,
    "zipCode" TEXT,
    "secondaryContact" TEXT,
    "website" TEXT,
    "observation" TEXT,
    "assignedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "licence_seats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cooperative_categories" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cooperative_categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "licence_seats_adminUserId_key" ON "licence_seats"("adminUserId");

-- CreateIndex
CREATE INDEX "licence_seats_accountId_idx" ON "licence_seats"("accountId");

-- CreateIndex
CREATE INDEX "licence_seats_zoneId_idx" ON "licence_seats"("zoneId");

-- CreateIndex
CREATE INDEX "licence_seats_cooperativeCategoryId_idx" ON "licence_seats"("cooperativeCategoryId");

-- CreateIndex
CREATE UNIQUE INDEX "licence_seats_licenceId_seatNumber_key" ON "licence_seats"("licenceId", "seatNumber");

-- CreateIndex
CREATE UNIQUE INDEX "cooperative_categories_accountId_code_key" ON "cooperative_categories"("accountId", "code");

-- AddForeignKey
ALTER TABLE "licence_seats" ADD CONSTRAINT "licence_seats_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licence_seats" ADD CONSTRAINT "licence_seats_licenceId_fkey" FOREIGN KEY ("licenceId") REFERENCES "licences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licence_seats" ADD CONSTRAINT "licence_seats_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licence_seats" ADD CONSTRAINT "licence_seats_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "zones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licence_seats" ADD CONSTRAINT "licence_seats_cooperativeCategoryId_fkey" FOREIGN KEY ("cooperativeCategoryId") REFERENCES "cooperative_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cooperative_categories" ADD CONSTRAINT "cooperative_categories_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
