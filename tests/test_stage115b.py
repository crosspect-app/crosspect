"""Этап 11.5, пункты 7 и 8: на компьютере — лист на сером фоне, «Мои конспекты» и «Слайды» по бокам; автор цитаты под текстом, вид в цитате и вне её один."""
import pytest

from test_bible import built  # noqa: F401  (тексты переводов: data/bible)
from test_stage112 import YEAR, done, outline, start, texts
from test_stage113 import ANDROID, IPHONE, OPEN, T, add, caret, cloud, dom_ok, lines, neat, put, ready, rows, saved

W = lambda w, h=900: {"viewport": {"width": w, "height": h}}
BIG = pytest.mark.parametrize("size", [W(1920, 1080), W(1440), W(1100, 800)], ids=["1920", "1440", "1100"])
THEME = pytest.mark.parametrize("theme", ["light", "dark"])
ALL = pytest.mark.parametrize("size", [W(1440), IPHONE, ANDROID, dict(IPHONE, viewport={"width": 360, "height": 740})], ids=["1440", "iphone", "android", "360"])
P = "Недоверие защищает нас от обмана, но вместе с ним закрывает и от людей. Мы проходим мимо не потому, что злы, а потому, что устали бояться. " * 3
Q = {"type": "quote", "text": "Быть незваным и всё же принятым", "first": "Иван", "last": "Петров"}
SLIDES = [P, {"type": "scripture", "lang": "ru", "book": 41, "chapter": 4, "sel": [3, 4], "verses": [{"num": "3", "text": "вот, вышел сеятель"}, {"num": "4", "text": "и, когда сеял"}]}, P,
          {"type": "thesis", "text": "Бог сеет щедро,\nне выбирая почву"}, P, Q, {"type": "note", "text": "Музыка"}, P, {"type": "image", "text": "Поле"}, P, {"type": "video", "text": "", "url": "https://youtu.be/x"}, P,
          {"type": "free", "text": ""}, {"type": "splash"}]
NAMES = ["Заставка", "Марка 4:3–4", "Бог сеет щедро, не выбирая почву", "Цитата · Петров", "Поле", "Видео", "Другое", "Заставка"]


def book(n=3, **kw):
    """a — открытый, со слайдами; остальные — раньше по дате."""
    return [outline("a", "Милосердие", date=f"{YEAR}-12-27", rows=T(*SLIDES), **kw)] + [
        outline(f"b{i}", f"Конспект {i}", date=f"{YEAR}-11-{28 - i:02d}", status="ready" if i == 1 else "work", rows=T(f"Текст {i}", Q)) for i in range(1, n)]


def desk(browser, base_url, size, outs=None, **kw):
    ctx, pg = start(browser, base_url, size, outlines=outs or book(), hash=OPEN, **kw)
    ready(pg)
    return ctx, pg


box = lambda pg, sel: pg.locator(sel).first.bounding_box()
rgb = lambda pg, sel: pg.evaluate("s => getComputedStyle(document.querySelector(s)).backgroundColor", sel)
lum = lambda c: sum(int(x) for x in c[4:-1].split(","))
opened = lambda pg: pg.wait_for_function("document.querySelector('.tgl').getAttribute('aria-expanded') === 'true'")
here = lambda pg: texts(pg, ".plan .on i")


# ----- Расположение -----

