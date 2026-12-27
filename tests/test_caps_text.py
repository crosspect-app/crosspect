"""27 декабря 2026: переключателя «Заглавными буквами» у текстов на слайде нет — вместо него «АА» на выделенном тексте."""
import json

import pytest

from conftest import cloud_page
from test_stage116 import GOOD, ME, MEMBERS, caret, done, opened, passage, record, sermon

UP = lambda s: '<span class="up">' + s + '</span>'
part = lambda html, **kw: dict({"kind": "text", "html": html, "align": "left", "scale": 90, "frame": True}, **kw)
thesis = lambda id, *parts: {"id": id, "type": "thesis", "speech": "", "parts": list(parts)}
quote = lambda id, text, **kw: dict({"id": id, "type": "quote", "speech": "", "text": text, "first": "Клайв", "last": "Льюис"}, **kw)
html = lambda pg, id="t1", i=0: pg.evaluate("([id, i]) => { const b = blockById(id); return b.type === 'quote' ? b.text : (b.parts || b.items)[i].html; }", [id, i])
norm = lambda pg, *bs: pg.evaluate("bs => JSON.parse(JSON.stringify(normalize({ v:2, blocks:bs }).blocks))", list(bs))


# ---------- Прежние конспекты ----------

@pytest.mark.parametrize("was, now", [
    ("Мысль", UP("Мысль")),
    ("• раз<br><br>2. <b>два <i>три</i></b>", UP("• раз") + "<br><br>" + UP("2. ") + "<b>" + UP("два ") + "<i>" + UP("три") + "</i></b>"),
    ("<b>раз<br>два</b>", "<b>" + UP("раз") + "<br>" + UP("два") + "</b>"),   # остальные теги — как были: слайд тот же
    ("<mark>цвет<br>дальше</mark> и <u>черта</u> &lt;b&gt;", "<mark>" + UP("цвет") + "<br>" + UP("дальше") + "</mark>" + UP(" и ") + "<u>" + UP("черта") + "</u>" + UP(" &lt;b&gt;")),
    ("Слово " + UP("агапе") + " тут", UP("Слово агапе тут")),   # без вложенных
    ("<b>с " + UP("жирным") + "</b>", "<b>" + UP("с жирным") + "</b>"),
    ("", ""),
])
def test_old_switch_becomes_formatting(page, was, now):
    scr = lambda caps: {"id": "s", "type": "scripture", "items": [{"kind": "line"}, dict(part(was), caps=caps)]}
    a = norm(page, thesis("t", part(was, caps=True)), scr(True), quote("q", was, caps=True))
    assert [a[0]["parts"][0]["html"], a[1]["items"][1]["html"], a[2]["text"]] == [now] * 3 and a[0]["text"] == now
    assert "caps" not in json.dumps(a) and norm(page, *a) == a   # повтор ничего не меняет
    assert (a[0]["parts"][0]["align"], a[0]["parts"][0]["scale"], a[0]["parts"][0]["frame"]) == ("left", 90, True)
    b = norm(page, thesis("t", part(was, caps=False)), scr(False), quote("q", was, caps=False), thesis("u", part(was)), quote("w", was))
    assert [b[0]["parts"][0]["html"], b[1]["items"][1]["html"], b[2]["text"], b[3]["parts"][0]["html"], b[4]["text"]] == [was] * 5 and "caps" not in json.dumps(b)


def test_first_version_file(page):
    a = norm(page, {"id": "a", "type": "thesis", "text": "Мысль"}, {"id": "b", "type": "thesis", "text": "Мысль", "caps": False}, {"id": "c", "type": "scripture2", "ref": "Иоанна 3:16", "verses": [], "showNote": True, "note": "Слово"})
    assert [a[0]["text"], a[0]["name"], a[1]["text"], a[2]["items"][1]["html"]] == [UP("Мысль"), "Мысль", "Мысль", "Слово"] and "caps" not in json.dumps(a)


