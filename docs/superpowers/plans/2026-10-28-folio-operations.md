# Folio operations implementation plan

> Execute inline with superpowers:executing-plans; one independent final review.

**Goal:** complete the first proposed Bnovo-inspired step: payment/refund/service operations and readable journal in the reservation folio.
**Architecture:** preserve existing endpoints and tenant RLS. Add optional payment requestId for safe retries, reservation row locks for financial mutations, refund ceiling based on received funds, transactional audit, exact-cent totals. Extract FolioTab from BookingForm into its own component with payment and charge forms, permissions and inline errors.
**Tech Stack:** NestJS, Prisma5/PostgreSQL, React18, existing Query hooks, Jest and node:test.
**Spec:** accepted chat proposal: payment methods, refunds, manual services, operation journal; no Avia exchange changes.

## Constraints
- No commits/pushes; preserve existing working-tree changes.
- No Avia connector or contract modifications; financial API remains backward-compatible, optional requestId only.
- Recording payments/refunds does not execute bank transactions.
- No migration/backfill of old balances; no changes to booking lifecycle or legacy checkout rule.
- No unrelated reporting/dashboard/CRM changes in this slice.

## Tasks
- [x] RED: tests for refund ceiling/retry/conflicting retry, exact charge rounding, automatic room-charge protection, money input validation.
- [x] GREEN: payment requestId migration and DTO precision; serialize financial mutations with reservation lock; audit with mutation; implement refund/retry rules.
- [x] Extract FolioTab; payment/prepayment/refund form with method, amount, note; manual service form and removal; show dated operation journal and permissions.
- [x] Tests/build/lint, independent review, local migration after backup, API smoke including duplicate retry/refund rejection, browser verification.

## Ledger
- User approved proceeding after the feature order was proposed. Start with the complete financial folio slice. Financial period reports remain the next separate deliverable.
- Refund ceiling is net received funds (payments + prepayments - prior refunds), independent of charge balance; refund may leave debt and is recorded explicitly.
- RequestId optional for old callers, mandatory in new UI. On ambiguous errors, unchanged form reuses same key; changing values allocates another key. Same key/different payload returns409.

## Verification and review
- Backend: 47 suites / 354 tests pass; Nest build passes.
- Frontend: 80 tests pass; Vite build passes. New FolioTab/helper/hook pass targeted ESLint.
- Repository-wide ESLint still fails on existing errors across other files; no broad cleanup performed.
- Database backed up to /tmp/kars-before-folio-operations-20261028.dump (0600); additive migration deployed locally.
- API smoke passed: cents rounding, same payment/refund key gives same ID, changed key payload409, excessive refund409, fractional kopeck400, audit includes actor, charge removal remains in history, concurrent refunds serialize.
- Browser smoke passed: manual service2x650.50, bank-transfer payment1301, excessive refund validation, allowed refund301, updated balances and dated actor history.
- Demo: room401, December1–4 2026, guest «Демо: оплата и услуги». Final charged16301, received6301, refunded4301, net2000, balance14301 RUB. No actual money movement.
- Independent review fixed ambiguous refund retry by reusing validated original payload after refetch. Remaining limitation: manual charges have no automatic retry key; UI asks to review refreshed charges before retry.
- Removed misleading reservation Save/cancel actions while viewing folio; those operations save immediately with their own buttons.
- Corrected pre-existing undefined isFetching in MealsTab discovered during lint; no meal API or Avia exchange changes.
