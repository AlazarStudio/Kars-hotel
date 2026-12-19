# Accommodation charges implementation plan

> **For agentic workers:** use superpowers:executing-plans for inline execution and focused independent review.

**Goal:** автоматически формировать посуточные начисления новых обычных броней, не меняя обмен Avia и старые счета.
**Architecture:** существующий NestJS/Prisma/Folio; маркер автоматического счёта и уникальная дата строки; синхронизация в транзакции брони.
**Tech Stack:** NestJS 10, Prisma 5, PostgreSQL 16, React 18, Jest.
**Spec:** docs/superpowers/specs/2026-10-28-accommodation-charges-design.md

## Global constraints

Нет изменения партнёрского API, нет автоматического пересчёта старых/партнёрских броней, нет коммитов/пушей. Сохранить ручные услуги и платежи. Все суммы распределять целыми копейками. Не менять соседний Avia.

## Review focus

- Округление итогов, нулевая цена и длинный период.
- Повторы/параллельные команды не дублируют строки.
- Отмена не удаляет платежи и не имитирует банковский возврат.
- Одновременный пересчёт и выезд проверяют новый баланс.
- Старые/партнёрские данные не включаются в режим задним числом.

## Tasks

- [x] Написать и запустить падающие тесты распределения и синхронизации начислений.
- [x] Добавить вручную миграцию Folio.automaticRoomCharges и FolioCharge.serviceDate с уникальностью (folio_id,service_date).
- [x] Реализовать модуль посуточного расчёта и transactional sync, аудит пересчёта.
- [x] Включить создание/изменение/отмену обычных новых броней; сохранить прежнее поведение старых и channelManaged.
- [x] Обновить отображение счёта: автоматические строки, возвраты, долг/переплата, обработка ошибок.
- [x] Прогнать относящиеся тесты/сборки; применить совместимую миграцию локально после резервной копии; проверить синтетический сценарий с оплатой и пересчётом.

## Validation

- Backend: 45 suites / 345 tests pass; Nest build passes.
- Frontend: 77 tests pass; Vite build passes.
- Local database backed up before migration; migration deployed locally.
- Real API checks passed: ISO timestamp creation, cent remainder, payment preservation, date/price recalculation, repeated reads, paid cancellation with overpayment, debt refusal, simultaneous price correction and checkout.
- Review fixes: normalize create dates as SQL date does; always refetch folio on mount and hide cached payment actions during fetch.
- Visible demo: room 401, 20–23 November 2026, charged 15000 RUB, deposit 5000 RUB, balance 10000 RUB.
- No changes to Avia exchange or automatic migration of legacy/partner folios.
