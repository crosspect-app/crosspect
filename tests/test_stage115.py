"""Этап 11.5: правки по проверке с iPhone — плашка входа, выбор даты, скрепка у «Картинки», курсор после вставки слайда."""
import datetime

import pytest

from conftest import ME, cloud_page
from test_bible import built  # noqa: F401  (тексты переводов: data/bible)
from sheet_kit import ANDROID, IPHONE, OPEN, SIZES, WEB, T, add, caret, cloud, dom_ok, done, keys, kinds, lines, neat, outline, pick, png, put, rows, saved, sheet, solid, start, texts

PHONES = pytest.mark.parametrize("size", [IPHONE, ANDROID], ids=["iphone", "android"])
LONG = "Посуда для незваного гостя, пустая тарелка и свеча на праздничном столе, вокруг вся семья, за окном снег и первая звезда"


# ----- Вход -----

def off_center(pg, sel=".gate-card"):
    return pg.evaluate("""s => { const r = document.querySelector(s).getBoundingClientRect();
      return [Math.abs(r.left + r.width / 2 - document.documentElement.clientWidth / 2), Math.abs(r.top + r.height / 2 - innerHeight / 2), document.documentElement.scrollHeight - innerHeight]; }""", sel)


@SIZES
@pytest.mark.parametrize("path", ["/index.html#list", "/outlines/index.html", "/bible/index.html"], ids=["форма", "прежний адрес", "библия"])
def test_gate_is_in_the_middle(browser, base_url, size, path):
    ctx, pg = cloud_page(browser, base_url, hash="#", **size)
    pg.goto(base_url + path)
    pg.wait_for_selector(".gate-card h1")
    dx, dy, extra = off_center(pg)
    assert dx < 1 and dy < 1 and extra <= 0, (dx, dy, extra)
    ctx.close()


@SIZES
def test_no_access_card_is_in_the_middle_under_header(browser, base_url, size):
    ctx, pg = cloud_page(browser, base_url, user={"email": "op@x.pl", "name": "О"}, members={"op@x.pl": {"role": "operator"}}, admins=(), hash="#list", **size)
    pg.wait_for_selector(".pk-gate")
    assert pg.locator(".topbar").is_visible()
    dx, dy, extra = off_center(pg)
    assert dx < 1 and dy < 1 and extra <= 0, (dx, dy, extra)
    pg.locator(".pk-gate button", has_text="Назад").click()   # шапка и карточка друг друга не закрывают
    pg.wait_for_selector(".pk-wins")
    ctx.close()


def test_splash_and_gate_share_the_middle(browser, base_url):
    """Заставка при открытии сменяется плашкой входа и расплывается в список: середина та же."""
    for user, sel in ((ME, ".gate-card.splash"), (None, ".gate-card h1")):
        ctx, pg = cloud_page(browser, base_url, user=user, members={"admin@x.pl": {"role": "editor"}}, hash="#list", reduced_motion="no-preference", **IPHONE)
        pg.wait_for_selector(sel)
        assert max(off_center(pg)[:2]) < 1
        ghost = pg.evaluate("""() => { const g = gateDissolve(), r = g.querySelector('.gate-card').getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - innerHeight / 2); }""")
        assert ghost < 1
        ctx.close()


# ----- Дата -----

def in_view(pg, sel=".cal"):
    b = pg.locator(sel).bounding_box()
    w, hh = pg.evaluate("[innerWidth, innerHeight]")
    assert b["x"] >= 0 and b["y"] >= 0 and b["x"] + b["width"] <= w and b["y"] + b["height"] <= hh, b


