"""Этап 11.11: место Писания из нескольких частей — на листе: пустая строка внутри блока, свой текст, линия, ещё места, «Вся глава», «Свой перевод»."""
import json

import pytest

from sheet_kit import keys
from test_stage119 import ARCHIVE, KJV, LINE, doc, own, place, text
from test_stage1110 import PHONE, block, done, ln, opened

SIZES = pytest.mark.parametrize("size", [{}, PHONE], ids=["web", "phone"])
SP = {"id": "sp", "type": "splash", "speech": "Начало"}


def scr(*items, id="m", **kw):
    return dict({"id": id, "type": "scripture", "items": list(items), "speech": "После места"}, **kw)


def parts(pg, id="m"):
    return pg.evaluate("""id => blockById(id).items.map(i => i.kind === 'text' ? plain(i.html) : i.kind === 'line' ? '---' : i.manual ? 'свой ' + i.ref + ' | ' + i.translation + ' | ' + i.verses.map(v => v.num + ' ' + plain(v.text)).join(' / ') : i.lang + ' ' + i.book + ':' + i.chapter + ':' + i.sel)""", id)


def end(pg, i, id="m"):
    pg.evaluate("([id, y]) => OL_EDITOR.focus(id, { y, off:'end' })", [id, i])


def bar_ready(pg):
    pg.wait_for_function("document.querySelectorAll('.stp button').length === 66")


blank = lambda pg: pg.evaluate("!!TX_ROWS.blank")
where = lambda pg: pg.evaluate("OL_EDITOR.car() && OL_EDITOR.car().id")
MK = "ru 41:4:3,4"


@SIZES
def test_own_text_line_and_second_place(browser, base_url, size):
    ctx, pg = opened(browser, base_url, [SP, scr(place([3, 4]))], **size)
    end(pg, 1)
    pg.keyboard.press("Enter")
    assert blank(pg) and parts(pg) == [MK] and not pg.evaluate("isDirty()")   # пустая строка — ещё не часть слайда
    chip = pg.locator(ln("m") + " .opl:visible")
    assert chip.count() == 1 and chip.inner_text() == "Место Писания"
    pg.keyboard.type("Слово")
    assert parts(pg) == [MK, "Слово"] and chip.count() == 0
    pg.keyboard.press("Enter")
    pg.keyboard.type("---")
    assert parts(pg) == [MK, "Слово", "---"] and blank(pg)
    chip.click()
    bar_ready(pg)
    keys(pg, "лк 8 11-12")
    pg.wait_for_function("(blockById('m').items[3] || { verses:[] }).verses.filter(v => v.text).length === 2")
    pg.keyboard.press("Enter")
    assert parts(pg) == [MK, "Слово", "---", "ru 42:8:11,12"] and blank(pg)
    pg.keyboard.press("Enter")   # Enter в пустой — в текст проповеди
    pg.wait_for_function("!TX_ROWS.blank")
    assert where(pg) != "m"
    pg.keyboard.type("Дальше. ")
    assert block(pg, "m")["speech"].startswith("Дальше.")
    if not size:
        t = pg.locator(".stage .sl").inner_text().upper()
        assert t.index("МАРКА 4:3") < t.index("СЛОВО") < t.index("ЛУКИ 8:11")
    # × у второго места — только его, × у линии — только её
    pg.evaluate("OL_EDITOR.focus('m', 0)")
    pg.locator(ln("m") + " .px").click()
    assert parts(pg) == [MK, "Слово", "---"]
    pg.evaluate("undo()")
    assert parts(pg) == [MK, "Слово", "---", "ru 42:8:11,12"]
    pg.locator(ln("m") + " .lx").first.click()
    assert parts(pg) == [MK, "Слово", "ru 42:8:11,12"]
    done(ctx, pg)


@SIZES
def test_blank_line_leaves_with_the_caret(browser, base_url, size):
    ctx, pg = opened(browser, base_url, [SP, scr(place([3, 4]))], **size)
    end(pg, 1)
    h = pg.locator(ln("m")).bounding_box()["height"]
    pg.keyboard.press("Enter")
    pg.locator(".paper .ln.t .x").last.click()
    pg.wait_for_function("!TX_ROWS.blank && !document.querySelector('.paper .opl')")
    assert parts(pg) == [MK] and pg.locator(ln("m")).bounding_box()["height"] == h and not pg.evaluate("canUndo()")
    # ушли из строки, в которой всё стёрли, — её тоже нет
    end(pg, 1)
    pg.keyboard.press("Enter")
    pg.keyboard.type("Я")
    pg.keyboard.press("Backspace")
    pg.locator(".paper .ln.t .x").last.click()
    pg.wait_for_function("blockById('m').items.length === 1")
    done(ctx, pg)