@BIG
@THEME
def test_sheet_on_desk(browser, base_url, size, theme):
    ctx, pg = desk(browser, base_url, size, color_scheme=theme)
    w = size["viewport"]["width"]
    neat(pg, False)
    s, scr = box(pg, ".sheet"), box(pg, ".scr")
    assert s["width"] <= 860 and box(pg, ".rows")["width"] >= 720 and s["x"] >= scr["x"] and s["x"] + s["width"] <= scr["x"] + scr["width"]
    desk_c, sheet_c = rgb(pg, ".cols"), rgb(pg, ".sheet")
    assert desk_c != sheet_c and lum(sheet_c) > lum(desk_c) and rgb(pg, ".hd") == sheet_c
    assert texts(pg, ".plan .lst span") == NAMES and texts(pg, ".plan i") == [str(i + 1) for i in range(len(NAMES))]
    assert box(pg, ".plan")["x"] >= s["x"] + s["width"]
    if w >= 1280:
        assert texts(pg, ".mine b") == ["Милосердие", "Конспект 1", "Конспект 2"] and texts(pg, ".mine .on b") == ["Милосердие"]
        assert texts(pg, ".mine .ready") == ["Готово"] and box(pg, ".mine")["x"] + box(pg, ".mine")["width"] <= s["x"]
        assert pg.evaluate("getComputedStyle(document.querySelector('.mine .ready')).color !== getComputedStyle(document.querySelector('.mine .work')).color")
    else:
        assert pg.locator(".mine b").first.is_hidden() and pg.locator(".tgl").is_visible()
    done(ctx, pg)


@pytest.mark.parametrize("w", [1920, 1536, 1440, 1400, 1399, 1366, 1280, 1279, 1152, 1100, 1096, 1095, 1024, 890, 889, 880, 819])
def test_no_horizontal_scroll(browser, base_url, w):
    """Ширины окна, в том числе при масштабе 125 % (1920 → 1536, 1440 → 1152, 1100 → 880, 1024 → 819)."""
    ctx, pg = desk(browser, base_url, W(w, 760))
    neat(pg, False)
    assert box(pg, ".rows")["width"] >= 720
    assert pg.evaluate("[...document.querySelectorAll('.scr,.lst')].filter(n => getComputedStyle(n).visibility === 'visible').every(n => n.scrollWidth <= n.clientWidth)")
    assert pg.locator(".mine b").first.is_visible() == (w >= 1280) and pg.locator(".plan").is_visible() == (w >= 1096) and pg.locator(".tgl").is_visible() == (w >= 890)
    done(ctx, pg)


@pytest.mark.parametrize("size", [IPHONE, ANDROID, dict(IPHONE, viewport={"width": 932, "height": 430}), dict(IPHONE, viewport={"width": 834, "height": 1194}), dict(IPHONE, viewport={"width": 1024, "height": 1366})],
                         ids=["iphone", "android", "боком", "ipad", "ipad-pro"])
def test_phone_and_upright_tablet_as_before(browser, base_url, size):
    ctx, pg = desk(browser, base_url, size)
    assert pg.locator(".side").first.is_hidden() and pg.locator(".plan").is_hidden()
    assert rgb(pg, ".hd") == "rgb(247, 246, 243)" and rgb(pg, ".sheet") == "rgba(0, 0, 0, 0)" and box(pg, ".doc")["width"] <= 720 and box(pg, ".scr")["x"] == 0
    neat(pg, size in (IPHONE, ANDROID))
    done(ctx, pg)


@BIG
def test_hide_mine(browser, base_url, size):
    ctx, pg = desk(browser, base_url, size)
    put(pg, 1, 5)
    s, b, text, pw = box(pg, ".sheet"), box(pg, ".tgl"), pg.locator(".tgl"), box(pg, ".plan")["width"]
    wide = size["viewport"]["width"] >= 1280
    assert text.get_attribute("aria-label") == ("Скрыть конспекты" if wide else "Показать конспекты")
    text.click()
    pg.wait_for_timeout(500)
    assert box(pg, ".tgl") == b
    if wide:   # колонка свернулась: лист левее, «Слайды» шире
        n, q = box(pg, ".sheet"), box(pg, ".plan")
        assert n["x"] < s["x"] - 80 and n["width"] >= s["width"] and q["width"] > pw + 40 and n["x"] + n["width"] <= q["x"]
        assert abs(q["x"] + q["width"] - size["viewport"]["width"]) < 1
        neat(pg, False)
    else:
        assert box(pg, ".sheet") == s
    assert pg.locator(".mine b").first.is_visible() != wide
    assert text.get_attribute("aria-label") == ("Показать конспекты" if wide else "Скрыть конспекты")
    assert caret(pg) == [1, 5] and pg.evaluate("document.activeElement.className") == "rows"
    if wide:   # выбор помнит браузер
        pg.reload()
        ready(pg)
        assert pg.locator(".mine b").first.is_hidden() and pg.locator(".mine .add").is_hidden() and box(pg, ".sheet") == n
        text.click()
        pg.wait_for_timeout(500)
        assert pg.locator(".mine b").first.is_visible() and box(pg, ".sheet") == s
    else:      # поверх листа; касание мимо закрывает, курсор на месте
        neat(pg, False)
        pg.mouse.click(s["x"] + s["width"] - 60, s["y"] + 300)
        pg.wait_for_timeout(300)
        assert pg.locator(".mine b").first.is_hidden() and caret(pg) == [1, 5]
        text.click()
        opened(pg)
        pg.keyboard.press("Escape")
        assert text.get_attribute("aria-expanded") == "false"
        text.click()
        pg.locator(".mine a").nth(1).click()
        pg.wait_for_function("OL_EDITOR.doc() && OL_EDITOR.doc().title === 'Конспект 1'")
        assert text.get_attribute("aria-expanded") == "false"
    done(ctx, pg)


