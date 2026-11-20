# Резерв PMS на tw-hotel — дизайн (20.11.2026)

Решения владельца от 20.11.2026: **холодный резерв со сторожем, как у Авии**;
фото (MinIO) — **rsync тома раз в минуту**; DNS `hotel.karsavia-reserve.ru` переключает
**сторож через API Timeweb**; Авия ходит к PMS через **`hotel.karsavia-reserve.ru`**.

Образец — резерв Авии (`kars-avia-v3/docs/deployment/standby-timeweb.md`,
`scripts/standby/`). Эксплуатация — [standby/README.md](../../../standby/README.md).

## Почему не два рабочих экземпляра сразу

У каждого экземпляра PMS свой Redis: в нём кэш свободных номеров и цен
(`availability.service.ts`, сброс — `InventoryService.dropPriceCache`) и кэш шахматки.
Бронь на одном экземпляре не сбросит кэш другого, и он продаст уже проданный номер.
Шахматка (socket.io, `timeline.gateway.ts`) без Redis-адаптера, таймер сроков ПДн
(`retention.service.ts`) рассчитан на один экземпляр. Чтобы обе площадки работали
одновременно, сначала нужен общий кэш (или его отключение) и адаптер socket.io.
Это отдельная задача.

## Что было 20.11.2026

- PMS работает только на vk-hotel (213.219.213.66): проект compose `kars-hotel`,
  сервисы postgres (HAProxy к лидеру Patroni), redis, minio, api, web, backup, caddy.
- База — Patroni `kars-hotel`: pms-vk лидер, pms-tw синхронная реплика, pms-local.
- tw-hotel (129.101.107.53, wgk 10.77.0.5): только patroni и etcd. Образов, настроек,
  фото и сертификатов нет.
- `hotel.karsavia.ru` (Beget) и `hotel.karsavia-reserve.ru` (Timeweb, A 213.219.213.66,
  TTL 600) смотрят на vk-hotel. Caddy на vk-hotel обслуживает оба имени.
- Авия: `HOTEL_PMS_URL`, `HOTEL_PMS_WEB_URL`, `PMS_MEDIA_ORIGIN/HOST` — `hotel.karsavia.ru`.

## Устройство

| Где | Что |
|---|---|
| vk-hotel `/usr/local/bin/kars-hotel-pull` | Привратник для ключа tw-hotel (`command=`, только с 10.77.0.5): дамп, настройки, сведения об образах и сами образы, сертификаты, rsync тома MinIO на чтение, рубильник `fence-app`, приём фото обратно — только при `/etc/kars-hotel/allow-files-in` |
| tw-hotel `/usr/local/bin/kars-hotel-standby-pull` | Забор: `files` 1 мин, `dump` 15 мин, `config` 1 ч, `images` 1 ч (качает только изменившиеся образы), `caddy` 1 сут. В рабочем режиме не забирает |
| tw-hotel `/usr/local/bin/kars-hotel-standby` | Сторож (служба `kars-hotel-standby-watchdog`) и ручное управление |
| tw-hotel `/etc/kars-hotel-standby/` | `docker-compose.standby.yml`, `timeweb-token` (600) |
| tw-hotel `/var/lib/kars-hotel-standby/` | `minio/`, `db/`, `config/`, `caddy-data/`, `images.yml`, флаги `ACTIVE`, `HOLD`, `LAST_ACTIVE`, рабочая копия `run/` |

**Образы.** Привратник отдаёт «сервис образ:тег sha256» для всех семи контейнеров
приложения. Забор качает (`docker save | gzip`) только те, чьего ID на tw-hotel нет;
имена и теги — как на vk-hotel. По ним пишется `images.yml` (сервис → образ),
прочие теги тех же репозиториев снимаются (правило «на сервере только нужное»).
Первый забор ~2 ГБ, потом — только api/web после выпуска.

**База на резерве.** Тот же `docker-compose.cluster.yml`: HAProxy в сети compose
ведёт к лидеру Patroni. pg_hba узлов уже пускает `172.16.0.0/12`. На tw-hotel подсеть
compose закреплена `172.18.0.0/16` (как на vk-hotel), в ufw — доступ из неё к
`10.77.0.5:5442,8018` (свой узел приходит не через wgk).

**Адрес на резерве.** `docker-compose.standby.yml` задаёт api
`PUBLIC_URL` и `S3_PUBLIC_URL` = `https://hotel.karsavia-reserve.ru`: адреса фото
собираются при выдаче (`StorageService.publicUrl`), в базе только ключи.
Caddyfile — с vk-hotel, сертификаты обоих имён — из копии `caddy_data`.

## Когда сторож переключает

Каждые 10 с: `https://hotel.karsavia-reserve.ru/api/auth/me` на vk-hotel через wgk
(10.77.0.4) и через публичный адрес. Живой api — 401, мёртвый — 502 от Caddy.
(`/api/domains` не годится: на переезде лидера базы отдаёт 503 — ложная тревога.)
Переключает, если vk-hotel молчит **3 минуты** И лидер Patroni — `pms-tw`
(`10.77.0.5:8018/primary` → 200). Выпуск и перезагрузка vk-hotel переключения не вызывают.

Переключение: флаг `ACTIVE` и стоп таймеров забора → `fence-app` на vk-hotel
(api, web, backup с `restart=no`; Patroni, etcd, minio, redis, caddy не трогает) →
`compose up` на tw-hotel → A-запись `hotel.karsavia-reserve.ru` → 129.101.107.53, TTL 60.
В рабочем режиме: раз в 30 с гасит ожившее приложение vk-hotel, раз в 5 мин — проверка
контейнеров и DNS. Возврат на vk-hotel — руками (README). `HOLD` — сторож ничего не трогает.

## Авия

`HOTEL_PMS_URL`, `PMS_MEDIA_ORIGIN` → `https://hotel.karsavia-reserve.ru`,
`PMS_MEDIA_HOST` → `hotel.karsavia-reserve.ru` в `.env` Авии на VK (Timeweb Авии
забирает `.env` с VK сам) и в офисе. Ключ партнёра тот же: база общая.
`HOTEL_PMS_WEB_URL` — по отдельному решению: страница резервного адреса PMS сама
уводит на живой основной (`KARS_ORIGINS`), так что ссылка на резерв безопасна.

## Ограничения

- Фото последней минуты перед падением на резерв не попадут.
- Образы — с отставанием до часа после выпуска. Выпуск с миграцией + падение в этот час
  = прежний выпуск на новой схеме. После выпуска: `sudo systemctl start kars-hotel-standby-pull@config kars-hotel-standby-pull@images`.
- Redis на резерве пустой: кэш соберётся заново, входы-попытки (счётчики) обнулятся.
- DNS Timeweb публикует изменение ~5 минут + TTL. `hotel.karsavia.ru` (Beget) не
  переключается: на нём при падении vk-hotel — ошибка; страница резервного адреса
  работает. Кто открыл основной — переходит на резервный руками или по ссылке Авии.
- Ключ API Timeweb — от всего аккаунта (как у Авии).
