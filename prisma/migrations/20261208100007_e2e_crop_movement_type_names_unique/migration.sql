-- e2e_crop_movement_type_names_unique: los catálogos globales de cultivos y de tipos de movimiento no
-- repiten nombre, sin distinguir mayúsculas (las apps y los importadores los buscan por nombre; la API
-- responde 409 DUPLICATE_ENTRY). Índices sobre lower(...): Prisma no los expresa, se escriben a mano.
CREATE UNIQUE INDEX "crops_descriptionES_key" ON "crops" (lower("descriptionES"));
CREATE UNIQUE INDEX "movement_types_name_key" ON "movement_types" (lower("name"));