def test_hide_mine_without_storage(browser, base_url):
    ctx, pg = desk(browser, base_url, W(1440))
    pg.evaluate("() => { Storage.prototype.setItem = () => { throw new Error('нет'); }; }")
    pg.locator(".tgl").click()
    assert pg.evaluate("document.documentElement.classList.contains('mine-off')")
    ctx.close()


# ----- Мои конспекты -----

def test_switch_keeps_edits_and_panel(browser, base_url):
    ctx, pg = desk(browser, base_url, W(1440, 700), outs=book(28))
    put(pg, 1, 0)
    pg.keyboard.type("Новое ")
    pg.evaluate("""() => { const l = document.querySelector('.mine .lst'); l.scrollTop = 500; window.__l = l; window.__top = l.scrollTop; window.__gone = 0;
      new MutationObserver(m => m.forEach(x => { window.__gone += x.removedNodes.length; })).observe(l, { childList:true });
      const look = () => { if (!l.isConnected || l.scrollTop !== window.__top || !l.offsetHeight) window.__gone += 100; if (!window.__stop) requestAnimationFrame(look); }; look(); }""")
    assert pg.evaluate("__top") > 300
    pg.locator(".mine a", has_text="Конспект 12").click()   # облако записать не успело
    pg.wait_for_function("OL_EDITOR.doc() && OL_EDITOR.doc().title === 'Конспект 12'")
    assert texts(pg, ".mine .on b") == ["Конспект 12"] and lines(pg) == ["Текст 12"] and texts(pg, ".plan .lst span") == ["Заставка", "Цитата · Петров"]
    pg.wait_for_timeout(300)
    pg.evaluate("window.__stop = true")
    assert pg.evaluate("[__gone, __l === document.querySelector('.mine .lst')]") == [0, True]
    pg.wait_for_function("fakeCloud.db().outlines.a.rows[1].text.startsWith('Новое ')")
    pg.go_back()
    pg.wait_for_function("OL_EDITOR.doc() && OL_EDITOR.doc().title === 'Милосердие'")
    assert lines(pg)[0].startswith("Новое ") and texts(pg, ".mine .on b") == ["Милосердие"]
    done(ctx, pg)


def test_panel_follows_title_date_status(browser, base_url):
    ctx, pg = desk(browser, base_url, W(1440))
    pg.locator(".doc-t").click()
    pg.keyboard.press("End")
    pg.keyboard.type(" и суд")
    pg.wait_for_function("document.querySelector('.mine .on b').textContent === 'Милосердие и суд'")
    pg.locator(".st [data-st=ready]").click()
    pg.wait_for_function("document.querySelector('.mine .on .ready')")
    pg.locator(".dt").click()
    pg.locator(".date-other").click()
    pg.locator(".cal-nav button").first.click()
    pg.locator(".cal .d:not(.out)", has_text="14").click()
    pg.wait_for_function("document.querySelector('.mine .on span').textContent.includes('14')")
    want = pg.evaluate("olList(OL.cur.o).map(olTitle)")
    assert texts(pg, ".mine b") == want
    saved(pg)
    assert texts(pg, ".mine b") == want and pg.evaluate("olList().map(olTitle)") == want   # тот же порядок, что в списке
    pg.locator(".back").click()
    pg.wait_for_selector(".list")
    assert texts(pg, ".list .r-t") == want
    done(ctx, pg)


