-- kan85_drop_licence_seats: saca /licence-seats (segunda implementación de los lugares del licenciador, sin uso
-- en ningún front); los lugares quedan solo en licence_assignments (KAN-60).
-- Los administradores de un lugar ASSIGNED eran usuarios USER de la cuenta de la cooperativa y el login los
-- dejaba afuera del licenciador por tener fila acá. Sin la tabla entrarían: se dejan INACTIVE antes de borrarla.

UPDATE "users" SET "state" = 'INACTIVE', "activeSessionId" = NULL, "updatedAt" = CURRENT_TIMESTAMP
WHERE "id" IN (
  SELECT "adminUserId" FROM "licence_seats" WHERE "adminUserId" IS NOT NULL AND "status" = 'ASSIGNED'
);

-- DropForeignKey
ALTER TABLE "licence_seats" DROP CONSTRAINT "licence_seats_accountId_fkey";

-- DropForeignKey
ALTER TABLE "licence_seats" DROP CONSTRAINT "licence_seats_adminUserId_fkey";

-- DropForeignKey
ALTER TABLE "licence_seats" DROP CONSTRAINT "licence_seats_cooperativeCategoryId_fkey";

-- DropForeignKey
ALTER TABLE "licence_seats" DROP CONSTRAINT "licence_seats_licenceId_fkey";

-- DropForeignKey
ALTER TABLE "licence_seats" DROP CONSTRAINT "licence_seats_zoneId_fkey";


-- DropTable
DROP TABLE "licence_seats";

-- DropEnum
DROP TYPE "LicenceSeatStatus";
