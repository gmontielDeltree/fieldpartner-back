-- KAN-76 fase 2: una labor sabe si es parte del plan anual (nació PLANNED o se copió de un plan).
-- Las pantallas del plan y el lado planificado de Real vs Planificado leen solo esas; las que se
-- cargan directo en la agenda del lote no. Las labores que ya existen salieron todas de la
-- planificación (fase 1), así que quedan en el plan.

-- AlterTable
ALTER TABLE "activities" ADD COLUMN     "inPlan" BOOLEAN NOT NULL DEFAULT false;

UPDATE "activities" SET "inPlan" = true;