def test_place_not_chosen_gives_blank_back(browser, base_url):
    ctx, pg = opened(browser, base_url, [SP, scr(place([3, 4]))])
    end(pg, 1)
    pg.keyboard.press("Enter")
    pg.locator(ln("m") + " .opl").click()
    bar_ready(pg)
    pg.keyboard.press("Escape")
    assert pg.locator(".bar").count() == 0 and parts(pg) == [MK]
    done(ctx, pg)


def test_formatting_in_own_text(browser, base_url):
    ctx, pg = opened(browser, base_url, [SP, scr(place([3]), text("Одно слово"))])
    pg.evaluate("OL_EDITOR.focus('m', { y:1, off:'end' })")
    pg.keyboard.press("Shift+Control+ArrowLeft")
    pg.locator("#fmt [data-f=b]").click()
    pg.wait_for_function("/<b>слово<\\/b>/.test(blockById('m').items[1].html)")
    pg.keyboard.press("End")
    pg.keyboard.press("Enter")
    pg.keyboard.type("вторая строка")
    assert pg.evaluate("plain(blockById('m').items[1].html)") == "Одно слово\nвторая строка"
    done(ctx, pg)


def test_split_place_goes_straight_to_text(browser, base_url):
    """Разделено по стихам — добавить нельзя, Enter сразу выводит в текст; сложный слайд не делится."""
    ctx, pg = opened(browser, base_url, [SP, scr(place([3, 4, 5, 6]), split={"mode": "verses", "per": 2}), scr(place([3, 4]), text("Свой"), id="c")])
    pg.evaluate("OL_EDITOR.focus('m', { y:1, off:'end' })")
    pg.keyboard.press("Enter")
    assert not blank(pg) and where(pg) != "m" and len(parts(pg)) == 1
    pg.evaluate("selectBlock('c')")
    pg.wait_for_function("document.querySelector('.stage')._id === 'c'")
    side = pg.locator(".side .under").inner_text()
    assert "По стихам" not in side and "Целиком" not in side
    assert pg.locator(ln("c") + " .cut").count() == 0
    done(ctx, pg)


def test_old_split_with_own_text_opens_as_is(browser, base_url):
    old = scr(place([3, 4, 5, 6]), split={"mode": "verses", "per": 2})
    old["items"].append(text("Пояснение"))
    ctx, pg = opened(browser, base_url, [SP, old], edit=False)
    b = block(pg, "m")
    assert len(b["items"]) == 2 and b["split"]["mode"] == "verses" and not pg.evaluate("isDirty()")
    assert "Пояснение" in pg.inner_text(ln("m"))
    done(ctx, pg)


@SIZES
def test_whole_chapter(browser, base_url, size):
    ctx, pg = opened(browser, base_url, [SP, scr(place([3, 4]))], **size)
    pg.locator(ln("m") + " .rt").click()
    pg.wait_for_selector(".bar")
    pg.locator(".pl button").first.click()
    bar_ready(pg)
    keys(pg, "пс 22")
    pg.keyboard.press("Enter")
    pg.wait_for_function("blockById('m').items[0].verses.filter(v => v.text).length === 6")
    assert parts(pg)[0] == "ru 19:22:1,2,3,4,5,6"
    done(ctx, pg)


@SIZES
def test_own_translation_in_the_bar(browser, base_url, size):
    ctx, pg = opened(browser, base_url, [SP, scr(place([3, 4]))], **size)
    pg.locator(ln("m") + " .tr").click()
    pg.wait_for_selector(".stp button")
    last = pg.locator(".stp button").last
    assert last.inner_text() == "Свой перевод"
    last.click()
    pg.wait_for_selector(ln("m") + " [data-mf=tr]")
    b = block(pg, "m")["items"][0]
    assert b["manual"] and b["mChapter"] == "4" and [v["num"] for v in b["verses"]] == ["3", "4"] and not any(v["text"] for v in b["verses"])
    pg.locator(ln("m") + " [data-mf=tr]").click()
    pg.keyboard.type("Кассиан")
    pg.keyboard.press("Enter")
    pg.keyboard.type("Слушайте")
    pg.keyboard.press("Enter")
    pg.keyboard.type("И было")
    assert parts(pg)[0].endswith("| Кассиан | 3 Слушайте / 4 И было")
    pg.keyboard.press("Enter")
    pg.keyboard.type("Ещё")
    pg.keyboard.press("Home")
    pg.keyboard.press("Backspace")   # соединить с прежним
    assert parts(pg)[0].endswith("4 И было Ещё")
    # обратно к готовому переводу: место то же, текст — из перевода
    pg.locator(ln("m") + " .tr").click()
    pg.wait_for_selector(".stp button")
    pg.locator(".stp button").first.click()
    pg.wait_for_function("!blockById('m').items[0].manual && blockById('m').items[0].verses.filter(v => v.text).length === 2")
    assert parts(pg)[0].split(":", 1)[1] == "4:3,4"
    done(ctx, pg)


