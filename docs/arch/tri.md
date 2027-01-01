# Три колонки (этап 11.9)
Часть `ARCHITECTURE.md`. Задание — `docs/THREE-COLUMNS.md`, образец — `docs/mockups/11/three/`.

## Когда и из чего
- `OL_PANELS.tri()` (`ol-panels.js`): окно от 1000 px, не телефон. `fit()` ставит `html[data-cols]` = 0, 1 или 3. `TX.shape` (`texttab.js`) — `tri`, `text` или `slides`; последние два — вкладки узкого окна.
- Стол `OL_PANELS.use(src)`: `src.sides()` отдаёт `{ left, right }` — ленту (`.film`) и слайд (`.sv` со `.stage` и `.side`). Стили — `css/tri.css`, ширины — `--grid` из `layout.js`. Нижний предел листа — ряд вариантов `#opts` (`paperMin`); изменились слова или шрифт ряда — поправить `LAY_OPTS` и `LAY_OPTS_FULL` (проверяет `test_sheet_not_narrower_than_kinds_row`).
- «Мои конспекты» — `OL_PANELS.mine()`, список поверх ленты, пункт «⋯».

## Один выбранный слайд
- `selId`. Лента → `selectBlock` → лист прокручивается, только если слайд не виден (`go`). Курсор на листе → `txCaret` → `slidesPick`. Стрелки над слайдом — то же, что лента.
- **Новый слайд** (этап 11.12): пустая строка становится слайдом с тем же `id`, поэтому лист не считает, что курсор сменил строку, и `txCaret` не зовёт. Слайд выбирает `txNewSlide` из `txTake` — до `change()`, чтобы выбор попал в историю.
- Правка на листе: `txChange` → `txTake` (`TX.busy`) → `syncSlides`. Правка справа: `change()` → `txSoon` — лист догоняет.
- На экране от 700 px высотой слайд закреплён, меню листается под ним.
- **Масштаб слайда** (`--s`) ставит `previewRO` прямо в `ResizeObserver`, без паузы: кадр всегда 1920×1080, раскладка текста от ширины не зависит. Пауза 90 мс (`schedulePreview`) — только для первой раскладки и чёткости картинок.
- `sideKey` / `underKey` решают, перерисовывать ли меню: пока ключ тот же, узлы не меняются и фокус не теряется.

## Лента (`js/slides.js`)
`slidesMake` создаёт узлы, `slidesFill` наполняет, `syncSlides` обновляет. Вид — `setNav('thumb' | 'list' | 'hide')`, хранится в раскладке человека (`layout.nav`). Подпись — `thumbName`; `slideName` (`refs.js`) — только имя файла.

## Меню под слайдом (`js/under.js`)
- Ряды: `underThesis`, `underScripture`, `underSplit`, `underQuote`, `underSplash`; кнопки — `uBtn`, `uStep`, `uSeg`, собирает `underRows`.
- Часть слайда: щелчок по слайду → `partAt` → `pickPart`; рамка `.pk`. Выбрано — меню правит `look` этой части, нет — всего слайда.
- Оформление: `look` у блока и у части — `{ scale, lead, frame, tr, align }`, все поля необязательны (`normLook`, `setLook` в `model.js`). Читают его `lookScale`, `scrFrame`, `scrTr`, `scrAlign`, `leadOf`; пусто — «Настройки слайдов».

## Картинка (`js/slideimages.js`)
`picPanelFill`: ряд элементов `.ly-card`, под ним настройки выбранного. Пустая картинка — «+» на слайде (`picEmpty`), файлы можно бросить на слайд (`picDrop`).

## Прежняя версия
Ветка `arhiv/dve-vkladki`. `tests/test_stage119.py` сверяет слайды с прежним кодом (`tests/fixtures/archive/`) и проверяет, что он открывает новые конспекты.
