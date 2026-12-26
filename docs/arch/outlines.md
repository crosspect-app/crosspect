# «Конспекты» (`outlines/`, этапы 11.2–11.3)

Простой редактор для проповедников. Отдельная страница `crosspect.app/outlines/`, как Библия; с формой общие вход, облако (`js/cloud-api.mjs`), `defaults.js`, `util.js`, `logo.js`, `refs.js`; с «Библией» — `bible-data.js` (тексты `data/bible/`), `bible-versif.js` (нумерация).

## Файлы

| Файл | Что внутри |
|---|---|
| `outlines/index.html`, `outlines.css` | страница; цвета — из прототипа `docs/mockups/11/`, светлая или тёмная — как в системе (переменные `:root`), телефон — блок `max-width:760px` в конце |
| `ol-model.js` | модель: `OL_KINDS`, `OL_FIELDS`, `olRow(type, поля)`, `normRow`, `normOutline`, `olNewRows`; подписи `olDay`, `olRef`, `olName`, `olTitle` |
| `ol-editor.js` | лист: `OL_EDITOR.open(host, o, ctx)`, `update(o)`, `close()`, `undo`, `redo`, `setStatus(k)`, `doc()`; ctx: `{ id, mine, session, pics, onChange, onHist }` |
| `ol-bar.js` | место Писания: `olBar(E)`; разбор «мк 4 3-4» — `olSplit`, `olNums`, `olRefIn`; короткие названия переводов `OL_TR` |
| `ol-sync.js` | `OL_SYNC`: черновики, очередь, две версии, картинки до отправки |
| `ol-list.js` | список, «Новый конспект» (`openNew`), корзина (`#trash`) |
| `ol-app.js` | вход (`AUTH`), пространства (`OL.spaces`), адреса (`route`), открытый конспект (`openOutline`), шапка: отметка сохранения (`paintSave`), статус (`statusSwitch`, `setStatus`), окно `openDialog`, `toast`, ошибки `olExplain` |

Адреса: пусто — список, `#trash` — корзина, `#o=<id>&sp=<пространство>` — конспект.

## Модель

`spaces/{s}/outlines/{id}`: `v, title, date, firstName, lastName, status ('work' | 'ready'), rows, owner, rev, createdAt, updatedAt [, deletedAt]`. Строки описаны в начале `ol-model.js`: `splash, text, scripture, thesis, quote, image, video, free, note` — те же типы и поля, что у блоков презентации, чтобы 11.4 переносил их один к одному. `video`: `url` — ссылка, `text` — описание или подпись. Первая строка — всегда `splash` (проверяет и база). Незнакомые типы и поля сохраняются как есть.

- `spaces/{s}/outlineSums/{id}` — сводка для списка: то же без `rows`. Пишется одной записью с конспектом, база сверяет поля и `rev`.
- `spaces/{s}/outlines/{id}/images/{img}` — картинка `{ img (Bytes ≤ 900 КБ), w, h, updatedAt }`, id — строчные латинские, цифры, «-». Не меняется: замена — новый id.
- `rev` растёт ровно на 1 с каждой записью, в том числе статуса и корзины. Запись со старым `rev` база не примет.

## Лист (`ol-editor.js`)

- Одно поле ввода `.rows` (contenteditable), в нём `.ln[data-id]` по строке; текст — в `.x`. Заставка и Писание — острова `contenteditable=false`; у цитаты островок `.who`. Отдельные поля на строку (как в прототипе) не годятся: выделение через строки невозможно, Backspace в начале строки на Android не приходит.
- Буквы ставит браузер, `reconcile()` читает их в модель; всё, что меняет строки, — в `beforeinput` с отменой (`onBefore` → `enter`, `back`, `forward`, `cut`, `paste`). Enter и Backspace в `keydown` не обрабатываются: на Android они приходят как 229. На касании Shift+Enter — обычный Enter (iPhone после точки сам включает «заглавную»).
- Строки не меняются на месте: `up(id, поля)`, `splice`. Правка — через `act()` (снимок для отмены, перерисовка, `changed()`), набор — `group()`. `draw()` сравнивает `inner(r)` с `n._h` и трогает только изменившееся.
- `.cap` — невидимые края листа: без них «Выделить всё» в Chrome не выделяет ничего, если с края стоит остров; `widen` / `whole` — выделение, начатое в первой заставке.
- Высота: `fit()` ставит `--vh`, `--vt` по `visualViewport`, прокручивается `.scr`; `see()` держит курсор над клавиатурой.

