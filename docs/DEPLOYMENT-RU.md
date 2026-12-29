# Ocarine 1.0.2 на другом хосте

Для Linux или Docker Desktop в режиме Linux-контейнеров нужны Docker Compose 2.24.4 или новее, доступ в интернет для первой сборки и место под образ, базу и кеш. Команды рассчитаны на терминал Linux или macOS. В Windows используйте WSL 2 с доступом к Docker Desktop. Проверка этого выпуска выполнена на Mac с Apple Silicon.

## Установка с нуля

На целевом хосте проверьте Docker и получите именно версию 1.0.2. Ветка по умолчанию может содержать другой код.

```sh
docker info >/dev/null
docker compose version
git clone --branch v1.0.2 --depth 1 https://github.com/antonivashevich/ocarine.git ocarine-1.0.2
cd ocarine-1.0.2
cp .env.example .env
```

Если Git отсутствует, скачайте с [страницы выпуска](https://github.com/antonivashevich/ocarine/releases/tag/v1.0.2) файлы `ocarine-1.0.2-compose.tar.gz` и `SHA256SUMS`. На Linux проверьте архив командой `grep 'ocarine-1.0.2-compose.tar.gz$' SHA256SUMS | sha256sum -c -`. На macOS замените `sha256sum` на `shasum -a 256`. Распакуйте архив через `tar -xzf ocarine-1.0.2-compose.tar.gz`, перейдите в каталог `ocarine-1.0.2` и выполните `cp .env.example .env`.

В новом файле `.env` укажите существующую папку с музыкой на целевом хосте. Например, для Linux можно использовать такие значения.

```dotenv
OCARINE_MUSIC_DIR=/srv/music
OCARINE_PORT=4534
OCARINE_HTTPS_PORT=8443
```

Для пробного запуска оставьте `./music`. Подключите сетевой диск заранее. На Docker Desktop разрешите доступ к папке. Оригиналы подключаются только для чтения. Храните музыку за пределами исходников или в каталоге `music`, исключённом из сборки.

**При переносе базы сначала выполните раздел о переносе ниже.** Для чистой установки запустите приложение.

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
curl -fsS http://127.0.0.1:4534/ping
```

Откройте [веб-плеер](http://127.0.0.1:4534/app/) и создайте владельца. Если изменили порт, подставьте его в адрес. Дождитесь окончания сканирования, проверьте число треков и воспроизведение. Для просмотра журнала выполните `docker compose logs --tail 80 ocarine`.

## Доступ к удалённому серверу

По умолчанию сервер слушает только локальный адрес хоста. Чтобы открыть плеер на своём компьютере, запустите на нём SSH-туннель, заменив имя пользователя и адрес.

```sh
ssh -N -L 127.0.0.1:14534:127.0.0.1:4534 user@server
```

Пока соединение открыто, перейдите на [локальный адрес туннеля](http://127.0.0.1:14534/app/). Публиковать порт в интернете не требуется. Для локального HTTPS см. [настройку Caddy](DEPLOYMENT.md#local-https-with-caddy). Профили `compose.mac.yaml`, `compose.public.yaml` и `compose.registration.yaml` привязаны к отдельной установке и домену.

## Перенос базы и музыки

На исходном хосте остановите запись в базу. Для отдельной Mac-установки из корня проекта выполните следующие команды. В каталоге назначения используйте новое имя архива.

```sh
set -eu
umask 077
set -C
docker compose --env-file data/mac.env -f compose.mac.yaml stop app
docker compose --env-file data/mac.env -f compose.mac.yaml run --rm --no-deps -T --entrypoint tar app -C /data -cf - . > "$HOME/ocarine-data.tar"
tar tf "$HOME/ocarine-data.tar" | grep -Fx './navidrome.db'
```

Для обычного Compose используйте [команды резервирования](DEPLOYMENT.md#configuration-and-offline-recovery) исходного проекта. Архив содержит данные пользователей и может содержать секреты. Передайте его по защищённому соединению на целевой хост в `$HOME/ocarine-data.tar`. Сверьте SHA-256 исходного и полученного файла. Перенесите музыку отдельно с сохранением структуры каталогов. Внешние файлы SMTP и OAuth требуют отдельной настройки под новый адрес. Не помещайте архив в репозиторий или каталог сборки.

На целевом хосте из каталога новой версии выберите **новое уникальное** имя проекта в `.env`, например `COMPOSE_PROJECT_NAME=ocarine-import`. Восстанавливайте только свой доверенный архив в пустой том. Проверьте путь к музыке перед первым запуском.

```sh
set -eu
docker compose config --quiet
docker compose build
docker compose run --rm --no-deps -T --entrypoint sh ocarine -ec '
  test -z "$(ls -A /data)"
  tar -C /data -xf -
  test -s /data/navidrome.db
  test "$(sqlite3 -readonly /data/navidrome.db "PRAGMA integrity_check; PRAGMA foreign_key_check;")" = ok
' < "$HOME/ocarine-data.tar"
docker compose up -d --no-build --wait
docker compose exec -T ocarine sqlite3 -readonly /data/navidrome.db 'SELECT count(*) FROM user; SELECT count(*) FROM media_file WHERE missing=0;'
```

Сверьте число пользователей и треков, войдите под существующей учётной записью, проверьте плейлисты и воспроизведение. Если открылась форма создания владельца, остановите приложение и проверьте имя проекта и том. Для отката остановите новую установку, затем снова запустите прежнюю на исходном хосте. Не запускайте два сервера с одной базой.

## Обновление на том же хосте

Сохраните копию данных, старый образ, имя проекта и `.env`. В версии 1.0.2 стандартное имя проекта изменилось с `ocarine` на `ocarine-local`. Для прежнего тома `ocarine_data` укажите `COMPOSE_PROJECT_NAME=ocarine` в `.env`. Если уже задано другое имя, сохраните его. Проверьте переопределения версии и ревизии в `.env`. Запустите новую версию командой `docker compose up -d --build --wait`.

Для остановки используйте `docker compose down` без флага `-v`. Ежедневные копии базы создаются в 03:00 по времени контейнера в `/data/backups`, хранятся семь копий. Они находятся на том же томе и не включают музыку. Сохраняйте отдельную копию перед обновлением.
