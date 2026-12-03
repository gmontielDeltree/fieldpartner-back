-- kan76_zip_codes_catalog: un código postal cubre varias localidades; la clave pasa a ser país + código + localidad + provincia, con índice para buscar por país + código.

-- DropIndex
DROP INDEX "zip_codes_code_countryCode_key";

-- CreateIndex
CREATE INDEX "zip_codes_countryCode_code_idx" ON "zip_codes"("countryCode", "code");

-- CreateIndex
CREATE UNIQUE INDEX "zip_codes_countryCode_code_locality_state_key" ON "zip_codes"("countryCode", "code", "locality", "state");