@SIZES
def test_date_in_new_outline(browser, base_url, size):
    today = datetime.date.today()
    taken = today.replace(day=15 if today.day != 15 else 16)
    ctx, pg = start(browser, base_url, size, outlines=[outline("a", date=taken.isoformat()), outline("p", owner="petr@x.pl", date=today.replace(day=10).isoformat())])
    pg.locator(".home-top .btn.primary").click()
    pg.wait_for_selector(".meta-sheet")
    assert pg.locator(".meta-sheet input[type=date]").count() == 0
    pg.locator(".meta-sheet input").first.fill("Сеятель")
    pg.locator(".date-other").click()
    pg.wait_for_selector(".cal .cal-g")
    assert pg.evaluate("document.activeElement.className").startswith("d")   # поле названия отпустили: клавиатура спряталась
    in_view(pg)
    month = pg.evaluate("sundaysAhead(1)[0]")[:7]
    if month == taken.isoformat()[:7]:
        assert pg.locator(".cal .d.has:not(.out)").all_inner_texts() == [str(taken.day)]   # чужой конспект точки не даёт
    assert texts(pg, ".cal-legend") == ["уже есть конспект"]
    # Esc закрывает календарь, окно остаётся; касание мимо — тоже
    pg.keyboard.press("Escape")
    assert pg.locator(".cal").count() == 0 and pg.locator(".meta-sheet").is_visible()
    pg.locator(".date-other .ic").click()
    pg.wait_for_selector(".cal")
    away = pg.locator(".meta-sheet .sheet-title")
    (away.click if size is WEB else away.tap)(position={"x": 4, "y": 6})   # на телефоне — касание: щелчок мыши при включённом касании Firefox в pointerdown не превращает
    assert pg.locator(".cal").count() == 0 and pg.locator(".meta-sheet").is_visible()
    pg.locator(".date-other").click()
    pg.locator(".cal-nav button").nth(1).click()
    in_view(pg)
    pg.locator(".cal .d:not(.out)", has_text="17").click()
    assert pg.locator(".cal").count() == 0 and "17" in pg.locator(".date-chip.on").inner_text()
    pg.locator(".meta-sheet .btn.primary").click()
    pg.wait_for_selector(".doc-t")
    pg.wait_for_function("Object.values(fakeCloud.db().sermons).some(o => o.meta.title === 'Сеятель')")
    made = [o["meta"] for o in pg.evaluate("fakeCloud.db().sermons").values() if o["meta"]["title"] == "Сеятель"][0]
    assert made["date"].endswith("-17") and made["date"][:7] > month
    done(ctx, pg)


