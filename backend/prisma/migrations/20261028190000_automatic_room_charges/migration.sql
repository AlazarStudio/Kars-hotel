-- Автоначисления включаются явно при создании новой обычной брони.
-- Старые счета не пересчитываем: они могут содержать ручное проживание.
ALTER TABLE "folio" ADD COLUMN "automatic_room_charges" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "folio_charge" ADD COLUMN "service_date" DATE;
-- PostgreSQL допускает несколько NULL: ручные строки не ограничиваются.
CREATE UNIQUE INDEX "folio_charge_folio_id_service_date_key"
  ON "folio_charge"("folio_id", "service_date");
