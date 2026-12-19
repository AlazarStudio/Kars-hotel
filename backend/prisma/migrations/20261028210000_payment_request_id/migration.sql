-- Optional retry key for manual financial operations. NULL preserves legacy callers.
ALTER TABLE payment ADD COLUMN request_id uuid;
CREATE UNIQUE INDEX payment_folio_id_request_id_key ON payment(folio_id, request_id);
