-- Вместимость и цена по-прежнему зависят от занятых мест. Реестр хранит всех гостей.
ALTER TABLE reservation ADD COLUMN channel_guests JSONB;