def test_new_outline_from_panel(browser, base_url):
    ctx, pg = desk(browser, base_url, W(1440))
    b = pg.locator(".mine .add")
    assert b.get_attribute("aria-label") == "Новый конспект"
    b.click()
    assert pg.locator("dialog h2").inner_text() == "Новый конспект"
    assert pg.evaluate(f"CAL.taken().has('{YEAR}-12-27')")   # дата открытого конспекта тоже занята
    pg.locator("[name=title]").fill("Свежий")
    pg.locator("dialog [type=submit]").click()
    pg.wait_for_function("OL_EDITOR.doc() && OL_EDITOR.doc().title === 'Свежий'")
    pg.wait_for_function("document.querySelector('.mine .on b').textContent === 'Свежий'")
    assert pg.locator(".mine a").count() == 4
    done(ctx, pg)


@THEME
def test_foreign_outline_same_sheet(browser, base_url, theme):
    outs = book() + [outline("e1", "Свой", owner="e@x.pl")]
    ctx, pg = start(browser, base_url, W(1440), user={"email": "e@x.pl", "name": "Е"}, members={"e@x.pl": {"role": "editor"}}, outlines=[dict(outs[0], status="ready")] + outs[1:], hash=OPEN, color_scheme=theme)
    pg.wait_for_selector(".doc-t")
    assert texts(pg, ".mine b") == ["Свой"] and pg.locator(".mine .on").count() == 0 and texts(pg, ".plan .lst span") == NAMES
    assert pg.locator(".au, [data-f]").count() == 0 and texts(pg, ".sig") == ["Иван ПЕТРОВ"]
    s, x = pg.evaluate("() => { const g = document.createRange(); g.selectNodeContents(document.querySelector('.sig')); return [g.getBoundingClientRect().left, document.querySelector('.qu .x').getBoundingClientRect().left]; }")
    assert abs(s - x) < 1
    pg.locator(".plan button").nth(3).click()
    pg.wait_for_function("document.querySelector('.scr').scrollTop > 100")
    neat(pg, False)
    pg.locator(".mine a").click()
    pg.wait_for_function("OL_EDITOR.doc() && OL_EDITOR.doc().title === 'Свой'")
    ctx.close()


# ----- Слайды -----

@BIG
@pytest.mark.parametrize("motion", ["reduce", "no-preference"])
def test_slide_click_scrolls_and_marks(browser, base_url, size, motion):
    ctx, pg = desk(browser, base_url, size, reduced_motion=motion)
    put(pg, 1, 7)
    doc = pg.evaluate("JSON.stringify(OL_EDITOR.doc())")
    assert here(pg) == ["1"]
    b = pg.locator(".plan button")
    b.nth(3).click()
    assert pg.locator(".ln.qu.hit").count() == 1 and here(pg) == ["4"]
    pg.wait_for_function("(() => { const w = document.querySelector('.scr'), n = document.querySelector('.ln.qu').getBoundingClientRect().top - w.getBoundingClientRect().top; return n >= 0 && n < 100 || w.scrollTop >= w.scrollHeight - w.clientHeight - 2; })()")
    pg.wait_for_timeout(150)
    assert here(pg) == ["4"]
    pg.wait_for_selector(".ln.hit", state="detached")
    b.last.click()   # до верха не достаёт — всё равно выделен он
    pg.wait_for_timeout(900)
    assert here(pg) == ["8"]
    # курсор на месте, правок нет
    assert caret(pg) == [1, 7] and pg.evaluate("document.activeElement.className") == "rows" and pg.evaluate("JSON.stringify(OL_EDITOR.doc())") == doc and pg.locator("#ok").get_attribute("data-k") == "ok"
    # прокрутка: текущий меняется по порядку, от первого до последнего
    seen = []
    for k in range(0, 21):
        pg.evaluate("k => { const w = document.querySelector('.scr'); w.scrollTop = (w.scrollHeight - w.clientHeight) * k / 20; }", k)
        pg.wait_for_timeout(60)
        seen.append(int(here(pg)[0]))
    assert seen[0] == 1 and seen[-1] == 8 and seen == sorted(seen) and len(set(seen)) >= 5, seen
    done(ctx, pg)


