"""Этап 11.8, замечания Виталия 26–27 декабря: тезис из нескольких частей правится на листе; «---» в тезисе — линия, её можно убрать."""
import json

import pytest

from test_stage116 import GOOD, IPHONE, RICH, SHEET, done, opened, passage, sermon, thesis

WEB = {"viewport": {"width": 1440, "height": 900}}
TWO = pytest.mark.parametrize("size", [WEB, IPHONE], ids=["web", "iphone"])
A = {"kind": "text", "html": "Благодарность", "align": "left", "scale": 120, "caps": True, "frame": False}
B = {"kind": "text", "html": "положительная эмоция,<br>которую <b>даёт</b> внимание", "align": "right", "scale": 70, "caps": False, "frame": True}
PARTS = {"id": "t2", "type": "thesis", "speech": "Говорю", "parts": [A, {"kind": "line"}, B]}
START = {"id": "sp", "type": "splash", "speech": "Начало"}

parts = lambda pg, id="t2": pg.evaluate("id => blockById(id).parts", id)
shape = lambda pg, id="t2": ["—" if p["kind"] == "line" else p["html"] for p in parts(pg, id)]
fields = lambda pg: pg.evaluate("[...document.querySelectorAll('.ln.th .y')].map(y => y.textContent)")
here = lambda pg: pg.evaluate("(() => { const c = OL_EDITOR.car(); return c && [c.y === undefined ? -1 : c.y, c.off]; })()")
def ok(pg):
    assert (pg.evaluate(GOOD), pg.evaluate(SHEET)) == ("", "")
    return True


def put(pg, i, off, end=None):
    pg.evaluate("""([i, a, b]) => { const f = document.querySelectorAll('.ln.th .y')[i], at = k => { const w = document.createTreeWalker(f, 4); let n, l = null; while ((n = w.nextNode())){ l = n; if (k <= n.length) return [n, k]; k -= n.length; } return l ? [l, l.length] : [f, 0]; };
      f.focus({ preventScroll:true }); const p = at(a), q = at(b == null ? a : b); getSelection().setBaseAndExtent(p[0], p[1], q[0], q[1]); }""", [i, off, end])
    pg.wait_for_timeout(50)


def in_x(pg, id, off):
    pg.evaluate("([id, o]) => OL_EDITOR.focus(id, o)", [id, off])
    pg.wait_for_timeout(50)


def paste(pg, text):
    pg.evaluate("""t => { const d = new DataTransfer(); d.setData('text/plain', t); document.activeElement.dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:d })); }""", text)


@TWO
def test_every_part_is_edited(browser, base_url, size):
    ctx, pg = opened(browser, base_url, sermon(START, PARTS), **size)
    assert fields(pg) == ["Благодарность", "положительная эмоция,\nкоторую даёт внимание"] and "Тезис" not in pg.inner_text(".ln.th")
    g = pg.evaluate("[document.querySelector('.ln.th .tic').getBoundingClientRect(), document.querySelector('.ln.th .y').getBoundingClientRect()].map(r => [r.left, r.right, r.top, r.bottom])")
    assert g[0][1] < g[1][0] and g[1][2] <= g[0][2] and g[0][3] <= g[1][2] + 40   # лампочка — слева от первой части
    was = parts(pg)
    put(pg, 0, 13)
    pg.keyboard.type(" всегда")
    put(pg, 1, 3)
    pg.keyboard.type("Ы")
    pg.keyboard.press("Enter")
    assert shape(pg) == ["Благодарность всегда", "—", "полЫ<br>ожительная эмоция,<br>которую <b>даёт</b> внимание"]
    now = parts(pg)
    assert [{k: v for k, v in p.items() if k != "html"} for p in now] == [{k: v for k, v in p.items() if k != "html"} for p in was]   # вид, порядок и линия те же
    assert pg.evaluate("blockById('t2').text") == "Благодарность всегда<br>полЫ<br>ожительная эмоция,<br>которую <b>даёт</b> внимание" and ok(pg)
    if size is WEB:
        pg.wait_for_timeout(250)
        assert pg.locator(".toc .lb").all_inner_texts() == ["Заставка", "Благодарность всегда"]
        # видно в «Слайдах», а правка оттуда — на листе
        pg.evaluate("setView('slides'); selectBlock('t2')")
        assert "Благодарность всегда" in pg.locator(".stage .sl").first.inner_text().replace("\xa0", " ") or "БЛАГОДАРНОСТЬ ВСЕГДА" in pg.locator(".stage .sl").first.inner_text()
        pg.evaluate("() => { const b = blockById('t2'); b.parts[2].html = 'Из «Слайдов»'; syncThesisText(b); b.name = autoName(b.text); change(); setView('text'); }")
        pg.wait_for_selector(".paper .rows")
        assert fields(pg) == ["Благодарность всегда", "Из «Слайдов»"] and ok(pg)
    done(ctx, pg)