def test_old_manual_place_is_edited(browser, base_url):
    ctx, pg = opened(browser, base_url, [SP, scr(own())])
    n = pg.locator(ln("m"))
    assert n.locator("[data-mf=book]").input_value() == "Иакова" and n.locator("[data-mf=tr]").input_value() == "перевод Десницкого"
    assert not pg.evaluate("isDirty()")
    n.locator("[data-mf=chapter]").fill("2")
    assert parts(pg)[0].startswith("свой Иакова 2:2")
    n.locator("[data-mf=vs]").fill("2-4")
    n.locator("[data-mf=vs]").press("Tab")
    pg.wait_for_function("blockById('m').items[0].verses.length === 3")
    b = block(pg, "m")["items"][0]
    assert [v["num"] for v in b["verses"]] == ["2", "3", "4"] and "<b>братья</b>" in b["verses"][0]["text"]
    pg.evaluate("OL_EDITOR.focus('m', { y:2, off:0 })")
    pg.keyboard.type("Радость")
    assert pg.evaluate("plain(blockById('m').items[0].verses[2].text)") == "Радость"
    done(ctx, pg)


def test_translation_of_second_place(browser, base_url):
    ctx, pg = opened(browser, base_url, [SP, scr(place([3, 4]), place([3], "enk", KJV))])
    assert pg.locator(ln("m") + " .plc").count() == 2 and pg.locator(ln("m") + " .px").count() == 1
    pg.evaluate("OL_EDITOR.focus('m', 0)")
    pg.locator(ln("m") + " .tr").nth(1).click()
    pg.wait_for_selector(".stp button")
    pg.locator(".lgs button").first.click()
    pg.locator(".stp button").nth(1).click()
    pg.wait_for_function("blockById('m').items[1].lang !== 'enk' && blockById('m').items[1].verses.filter(v => v.text).length === 1")
    assert parts(pg)[0] == MK
    done(ctx, pg)


def test_view_mode_is_quiet(browser, base_url):
    ctx, pg = opened(browser, base_url, [SP, scr(place([3, 4]), LINE, text("Свой"), own())], edit=False)
    n = pg.locator(ln("m"))
    assert n.locator("input, .px, .opl, .lx, [contenteditable=true]").count() == 0
    t = n.inner_text()
    assert "Марка 4:3" in t and "Свой" in t and "Иакова 1:2" in t and "перевод Десницкого" in t
    done(ctx, pg)


def test_new_slide_by_sheet_same_as_archive(browser, base_url):
    """Слайд, собранный на листе, рисуется так же, как рисовала бы его прежняя версия."""
    from test_stage119 import LAY, old_slides
    ctx, pg = opened(browser, base_url, [SP, scr(place([3, 4]))])
    end(pg, 1)
    pg.keyboard.press("Enter")
    pg.keyboard.type("Слово")
    pg.keyboard.press("Enter")
    pg.keyboard.type("---")
    pg.keyboard.type("Ещё слово")
    assert parts(pg) == [MK, "Слово", "---", "Ещё слово"]
    old_slides(pg)
    a, b = pg.evaluate(LAY, [])["m"]
    assert a == b
    src = (ARCHIVE / "model.js").read_text(encoding="utf-8")
    old = pg.evaluate("""src => JSON.stringify(new Function(src.replace("'use strict';", '') + '; return normalize;')()(JSON.parse(JSON.stringify(state))).blocks.find(b => b.id === 'm').items)""", src)
    assert [i["kind"] for i in json.loads(old)] == ["scripture", "text", "line", "text"]
    done(ctx, pg)


