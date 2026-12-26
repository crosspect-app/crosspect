# Crosspect — устройство

## Оглавление

Части в `docs/arch/`: читать только нужный раздел (`grep -n '^#' docs/arch/X.md`, затем диапазон строк).

| Файл | Что внутри | Когда читать |
|---|---|---|
| `ARCHITECTURE.md`, «Стек» | Сайт без сборки, порядок скриптов, экраны, хранение | Первое знакомство с кодом |
| `ARCHITECTURE.md`, «Модель проповеди» | Файл проповеди (`state`), блоки, версии формата | Меняешь данные проповеди или `normalize` |
| `ARCHITECTURE.md`, «Слайд» | Слайд в модели и как он собирается | Меняешь слайды или их вёрстку |
| `docs/arch/files.md` | Файлы `index.html`, `css/`, `js/`: что в каждом, порядок подключения. Телефон — `docs/arch/phone.md` | Ищешь, в каком модуле что лежит, или добавляешь файл в `js/` |
| `docs/arch/cloud-form.md` | Облако в форме: запуск; админ, пространства (8); люди и серии (10); настройки слайдов (7.1); раскладка (7.2); ссылка оператора (9); корзина (9.1); статус (7.2); работа редактора (7); замок и автосохранение (6); Анимации (`js/motion.js`, этап 7.6); Лента без пересборки (этап 7.7) | Замок, пространства, настройки слайдов, статусы |
| `docs/arch/browsers.md` | API браузера × Chrome, Firefox, Safari, Android; запасные пути; тесты Firefox и WebKit | Новый API или «у меня не работает» |
| `docs/arch/tests.md` | Запуск тестов, что проверяет каждый файл `tests/` | Перед коммитом и когда пишешь новый тест |
| `docs/arch/cloud.md` | `cloud/`: правила Firestore, их тесты, ночная копия, скрипты, CI | Трогаешь `cloud/` или правила базы |
| `docs/arch/bible.md` | Библия (20.7): `bible/`, данные, вход, чтение | Библия |
| `docs/arch/outlines.md` | «Конспекты» (11.2): `outlines/`, модель, права | Конспекты |

## Стек
- Сайт без сборки: [`index.html`](index.html), [`css/style.css`](css/style.css) и модули [`js/*.js`](js). Сторонних библиотек нет. Облако — [`cloud/`](cloud), см. `docs/arch/cloud.md`.
- Модули — обычные скрипты (не ES-модули): все они делят одну область видимости, как раньше делили один файл. Порядок подключения — в `index.html`, он же порядок выполнения. Функции можно вызывать откуда угодно, но на самом верху файла нельзя использовать то, что объявлено в файле ниже по списку: например, `onclick:saveFile` не сработает, а `onclick:() => saveFile()` сработает.
- К каждому файлу в `index.html` дописано `?v=__BUILD__`: при выпуске CI подставляет номер коммита, и браузер не смешивает старые и новые файлы.
- Шрифты — свои, `fonts/` и `css/fonts.css`: Unbounded (толщина 200–900), Inter, Noto Sans Hebrew.
- Тексты Библии — XML (Beblia или Zefania), свои копии в `data/bibles/`, грузятся по требованию.
- Настройки — [`data/config.json`](data/config.json) из этого репозитория (`CONFIG_URL_DEFAULT`, ссылку сменить нельзя): переводы; последняя копия кешируется в localStorage; при недоступности — встроенные списки. **Настройки слайдов** (поля, шрифты, размеры, расстояния, лимиты, вид стихов, фон) — общие для пространства, в облаке (`spaces/{s}/config/slides`), см. `docs/arch/cloud-form.md`, «Настройки слайдов».
- Экраны: выбор (`#`), презентации (`#list`), проповедь (`#s=<id>`, «Текст» — `&v=text`). «Назад» и перезагрузка возвращают туда же. Тёмные — главная и «Слайды», светлый — «Текст» (`body.light`).
- Хранение (с этапа 8 — только облако): проповеди — в Firestore; у каждой открытой проповеди есть ещё черновик в localStorage (`swp-sermon:<id>`, `swp-sermon:last` — последняя): там ждут несохранённые правки. «⋯ → Скачать файл» — копия `.json` на компьютер; открыть файл в форме нельзя. Последнее пространство — `swp-space`, копия его настроек слайдов — `swp-slides-cache:<id>`.

