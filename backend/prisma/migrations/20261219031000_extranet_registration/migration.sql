-- Только новые карточки экстранета. Существующие гостиницы не переводим в другой режим.
ALTER TABLE "tenant" ADD COLUMN "extranet_key" TEXT, ADD COLUMN "extranet_content" JSONB;
CREATE UNIQUE INDEX "tenant_extranet_key_key" ON "tenant" ("extranet_key");
