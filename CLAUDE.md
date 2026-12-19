# Kars Hotel (PMS) — заметки для Claude

Отдельная **PMS-система для отелей** (Property Management System). Часть единого
продукта Kars Avia, но самостоятельный репозиторий.

Основная рабочая папка — `C:/dev/Kars-hotel`; действующие правила — `AGENTS.md`.
Соседний репозиторий — **Kars Avia** (`C:/dev/kars-avia-v3`): платформа
диспетчеров/авиакомпаний/трансфера. Этот проект общается с ним **только по
HTTP/REST**, через партнёрский connectivity-API. Никаких общих БД и общего кода.
Полная карта обоих проектов — в `C:/dev/kars-avia-v3/PROJECTS.md`.

## Стек

- **Не monorepo** — раздельные `backend/` и `frontend/`.
- Бэкенд: NestJS + Prisma, PostgreSQL. Порт `:3001`, Swagger включён.
  - Схема Prisma: `backend/prisma/schema.prisma`.
- Фронтенд: Vite + React 18 + React Router + TanStack Query (`frontend/`).

## Запуск

- Инфраструктура (`docker-compose.dev.yml`, порты сдвинуты от Авиа, чтобы оба
  проекта поднимались одновременно):
  - PostgreSQL `kars-hotel-postgres` — `:5442`
  - Redis `kars-hotel-redis` — `:6380`
  - MinIO `kars-hotel-minio` — `:9000` (API) / `:9001` (консоль)
  - Mailhog `kars-hotel-mailhog` — SMTP `:1025` / UI `:8025`
- Backend: `cd backend && npm run start:dev`
- Frontend: `cd frontend && npm run dev`

## Проверка (build / lint)

- Backend: `cd backend && npm run build` (nest build). После правки `schema.prisma`
  сперва `npx prisma generate`, иначе Prisma-клиент будет рассинхронизирован.
- Frontend: `cd frontend && npm run lint` (eslint, `--max-warnings 0`),
  `npm run build` (vite build).

**Гоча (регистр пути в pnpm-симлинках):** junction'ы в `node_modules` хранят
абсолютный путь с тем регистром, каким его видел `pnpm install`. Установка из
`d:\github\kars-hotel` вместо `D:\GitHub\Kars-hotel` даёт симлинки на другой
регистр — и Node, у которого кэш модулей регистрозависим, грузит один и тот же
пакет ДВАЖДЫ. Последствие тихое: `instanceof` между копиями даёт `false`
(так 404 от роутера уезжали партнёру как 500). Проверка:

```
node -e "const{createRequire}=require('module');const a=require.resolve('@nestjs/common');const b=createRequire(require.resolve('@nestjs/core')).resolve('@nestjs/common');console.log(a===b?'ок':'ДУБЛЬ:\n'+a+'\n'+b)"
```

Лечится переустановкой из правильно набранного пути (`Remove-Item -Recurse
node_modules; pnpm install --frozen-lockfile`, затем `npx prisma generate` —
build-скрипты pnpm игнорирует). Поэтому же в коде **не полагаться на
`instanceof`** для классов из зависимостей: и `HttpException`, и ошибки Prisma
проверяются структурно (`common/filters/http-exception.filter.ts`,
`common/prisma/prisma-error.ts`).

## Конвенции

- **Миграции пишутся руками** в
  `backend/prisma/migrations/<timestamp>_<name>/migration.sql`, с комментарием-
  объяснением (и бэкфиллом исторических данных, где нужно).
- **Не коммить и не пушь без явной просьбы.** Стиль коммита
  `type(scope): summary`, `Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>`.
- **Коммить по фиче, а не накапливать.** Каждую завершённую фичу — отдельным
  коммитом, как только она проходит typecheck. Не давать рабочему дереву
  разрастаться на тысячи строк из нескольких фич сразу: такие «снежные комы»
  перемешиваются в общих файлах и их уже нельзя чисто разбить на осмысленные
  коммиты (только один смешанный снапшот).
- Не коммить артефакты сборки (`dist/`, `*.tsbuildinfo`) — они в `.gitignore`.
- Цены PMS отдаёт в **рублях**; в контракте с Авиа они в копейках (конвертация —
  на стороне Авиа).

## Связь с партнёром (Kars Avia)

- Партнёрский ключ выпускается **здесь**: хэшируется SHA-256, со скоупами и
  отзывом. В Авиа он живёт только в env и никогда не коммитится.
- Connectivity-API: `/api/connect/v1/...`, авторизация заголовком `X-Api-Key`.
- Брони, созданные партнёром, помечаются `channel_managed = true`: отель их видит,
  но **не может отменить из PMS** (бэкенд отдаёт 403; фронт скрывает кнопку
  отмены). Отозвать бронь может только сам партнёр через connectivity-API —
  единый источник правды для жизненного цикла брони.

## Совместимость с Kars Avia v3

- Перед изменением бронирований, гостей, времени проживания, тарифов, питания,
  финансов, SSO, событий или отчётов читать [карту интеграции](docs/INTEGRATION_KARS_AVIA.md).
- Карта описывает состояние на 28.10.2026. Сверять с текущим кодом PMS и
  репозиторием `AlazarStudio/kars-avia-v3` по правилам `AGENTS.md`.
- Контракт Avia — `libs/hotel-contract`, адаптер — `kars-hotel-pms.client.ts`.
  При изменении HTTP-контракта сверять реальный адаптер, mock и проверки обеих сторон.
- Факты проживания в свежей Avia передаются в обе стороны; сокращение брони
  при раннем выезде — отдельное действие с последствиями для цены и отчётов.
- Проверять SHA обоих проектов: локальная Avia может отставать от GitHub.
  Статический разбор и unit-тесты не заменяют сквозную проверку перед выпуском.