## Сохранение (`ol-sync.js`)

- `edit` → черновик в `localStorage` через 0,2 с (`ol-draft|почта|пространство|id|вкладка`) → облако через 1,2 с паузы, при непрерывном наборе — раз в 12 с. Свёрнули, закрыли, ушли к списку — сразу. Повтор без связи — 3…60 с и по событию `online`.
- Черновики закрытых вкладок подбирает `flushAll()` (вход, `online`, раз в 30 с); живая вкладка держит `navigator.locks`.
- Новая версия из облака: своя (отпечаток в `sent`) — просто новый `rev`; правок нет — показать; разные места — `olMerge`; одно и то же — `ask()`, вторая версия — отдельный конспект. Конспект стёрли, а правки остались — `recreate()`.
- Картинки до отправки — IndexedDB `crosspect-outlines`; убранную строку может вернуть отмена, поэтому из облака картинки не стираются — это делает ночная уборка.

## Облако (`js/cloud-api.mjs`)

- `watchOutlines(space, почта | null, onList, onError)` — сводки: свои или все (редактор и админ, для 11.4). `watchOutline(space, id, onDoc, onError)`, `outline(space, id)`.
- `createOutline(space, me, o)` → id. `saveOutline(space, o, base, { force })` — `base` — `rev`, с которого начата правка; ошибки `conflict` (`e.remote` — версия из облака), `missing`, `trashed`, `too-big`; возвращает конспект с новым `rev`. То же содержимое при старом `base` — не конфликт (запись дошла, ответ потерялся). Без сети — сразу ошибка; черновик и повтор — `ol-sync.js`.
- `setOutlineStatus`, `trashOutline`, `restoreOutline`, `removeOutline` (картинки — раньше конспекта), `putOutlineImage`, `outlineImage`, `removeOutlineImage`.
- Статус из шапки уходит вместе с правками (`saveOutline`); `setOutlineStatus` — только для копий.

## Права (`cloud/firestore.rules`)

- Роль «Проповедник» — `speaker` (`preacher` в данных — «Автор»). `isMember`, `isEditor`, `isPreacher` для неё ложны, поэтому закрыто всё, где она не названа. Открыто: название пространства, своя запись в `members` (имя и фамилия; менять — только `seenAt`), свои конспекты.
- Конспект правит только владелец. Чужой читают редактор и админ, если он «Готово» и не в корзине; его сводку — всегда. Списка полных конспектов нет ни у кого.
- Роль сняли или сменили на «Оператор» — конспекты закрыты, но в базе остаются. Сменили почту в «Людях» — владелец прежний, конспекты к новой почте не переходят.
- Имя и фамилию в конспекте пишет браузер владельца; база сверяет только почту (`owner`).
- В форме (`js/cloud.js`) `spacesFor` пускает роли по списку `FORM_ROLES`; у кого только `speaker`, того уводит в `outlines/`. Сравнение `cloud.role !== 'preacher'` в форме значит «редактор или админ» — новую роль туда пускать нельзя.

## Уборка

`admin.mjs purge-trash` (ночью): конспекты в корзине дольше 30 дней со сводкой и картинками; картинки без строки старше `--orphan-hours`. Пространство с чужими конспектами форма не удаляет.

Тесты: `tests/test_stage112.py`, `test_stage113.py` (редактор), правила — `cloud/tests/rules.test.mjs`, запросы — `client.test.mjs`, уборка — `scripts.test.mjs`.