@BIG
def test_caret_marks_slide(browser, base_url, size):
    ctx, pg = desk(browser, base_url, size)
    for i, want in ((4, "3"), (5, "3"), (7, "4"), (1, "1"), (9, "5")):   # тезис, текст под ним, заметка после цитаты, начало, картинка
        put(pg, i, 0)
        pg.wait_for_timeout(100)
        assert here(pg) == [want], i
    pg.locator("[data-f=last]").click()
    assert here(pg) == ["4"]
    put(pg, 10, 5)
    pg.locator(".rows .ln").nth(10).scroll_into_view_if_needed()
    pg.wait_for_timeout(400)
    for _ in range(3):   # лист идёт за курсором — выделен слайд курсора
        pg.keyboard.type("слово " * 8)
    pg.wait_for_timeout(400)
    assert here(pg) == ["5"]
    pg.locator(".plan button").nth(1).click()
    pg.wait_for_timeout(900)
    assert here(pg) == ["2"]
    pg.evaluate("document.querySelector('.scr').scrollTop = 0")   # прокрутили сами — слайд на экране
    pg.wait_for_timeout(150)
    assert here(pg) == ["1"]
    done(ctx, pg)


def test_slides_follow_edits(browser, base_url):
    ctx, pg = desk(browser, base_url, W(1440), outs=[outline("a", rows=T("Текст", {"type": "quote", "text": "Слова"}, ""))])
    assert texts(pg, ".plan .lst span") == ["Заставка", "Цитата"]
    pg.locator("[data-f=last]").click()
    pg.keyboard.type("Льюис")
    pg.wait_for_function("document.querySelector('.plan button:last-child').textContent === '2Цитата · Льюис'")
    put(pg, 3, 0)
    add(pg, "thesis")
    pg.wait_for_function("document.querySelectorAll('.plan button').length === 3")
    assert texts(pg, ".plan .lst span")[-1] == "Тезис"
    pg.keyboard.type("Бог <b>щедр")
    pg.wait_for_function("document.querySelector('.plan button:last-child span').textContent === 'Бог <b>щедр'")
    pg.locator(".hist").first.click()
    pg.locator(".hist").first.click()
    pg.wait_for_function("document.querySelectorAll('.plan button').length === 2")
    done(ctx, pg)


def test_typing_is_fast_on_300_lines(browser, base_url):
    many = [x for i in range(150) for x in (f"Абзац {i}. " + P[:120], {"type": "thesis", "text": f"Тезис {i}"})]
    ctx, pg = desk(browser, base_url, W(1440), outs=[outline("a", rows=T(*many))] + book(30)[1:])
    assert pg.locator(".plan button").count() == 151
    put(pg, 1, 0)
    ms = pg.evaluate("""() => { let paint = 0, max = 0; const t0 = performance.now();
      for (let i = 0; i < 40; i++){ const t = performance.now(); document.execCommand('insertText', false, 'а'); max = Math.max(max, performance.now() - t); }
      const all = performance.now() - t0, p = performance.now(); OL_PANELS.paint(); return [all / 40, performance.now() - p]; }""")
    assert ms[0] < 50 and ms[1] < 120, ms
    pg.wait_for_timeout(300)
    assert lines(pg)[0].startswith("а" * 40)
    dom_ok(pg)
    done(ctx, pg)


# ----- Щелчки по листу и по фону -----

