-- integracion_cooperative_categories_del_cierre: el cierre local (20261208100003_licenciador_licence_seats)
-- y KAN-74 (20261209145354_kan74_cooperative_catalogs) crean los dos una tabla "cooperative_categories".
-- Queda la de KAN-74. Acá, antes de que corra, la tabla del cierre se corre de nombre (con su clave
-- primaria, su índice único y su FK, que si no chocarían por nombre) y se suelta la FK de los lugares.
-- La migración 20261211120000_integracion_licence_seats_categorias_kan74 pasa sus filas a la tabla de
-- KAN-74 y vuelve a enlazar los lugares.

-- DropForeignKey
ALTER TABLE "licence_seats" DROP CONSTRAINT "licence_seats_cooperativeCategoryId_fkey";

-- RenameTable
ALTER TABLE "cooperative_categories" RENAME TO "cooperative_categories_cierre";
ALTER TABLE "cooperative_categories_cierre" RENAME CONSTRAINT "cooperative_categories_pkey" TO "cooperative_categories_cierre_pkey";
ALTER TABLE "cooperative_categories_cierre" RENAME CONSTRAINT "cooperative_categories_accountId_fkey" TO "cooperative_categories_cierre_accountId_fkey";
ALTER INDEX "cooperative_categories_accountId_code_key" RENAME TO "cooperative_categories_cierre_accountId_code_key";