OLD = sermon({"id": "sp", "type": "splash", "speech": "Начало"}, thesis("t1", part("Бог <b>любит</b> нас", caps=True), {"kind": "line"}, part("строчными", caps=False)), quote("q1", "Мы <i>малые</i> дела", caps=True))


@pytest.mark.parametrize("view", ["slides", "text"])
def test_opening_old_document_saves_nothing(browser, base_url, view):
    ctx, pg = opened(browser, base_url, OLD, edit=False, view=view)
    raw = pg.evaluate("JSON.stringify(fakeCloud.db().sermons.s1.blocks)")
    assert '"caps":true' in raw.replace(" ", "")
    pg.click("#editBtn") if pg.locator("#editBtn").count() else pg.get_by_role("button", name="Редактировать").first.click()
    pg.wait_for_function("editing()")
    pg.wait_for_timeout(900)
    assert pg.evaluate("[isDirty(), isUnsaved(state), hist.undo.length]") == [False, False, 0]
    assert pg.evaluate("JSON.stringify(fakeCloud.db().sermons.s1.blocks)") == raw
    assert pg.evaluate("canon(state.blocks.map(verStrip)) === canon(verNow({ v:2, meta:state.meta, settings:state.settings, blocks:%s }).blocks.map(verStrip)) && verSame({ v:2, meta:state.meta, settings:state.settings, blocks:%s })" % (raw, raw))   # копия в истории — та же
    done(ctx, pg)


def test_old_document_looks_the_same(browser, base_url):
    """Слайд: заглавные все, кроме части, где переключатель был выключен. Оператору — как набрано, по-прежнему."""
    ctx, pg = opened(browser, base_url, OLD, edit=False, view="slides")
    look = lambda id: pg.evaluate("""id => { const e = slideEl(blockById(id)); document.querySelector('.stage').append(e); fitSlide(e, blockById(id)); const w = document.createTreeWalker(e.querySelector('.sl-inner'), 4), o = []; let n;
      while ((n = w.nextNode())) o.push(getComputedStyle(n.parentNode).textTransform === 'uppercase' ? n.data.toUpperCase() : n.data); e.remove(); return o.join('').replace(/\\u00a0/g, ' '); }""", id)
    assert (look("t1"), look("q1")) == ("БОГ ЛЮБИТ НАСстрочными", "МЫ МАЛЫЕ ДЕЛА")
    snap = pg.evaluate("opSnapshot(state).blocks")
    assert [snap[1]["html"], snap[2]["html"]] == ["Бог <b>любит</b> нас<br>строчными", "Мы <i>малые</i> дела"]
    pg.evaluate("buildOperatorPrint()")
    assert pg.locator("#print-op .up").count() == 0
    assert pg.evaluate("opText('Слово %s')" % UP("агапе")) == "Слово " + UP("агапе")
    done(ctx, pg)


# ---------- «АА» в «Слайдах» ----------

def field(pg, a=None, b=None, n=0):
    """Выделить буквы a…b в n-м поле текста слайда (без b — курсор)"""
    pg.evaluate("([n, a, b]) => { const el = document.querySelectorAll('.side .fmt-zone .rich')[n]; el.focus(); if (a == null) setCaret(el, 'end'); else selectText(el, a, b == null ? a : b); }", [n, a, b])
    pg.wait_for_timeout(40)


aa = lambda pg, n=0: pg.locator(".side .fmtbar .up-btn").nth(n)
lit = lambda pg: "on" in aa(pg).get_attribute("class").split()


def slides(browser, base_url, *blocks, sel=None):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": ""}, *blocks), view="slides")
    pg.evaluate("id => selectBlock(id)", sel or blocks[0]["id"])
    pg.wait_for_selector(".side .fmt-zone .rich")
    return ctx, pg


