# «Конспекты» (`outlines/`, этап 11.2)

Простой редактор для проповедников. Отдельная страница `crosspect.app/outlines/`, как Библия; с формой общие вход, облако (`js/cloud-api.mjs`), `defaults.js`, `util.js`, `logo.js`, `refs.js`. Редактора пока нет (этап 11.3): конспект открывается для просмотра, меняется только статус.

## Файлы

| Файл | Что внутри |
|---|---|
| `outlines/index.html`, `outlines.css` | страница; цвета — из прототипа `docs/mockups/11/`, светлая или тёмная — как в системе (переменные `:root`), телефон — блок `max-width:760px` в конце |
| `ol-model.js` | модель: `OL_KINDS`, `OL_FIELDS`, `olRow(type, поля)`, `normRow`, `normOutline`, `olNewRows`; подписи `olDay`, `olRef`, `olName`, `olTitle` |
| `ol-editor.js` | **точка входа для 11.3** — `OL_EDITOR.open(host, o, ctx)`, `update(o)`, `close()`; сейчас рисует просмотр. ctx: `{ api, user, mine }` |
| `ol-list.js` | список, «Новый конспект» (`openNew`), корзина (`#trash`) |
| `ol-app.js` | вход (`AUTH`), пространства (`OL.spaces`), адреса (`route`), слушатель открытого конспекта (`openOutline`), шапка и статус (`statusSwitch`, `setStatus`), окно `openDialog`, `toast`, ошибки `olExplain` |

Адреса: пусто — список, `#trash` — корзина, `#o=<id>&sp=<пространство>` — конспект.

## Модель

`spaces/{s}/outlines/{id}`: `v, title, date, firstName, lastName, status ('work' | 'ready'), rows, owner, rev, createdAt, updatedAt [, deletedAt]`. Строки описаны в начале `ol-model.js`: `splash, text, scripture, thesis, quote, image, video, free, note` — те же типы и поля, что у блоков презентации, чтобы 11.4 переносил их один к одному. Первая строка — всегда `splash` (проверяет и база). Незнакомые типы и поля сохраняются как есть.

- `spaces/{s}/outlineSums/{id}` — сводка для списка: то же без `rows`. Пишется одной записью с конспектом, база сверяет поля и `rev`.
- `spaces/{s}/outlines/{id}/images/{img}` — картинка `{ img (Bytes ≤ 900 КБ), w, h, updatedAt }`, id — строчные латинские, цифры, «-». Не меняется: замена — новый id.
- `rev` растёт ровно на 1 с каждой записью, в том числе статуса и корзины. Запись со старым `rev` база не примет.

## Облако (`js/cloud-api.mjs`)

- `watchOutlines(space, почта | null, onList, onError)` — сводки: свои или все (редактор и админ, для 11.4). `watchOutline(space, id, onDoc, onError)`, `outline(space, id)`.
- `createOutline(space, me, o)` → id. `saveOutline(space, o, base, { force })` — `base` — `rev`, с которого начата правка; ошибки `conflict` (`e.remote` — версия из облака), `missing`, `trashed`, `too-big`; возвращает конспект с новым `rev`. То же содержимое при старом `base` — не конфликт (запись дошла, ответ потерялся). Без сети — сразу ошибка, очереди нет: черновик в браузере и повтор — дело редактора (11.3).
- `setOutlineStatus`, `trashOutline`, `restoreOutline`, `removeOutline` (картинки — раньше конспекта), `putOutlineImage`, `outlineImage`, `removeOutlineImage`.
- После `setOutlineStatus` из шапки `rev` вырос: редактор узнаёт об этом в `OL_EDITOR.update(o)`.

## Права (`cloud/firestore.rules`)

- Роль «Проповедник» — `speaker` (`preacher` в данных — «Автор»). `isMember`, `isEditor`, `isPreacher` для неё ложны, поэтому закрыто всё, где она не названа. Открыто: название пространства, своя запись в `members` (имя и фамилия; менять — только `seenAt`), свои конспекты.
- Конспект правит только владелец. Чужой читают редактор и админ, если он «Готово» и не в корзине; его сводку — всегда. Списка полных конспектов нет ни у кого.
- Роль сняли или сменили на «Оператор» — конспекты закрыты, но в базе остаются. Сменили почту в «Людях» — владелец прежний, конспекты к новой почте не переходят.
- Имя и фамилию в конспекте пишет браузер владельца; база сверяет только почту (`owner`).
- В форме (`js/cloud.js`) `spacesFor` пускает роли по списку `FORM_ROLES`; у кого только `speaker`, того уводит в `outlines/`. Сравнение `cloud.role !== 'preacher'` в форме значит «редактор или админ» — новую роль туда пускать нельзя.

## Уборка

`admin.mjs purge-trash` (ночью): конспекты в корзине дольше 30 дней со сводкой и картинками; картинки без строки старше `--orphan-hours`. Пространство с чужими конспектами форма не удаляет.

Тесты: `tests/test_stage112.py` (1080 px и телефон 390×844), правила — `cloud/tests/rules.test.mjs`, запросы — `client.test.mjs`, уборка — `scripts.test.mjs`.