def test_format_and_keys_between_parts(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon(START, PARTS, {"id": "q", "type": "quote", "text": "Дальше"}), **WEB)
    put(pg, 0, 0, 6)
    pg.keyboard.press("Control+b")
    pg.locator("#fmt [data-f=mark]").click()
    assert shape(pg)[0] == "<mark><b>Благод</b></mark>арность" or shape(pg)[0] == "<b><mark>Благод</mark></b>арность"
    put(pg, 0, 13)
    pg.keyboard.press("ArrowRight")
    assert here(pg) == [1, 0]
    pg.keyboard.press("ArrowUp")
    assert here(pg)[0] == 0
    put(pg, 0, 0)
    pg.keyboard.press("Backspace")   # начало первой части: ничего не склеилось
    assert len(parts(pg)) == 3 and fields(pg)[0] == "Благодарность"
    put(pg, 0, 13)
    pg.keyboard.press("Delete")
    assert len(parts(pg)) == 3
    put(pg, 1, 45)
    pg.keyboard.press("Enter")
    pg.keyboard.press("Enter")   # второй Enter подряд — из тезиса, пустой строки в нём не остаётся
    assert shape(pg)[2] == B["html"] and pg.evaluate("OL_EDITOR.car().id !== 't2'")
    put(pg, 0, 0, 13)
    pg.keyboard.press("Delete")   # пустая часть остаётся
    assert shape(pg) == ["", "—", B["html"]]
    pg.wait_for_function("document.querySelectorAll('.toc .lb')[1].textContent.startsWith('положительная эмоция')")
    pg.keyboard.press("Control+z")
    assert fields(pg)[0] == "Благодарность" and ok(pg)
    done(ctx, pg)


@TWO
@pytest.mark.parametrize("dash", ["---", "—-", "–-", "———"])
def test_three_dashes_make_a_line(browser, base_url, size, dash):
    one = {"id": "t1", "type": "thesis", "speech": "", "parts": [dict(A, html="Мысль")]}
    ctx, pg = opened(browser, base_url, sermon(START, one), **size)
    in_x(pg, "t1", 5)
    pg.keyboard.press("Enter")
    pg.keyboard.type(dash)
    assert shape(pg, "t1") == ["Мысль", "—", ""] and here(pg) == [1, 0]
    new = parts(pg, "t1")[2]
    assert {k: new[k] for k in ("align", "scale", "caps")} == {k: A[k] for k in ("align", "scale", "caps")}
    pg.keyboard.type("Вторая - с дефисом --- внутри")
    assert shape(pg, "t1") == ["Мысль", "—", "Вторая - с дефисом --- внутри"] and ok(pg)
    if size is WEB and dash == "---":   # та же «Линия», что в «Слайдах», и на превью
        pg.locator(".toc .pv").nth(1).click()
        pg.wait_for_selector(".toc .pvw .sl-hr")
    for _ in range(2):
        pg.evaluate("undo()")
    assert shape(pg, "t1") == ["Мысль<br>" + dash]   # отмена после линии возвращает дефисы
    pg.evaluate("redo()")
    assert shape(pg, "t1") == ["Мысль", "—", ""] and ok(pg)
    done(ctx, pg)