def test_new_texts_are_plain_and_no_switches(browser, base_url):
    ctx, pg = slides(browser, base_url, thesis("t1", part("Мысль")), quote("q1", "Цитата"), {"id": "s1x", "type": "scripture", "speech": "", "items": [passage("q")["items"][0], part("Слово")]})
    for id in ("t1", "q1", "s1x"):
        pg.evaluate("id => selectBlock(id)", id)
        pg.wait_for_timeout(100)
        assert "аглавными" not in pg.inner_text(".side") and pg.locator(".side .q-caps").count() == 0
        assert pg.locator(".side .fmtbar .up-btn").count() >= 1
    assert "caps" not in pg.evaluate("JSON.stringify([newBlock('thesis'), newBlock('quote'), newTextItem(), newThesisPart(), CFG_SAMPLES.thesis(), CFG_SAMPLES.quote(), CFG_SAMPLES.scrText()])")
    done(ctx, pg)


def test_aa_on_selection_there_and_back(browser, base_url):
    ctx, pg = slides(browser, base_url, thesis("t1", part("Бог <b>любит</b> нас<br>всегда")))
    field(pg, 0, 9)
    assert not lit(pg)
    aa(pg).click()
    assert html(pg) == UP("Бог <b>любит</b>") + " нас<br>всегда" and lit(pg)
    field(pg, 4, 20)   # смешанное выделение — всему
    assert not lit(pg)
    aa(pg).click()
    assert html(pg) == UP("Бог <b>любит</b> нас") + "<br>" + UP("всегда") and lit(pg)
    field(pg, 0, 3)    # снимается только с выделенного
    aa(pg).click()
    assert html(pg).startswith("Бог" + UP(" <b>любит</b> нас")) and not lit(pg)
    for want in (UP("Бог <b>любит</b> нас") + "<br>" + UP("всегда"), UP("Бог <b>любит</b>") + " нас<br>всегда", "Бог <b>любит</b> нас<br>всегда"):
        pg.keyboard.press("Control+z")
        assert html(pg) == want
    field(pg, 0, 100)
    aa(pg).click()
    aa(pg).click()
    assert html(pg) == "Бог <b>любит</b> нас<br>всегда"
    done(ctx, pg)


def test_typing_continues_capitals(browser, base_url):
    ctx, pg = slides(browser, base_url, thesis("t1", part("Мысль", caps=True)))
    field(pg, 2)
    pg.keyboard.type("э")
    field(pg)
    pg.keyboard.type(" да")
    pg.keyboard.press("Enter")
    pg.keyboard.type("ещё")
    assert html(pg) == UP("Мыэсль да") + "<br>" + UP("ещё")   # на слайде — обе строки
    assert pg.evaluate("[...document.querySelectorAll('.stage .sl-tp')].every(p => getComputedStyle(p.querySelector('.up')).textTransform === 'uppercase')")
    done(ctx, pg)


def test_aa_without_selection(browser, base_url):
    """Как Ж: включает заглавные для набираемого и выключает."""
    ctx, pg = slides(browser, base_url, thesis("t1", part("")))
    field(pg)
    aa(pg).click()
    assert lit(pg) and html(pg) == ""
    aa(pg).click()
    assert not lit(pg) and pg.evaluate("document.activeElement.innerHTML") == ""
    aa(pg).click()
    pg.keyboard.type("Бог")
    assert html(pg) == UP("Бог") and "\u200b" not in pg.evaluate("document.activeElement.textContent")
    aa(pg).click()
    assert not lit(pg)
    pg.keyboard.type(" и мы")
    assert html(pg) == UP("Бог") + " и мы" and "\u200b" not in pg.evaluate("document.activeElement.textContent")
    done(ctx, pg)


