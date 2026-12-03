-- KAN-76 fase 5: número de la orden de trabajo impresa de una labor (antes `orden_trabajo` en el doc
-- `actividad:` de CouchDB). Se asigna una vez con POST /activities/:id/work-order.

-- AlterTable
ALTER TABLE "activities" ADD COLUMN     "workOrderIssuedAt" TIMESTAMP(3),
ADD COLUMN     "workOrderNumber" INTEGER;