def test_dashes_in_the_middle_and_paste(browser, base_url):
    one = {"id": "t1", "type": "thesis", "speech": "", "parts": [dict(B, html="Раз<br><b>Два</b><br>Три")]}
    ctx, pg = opened(browser, base_url, sermon(START, one, thesis("t3", "Целое"), thesis("t4", "Край")), **WEB)
    in_x(pg, "t1", 7)
    pg.keyboard.press("Enter")
    pg.keyboard.type("---")
    assert shape(pg, "t1") == ["Раз<br><b>Два</b>", "—", "Три"] and here(pg) == [1, 0] and parts(pg, "t1")[2]["scale"] == 70
    # текст в той же строке — не линия
    pg.keyboard.type("--")
    pg.keyboard.type("-")
    assert shape(pg, "t1")[2] == "---Три"
    # вставка: один шаг отмены, курсор после вставленного
    in_x(pg, "t3", 5)
    n = pg.evaluate("hist.undo.length")
    paste(pg, " и ещё\n---\nДругое\n———\nТретье")
    assert shape(pg, "t3") == ["Целоеи ещё", "—", "Другое", "—", "Третье"] and pg.evaluate("hist.undo.length") == n + 1
    assert pg.evaluate("[OL_EDITOR.car().y, OL_EDITOR.car().off]") == [2, 6]
    pg.keyboard.press("Control+z")
    assert shape(pg, "t3") == ["Целое"] and ok(pg)
    # вставка в часть, и дефисы самой первой строкой: линия — перед текстом
    in_x(pg, "t4", 0)
    paste(pg, "---\n")
    assert shape(pg, "t4") in (["—", "Край"], ["---Край"]), shape(pg, "t4")
    done(ctx, pg)


@TWO
@pytest.mark.parametrize("how", ["крестик", "Backspace"])
def test_line_is_removed(browser, base_url, size, how):
    ctx, pg = opened(browser, base_url, sermon(START, PARTS), **size)
    y = pg.evaluate("[...document.querySelectorAll('.ln')].map(n => n.getBoundingClientRect().height)")
    x = pg.locator(".lx")
    assert x.get_attribute("aria-label") == "Убрать линию" and pg.evaluate("getComputedStyle(document.querySelector('.lx')).opacity") == "0"
    put(pg, 1, 0)
    assert pg.evaluate("getComputedStyle(document.querySelector('.lx')).opacity") == "1" and pg.evaluate("[...document.querySelectorAll('.ln')].map(n => n.getBoundingClientRect().height)") == y
    n = pg.evaluate("hist.undo.length")
    (x.tap() if size is IPHONE else x.click()) if how == "крестик" else pg.keyboard.press("Backspace")
    assert shape(pg) == ["Благодарность<br>положительная эмоция,<br>которую <b>даёт</b> внимание"] and parts(pg)[0]["scale"] == 120 and parts(pg)[0]["align"] == "left"
    assert pg.evaluate("[OL_EDITOR.car().id, OL_EDITOR.car().off]") == ["t2", 14] and pg.evaluate("hist.undo.length") == n + 1 and ok(pg)
    pg.keyboard.type("Ж")   # курсор там же, на стыке
    assert shape(pg)[0].startswith("Благодарность<br>Жположительная")
    pg.evaluate("undo(); undo()")
    assert parts(pg) == [A, {"kind": "line"}, B] and ok(pg)
    done(ctx, pg)


def test_line_at_the_edge_and_view(browser, base_url):
    edge = {"id": "t2", "type": "thesis", "speech": "", "parts": [{"kind": "line"}, A, {"kind": "line"}]}
    ctx, pg = opened(browser, base_url, sermon(START, edge), **WEB)
    before = pg.evaluate("JSON.stringify(state.blocks)")
    assert pg.locator(".hl").count() == 2 and fields(pg) == ["Благодарность"]
    put(pg, 0, 0)
    pg.keyboard.press("Backspace")
    assert shape(pg) == ["Благодарность", "—"]
    pg.locator(".lx").click()
    assert shape(pg) == ["Благодарность"] and pg.evaluate("OL_EDITOR.doc().rows.find(r => r.id === 't2').text") == "Благодарность"
    pg.evaluate("undo(); undo()")
    assert pg.evaluate("JSON.stringify(state.blocks.map(b => b.parts || 0))") == json.dumps([0, edge["parts"]], ensure_ascii=False, separators=(",", ":")) and before
    # просмотр: линия видна, крестика и полей нет, строки на тех же местах
    h = "[...document.querySelectorAll('.ln.th, .ln.th .y, .ln.th .hl')].map(n => { const r = n.getBoundingClientRect(); return [r.top, r.height]; })"
    was = pg.evaluate(h)
    pg.locator(".hd-act", has_text="Сохранить").click()
    pg.wait_for_function("ed.mode === 'view'")
    assert pg.locator(".lx, .ln.th [contenteditable=true]").count() == 0 and pg.locator(".hl").count() == 2 and pg.evaluate(h) == was
    done(ctx, pg)