def test_quote_and_scripture_text(browser, base_url):
    ctx, pg = slides(browser, base_url, quote("q1", "Малые дела"), {"id": "s1x", "type": "scripture", "speech": "", "items": [passage("q")["items"][0], part("Слово живое")]})
    field(pg, 0, 5)
    aa(pg).click()
    assert html(pg, "q1") == UP("Малые") + " дела" and pg.locator(".stage .sl-inner .up").inner_text() == "МАЛЫЕ"
    pg.evaluate("selectBlock('s1x')")
    pg.wait_for_timeout(150)
    n = pg.locator(".side .fmtbar .up-btn").count() - 1
    pg.evaluate("() => { const a = [...document.querySelectorAll('.side .item.k-text .rich')][0]; a.focus(); selectText(a, 6, 11); }")
    aa(pg, n).click()
    assert html(pg, "s1x", 1) == "Слово " + UP("живое")
    done(ctx, pg)


def test_clear_keeps_lines(browser, base_url):
    ctx, pg = slides(browser, base_url, thesis("t1", part("Раз <b>два</b><br>три", caps=True)))
    field(pg, 0, 100)
    pg.locator(".side .fmtbar .fbtn[title='Убрать оформление']").first.click()
    assert html(pg) == "Раз два<br>три"
    done(ctx, pg)


# ---------- «АА» на листе ----------

def test_sheet_there_and_back(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": "Начало"}, thesis("t1", part("Бог любит нас<br>всегда", caps=True)), quote("q1", "Малые дела")))
    F = pg.locator(".fmt [data-f='up'], [data-f='up']").first
    assert pg.evaluate("getComputedStyle(OL_EDITOR.node('t1').querySelector('.x .up')).textTransform") == "uppercase"
    caret(pg, "t1", 4, 9)
    F.click()
    assert html(pg) == UP("Бог ") + "любит" + UP(" нас") + "<br>" + UP("всегда")
    caret(pg, "t1", 0, 100)
    F.click()
    assert html(pg) == UP("Бог любит нас") + "<br>" + UP("всегда")
    F.click()
    assert html(pg) == "Бог любит нас<br>всегда"
    pg.keyboard.press("Control+z")
    assert html(pg) == UP("Бог любит нас") + "<br>" + UP("всегда")
    caret(pg, "t1", 13)
    pg.keyboard.type("!")
    assert html(pg).startswith(UP("Бог любит нас!"))
    caret(pg, "q1", 0, 100)
    F.click()
    assert html(pg, "q1") == UP("Малые дела") and pg.evaluate(GOOD) == ""
    done(ctx, pg)


def test_line_keeps_formatting_of_each_piece(browser, base_url):
    """«---»: у каждого куска своё оформление, пустая новая часть — обычными буквами."""
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": "Начало"}, thesis("t1", part("Раз", caps=True))))
    caret(pg, "t1", 3)
    pg.keyboard.press("Enter")
    pg.keyboard.type("---")
    pg.keyboard.type("два")
    assert [p.get("html") for p in pg.evaluate("blockById('t1').parts")] == [UP("Раз"), None, "два"] and pg.evaluate(GOOD) == ""
    done(ctx, pg)


def test_moved_outline_is_plain(page):
    b = page.evaluate("JSON.parse(JSON.stringify(outlineBlocks([{ id:'a', type:'splash' }, { id:'b', type:'thesis', text:'Мысль' }])))")
    t = next(x for x in b if x["type"] == "thesis")
    assert t["parts"][0]["html"] == "Мысль" and "caps" not in json.dumps(b)


def test_jpeg_same_as_typed_capitals(page):
    """Архив JPEG: «АА» рисует ровно то же, что набранные заглавные."""
    assert page.evaluate("""async () => { const mk = t => normalize({ v:2, blocks:[{ id:'j', type:'thesis', parts:[{ kind:'text', html:t }] }] }).blocks[0]; state = normalize({ blocks:[] });
      const sum = async b => { const u = new Uint8Array(await (await renderJPEG(b)).arrayBuffer()); let s = u.length; for (const x of u) s = (s * 31 + x) % 1000000007; return s; };
      const a = await sum(mk('<span class="up">Бог любит</span>')), b = await sum(mk('БОГ ЛЮБИТ')), c = await sum(mk('Бог любит')); return [a === b, a === c]; }""") == [True, False]
