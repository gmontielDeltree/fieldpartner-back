-- KAN-76 fase 4: recorridas (notas con puntos de inspección PostGIS, detalles y archivos) y análisis de
-- suelo (variables y archivos) de un lote. Antes, documentos `actividad:` con tipo nota / analisis_suelo en
-- la base CouchDB `fields`. Postgres arranca de cero (sin importador).

-- CreateEnum
CREATE TYPE "FieldNoteFileKind" AS ENUM ('PHOTO', 'AUDIO');

-- CreateTable
CREATE TABLE "field_notes" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "campaignId" TEXT,
    "date" DATE NOT NULL,
    "name" TEXT NOT NULL,
    "nextVisit" DATE,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "field_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_note_points" (
    "id" TEXT NOT NULL,
    "noteId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT,
    "location" geometry(Point,4326) NOT NULL,
    "notes" TEXT,

    CONSTRAINT "field_note_points_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_note_point_details" (
    "id" TEXT NOT NULL,
    "pointId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "value" TEXT,

    CONSTRAINT "field_note_point_details_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "field_note_point_files" (
    "id" TEXT NOT NULL,
    "pointId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "FieldNoteFileKind" NOT NULL,
    "fileName" TEXT NOT NULL,
    "originalName" TEXT,

    CONSTRAINT "field_note_point_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "soil_analyses" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "campaignId" TEXT,
    "date" DATE NOT NULL,
    "laboratoryId" TEXT,
    "labReference" TEXT,
    "technicalManager" TEXT,
    "registrationNumber" TEXT,
    "characterization1" TEXT,
    "characterization2" TEXT,
    "depth" DECIMAL(18,4),
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "soil_analyses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "soil_analysis_values" (
    "id" TEXT NOT NULL,
    "analysisId" TEXT NOT NULL,
    "variable" TEXT NOT NULL,
    "value" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "soil_analysis_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "soil_analysis_files" (
    "id" TEXT NOT NULL,
    "analysisId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "originalName" TEXT,

    CONSTRAINT "soil_analysis_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "field_notes_accountId_lotId_idx" ON "field_notes"("accountId", "lotId");

-- CreateIndex
CREATE INDEX "field_notes_campaignId_idx" ON "field_notes"("campaignId");

-- CreateIndex
CREATE INDEX "field_note_points_noteId_idx" ON "field_note_points"("noteId");

-- CreateIndex
CREATE INDEX "field_note_points_location_idx" ON "field_note_points" USING GIST ("location");

-- CreateIndex
CREATE INDEX "field_note_point_details_pointId_idx" ON "field_note_point_details"("pointId");

-- CreateIndex
CREATE INDEX "field_note_point_files_pointId_idx" ON "field_note_point_files"("pointId");

-- CreateIndex
CREATE INDEX "soil_analyses_accountId_lotId_idx" ON "soil_analyses"("accountId", "lotId");

-- CreateIndex
CREATE INDEX "soil_analyses_campaignId_idx" ON "soil_analyses"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "soil_analysis_values_analysisId_variable_key" ON "soil_analysis_values"("analysisId", "variable");

-- CreateIndex
CREATE INDEX "soil_analysis_files_analysisId_idx" ON "soil_analysis_files"("analysisId");

-- AddForeignKey
ALTER TABLE "field_notes" ADD CONSTRAINT "field_notes_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_notes" ADD CONSTRAINT "field_notes_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_notes" ADD CONSTRAINT "field_notes_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_notes" ADD CONSTRAINT "field_notes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_note_points" ADD CONSTRAINT "field_note_points_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "field_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_note_point_details" ADD CONSTRAINT "field_note_point_details_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "field_note_points"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "field_note_point_files" ADD CONSTRAINT "field_note_point_files_pointId_fkey" FOREIGN KEY ("pointId") REFERENCES "field_note_points"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "soil_analyses" ADD CONSTRAINT "soil_analyses_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "soil_analyses" ADD CONSTRAINT "soil_analyses_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "lots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "soil_analyses" ADD CONSTRAINT "soil_analyses_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "soil_analyses" ADD CONSTRAINT "soil_analyses_laboratoryId_fkey" FOREIGN KEY ("laboratoryId") REFERENCES "social_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "soil_analyses" ADD CONSTRAINT "soil_analyses_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "soil_analysis_values" ADD CONSTRAINT "soil_analysis_values_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "soil_analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "soil_analysis_files" ADD CONSTRAINT "soil_analysis_files_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "soil_analyses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