@BIG
def test_click_below_text_and_on_desk(browser, base_url, size):
    ctx, pg = desk(browser, base_url, size, outs=[outline("a", rows=T("Первая", "Последняя"))])
    put(pg, 1, 2)
    s, scr = box(pg, ".sheet"), box(pg, ".scr")
    pg.mouse.click(scr["x"] + 1, s["y"] + 200)            # серый фон слева от листа
    pg.mouse.click(s["x"] + 200, s["y"] - 10)              # над листом
    pl = box(pg, ".plan")
    pg.mouse.click(pl["x"] + 40, pl["y"] + pl["height"] - 20)
    assert caret(pg) == [1, 2] and pg.evaluate("document.activeElement.className") == "rows"
    pg.mouse.click(s["x"] + 200, s["y"] + s["height"] - 40)   # лист ниже текста
    assert caret(pg) == [2, 9]
    pg.mouse.click(s["x"] + 6, box(pg, ".rows .ln:nth-of-type(3)")["y"] + 15)   # поле листа сбоку от строки
    assert caret(pg)[0] in (1, 2)
    done(ctx, pg)


@BIG
def test_options_bar_and_date_stay_on_sheet(browser, base_url, size):
    ctx, pg = desk(browser, base_url, size, outs=[outline("a", rows=T("Первая", ""))])
    s = box(pg, ".sheet")
    inside = lambda b: b["x"] >= s["x"] and b["x"] + b["width"] <= s["x"] + s["width"]
    put(pg, 2, 0)
    pg.wait_for_selector("#opts [data-add=note]")
    o, ln = box(pg, "#opts"), box(pg, ".rows .ln.cur")
    assert inside(o) and abs(o["y"] - ln["y"]) < 1 and abs(o["x"] - ln["x"] - 10) < 1
    add(pg, "scripture")
    pg.wait_for_selector(".stp button")
    assert inside(box(pg, ".box.op"))
    pg.wait_for_function("document.querySelectorAll('.plan button').length === 2")
    assert texts(pg, ".plan .lst span") == ["Заставка", "Писание"]
    pg.keyboard.press("Escape")
    pg.locator(".dt").click()
    c, d = box(pg, ".cal"), box(pg, ".dt")
    assert c["y"] > d["y"] and abs(c["x"] - d["x"]) < 2
    neat(pg, False)
    done(ctx, pg)


# ----- Цитата -----

GEO = """() => [...document.querySelectorAll('.ln.qu')].map(l => [l, l.querySelector('.x'), ...l.querySelectorAll('.who,.au,.nm,.nm input')].map(n => { const r = n.getBoundingClientRect(), t = document.querySelector('.rows').getBoundingClientRect(); return [r.left, r.top - t.top, r.width, r.height].map(v => Math.round(v * 100) / 100); }))"""
LONG = ("Александр-Константин Вениаминович", "Рождественский-Преображенский-Задунайский")


@ALL
@THEME
def test_quote_geometry_is_the_same(browser, base_url, size, theme):
    who = [("Иван", "Петров"), ("", ""), ("Августин", ""), ("", "Сперджен"), LONG, ("Щ" * 100, "Ы" * 100)]
    ctx, pg = desk(browser, base_url, size, color_scheme=theme, outs=[outline("a", rows=T("Текст", *[{"type": "quote", "text": "Слова", "first": f, "last": s} for f, s in who]))])
    tel = size["viewport"]["width"] < 800
    put(pg, 1, 0)
    pg.wait_for_timeout(300)
    was = pg.evaluate(GEO)
    assert pg.evaluate("[...document.querySelectorAll('.au')].every(a => getComputedStyle(a).backgroundColor === 'rgba(0, 0, 0, 0)')")
    clear = "i => [...document.querySelectorAll('.ln.qu')[i].querySelectorAll('input')].map(n => getComputedStyle(n, '::placeholder').color)"
    for i, (f, s) in enumerate(who):
        for go in (lambda: put(pg, i + 2, 3), lambda: pg.locator("[data-f=first]").nth(i).click(), lambda: pg.locator("[data-f=last]").nth(i).click()):
            go()
            pg.wait_for_timeout(260)
            assert pg.evaluate(GEO) == was, (f, s)
            assert pg.evaluate("[...document.querySelectorAll('.au')].map(a => getComputedStyle(a).backgroundColor !== 'rgba(0, 0, 0, 0)')") == [k == i for k in range(len(who))]
        neat(pg, tel)
    g = pg.evaluate("""() => [...document.querySelectorAll('.ln.qu')].map(l => { const x = l.querySelector('.x').getBoundingClientRect(), b = l.querySelector('.box').getBoundingClientRect(), i = [...l.querySelectorAll('input')].map(n => n.getBoundingClientRect());
      return { start:x.left - i[0].left, over:Math.max(i[0].right, i[1].right) - x.right, h:Math.min(i[0].height, i[1].height), row:i[0].top === i[1].top }; })""")
    assert all(abs(q["start"] - 10) < 1 and q["over"] <= 1 and q["h"] >= (36 if tel else 32) for q in g), g
    assert g[0]["row"] and len({r[2][3] for r in was[:4]}) == 1   # высота с автором и без него одна
    done(ctx, pg)


