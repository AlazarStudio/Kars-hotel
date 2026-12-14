# Резерв PMS на tw-hotel

Если vk-hotel (213.219.213.66) лежит, PMS сама поднимается на tw-hotel
(129.101.107.53, Timeweb), и туда переводится DNS `hotel.karsavia-reserve.ru`.
Обратно на vk-hotel — только руками, по разделу «Возврат».
Решения и устройство — [спека](../docs/superpowers/specs/2026-11-20-pms-standby-tw-hotel-design.md).
Образец — резерв Авии (`kars-avia-v3/docs/deployment/standby-timeweb.md`).

| Файл | Куда |
|---|---|
| `kars-hotel-pull` | vk-hotel `/usr/local/bin/` (755) |
| `kars-hotel-standby-pull`, `kars-hotel-standby` | tw-hotel `/usr/local/bin/` (755) |
| `docker-compose.standby.yml` | tw-hotel `/etc/kars-hotel-standby/` |
| `systemd/*` | tw-hotel `/etc/systemd/system/` |

Копии на tw-hotel — `/var/lib/kars-hotel-standby/`: `minio/` (том MinIO, раз в минуту),
`db/` (дамп раз в 15 мин, 2 суток), `config/` (настройки, раз в час), `images.yml`
(образы, раз в час), `caddy-data/` (сертификаты, раз в сутки), флаги `ACTIVE`, `HOLD`.

**Сторож** раз в 10 с спрашивает `https://hotel.karsavia-reserve.ru/api/auth/me` у vk-hotel
через wgk (10.77.0.4) и через публичный адрес (живой api — 401, мёртвый — 502).
Переключает, если vk-hotel молчит 3 минуты И лидер базы — `pms-tw`. Переключение:
`ACTIVE`, стоп забора → `fence-app` на vk-hotel (api, web, backup остановлены с
`restart=no`) → PMS на tw-hotel → A-запись на 129.101.107.53, TTL 60.

## Команды (на tw-hotel, root)

```bash
kars-hotel-standby status      # режим, лидер, vk-hotel, DNS, свежесть копий
kars-hotel-standby hold        # выключить автопереключение (работы на vk-hotel, учения)
kars-hotel-standby unhold      # включить обратно (и забор)
kars-hotel-standby activate    # перейти в рабочий режим вручную
kars-hotel-standby deactivate  # погасить PMS на tw-hotel (забор остаётся выключен до unhold)
kars-hotel-standby dns vk      # A-запись на vk-hotel (dns tw — на tw-hotel)
journalctl -u kars-hotel-standby-watchdog -f
systemctl start kars-hotel-standby-pull@config kars-hotel-standby-pull@images   # после выпуска
```

Плановые работы на vk-hotel дольше 3 минут — сначала `hold`, после — `unhold`.

## Возврат на vk-hotel

1. vk-hotel поднят, Patroni на нём — реплика без отставания
   (`curl -s http://10.77.0.4:8018/cluster`). Лидера вернуть на pms-vk при желании
   (`patronictl switchover --candidate pms-vk`), не обязательно.
2. tw-hotel: `kars-hotel-standby hold`, затем `kars-hotel-standby dns vk`.
3. Дождаться, пока все серверы имён отдадут 213.219.213.66 (tw-hotel всё это время работает):
   ```bash
   for ns in ns1.timeweb.ru ns2.timeweb.ru ns3.timeweb.org ns4.timeweb.org; do dig +short hotel.karsavia-reserve.ru @$ns; done
   ```
4. tw-hotel: `kars-hotel-standby deactivate`.
5. Фото, загруженные на резерве:
   `find /var/lib/kars-hotel-standby/minio -type f -newer /var/lib/kars-hotel-standby/LAST_ACTIVE`.
   Если есть — на vk-hotel `sudo docker stop kars-hotel-minio-1 && sudo touch /etc/kars-hotel/allow-files-in`,
   на tw-hotel:
   ```bash
   rsync -a --timeout=120 -e "ssh -o BatchMode=yes -i /root/.ssh/kars-hotel-vk-pull" \
     /var/lib/kars-hotel-standby/minio/ ubuntu@10.77.0.4:/
   ```
   На vk-hotel: `sudo rm /etc/kars-hotel/allow-files-in && sudo docker start kars-hotel-minio-1`.
6. vk-hotel — вернуть приложение:
   ```bash
   sudo docker update --restart=unless-stopped kars-hotel-api-1 kars-hotel-web-1 kars-hotel-backup-1
   sudo docker start kars-hotel-api-1 kars-hotel-web-1 kars-hotel-backup-1
   curl -sk --resolve hotel.karsavia-reserve.ru:443:127.0.0.1 -o /dev/null -w '%{http_code}\n' https://hotel.karsavia-reserve.ru/api/auth/me   # 401
   ```
7. tw-hotel: `kars-hotel-standby unhold` — автопереключение и забор снова включены.

## Установка

vk-hotel:
- `kars-hotel-pull` → `/usr/local/bin/`, `sudo mkdir -p /etc/kars-hotel`.
- в `~ubuntu/.ssh/authorized_keys` — открытый ключ tw-hotel:
  `restrict,from="10.77.0.5",command="/usr/local/bin/kars-hotel-pull" ssh-ed25519 … kars-hotel-standby`.

tw-hotel:
- `ssh-keygen -t ed25519 -N '' -C kars-hotel-standby -f /root/.ssh/kars-hotel-vk-pull`;
  `ssh-keyscan 10.77.0.4 >> /root/.ssh/known_hosts`.
- скрипты, `docker-compose.standby.yml`, `systemd/*` — по таблице выше;
  `/etc/kars-hotel-standby/timeweb-token` (600) — ключ API Timeweb.
- `ufw allow in from 172.18.0.0/16 to 10.77.0.5 port 5442,8018 proto tcp`
  (HAProxy резерва к своему узлу Patroni).
- первый забор руками: `for m in config images caddy files dump; do kars-hotel-standby-pull $m; done`.
- `systemctl daemon-reload && systemctl enable --now kars-hotel-standby-{files,dump,config,images,caddy}.timer kars-hotel-standby-watchdog`.

DNS: A-запись `hotel.karsavia-reserve.ru` — TTL 60 заранее.
Авия: `HOTEL_PMS_URL`, `PMS_MEDIA_ORIGIN` = `https://hotel.karsavia-reserve.ru`,
`PMS_MEDIA_HOST` = `hotel.karsavia-reserve.ru` в `.env` на VK и в офисе, затем пересоздать core-api и caddy.

## Ограничения

- Фото последней минуты, образы — до часа после выпуска (см. спеку).
- Redis на резерве начинает пустым.
- `hotel.karsavia.ru` (Beget) не переключается — при падении vk-hotel работает только резервный адрес.
- Если tw-hotel потерял связь с vk-hotel, а пользователи — нет, переключения не будет: лидер останется на pms-vk.
