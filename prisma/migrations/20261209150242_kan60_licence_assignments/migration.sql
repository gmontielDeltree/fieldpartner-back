-- kan60_licence_assignments: lugares de la licencia de una cooperativa (B/C) asignados a productores
-- (KAN-60, spec M103 "LicenciaUso"). Antes, licences-use de CouchDB (/licence-usage de fieldpartner-auth).

-- CreateEnum
CREATE TYPE "LicenceAssignmentStatus" AS ENUM ('ASSIGNED', 'RELEASED');


-- CreateTable
CREATE TABLE "licence_assignments" (
    "id" TEXT NOT NULL,
    "licensorAccountId" TEXT NOT NULL,
    "seatNumber" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "licenseeAccountId" TEXT NOT NULL,
    "zoneId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "hectaresAllowed" INTEGER NOT NULL,
    "contact" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fantasyName" TEXT,
    "socialReason" TEXT,
    "tributaryCode" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "locality" TEXT,
    "province" TEXT,
    "zipCode" TEXT,
    "observation" TEXT,
    "status" "LicenceAssignmentStatus" NOT NULL DEFAULT 'ASSIGNED',
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "licence_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "licence_assignments_licenseeAccountId_key" ON "licence_assignments"("licenseeAccountId");

-- CreateIndex
CREATE INDEX "licence_assignments_licensorAccountId_status_idx" ON "licence_assignments"("licensorAccountId", "status");

-- CreateIndex
CREATE INDEX "licence_assignments_zoneId_idx" ON "licence_assignments"("zoneId");

-- CreateIndex
CREATE INDEX "licence_assignments_categoryId_idx" ON "licence_assignments"("categoryId");

-- AddForeignKey
ALTER TABLE "licence_assignments" ADD CONSTRAINT "licence_assignments_licensorAccountId_fkey" FOREIGN KEY ("licensorAccountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licence_assignments" ADD CONSTRAINT "licence_assignments_licenseeAccountId_fkey" FOREIGN KEY ("licenseeAccountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licence_assignments" ADD CONSTRAINT "licence_assignments_zoneId_fkey" FOREIGN KEY ("zoneId") REFERENCES "cooperative_zones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "licence_assignments" ADD CONSTRAINT "licence_assignments_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "cooperative_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Un solo lugar ASSIGNED por cooperativa + número; los RELEASED quedan como historia
-- (Prisma no expresa índices parciales).
CREATE UNIQUE INDEX "licence_assignments_seat_assigned_key"
  ON "licence_assignments" ("licensorAccountId", "seatNumber")
  WHERE "status" = 'ASSIGNED';

-- Lugar desde 1 y hectáreas permitidas mayores a 0 (V2 de la spec).
ALTER TABLE "licence_assignments" ADD CONSTRAINT "licence_assignments_seat_check" CHECK ("seatNumber" >= 1);
ALTER TABLE "licence_assignments" ADD CONSTRAINT "licence_assignments_hectares_check" CHECK ("hectaresAllowed" > 0);
-- Una cooperativa no se licencia a sí misma.
ALTER TABLE "licence_assignments" ADD CONSTRAINT "licence_assignments_accounts_check" CHECK ("licensorAccountId" <> "licenseeAccountId");