@ALL
def test_empty_names_show_only_in_active_quote(browser, base_url, size):
    ctx, pg = desk(browser, base_url, size, outs=[outline("a", rows=T("Текст", {"type": "quote", "text": "Слова"}, Q))])
    look = lambda: pg.evaluate("[...document.querySelectorAll('.ln.qu')].map(l => getComputedStyle(l.querySelector('input'), '::placeholder').color)")
    put(pg, 1, 0)
    pg.wait_for_timeout(300)
    assert look()[0] == "rgba(0, 0, 0, 0)"
    b = box(pg, "[data-f=first]")
    pg.mouse.click(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2)   # нажать на автора в неактивной цитате — сразу правка
    pg.wait_for_timeout(300)
    assert pg.evaluate("document.activeElement.dataset.f") == "first" and look()[0] != "rgba(0, 0, 0, 0)"
    assert pg.evaluate("getComputedStyle(document.activeElement.parentElement, '::before').backgroundColor") != "rgba(0, 0, 0, 0)"
    pg.locator("[data-f=last]").nth(1).click()
    assert pg.evaluate("document.activeElement.value") == "Петров" and pg.locator(".ln.cur [data-f=last]").input_value() == "Петров"
    done(ctx, pg)


@ALL
def test_author_grows_right_and_keys_work(browser, base_url, size):
    ctx, pg = desk(browser, base_url, size, outs=[outline("a", rows=T({"type": "quote", "text": "Слова"}, "Дальше"))])
    f = lambda: pg.evaluate("[document.activeElement.dataset.f || '', document.activeElement.value === undefined ? -1 : document.activeElement.selectionStart]")
    put(pg, 1, 5)
    pg.keyboard.press("Enter")
    assert f() == ["first", 0]
    pg.keyboard.type("Клайв")
    a = box(pg, ".au")
    pg.keyboard.type(" Стейплз")
    b = box(pg, ".au")
    assert a["x"] == b["x"] and b["width"] > a["width"] and a["y"] == b["y"] and a["height"] == b["height"]
    assert pg.evaluate("[...document.querySelectorAll('.nm input')].every(i => i.scrollLeft === 0)")   # буквы не уезжают под край
    pg.keyboard.press("Enter")
    pg.keyboard.type("Льюис")
    assert pg.evaluate("(() => { const i = document.activeElement; return [i.scrollLeft, i.parentElement.dataset.v]; })()") == [0, "Льюис"]
    pg.keyboard.press("Home")
    pg.keyboard.press("ArrowLeft")
    assert f() == ["first", 13]
    pg.keyboard.press("ArrowRight")
    assert f() == ["last", 0]
    pg.keyboard.press("ArrowUp")
    assert caret(pg) == [1, 5]
    pg.keyboard.press("ArrowDown")
    assert f() == ["first", 0]
    pg.keyboard.press("ArrowDown")
    assert caret(pg) == [2, 0]
    pg.keyboard.press("ArrowUp")
    assert f() == ["first", 0]
    pg.keyboard.press("Enter")
    pg.keyboard.press("Enter")
    assert caret(pg) == [2, 0]
    assert [rows(pg)[1][k] for k in ("first", "last")] == ["Клайв Стейплз", "Льюис"]
    saved(pg)
    assert cloud(pg)["rows"][1]["last"] == "Льюис"
    done(ctx, pg)
