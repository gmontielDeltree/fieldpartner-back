-- integracion_licence_seats_categorias_kan74: los lugares del licenciador local (licence_seats) pasan a
-- usar las categorías de cooperativa de KAN-74 (cooperative_categories, código VARCHAR(6) en mayúsculas).
-- Las categorías cargadas con la tabla del cierre (cooperative_categories_cierre, ver
-- 20261208100008_integracion_cooperative_categories_del_cierre) se copian con su id, así los lugares
-- que las usaban siguen apuntando a la misma fila. La API del cierre ya guardaba el código alfanumérico,
-- de hasta 6 y en mayúsculas: cumple el CHECK de KAN-74.

INSERT INTO "cooperative_categories" ("id", "accountId", "code", "description", "createdAt", "updatedAt")
SELECT "id", "accountId", "code", "description", "createdAt", "updatedAt"
FROM "cooperative_categories_cierre";

-- DropTable
DROP TABLE "cooperative_categories_cierre";

-- AddForeignKey
ALTER TABLE "licence_seats" ADD CONSTRAINT "licence_seats_cooperativeCategoryId_fkey" FOREIGN KEY ("cooperativeCategoryId") REFERENCES "cooperative_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
