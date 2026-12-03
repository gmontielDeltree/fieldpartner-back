-- KAN-80: accounts.accountReference salió del schema en 746d42d sin migración (deuda [BAJA] del CLAUDE.md).
-- Una base armada desde las migraciones conservaba la columna; ninguna parte del código la usa.
-- IF EXISTS: algunas bases locales ya la habían borrado a mano.

-- AlterTable
ALTER TABLE "accounts" DROP COLUMN IF EXISTS "accountReference";