def test_text_inside_scripture_is_edited(browser, base_url):
    doc = json.loads(json.dumps(RICH))
    ctx, pg = opened(browser, base_url, doc, **WEB)
    old = pg.evaluate("JSON.stringify(blockById('cx'))")
    f = pg.locator(".ln[data-id=cx] .pt .y")
    assert f.inner_text() == "Пояснение слова"
    f.click()
    pg.keyboard.press("End")
    pg.keyboard.type("!")
    b = pg.evaluate("blockById('cx')")
    assert b["items"][2]["html"] == "Пояснение <b>слова!</b>" and {k: b["items"][2][k] for k in ("align", "caps", "scale")} == {"align": "left", "caps": False, "scale": 80}
    b["items"][2]["html"] = "Пояснение <b>слова</b>"
    assert b == json.loads(old) and ok(pg)
    pg.keyboard.press("Enter")
    pg.keyboard.type("---")   # в Писании линии с листа не ставят
    assert pg.evaluate("blockById('cx').items.length") == 4 and pg.evaluate("blockById('cx').items[2].html").endswith("---")
    done(ctx, pg)


@pytest.mark.parametrize("seed", range(4))
def test_random_work_with_parts(browser, base_url, seed):
    ctx, pg = opened(browser, base_url, sermon(START, PARTS, thesis("t1", "Один<br>два"), passage("m1"), {"id": "t5", "type": "thesis", "speech": "", "parts": [{"kind": "line"}, dict(A, html="")]}), **WEB)
    bad = pg.evaluate("""async seed => { let s = seed; const rnd = n => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; }, log = [], good = @GOOD@, sheet = @SHEET@, nap = () => new Promise(r => setTimeout(r, 12));
      const where = () => { const a = [...document.querySelectorAll('.ln.th .y[data-y], .ln.th .x')], n = a[rnd(a.length)]; (n.matches('.y') ? n : document.querySelector('.rows')).focus({ preventScroll:true }); const len = n.textContent.length, w = document.createTreeWalker(n, 4); let k = rnd(len + 1), t, l = null; while ((t = w.nextNode())){ l = t; if (k <= t.length) break; k -= t.length; } getSelection().collapse(l || n, l ? Math.min(k, l.length) : 0); document.dispatchEvent(new Event('selectionchange')); return n; };
      const ev = (type, data) => { const e = new InputEvent('beforeinput', { inputType:type, data:data == null ? null : data, bubbles:true, cancelable:true }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; };
      const type = t => { for (const c of t) if (!ev('insertText', c)) document.execCommand('insertText', false, c); };
      const OPS = { type(){ where(); type(['слово', '- ', 'Ы'][rnd(3)]); }, dash(){ where(); ev('insertParagraph'); type('---'); }, enter(){ where(); ev('insertParagraph'); }, back(){ const n = where(); if (rnd(2)){ getSelection().collapse(n, 0); document.dispatchEvent(new Event('selectionchange')); } if (!ev('deleteContentBackward')) document.execCommand('delete'); },
        x(){ const b = [...document.querySelectorAll('.lx')]; if (b.length) b[rnd(b.length)].click(); }, undo(){ undo(); }, redo(){ redo(); }, tab(){ setView('slides'); }, paste(){ where(); const d = new DataTransfer(); d.setData('text/plain', 'Раз\\n---\\nДва'); document.activeElement.dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:d })); } };
      for (let i = 0; i < 70; i++){ const k = Object.keys(OPS)[rnd(9)]; try { OPS[k](); } catch(e){ return log.slice(-6).join(' ') + ' ' + k + ' → ' + e.stack; } log.push(k); await nap(); if (view === 'slides'){ setView('text'); await nap(); } const b = good() || sheet(); if (b) return log.slice(-6).join(' ') + ' → ' + b;
        const ns = [...document.querySelectorAll('.ln.th')].map(n => [...n.querySelectorAll('.y')].map(y => richRead(y).text.replace(/\\n+$/, ''))), ms = OL_EDITOR.doc().rows.filter(r => r.type === 'thesis').map(r => r.verses ? r.verses.map(v => v.text.replace(/\\n+$/, '')) : []); if (JSON.stringify(ns) !== JSON.stringify(ms)) return log.slice(-6).join(' ') + ' → ' + JSON.stringify([ns, ms]); }
      return ''; }""".replace("@GOOD@", GOOD).replace("@SHEET@", SHEET), seed * 6151 + 3)
    assert bad == "", bad
    done(ctx, pg)