FUZZ = """async seed => { let s = seed; const rnd = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 8) % n; }, log = [], nap = () => new Promise(r => setTimeout(r, 14)), $ = q => [...document.querySelectorAll(q)], pick = q => { const a = $(q); return a.length ? a[rnd(a.length)] : null; };
  const where = q => { const n = pick(q); if (!n) return null; (n.matches('.y') ? n : document.querySelector('.rows')).focus({ preventScroll:true }); const len = n.textContent.length, w = document.createTreeWalker(n, 4); let k = [0, len, rnd(len + 1)][rnd(3)], t, l = null; while ((t = w.nextNode())){ l = t; if (k <= t.length) break; k -= t.length; } getSelection().collapse(l || n, l ? Math.min(k, l.length) : 0); document.dispatchEvent(new Event('selectionchange')); return n; };
  const ev = (type, data) => { const e = new InputEvent('beforeinput', { inputType:type, data:data == null ? null : data, bubbles:true, cancelable:true }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; };
  const type = t => { for (const c of t) if (!ev('insertText', c)) document.execCommand('insertText', false, c); };
  const Y = '.ln[data-id=m] .y[data-y]', ALL = Y + ', .ln.t .x';
  const OPS = { enter(){ where(Y); ev('insertParagraph'); }, enterType(){ where(Y); ev('insertParagraph'); type(['Слово', '- пункт', 'Ы'][rnd(3)]); }, dash(){ where(Y); ev('insertParagraph'); type('---'); }, type(){ where(ALL); type('к'); }, back(){ where(ALL); if (!ev('deleteContentBackward')) document.execCommand('delete'); },
    chip(){ const b = $('.opl').find(n => n.offsetParent); if (b) b.click(); }, stop(){ const b = document.querySelector('.bar'); if (b) b.dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true, cancelable:true })); }, px(){ const b = pick('.px'); if (b) b.click(); }, lx(){ const b = pick('.lx'); if (b) b.click(); },
    undo(){ undo(); }, redo(){ redo(); }, own(){ const p = blockById('m').items.findIndex(i => i.kind === 'scripture' && !i.manual); if (p >= 0 && rnd(3) === 0) TX_CTX.manual('m', p, 'on'); }, away(){ where('.ln.t .x'); }, paste(){ where(Y); const d = new DataTransfer(); d.setData('text/plain', 'Раз\\n---\\nДва'); document.activeElement.dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:d })); } };
  const good = () => { const b = blockById('m'); if (!b) return 'слайд пропал'; if (!b.items.length) return 'частей нет';
    const r = OL_EDITOR.doc().rows.find(r => r.id === 'm'); if (!r) return 'строки нет';
    const want = b.items.filter(i => i.kind === 'line' || i.kind === 'text').length + b.items.filter(i => i.kind === 'scripture').length;
    if (r.ps && r.ps.filter(p => !p.bl).length !== want) return 'частей в строке ' + r.ps.length + ', в слайде ' + want;
    if (b.items.some((i, k) => i.kind === 'line' && (b.items[k + 1] || {}).kind === 'line')) return 'две линии подряд';
    const n = OL_EDITOR.node('m'); for (const y of n.querySelectorAll('.y[data-y]')){ const v = r.verses[+y.dataset.y]; if (!v || richRead(y).text.trim() !== v.text.trim()) return 'поле ' + y.dataset.y + ': ' + JSON.stringify([richRead(y).text, v]); }
    const a = JSON.stringify(normalize(JSON.parse(JSON.stringify(state))).blocks.map(b => b.items)), c = JSON.stringify(normalize(normalize(JSON.parse(JSON.stringify(state)))).blocks.map(b => b.items)); return a === c ? '' : 'normalize'; };
  for (let i = 0; i < 90; i++){ const K = Object.keys(OPS), k = K[rnd(K.length)]; log.push(k); try { OPS[k](); await nap(); if (rnd(4) === 0) await new Promise(r => setTimeout(r, 60)); const e = good(); if (e) return log.slice(-7).join(' ') + ' → ' + e; } catch(e){ return log.slice(-7).join(' ') + ' → ' + e.stack; } }
  return ''; }"""


@pytest.mark.parametrize("seed", range(1, 25))
def test_random_work_with_places(browser, base_url, seed):
    """Случайная работа внутри места: строка листа всегда совпадает со слайдом, ничего не пропадает и не ломается."""
    ctx, pg = opened(browser, base_url, [SP, scr(place([3, 4]), text("Свой"), LINE, place([3], "enk", KJV))])
    assert pg.evaluate(FUZZ, seed) == ""
    for _ in range(200):
        if not pg.evaluate("canUndo()"):
            break
        pg.evaluate("undo()")
    assert parts(pg) == [MK, "Свой", "---", "enk 41:4:3"]
    done(ctx, pg)