## Модель проповеди
Файл проповеди (`.json`) — это сам `state`:
```
state = { app:'swp-sermon', v:2, id, createdAt, updatedAt, savedAt,
  meta:{ title, date, firstName, lastName }, settings:{ lang }, blocks:[…] }
```
Блоки — слайды по порядку и заметки оператору между ними. Общее: `id, type, collapsed`. У слайдов (`TYPES[type].slide`) ещё `todo` («доработать») и `speech` — «Текст к слайду», HTML (`sanitize`). Поля `done` («готово») больше нет: `normalize` его убирает. По типам:
- `splash`: только общие поля; название, имя и дата берутся из `meta`
- `scripture`: (вид стихов — общий, в настройках слайдов) `items:[ {kind:'scripture', lang, book, chapter, sel, verses:[{num,text,orig}], ref, translation} | {kind:'scripture', manual:true, mBook, mChapter, mVerses, translation, verses:[{num,text}]} | {kind:'text', html, align, caps} | {kind:'line'} ]`; `split` — отрывок (`js/passage.js`)
- `thesis`: `name, nameAuto, valign, parts:[ {kind:'text', html, align, scale, caps, frame} | {kind:'line'} ]`; `text` — склейка частей (для названия и старых версий)
- `quote`: `text, first, last, caption, scale, caps, half, halfW, frame, photo` (10.5: имя и фамилия вместо `author`, `quoteAuthor(b)`; `photo` (id из `bankPhotos`; 10.5.3: `crop`, `rot`, `outline`, `round`) — `js/photos.js`; `half`: `full` / `left` / `right`, `data-half` на `.sl-box` и `.sl-author`)
- `image`: `name, mode('ask'|'upload'), desc, layers` (слои 10.9.2 — `normPicLayers`, `js/slideimages.js`); `video`: `name, mode('link'|'send'), url, from, to, desc`; `free`: `name, desc`
- `note`: `text` (не слайд: без номера, `done`, `todo`, `speech`)

Старые поля `settings` (`minScale`, `limitThesis`, `limitQuote`) и вид стихов у слайдов Писания `normalize` убирает (7.1).

Версия 1 (до 11 ноября 2026) переводится в `normalize`: блоки `text` (`text, splash`) становятся `speech` слайда перед ними, а если слайда перед ними нет или `splash:true` — новой заставкой; `meta.preacher` («Фамилия Имя») → `lastName` + `firstName`; `quote.author` «Имя Фамилия, источник» → `author` + `caption`; картинка, видео и свободный без `todo` получают `todo = !done`; новые поля Писания — значения по умолчанию.

`id` переводов в `config.json` не менять: по ним сохранённые проповеди помнят перевод.

## Слайд
- Кадр раскладывается в полном размере 1920×1080 и только масштабируется (`--s`), поэтому переносы в предпросмотре и JPEG совпадают.
- Поля — CSS-переменные `--sl-x/--sl-t/--sl-b` = 44 (отступ панели) + поле из настроек. Их и остальные переменные (`--f-main/--f-greek/--f-hebrew`, `--sc-track/--sc-lead` Писание, `--th-*` тезис, `--qt-*` цитата, `--sp-foot`) `slideEl` ставит прямо на `.sl-stage` из `slideVars(slidesCfg())`: так они попадают в JPEG и в пример окна настроек. В CSS вид слайда превращает их в `--track` / `--lead` (`.sl-content`, `.sl-box-thesis`, `.sl-box-quote`).
- Вид стихов (`slidesCfg().verses`) общий: у блока `scripture` полей `caps/flow/frame/align/valign/showTr` больше нет (`normalize` их убирает). С новой строки: слева — сетка `.sl-vlist` (номера колонкой), по центру и справа — `.sl-vstack` (номер перед стихом); рамка — на всём списке.
- «Линия» (`.sl-hr`) рисуется там, где стоит в слайде, и по краям тоже; у Писания она учитывается в свободном месте снизу.
- `letter-spacing` в em на `.sl-stage` наследуется как абсолютное значение от 16 px — фактически почти ноль; трекинг задавать на самих текстовых элементах.
- Фон (этапы 7.3 и 7.5): у слайдов проповеди — `sermonBg(state)` (через `curBg` в `slideVars`), в примере окна — формат, выбранный там (`BG_TRY`). В панели слои `.sl-glow` (прежние пятна), `.sl-bg` (картинка генератора), `.sl-grain`, `.sl-vig`. Что видно, решают переменные `--sl-bg`, `--sl-glow`, `--sl-grain`, `--sl-gsz`, `--sl-go`, `--sl-va` из `bgVars`: без настройки — прежний фон один в один. Картинка узора рисуется один раз на набор настроек (кеш `bgCache`) и как `data:` URL стоит на каждом `.sl-stage`, поэтому лента не размывает заново, а JPEG получает ту же картинку. Случайность — только от `seed`, зерно — `seededRandom` с постоянным зерном.
- JPEG: слайд раскладывается в скрытом контейнере тем же кодом, клонируется вместе с CSS-правилами `.sl*` и шрифтами в SVG foreignObject и рисуется в canvas. Поэтому классы режимов вешаются на `.sl-stage`, а не на `.sl`.

## Выпуск
Файл `.github/workflows/ci.yml`: на каждый коммит идут тесты формы (`Тесты`) и правил (`Правила Firestore`); если коммит в `main` и всё прошло, сайт (`index.html`, `css`, `js`, `data`, `bible`, `outlines`) выкладывается на GitHub Pages, а правила и индексы — в Firebase (`Выкладка правил Firestore`; без секрета `FIREBASE_SERVICE_ACCOUNT` шаг пропускается). Адрес: `https://crosspect.app`. В Settings → Pages источник должен быть «GitHub Actions».