@SIZES
def test_date_in_sheet_header(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Текст")
    put(pg, 1, 3)
    was = cloud(pg)["date"]
    pg.locator(".dt").click()
    in_view(pg)
    neat(pg, size is not WEB)
    assert pg.evaluate("document.activeElement !== document.querySelector('.rows')")
    assert pg.locator(".date-pop .date-chip").count() == 4 and texts(pg, ".date-pop .on") == texts(pg, ".dt")   # три воскресенья и нынешняя дата
    pg.locator(".date-pop .date-chip").nth(2).click()
    third = pg.evaluate("sundaysAhead(3)[2]")
    assert pg.locator(".cal").count() == 0 and pg.locator(".dt").inner_text() == pg.evaluate("d => olDay(d)", third)
    saved(pg)
    assert cloud(pg)["date"] == third
    pg.locator(".dt").click()
    pg.locator(".date-other").click()
    pg.wait_for_selector(".cal .cal-g")
    in_view(pg)
    neat(pg, size is not WEB)
    assert pg.locator(".cal .d.has").count() == 0   # своя же дата точкой не помечена
    pg.locator(".cal .d:not(.out)", has_text="12").click()
    assert pg.evaluate("OL_EDITOR.doc().date") == third[:8] + "12"
    pg.locator(".hist-undo").click()
    assert pg.evaluate("OL_EDITOR.doc().date") == third
    pg.locator(".hist-undo").click()
    assert pg.evaluate("OL_EDITOR.doc().date") == was
    pg.locator(".dt").click()
    pg.keyboard.press("Escape")
    assert pg.locator(".cal").count() == 0 and pg.locator(".doc-t").is_visible()
    done(ctx, pg)


def test_calendar_moves_when_keyboard_closes(browser, base_url):
    """Android: пока клавиатура открыта, окно низкое; календарь помещается и в нём, а потом встаёт под дату."""
    ctx, pg = sheet(browser, base_url, ANDROID, "Текст")
    pg.set_viewport_size({"width": 412, "height": 480})
    put(pg, 1, 1)
    pg.locator(".dt").click()
    pg.locator(".date-other").click()
    in_view(pg)
    pg.set_viewport_size({"width": 412, "height": 915})
    pg.wait_for_function("document.querySelector('.cal').getBoundingClientRect().top > document.querySelector('.dt').getBoundingClientRect().bottom")
    in_view(pg)
    pg.set_viewport_size({"width": 700, "height": 330})   # лежа: календарь выше экрана, внутри — прокрутка
    pg.wait_for_function("document.querySelector('.cal').getBoundingClientRect().bottom <= innerHeight")
    in_view(pg)
    done(ctx, pg)


# ----- Картинка: ровная колонка и скрепка -----

COLUMN = """() => [...document.querySelectorAll('.ln.im')].map(l => { const x = l.querySelector('.x').getBoundingClientRect(), c = l.querySelector('.clip').getBoundingClientRect(), k = l.querySelector('.rm').getBoundingClientRect();
  const n = l.querySelector('.x').firstChild, t = [];   // только видимые знаки: пробел в конце строки браузер вывешивает за край
  if (n.nodeType === 3) [...n.data].forEach((c, i) => { if (c === ' ') return; const g = document.createRange(); g.setStart(n, i); g.setEnd(n, i + 1); t.push(g.getBoundingClientRect()); });
  return { left:x.left, w:x.width, gap:c.left - x.right, over:t.some(r => r.right > x.right + 1), cw:c.width, ch:c.height, rm:k.left - c.right, line:x.top + 18 - c.top - c.height / 2, mark:k.top + k.height / 2 - c.top - c.height / 2 }; })"""


@PHONES
def test_picture_text_is_an_even_column(browser, base_url, size):
    pics = ["Поле", "Посуда для незваного гостя и свеча у окна", LONG, "Достопримечательностинезабываемыеочень и тарелка", "", "С файлом"]
    ctx, pg = sheet(browser, base_url, size, *[{"type": "image", "text": t} for t in pics])
    b = pg.locator("[data-file]")
    label = lambda i: b.nth(i).get_attribute("aria-label")
    assert {label(i) for i in range(6)} == {"Прикрепить файл"} and "Прикрепить" not in pg.inner_text(".rows")
    was = pg.evaluate(COLUMN)
    # загрузка — на том же месте, ширина и высота строки те же
    pg.evaluate("() => { window.__h = CROSSPECT_FAKE_API.putSlideImage; CROSSPECT_FAKE_API.putSlideImage = async (...a) => { await new Promise(r => { window.__go = r; }); return window.__h(...a); }; }")
    with pg.expect_file_chooser() as f:
        b.nth(5).click()
    f.value.set_files(png(browser))
    pg.wait_for_selector(".clip.busy .r", state="visible")
    busy = pg.evaluate(COLUMN)
    assert label(5) == "Загружаю…" and b.nth(5).is_disabled() and pg.locator(".clip.busy .p").is_hidden()
    pg.wait_for_function("!!window.__go")
    pg.evaluate("__go()")
    pg.wait_for_selector(".clip.on")
    got = pg.evaluate(COLUMN)   # курсор в строке: крестик вместо значка
    assert label(5) == "Заменить файл" and "поле.png" not in pg.inner_text(".rows")
    assert pg.evaluate("getComputedStyle(document.querySelector('.clip.on')).backgroundColor") != pg.evaluate("getComputedStyle(document.querySelector('.clip')).backgroundColor")
    for st in (was, busy, got):
        assert {(round(c["left"]), round(c["w"], 1)) for c in st} == {(round(was[0]["left"]), round(was[0]["w"], 1))}, st
        assert all(not c["over"] and c["gap"] >= 0 and c["cw"] >= 36 and c["ch"] >= 36 and c["rm"] >= 0 and abs(c["line"]) < 1 and abs(c["mark"]) < 1 for c in st), st
    # нажатие выбирает другой файл
    old = rows(pg)[6]["imageId"]
    pg.evaluate("() => { CROSSPECT_FAKE_API.putSlideImage = window.__h; }")
    with pg.expect_file_chooser() as f:
        b.nth(5).click()
    f.value.set_files(png(browser, 300, 300))
    pg.wait_for_function("id => OL_EDITOR.doc().rows[6].imageId !== id", arg=old)
    neat(pg, True)
    dom_ok(pg)
    done(ctx, pg)


@PHONES
def test_other_slides_have_even_text_too(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, *[{"type": k, "text": LONG} for k in ("video", "note", "thesis", "quote", "image")])
    got = pg.evaluate("""() => [...document.querySelectorAll('.ln:not(.sp) .x')].map(x => { const r = x.getBoundingClientRect(), k = x.closest('.ln').querySelector('.rm').getBoundingClientRect(); return [r.left, r.width, k.left >= r.right]; })""")
    video, note, thesis, quote, image = got   # у цитаты слева полоса: текст правее на 16 px
    assert all(g[2] for g in got), got
    assert thesis == [note[0] + 30, note[1] - 30, True]   # слева значок (этап 11.6)
    assert video == [note[0] + 30, note[1] - 30, True]   # одно поле, «Комментария» нет (этап 11.12)
    assert image == [note[0] + 30, note[1] - 120, True]   # «Комментарий» и скрепка
    assert quote == [note[0] + 16, note[1] - 16, True]
    done(ctx, pg)


def test_picture_on_computer_has_a_clip_in_narrow_window(browser, base_url):
    """Слайд рядом — скрепки у строки нет, картинку ставят под слайдом; в узком окне слайда не видно — скрепка у строки."""
    ctx, pg = sheet(browser, base_url, WEB, {"type": "image", "text": "Поле"})
    assert pg.locator("[data-file]").count() == 0
    pg.set_viewport_size({"width": 700, "height": 800})
    pg.wait_for_selector("[data-file]")
    assert pg.locator("[data-file]").get_attribute("aria-label") == "Прикрепить файл" and pg.locator(".clip svg").is_visible() and pg.locator("[data-file]").inner_text() == ""   # скрепка, как на телефоне (этап 11.6)
    with pg.expect_file_chooser() as f:
        pg.locator("[data-file]").click()
    f.value.set_files(png(browser))
    pg.wait_for_selector(".clip.on svg")
    assert pg.locator("[data-file]").get_attribute("aria-label") == "Заменить файл"
    done(ctx, pg)


@PHONES
def test_picture_in_view_shows_clip_on_phone(browser, base_url, size):
    ctx, pg = start(browser, base_url, size, open=OPEN, edit=False,
                    outlines=[outline("a", status="ready", rows=T({"type": "image", "text": "Поле", "imageId": "i1", "w": 9, "h": 5, "file": "поле.png"}, {"type": "image", "text": "Без файла"}))])
    assert pg.locator("[data-file]").count() == 0 and pg.locator("span.clip").count() == 1
    assert pg.locator("span.clip").is_visible() and pg.locator("span.clip").get_attribute("aria-label") == "Файл прикреплён"
    ctx.close()


# ----- Курсор после вставки слайда -----

def state(pg):
    """[строка, место], виден ли ряд вариантов"""
    pg.wait_for_timeout(60)
    return caret(pg), pg.locator("#opts").is_visible()


@SIZES
def test_after_splash_caret_goes_to_text(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Начало", "", "Дальше текст")
    put(pg, 2, 0)
    add(pg, "splash")
    assert state(pg) == ([3, 0], False) and kinds(pg) == ["splash", "text", "splash", "text"]
    pg.keyboard.type("А ")
    assert lines(pg) == ["Начало", "А Дальше текст"]
    # ниже пустая строка — в неё, без ряда; Enter в ней ряд открывает, а строк не добавляет
    pg.locator(".hist-undo").click()
    pg.locator(".hist-undo").click()
    assert kinds(pg) == ["splash", "text", "text", "text"]
    dom_ok(pg)
    done(ctx, pg)


@SIZES
def test_after_splash_at_the_end_new_line_without_options(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Начало", "")
    put(pg, 2, 0)
    add(pg, "splash")
    assert state(pg) == ([3, 0], False) and kinds(pg) == ["splash", "text", "splash", "text"]
    pg.keyboard.press("Enter")
    assert state(pg) == ([3, 0], True) and len(rows(pg)) == 4
    # отмена — один шаг: и слайд, и строка под ним; повтор — то же без ряда
    pg.locator(".hist-undo").click()
    assert solid(pg) == ["splash", "text"]
    pg.locator(".hist-redo").click()
    assert solid(pg) == ["splash", "text", "splash"]
    pg.locator(".ln.sp .fix").last.click()
    pg.keyboard.press("Enter")
    assert kinds(pg)[-2:] == ["splash", "text"]
    n = len(rows(pg)) - 1
    # следующий слайд сразу под ним: Enter, выбор, ниже — ничего
    put(pg, n, 0)
    if pg.locator("#opts").is_hidden():
        pg.locator(".rows .ln").nth(n).click()
    assert state(pg)[1]
    add(pg, "splash")
    assert state(pg) == ([n + 1, 0], False)
    pg.keyboard.type("Текст")
    pg.keyboard.press("Enter")
    assert state(pg) == ([n + 2, 0], True) and kinds(pg)[-3:] == ["splash", "text", "text"]   # обычный Enter — ряд, как раньше
    done(ctx, pg)


@SIZES
def test_touch_opens_options_in_quiet_line(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Начало", {"type": "image", "text": "Карта"}, "")
    put(pg, 2, 5)
    pg.keyboard.press("Enter")
    assert state(pg) == ([3, 0], False) and len(rows(pg)) == 4
    ln = pg.locator(".rows .ln").nth(3)
    ln.click() if size is WEB else ln.tap()
    assert state(pg) == ([3, 0], True)
    done(ctx, pg)


@SIZES
@pytest.mark.parametrize("kind", ["quote", "image", "video", "note"])
def test_enter_closes_slide(browser, base_url, size, kind):
    ctx, pg = sheet(browser, base_url, size, "", "Дальше текст", {"type": "thesis", "text": "Тезис"})
    put(pg, 1, 0)
    add(pg, kind)
    pg.keyboard.type("Слова")
    pg.keyboard.press("Enter")
    if kind == "quote":
        pg.keyboard.press("Enter")
        pg.keyboard.press("Enter")
    assert state(pg) == ([2, 0], False) and kinds(pg) == ["splash", kind, "text", "thesis"]
    # ниже слайд — между ними новая строка, тоже без ряда
    put(pg, 2, 0)
    pg.evaluate("OL_EDITOR.undo()")
    ctx.close()
    ctx, pg = sheet(browser, base_url, size, {"type": kind, "text": "Слова"}, {"type": "thesis", "text": "Тезис"})
    put(pg, 1, 5)
    for _ in range(3 if kind == "quote" else 1):
        pg.keyboard.press("Enter")
    assert state(pg) == ([2, 0], False) and kinds(pg) == ["splash", kind, "text", "thesis"]
    saved(pg)
    assert [r["type"] for r in cloud(pg)["rows"]] == ["splash", kind, "thesis"]   # пустая строка — только на листе
    pg.keyboard.type("Между")
    assert lines(pg) == ["Между"] and solid(pg) == ["splash", kind, "text", "thesis"]
    pg.locator(".hist-undo").click()
    assert solid(pg) == ["splash", kind, "thesis"]
    dom_ok(pg)
    done(ctx, pg)


@SIZES
def test_enter_closes_scripture(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "", "Дальше текст")
    put(pg, 1, 0)
    add(pg, "scripture")
    pg.wait_for_selector(".stp button")
    keys(pg, "мк 4 3")
    pg.wait_for_selector(".op .v p")
    pg.keyboard.press("Enter")   # после стиха — пустая строка внутри блока (этап 11.11)
    pg.wait_for_function("!!TX_ROWS.blank && !document.querySelector('.bar')")
    assert pg.locator("#opts").is_hidden() and kinds(pg)[:2] == ["splash", "scripture"]
    pg.keyboard.press("Enter")   # ещё раз — в текст проповеди, без ряда
    pg.wait_for_function("!TX_ROWS.blank")
    assert state(pg) == ([2, 0], False) and kinds(pg) == ["splash", "scripture", "text"]
    done(ctx, pg)


@SIZES
def test_slide_from_selection_leaves_caret_in_text(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "До главное После", "Ин 3:16", "Конец")
    pick(pg, 1, 3, 1, 10)
    add(pg, "thesis")
    assert state(pg) == ([3, 0], False) and lines(pg) == ["До", "После", "Ин 3:16", "Конец"] and rows(pg)[2]["text"] == "главное"
    pg.locator(".hist-undo").click()
    assert lines(pg) == ["До главное После", "Ин 3:16", "Конец"]
    pick(pg, 3, 0, 3, 5)
    add(pg, "note")
    assert state(pg) == ([4, 0], False) and kinds(pg) == ["splash", "text", "text", "note", "text"] and rows(pg)[4]["text"] == ""
    pg.locator(".hist-undo").click()
    assert solid(pg) == ["splash", "text", "text", "text"]
    pick(pg, 2, 0, 2, 7)
    add(pg, "scripture")
    assert state(pg) == ([4, 0], False)
    pg.wait_for_function("OL_EDITOR.doc().rows[3].verses.length === 1")
    assert state(pg) == ([4, 0], False) and [k for k in kinds(pg) if k != "text"] == ["splash", "scripture"] and lines(pg)[:2] == ["До главное После", "Ин 3:16"]
    dom_ok(pg)
    done(ctx, pg)


@SIZES
def test_title_enter_goes_to_text(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Текст")
    pg.locator(".doc-t").click()
    pg.keyboard.press("Enter")
    assert state(pg) == ([1, 0], False) and lines(pg) == ["Текст"]
    done(ctx, pg)


# ----- Тема: выбор — в «⋯» вкладки «Текст» -----

def look(pg):
    return pg.evaluate("[document.documentElement.dataset.theme, getComputedStyle(document.body).colorScheme !== 'dark' && getComputedStyle(document.body).backgroundColor !== 'rgb(14, 14, 14)']")


@SIZES
@pytest.mark.parametrize("system", ["light", "dark"])
def test_theme_choice(browser, base_url, size, system):
    own, other, name = (["light", True], ["dark", False], "Тёмная") if system == "light" else (["dark", False], ["light", True], "Светлая")
    ctx, pg = sheet(browser, base_url, size, "Текст", color_scheme=system)
    assert look(pg) == own
    pg.locator(".hd-more").click()
    assert texts(pg, ".theme-g button") == ["Как в системе", "Светлая", "Тёмная"] and texts(pg, ".theme-g [aria-checked=true]") == ["Как в системе"]
    pg.locator(".theme-g button", has_text=name).click()
    assert look(pg) == other and texts(pg, ".theme-g [aria-checked=true]") == [name] and lines(pg) == ["Текст"]
    # после перезагрузки тема стоит до первой отрисовки: ещё до появления <body>
    ctx.add_init_script("new MutationObserver((m, o) => { if (document.body){ window.__first = document.documentElement.dataset.theme; o.disconnect(); } }).observe(document, { childList:true, subtree:true })")
    pg.reload()
    pg.wait_for_selector(".doc-t")
    assert pg.evaluate("__first") == other[0] and look(pg) == other
    # «Как в системе» снова следит за системой
    pg.locator(".hd-more").click()
    pg.locator(".theme-g button").first.click()
    assert look(pg) == own and pg.evaluate("localStorage.getItem('ol-theme')") is None
    pg.emulate_media(color_scheme="dark" if system == "light" else "light")
    pg.wait_for_function("t => document.documentElement.dataset.theme === t", arg=other[0])
    done(ctx, pg)


def test_theme_without_storage(browser, base_url):
    """Хранилище закрыто: тема меняется до перезагрузки, форма работает."""
    ctx, pg = sheet(browser, base_url, WEB, "Текст")
    pg.evaluate("() => { Storage.prototype.setItem = () => { throw new Error('нет'); }; THEME.set('dark'); }")
    assert look(pg) == ["dark", False]
    ctx.close()
