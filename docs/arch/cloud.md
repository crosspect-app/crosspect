# Облако (`cloud/`)
Часть `ARCHITECTURE.md`, вынесена 13 ноября 2026. Оглавление — в `ARCHITECTURE.md`.

Firebase: Cloud Firestore + вход Google. Что строим и по каким этапам — [`docs/PLAN.md`](docs/PLAN.md), там же модель данных и таблица прав. Настройка проекта — [`docs/FIREBASE.md`](docs/FIREBASE.md). Форма подключена к облаку с этапа 5: см. «Облако в форме» ниже.

| Файл | Что внутри |
|---|---|
| `cloud/firestore.rules` | права: админы всей формы (`admins`), пространства (удаляет админ, этап 10.1.2), люди (`members/{ключ}`: почта или `p-…` без почты; роли editor, preacher, speaker — «Проповедник», этап 11.2, operator; Telegram `tg`; правят админ и редактор), сводки (`summaries`), настройки слайдов (`config/slides`) и серии (`config/series`), операторы этапа 10.1 (`config/operators`: только прочитать и удалить), проповеди, замок, отметки редактора, история сохранений (`versions`, этап 9.7), раскладка экрана человека (`people/{почта}/prefs/screen`), ссылки для оператора, фотобанк этапа 10.5 (`authors/{id}`, с 10.5.2 форма не читает) и 10.5.2 (`bankPeople`, `bankPhotos` с миниатюрой ≤ 40 КБ, `bankFiles` — картинка ≤ 900 КБ, не меняется; у фото после загрузки меняются только порядок, вид по умолчанию и источник; читают все вошедшие, пишет админ), картинки конспекта этапа 10.9.1 (`sermons/{id}/slideImages/{img}`: ≤ 900 КБ, не меняются, списка нет; читает, кто видит конспект, пишет, кто правит, не из корзины; стирают с конспектом), фон заставки серий этапа 10.9.3 (`spaces/{s}/seriesImages/{img}`: ≤ 900 КБ, не меняются, списка нет; читают участники, кладут и стирают админ и редактор; ссылка — `config/series`, `series[id].splash`). Функции наверху (`signedIn`, `me`, `hasRole`, `isEditor`…), затем `match` по коллекциям |
| `cloud/firestore.indexes.json` | индекс `members.email` для запроса по всем пространствам (collection group); тяжёлые поля (`blocks`, `settings`, `flags`, `sermon`) исключены из индексов |
| `cloud/firebase.json` | пути к правилам и индексам, порт эмулятора |
| `cloud/tests/rules.test.mjs` | тесты правил в эмуляторе (`node:test` + `@firebase/rules-unit-testing`): вход, пространство, участники, чтение / создание / правка / удаление проповедей, замок, отметки, ссылки. `RULES_FILE=путь` — прогнать на другом файле правил |
| `cloud/tests/scripts.test.mjs` | служебные скрипты в эмуляторе: пространство и участники (и что их записи проходят правила), бэкап → очистка → восстановление даёт ту же копию, перенос фотобанка (`photobank.mjs upload`) |
| `cloud/scripts/lib.mjs` | подключение (эмулятор или ключ `GOOGLE_APPLICATION_CREDENTIALS`), перевод документов в JSON (`$timestamp`, `$ref`, `$map` …) и обратно |
| `cloud/scripts/backup.mjs` | вся база в папку: документ → `путь/документа.json`; поле Bytes от 64 КБ (картинки) — отдельным файлом `<id>.<поле>.webp`, в JSON `{"$file": …}` (этап 10.9.1) |
| `cloud/scripts/restore.mjs` | папка → база, `--wipe` сначала очищает |
| `cloud/scripts/photobank.mjs` | фотобанк (этап 10.5.2): `upload` — папка `img/authors/` (`authors.json`, `<id>.webp`, `<id>.thumb.webp`) в `bankPeople` / `bankPhotos` / `bankFiles`, только новое (`--replace`, `--dry-run`), правки `authors/{id}` переносятся; `list`. Запуск — workflow «Фотобанк» в `crosspect-backup` |
| `cloud/scripts/admin.mjs` | `create-space`, `set-member`, `remove-member`, `set-admin`, `remove-admin`, `migrate-8`, `purge-trash` (корзина, этап 9.1; с 10.9.1 — и картинки конспекта, и «сироты» `slideImages` старше `--orphan-hours`; с 10.9.1.1 ссылку на картинку заставки ищут и в `settings.customSplashImage` конспекты и её истории; с 10.9.3 — «сироты» `seriesImages`, на которые не ссылается ни одна серия), `list` — в обход правил; сводки считает `summaryOf` из `js/cloud-api.mjs` |
| `cloud/private-repo/` | файлы для приватного репозитория `crosspect-app/crosspect-backup`: ночная копия (и уборка корзины после неё, этап 9.1), восстановление, «Пространства», «Фотобанк» (`.github/workflows/photobank.yml`, этап 10.5.2). Меняешь здесь — перенеси туда |

- `cloud/tests/client.test.mjs` — код `js/cloud-api.mjs` в эмуляторах Firestore и Auth (вход выдуманной учёткой Google, настоящие правила): членство, создание и обновление, конфликт версий, права проповедника, закрытое пространство, живой список, удаление; замок: новая проповедь с замком, продление и отпускание записью, взять / сигнал / отпустить, «занято», редактор забирает, `lost-lock`, другая вкладка той же почты, свои записи после обрыва связи, истёкший чужой замок, `watch`; настройки слайдов и форматы фона (пишут админ и редактор, автор — нет; данные 7.3 с `bg`).
- Тесты: `cd cloud && npm ci && npm test` (Node 22, Java 21; эмулятор Firestore скачивается с Google Storage — в рабочей среде Claude он закрыт, поэтому тесты правил гоняются в CI: запушить ветку и запустить workflow вручную, `gh api -X POST repos/crosspect-app/crosspect/actions/workflows/ci.yml/dispatches -f ref=<ветка>`).
- Секрет `FIREBASE_SERVICE_ACCOUNT` (JSON-ключ сервисного аккаунта с ролью Firebase Admin) — в обоих репозиториях. Идентификатор проекта берётся из ключа (`project_id`).
- Email в базе — всегда строчными; `me()` в правилах приводит почту из токена к строчным.
- Время — только `serverTimestamp()`: правила сверяют его с `request.time`.
- Новое поле проповеди — добавить в `validSermon` (`hasOnly`) и тест; иначе база его не примет.

## Роли в правилах (этап 11.8)

- `inForm` — все, кто входит в форму (админ, редактор, автор, проповедник); `isWriter` — автор и проповедник: своё; `isPreacher` — автор: ещё и чужое, если `preachersSeeAll`; `isEditor` — редактор и админ.
- Проповедник (`speaker`): свои `sermons`, `summaries`, `versions`, `slideImages`, корзина — на тех же условиях, что автор; `editor/state` своего — прочитать; `config/slides`, `config/series`, `seriesImages` — прочитать (превью); `members` — только своя запись. Ссылку оператора (`shares`) не создаёт, но обновляет и удаляет у своего конспекта (`canSyncSermon`).
- Предел — 1000 вычислений на запрос: новые проверки в `sermons` добавлять с тестом «правка под замком вместе со сводкой».
