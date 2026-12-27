"""Этап 11.6: вкладка «Текст» — лист «Конспектов» поверх блоков конспекта (js/textrows.js, js/texttab.js, docs/arch/text.md)."""
import json
import random

import pytest

from conftest import ENGINE, FIXTURES, ME, cloud_page, open_sermon
from sheet_kit import keys

IPHONE = dict(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
MEMBERS = {"admin@x.pl": {"role": "editor"}, "a@x.pl": {"role": "preacher", "firstName": "Анна", "lastName": "Ким"}, "b@x.pl": {"role": "preacher", "firstName": "Борис", "lastName": "Лис"}}
PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4nGP8z8Dwn4GBgQEADRMCAWwLrWgAAAAASUVORK5CYII="


def verses(*a):
    return [{"num": str(n), "text": t, "orig": t} for n, t in a]


MK = verses((3, "слушайте: вот, вышел сеятель сеять;"), (4, "и, когда сеял, случилось, что иное упало при дороге, и налетели птицы и поклевали то."),
            (5, "Иное упало на каменистое место, где немного было земли, и скоро взошло, потому что земля была неглубока;"), (6, "когда же взошло солнце, увяло и, как не имело корня, засохло."))


def passage(id, split=None, speech="", edit=False):
    vs = json.loads(json.dumps(MK))
    if edit:
        vs[0]["text"] = "слушайте: вот, <b>вышел</b> <mark>сеятель</mark> сеять;"
    b = {"id": id, "type": "scripture", "speech": speech, "items": [{"kind": "scripture", "manual": False, "lang": "ru", "book": 41, "chapter": 4, "sel": [3, 4, 5, 6], "verses": vs, "ref": "От Марка 4:3–6", "translation": "Синодальный перевод"}]}
    if split:
        b["split"] = split
    return b


def thesis(id, html, speech="", **kw):
    return {"id": id, "type": "thesis", "speech": speech, "parts": [dict({"kind": "text", "html": html, "align": "left", "scale": 90, "frame": True}, **kw)]}


def sermon(*blocks, id="s1", **meta):
    return {"app": "swp-sermon", "v": 2, "id": id, "meta": dict({"title": "Сеятель и почва", "date": "2026-12-27", "firstName": "Иван", "lastName": "Петров"}, **meta), "settings": {}, "blocks": list(blocks)}


# Всё, что бывает на слайдах, — в том числе то, чего текстом не выразить
RICH = sermon(
    {"id": "n0", "type": "note", "text": "До начала"},
    {"id": "sp", "type": "splash", "speech": "Доброе утро!<br>Вторая строка<br><br>Новый абзац с <b>жирным</b>, <i>кур<u>сив</u>ом</i> и <mark>цветом</mark><br><br><br><br>После пустого"},
    passage("m1", {"mode": "manual", "per": 2, "breaks": [5], "starts": [3, 5], "speech": ["", "Говорю на второй части<br><br>ещё"]}, "Говорю на первой", True),
    {"id": "n1", "type": "note", "text": "Свет\nпогромче"},
    {"id": "cx", "type": "scripture", "speech": "К сложному", "items": [passage("q")["items"][0], {"kind": "line"}, {"kind": "text", "html": "Пояснение <b>слова</b>", "align": "left", "caps": False, "scale": 80}, passage("q2")["items"][0]]},
    {"id": "own", "type": "scripture", "speech": "", "items": [{"kind": "scripture", "manual": True, "mBook": "Марка", "mChapter": "4", "mVerses": "3", "ref": "Марка 4:3", "translation": "Десницкий", "verses": [{"num": "3", "text": "Слушайте"}]}]},
    {"id": "nop", "type": "scripture", "speech": "Место не выбрано", "items": [{"kind": "scripture", "manual": False, "lang": "ru", "book": 0, "chapter": 0, "sel": [], "verses": []}]},
    dict(thesis("t1", "Бог сеет <mark>щедро</mark><br>• раз<br>• два", "Текст тезиса"), valign="bottom", todo=True),
    {"id": "t2", "type": "thesis", "speech": "", "parts": [{"kind": "text", "html": "Верх", "align": "left", "scale": 100, "caps": True, "frame": False}, {"kind": "line"}, {"kind": "text", "html": "Низ", "align": "right", "scale": 80, "caps": False, "frame": True}]},
    {"id": "q1", "type": "quote", "speech": "", "text": "Мысль <i>важная</i>", "first": "Клайв", "last": "Льюис", "caption": "Просто христианство", "photo": {"id": "luis-1", "h": 0.8, "filter": "sepia"}, "half": "left", "halfW": 45, "scale": 95, "textBox": {"x": 0.1, "y": 0.1, "w": 0.4, "h": 0.6}},
    {"id": "i1", "type": "image", "speech": "", "name": "Своё название", "mode": "ask", "desc": "Поле в Галилее на закате"},
    {"id": "i2", "type": "image", "speech": "", "name": "Два фото", "mode": "upload", "desc": "", "layers": [{"kind": "pic", "id": "p1", "imageId": "aaa", "imgW": 800, "imgH": 600, "pic": {"rot": 10}}, {"kind": "text", "id": "x1", "text": "Надпись", "x": 0.5, "y": 0.5, "w": 0.6, "size": 72, "color": "#ffffff", "align": "center"}]},
    {"id": "v1", "type": "video", "speech": "", "name": "Клип", "mode": "link", "url": "https://youtu.be/abc", "from": "1:30", "to": "", "desc": "Подпись"},
    {"id": "f1", "type": "free", "speech": "", "name": "Карта", "desc": "Карта\nпутешествий"},
    {"id": "n2", "type": "note", "text": ""},
    {"id": "sp2", "type": "splash", "speech": "Конец"})

DOC = "JSON.stringify({ meta:state.meta, settings:state.settings, blocks:state.blocks })"
EDIT = "() => ed.mode === 'edit' && !ed.busy"
# Строки листа видны на экране так, как лежат в модели
SHEET = """() => { const E = OL_EDITOR.doc(), out = [], dom = [...document.querySelectorAll('.rows > .ln')];
  if (dom.map(n => n.dataset.id).join() !== E.rows.map(r => r.id).join()) return 'строки: ' + dom.map(n => n.dataset.id) + ' / ' + E.rows.map(r => r.id);
  E.rows.forEach((r, i) => { const x = dom[i].querySelector('.x'); if (!x || r.text === undefined || r.cx !== undefined) return; const z = richRead(x), t = z.text.replace(/\\n+$/, ''); if (t !== r.text.replace(/\\n+$/, '')) out.push(r.id + ': ' + JSON.stringify([t, r.text])); });
  if (new Set(E.rows.map(r => r.id)).size !== E.rows.length) out.push('повтор id');
  return out.join('; '); }"""
# Документ правильный: после перезагрузки (normalize) он тот же, блоки — слайды и заметки с разными id
GOOD = """() => { const a = JSON.parse(JSON.stringify(state)), b = JSON.parse(JSON.stringify(normalize(a))), k = x => canon({ meta:x.meta, settings:x.settings, blocks:x.blocks.map(y => { const z = Object.assign({}, y); delete z.collapsed; delete z.layers; if (z.items) z.items = z.items.map(i => Object.assign({ translation:'' }, i)); return z; }) });
  if (new Set(a.blocks.map(x => x.id)).size !== a.blocks.length) return 'повтор id';
  if (k(a) !== k(b)){ for (let i = 0; i < a.blocks.length; i++) if (k({ blocks:[a.blocks[i]] }) !== k({ blocks:[b.blocks[i]] })) return JSON.stringify([a.blocks[i], b.blocks[i]]); return 'meta или settings'; }
  const re = txDerive(OL_EDITOR.on() ? OL_EDITOR.doc().rows : []); if (OL_EDITOR.on() && re.some((r, i) => r !== OL_EDITOR.doc().rows[i])) return 'лист не как документ: ' + JSON.stringify(re.map((r, i) => [r, OL_EDITOR.doc().rows[i]]).find(z => z[0] !== z[1]));
  return ''; }"""


def opened(browser, base_url, doc, edit=True, view="text", user=ME, sermons=None, **kw):
    kw.setdefault("viewport", {"width": 1440, "height": 900})
    ctx, pg = cloud_page(browser, base_url, user=user, members=MEMBERS, sermons=sermons, **kw)
    pg.wait_for_selector(".home-top")
    if doc:
        open_sermon(pg, doc, edit=edit, view=view)
        pg.wait_for_selector(".paper .rows" if view == "text" else ".film")
    return ctx, pg


def record(doc, owner="admin@x.pl", at=1000, **kw):
    return dict(doc, status="draft", owner=owner, createdBy=owner, createdAt=at, updatedAt=at, updatedBy=owner, lock=None, **kw)


def caret(pg, id, off=0, end=None):
    """Курсор (или выделение) в строку листа"""
    pg.evaluate("""([id, a, b]) => { const x = OL_EDITOR.node(id).querySelector('.x'), at = k => { const w = document.createTreeWalker(x, 4); let n, l = null; while ((n = w.nextNode())){ l = n; if (k <= n.length) return [n, k]; k -= n.length; } return l ? [l, l.length] : [x, 0]; };
      document.querySelector('.rows').focus({ preventScroll:true }); const p = at(a), q = at(b == null ? a : b); getSelection().setBaseAndExtent(p[0], p[1], q[0], q[1]); }""", [id, off, end])
    pg.wait_for_timeout(30)


kinds = lambda pg: pg.evaluate("OL_EDITOR.doc().rows.map(r => r.type)")
row = lambda pg, i: pg.evaluate("i => OL_EDITOR.doc().rows[i]", i)
under = lambda pg, id: pg.evaluate("""id => { const a = OL_EDITOR.doc().rows; let i = a.findIndex(r => r.id === id), o = []; while (a[++i] && a[i].type === 'text') o.push(a[i]); return o; }""", id)


def done(ctx, pg):
    assert pg.errors == []
    ctx.close()


# ---------- Соответствие без потерь ----------

FIX = json.loads((FIXTURES / "sermon.json").read_text(encoding="utf-8"))
OLD = {"id": "old", "meta": {"title": "Старая", "date": "2025-01-05", "preacher": "Петров Иван"}, "blocks": [{"type": "text", "text": "Вступление\n\nещё"}, {"type": "scripture2", "ref": "Мк 4:3", "verses": [{"num": "3", "text": "Слушайте"}], "note": "Пояснение", "showNote": True},
       {"type": "text", "text": "После"}, {"type": "quote", "text": "Мысль", "author": "Жан Кальвин, Наставление"}, {"type": "text", "text": "Ещё", "splash": True}]}


@pytest.mark.parametrize("doc", [FIX, OLD, RICH, sermon(id="empty")], ids=["fixture", "old", "rich", "empty"])
@pytest.mark.parametrize("edit", [False, True], ids=["view", "edit"])
def test_open_does_not_change_the_document(browser, base_url, doc, edit):
    ctx, pg = opened(browser, base_url, None)
    open_sermon(pg, doc, edit=edit, view="slides")
    pg.evaluate("Promise.all(Object.keys(bibles).map(k => bibles[k].safe))")   # «Слайды» сами берут перевод и сверяют с ним стихи
    was = pg.evaluate(DOC)
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    pg.wait_for_timeout(300)
    # все превью нарисованы, весь лист прокручен, вкладки переключены
    pg.evaluate("async () => { const s = document.querySelector('.scr'); for (let y = 0; y <= s.scrollHeight; y += 500){ s.scrollTop = y; await new Promise(r => setTimeout(r, 120)); } }")
    assert pg.evaluate(DOC) == was and not pg.evaluate("isDirty()") and not pg.evaluate("canUndo()")
    assert pg.evaluate(SHEET) == "" and pg.evaluate(GOOD) == ""
    pg.evaluate("setView('slides')")
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    assert pg.evaluate(DOC) == was and not pg.evaluate("isDirty()")
    done(ctx, pg)


def test_rows_show_what_the_slides_hold(browser, base_url):
    ctx, pg = opened(browser, base_url, RICH)
    assert kinds(pg) == ["note", "splash", "text", "text", "text", "text", "scripture", "text", "scripture", "text", "text", "note", "scripture", "text", "scripture", "scripture", "text", "thesis", "text", "thesis", "quote", "image", "image", "video", "free", "note", "splash", "text"]
    assert [r["text"] for r in under(pg, "sp")] == ["Доброе утро!\nВторая строка", "Новый абзац с жирным, курсивом и цветом", "", "После пустого"]
    assert [r["text"] for r in under(pg, "m1~1")] == ["Говорю на второй части", "ещё"]
    t = pg.inner_text(".rows")
    for s in ("Марка 4:3–6", "Пояснение слова", "Десницкий", "Место не выбрано", "ВЕРХ", "Низ", "Просто христианство", "Своё название", "Надпись", "1:30–до конца", "Карта"):
        assert s.replace(" ", "") in t.replace("\u00a0", " ").replace(" ", ""), s   # «Верх» — прежний caps: на листе заглавными
    assert pg.locator(".rows .v mark").count() >= 1 and pg.locator(".rows .v b").count() >= 1   # оформление стихов видно
    done(ctx, pg)


def test_editing_text_keeps_everything_else(browser, base_url):
    ctx, pg = opened(browser, base_url, RICH)
    was = {b["id"]: b for b in pg.evaluate("state.blocks")}
    for id, off in (("t1", 3), ("q1", 5), ("i1", 4), ("i2", 3), ("v1", 7), ("f1", 5), ("n1", 4)):
        caret(pg, id, off)
        pg.keyboard.type("Ж")
    caret(pg, under(pg, "m1~1")[0]["id"], 6)
    pg.keyboard.type("ДА")
    now = {b["id"]: b for b in pg.evaluate("state.blocks")}
    assert list(now) == list(was)
    exp = json.loads(json.dumps(was))
    exp["t1"]["parts"][0]["html"] = "БогЖ сеет <mark>щедро</mark><br>• раз<br>• два"
    exp["t1"]["text"] = exp["t1"]["parts"][0]["html"]
    exp["t1"]["name"] = now["t1"]["name"]
    exp["q1"]["text"] = "МысльЖ <i>важная</i>"
    exp["i1"]["desc"] = "ПолеЖ в Галилее на закате"
    exp["i2"]["name"] = "ДваЖ фото"
    exp["v1"]["desc"] = "ПодписьЖ"
    exp["f1"]["desc"] = "КартаЖ\nпутешествий"
    exp["n1"]["text"] = "СветЖ\nпогромче"
    exp["m1"]["split"]["speech"][1] = "ГоворюДА на второй части<br><br>ещё"
    assert now == exp
    assert now["t1"]["name"].startswith("БогЖ") and pg.evaluate(GOOD) == ""
    done(ctx, pg)


def test_notes_stay_between_paragraphs(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": "Раз<br><br>Два"}, thesis("t1", "Мысль")))
    caret(pg, under(pg, "sp")[0]["id"], 3)
    pg.keyboard.press("Enter")
    pg.locator("#opts [data-add=note]").click()
    pg.keyboard.type("музыка")
    assert kinds(pg) == ["splash", "text", "note", "text", "thesis"]
    n = pg.evaluate("state.blocks[1]")
    assert (n["type"], n["text"], n["at"]) == ("note", "музыка", {"s": "sp", "n": 1}) and pg.evaluate("state.blocks[0].speech") == "Раз<br><br>Два"
    pg.evaluate("setView('slides')")
    assert pg.locator(".film .st").count() == 3
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    assert kinds(pg) == ["splash", "text", "note", "text", "thesis"] and pg.evaluate(GOOD) == ""
    done(ctx, pg)


def test_text_above_the_first_slide_gets_a_splash(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon(id="empty"))
    assert kinds(pg) == ["splash", "text"] and pg.evaluate("state.blocks.length") == 0
    pg.keyboard.type("Начало")   # курсор уже в строке: писать можно сразу
    b = pg.evaluate("state.blocks")
    assert [(x["type"], x["speech"]) for x in b] == [("splash", "Начало")] and pg.evaluate(SHEET) == ""
    done(ctx, pg)


# ---------- Случайная работа на обеих вкладках ----------

RANDOM_OPS = """async (seed) => {
  let s = seed; const rnd = n => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) % n; }, pick = a => a[rnd(a.length)], sleep = ms => new Promise(r => setTimeout(r, ms));
  const log = window.__log = [], E = OL_EDITOR, R = () => document.querySelector('.rows'), txt = () => E.doc().rows.filter(r => r.text !== undefined && r.cx === undefined);
  const at = (x, k) => { const w = document.createTreeWalker(x, 4); let n, l = null; while ((n = w.nextNode())){ l = n; if (k <= n.length) return [n, k]; k -= n.length; } return l ? [l, l.length] : [x, 0]; };
  const put = (r1, a, r2, b) => { const X = id => E.node(id).querySelector('.x'); R().focus(); const p = at(X(r1.id), a), q = at(X((r2 || r1).id), b == null ? a : b); getSelection().setBaseAndExtent(p[0], p[1], q[0], q[1]); document.dispatchEvent(new Event('selectionchange')); };
  const ev = (type, data) => { const e = new InputEvent('beforeinput', { inputType:type, data:data == null ? null : data, bubbles:true, cancelable:true }); R().dispatchEvent(e); return e.defaultPrevented; };
  const type = t => { for (const c of t) if (!ev('insertText', c)) document.execCommand('insertText', false, c); };
  const TEXT = {
    type(){ const r = pick(txt()); put(r, rnd(r.text.length + 1)); type(pick(['слово ', 'Ы', ' и ', '«да»', '- '])); return r.type; },
    enter(){ const r = pick(txt()); put(r, rnd(r.text.length + 1)); if (!ev('insertParagraph')) document.execCommand('insertParagraph'); if (rnd(2)) type('новое'); return r.type; },
    back(){ const r = pick(txt()); put(r, rnd(3) ? 0 : rnd(r.text.length + 1)); if (!ev('deleteContentBackward')) document.execCommand('delete'); return r.type; },
    del(){ const r = pick(txt()); put(r, r.text.length); if (!ev('deleteContentForward')) document.execCommand('forwardDelete'); return r.type; },
    range(){ const a = txt(); let i = rnd(a.length), j = Math.min(a.length - 1, i + rnd(4)); put(a[i], rnd(a[i].text.length + 1), a[j], rnd(a[j].text.length + 1)); if (getSelection().isCollapsed) return 'пусто'; if (rnd(2)) ev('deleteContentBackward') || document.execCommand('delete'); else ev('insertText', 'я') || document.execCommand('insertText', false, 'я'); return i + '-' + j; },
    fmt(){ const a = txt(); let i = rnd(a.length), j = Math.min(a.length - 1, i + rnd(3)); put(a[i], 0, a[j], a[j].text.length); const b = [...document.querySelectorAll('#fmt button:not([hidden])')]; if (document.querySelector('#fmt').hidden || !b.length) return 'нет'; const k = pick(b); k.click(); return k.dataset.f; },
    add(){ const r = txt().find(x => x.type === 'text' && !x.text) || null; if (!r) return 'нет места'; put(r, 0); const b = [...document.querySelectorAll('#opts:not([hidden]) button')].filter(x => x.dataset.add !== 'scripture'); if (!b.length) return 'нет ряда'; const k = pick(b); k.click(); type(pick(['Новый слайд', ''])); return k.dataset.add; },
    pick(){ const a = txt().filter(x => x.type === 'text' && x.text.length > 5); if (!a.length) return 'нет'; const r = pick(a); put(r, 1, r, 4 + rnd(r.text.length - 4)); const b = [...document.querySelectorAll('#opts.pick:not([hidden]) button')].filter(x => x.dataset.add !== 'scripture'); if (!b.length) return 'нет ряда'; const k = pick(b); k.click(); return k.dataset.add; },
    drop(){ const b = [...document.querySelectorAll('button.rm')]; if (b.length < 4) return 'мало'; const k = pick(b), id = k.closest('.ln').dataset.id; k.click(); return id; },
    uncut(){ const b = [...document.querySelectorAll('[data-cut]')]; if (!b.length) return 'нет'; pick(b).click(); return 'да'; },
    move(){ const a = E.doc().rows; const i = 1 + rnd(a.length - 1), q = txt(); const r = q.find(x => a.indexOf(x) >= i) || q[0], z = q[Math.min(q.length - 1, q.indexOf(r) + 1 + rnd(2))]; put(r, 0, z, z.text.length); const dt = new DataTransfer(); R().dispatchEvent(Object.defineProperty(new Event('cut', { bubbles:true, cancelable:true }), 'clipboardData', { value:dt })); if (!dt.getData('application/x-crosspect-rows')) return 'одна строка'; const t = pick(txt()); put(t, t.text.length); R().dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:dt })); return 'да'; },
    paste(){ const r = pick(txt()); put(r, rnd(r.text.length + 1)); const dt = new DataTransfer(); dt.setData('text/plain', pick(['Одна строка', 'Раз\\n\\nДва\\r\\nТри', '  с\\u00a0пробелами  '])); R().dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:dt })); return r.type; },
    title(){ const t = document.querySelector('.doc-t'); t.focus(); document.execCommand('insertText', false, 'Х'); return ''; },
    verses(){ const r = pick(E.doc().rows.filter(x => x.type === 'scripture' && x.cx === undefined && !x.k && x.book)) ; if (!r) return 'нет'; E.node(r.id).querySelector('[data-ed]').click(); const b = [...document.querySelectorAll('.stp [data-z^="n:"]')]; const n = b.length ? 1 + rnd(3) : 0; for (let i = 0; i < n; i++) pick([...document.querySelectorAll('.stp [data-z^="n:"]')]).click(); document.querySelector('.bar').dispatchEvent(new KeyboardEvent('keydown', { key:'Escape', bubbles:true, cancelable:true })); return n; },
    undo(){ const n = 1 + rnd(4); for (let i = 0; i < n; i++) undo(); return n; },
    redo(){ const n = 1 + rnd(3); for (let i = 0; i < n; i++) redo(); return n; }
  };
  const SLIDES = {
    move(){ const b = pick(state.blocks); moveTo(b, rnd(state.blocks.length + 1)); return b.id; },
    dup(){ const b = pick(state.blocks); if (state.blocks.length > 40) return ''; duplicate(b); return b.id; },
    remove(){ if (state.blocks.length < 4) return ''; const b = pick(state.blocks); removeBlock(b); return b.id; },
    add(){ const t = pick(Object.keys(TYPES)); addBlock(t, rnd(state.blocks.length + 1)); return t; },
    speech(){ const u = pick(units().filter(x => TYPES[x.type].slide)); u.speech = pick(['Из «Слайдов»<br>вторая<br><br>абзац', '', '<b>жирно</b>']); change(); renderMain(); return u.id; },
    split(){ const b = state.blocks.find(x => splitItem(x)); if (!b) return ''; setSplitMode(b, pick(['whole', 'verses', 'manual']), 1 + rnd(3)); change(); renderMain(); return b.split.mode; },
    undo(){ undo(); return ''; }, redo(){ redo(); return ''; }
  };
  const check = """ + GOOD + """, sheet = """ + SHEET + """;
  for (let i = 0; i < 45; i++){
    const text = view === 'text', M = text ? TEXT : SLIDES, k = rnd(9) === 0 ? 'tab' : pick(Object.keys(M));
    try { log.push((text ? 'Т.' : 'С.') + k + ' ' + (k === 'tab' ? (setView(text ? 'slides' : 'text'), await sleep(30), '') : M[k]())); }
    catch(e){ return log.join(' | ') + ' → ' + e.stack; }
    await sleep(8);
    const bad = check() || (view === 'text' ? sheet() : ''); if (bad) return log.slice(-6).join(' | ') + ' → ' + bad;
  }
  return '';
}"""
SEEDS = range(3)


@pytest.mark.parametrize("seed", SEEDS)
def test_random_work_in_both_tabs(browser, base_url, seed):
    ctx, pg = opened(browser, base_url, RICH)
    pg.evaluate("Promise.all([trIndex('ru'), bookText('ru', 41)])")
    pg.evaluate("setView('slides')")
    pg.evaluate("Promise.all(Object.keys(bibles).map(k => bibles[k].safe))")
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    pg.evaluate("OL_EDITOR.focus(OL_EDITOR.doc().rows.find(r => r.type === 'text').id, 0)")
    bad = pg.evaluate(RANDOM_OPS, seed * 7919 + 17)
    assert bad == "", bad
    assert pg.errors == []
    # сохранить, перезагрузить — документ и лист те же
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    pg.locator(".hd-act", has_text="Сохранить").click()
    pg.wait_for_function("ed.mode === 'view' && !ed.saving")
    strip = "() => canon(state.blocks.map(b => { const z = JSON.parse(JSON.stringify(b)); delete z.collapsed; if (z.layers && !z.layers.length) delete z.layers; if (z.items) z.items = z.items.map(i => Object.assign({ translation:'' }, i)); return z; })) + canon(state.meta)"
    was = pg.evaluate(strip)
    pg.reload()
    pg.wait_for_selector(".paper .rows")
    assert pg.evaluate(strip) == was and pg.evaluate(SHEET) == ""
    done(ctx, pg)


# ---------- Правка ----------

def test_scripture_is_picked_on_the_sheet(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": "Начало"}, thesis("t1", "Мысль")))
    caret(pg, under(pg, "sp")[0]["id"], 6)
    pg.keyboard.press("Enter")
    n = len(pg.evaluate("state.blocks"))
    pg.locator("#opts [data-add=scripture]").click()
    assert len(pg.evaluate("state.blocks")) == n   # место ещё не выбрано — слайда нет
    pg.wait_for_function("document.querySelectorAll('.stp button').length > 10")
    keys(pg, "мк 4 3-4")
    pg.wait_for_function("((state.blocks[1].items || [])[0] || { verses:[] }).verses.filter(v => v.text).length === 2")
    b = pg.evaluate("state.blocks[1]")
    it = b["items"][0]
    assert (b["type"], it["lang"], it["book"], it["chapter"], it["sel"], [v["num"] for v in it["verses"]]) == ("scripture", "ru", 41, 4, [3, 4], ["3", "4"])
    assert it["ref"] == "От Марка 4:3–4" and it["verses"][0]["text"].startswith("слушайте") and it["verses"][0]["orig"] == it["verses"][0]["text"]
    pg.keyboard.press("Enter")
    pg.keyboard.type("После чтения")
    assert pg.evaluate("state.blocks[1].speech") == "После чтения" and pg.evaluate(GOOD) == ""
    # передумали: полосу открыли, места не выбрали — слайда не появилось
    pg.keyboard.press("Enter")
    pg.locator("#opts [data-add=scripture]").click()
    pg.wait_for_selector(".bar")
    pg.keyboard.press("Escape")
    assert [x["type"] for x in pg.evaluate("state.blocks")] == ["splash", "scripture", "thesis"] and pg.evaluate(SHEET) == ""
    pg.evaluate("setView('slides')")
    assert pg.locator(".film .st").count() == 3
    done(ctx, pg)


def test_verses_added_keep_edited_ones(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash"}, passage("m1", {"mode": "manual", "per": 2, "breaks": [5], "starts": [3, 5]}, "Текст", True)))
    pg.evaluate("Promise.all([trIndex('ru'), bookText('ru', 41)])")
    pg.locator("[data-ed]").click()
    pg.locator(".stp [data-z='n:7']").click()
    pg.keyboard.press("Escape")
    it = pg.evaluate("state.blocks[1].items[0]")
    assert it["sel"] == [3, 4, 5, 6, 7] and "<b>вышел</b>" in it["verses"][0]["text"] and it["verses"][4]["text"].startswith("Иное упало в терние")
    assert pg.evaluate("state.blocks[1].split.breaks") == [5] and pg.locator(".ln.cont").count() == 1
    # × убирает деление, отмена возвращает
    h = pg.evaluate("document.querySelector('.rows').offsetHeight")
    pg.locator(".ln.sc .v p").first.hover()
    pg.locator("[aria-label='Убрать деление']").click()
    assert pg.locator(".ln.cont").count() == 0 and pg.evaluate("units().length") == 2
    pg.keyboard.press("Control+z")
    assert pg.locator(".ln.cont").count() == 1 and pg.evaluate("document.querySelector('.rows').offsetHeight") == h
    done(ctx, pg)


def test_formatting(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": "Доброе утро<br><br>Второй абзац"}, thesis("t1", "Бог сеет щедро<br>и всюду")))
    a, b = under(pg, "sp")
    F = lambda k: pg.locator("#fmt [data-f='%s']" % k)
    assert pg.locator("#fmt").is_hidden()
    caret(pg, a["id"], 0, 6)
    assert pg.locator("#fmt").is_visible() and F("•").is_hidden()
    box, sel = pg.locator("#fmt").bounding_box(), pg.evaluate("getSelection().getRangeAt(0).getBoundingClientRect().top")
    assert box["y"] + box["height"] <= sel
    F("b").click()
    F("i").click()
    assert pg.evaluate("state.blocks[0].speech") == "<b><i>Доброе</i></b> утро<br><br>Второй абзац" and F("b").get_attribute("aria-pressed") == "true"
    pg.keyboard.press("Control+b")
    assert pg.evaluate("state.blocks[0].speech").startswith("<i>Доброе</i> утро")
    # через два абзаца
    pg.evaluate("""([a, b]) => { const n = id => OL_EDITOR.node(id).querySelector('.x'), w = document.createTreeWalker(n(a), 4); let l, x; while ((x = w.nextNode())) l = x; getSelection().setBaseAndExtent(l, 1, n(b).firstChild, 6); }""", [a["id"], b["id"]])
    F("mark").click()
    assert pg.evaluate("state.blocks[0].speech") == "<i>Доброе</i> <mark>утро</mark><br><br><mark>Второй</mark> абзац"
    F("clear").click()
    assert pg.evaluate("state.blocks[0].speech") == "<i>Доброе</i> утро<br><br>Второй абзац"
    # отмена — по шагу на каждое оформление
    pg.keyboard.press("Control+z")
    assert "<mark>утро</mark>" in pg.evaluate("state.blocks[0].speech")
    # тезис: заглавные, список; Enter продолжает список, второй Enter выводит из него
    caret(pg, "t1", 0, 100)
    F("•").click()
    assert pg.evaluate("state.blocks[1].parts[0].html") == "• Бог сеет щедро<br>• и всюду"
    caret(pg, "t1", 2, 5)
    F("up").click()
    assert pg.evaluate("state.blocks[1].parts[0].html").startswith("• <span class=\"up\">Бог</span> сеет")
    caret(pg, "t1", 100)
    pg.keyboard.press("Enter")
    pg.keyboard.type("ещё")
    assert pg.evaluate("state.blocks[1].text").endswith("<br>• ещё")
    p = pg.evaluate("state.blocks[1].parts[0]")
    assert (p["align"], p["scale"], p["frame"]) == ("left", 90, True) and pg.evaluate(GOOD) == ""
    done(ctx, pg)


def test_paste_from_word_is_plain(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": "<b>Начало</b>"}))
    caret(pg, under(pg, "sp")[0]["id"], 6)
    pg.evaluate("""() => { const d = new DataTransfer(); d.setData('text/plain', ' и\\u00a0дальше\\r\\n\\r\\nВторой\\tабзац '); d.setData('text/html', '<p style="font-weight:bold">x</p>'); document.querySelector('.rows').dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:d })); }""")
    assert pg.evaluate("state.blocks[0].speech") == "<b>Начало</b>и дальше<br><br>Второй абзац"
    done(ctx, pg)


def test_cut_and_paste_moves_a_slide_with_its_look(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": "Раз"}, thesis("t1", "Мысль", "Текст"), {"id": "q1", "type": "quote", "text": "Цитата", "first": "А", "last": "Б", "speech": "Конец"}))
    look = pg.evaluate("state.blocks[1].parts[0]")
    pg.evaluate("""() => { const x = id => OL_EDITOR.node(id).querySelector('.x').firstChild, a = OL_EDITOR.doc().rows; document.querySelector('.rows').focus(); getSelection().setBaseAndExtent(x('t1'), 0, x(a[3].id), 5);
      const d = window.__d = new DataTransfer(); document.querySelector('.rows').dispatchEvent(Object.defineProperty(new Event('cut', { bubbles:true, cancelable:true }), 'clipboardData', { value:d })); }""")
    assert [b["type"] for b in pg.evaluate("state.blocks")] == ["splash", "quote"]
    assert "Мысль" in pg.evaluate("__d.getData('text/plain')")
    caret(pg, under(pg, "q1")[0]["id"], 5)
    pg.evaluate("document.querySelector('.rows').dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:__d }))")
    b = pg.evaluate("state.blocks")
    assert [x["type"] for x in b] == ["splash", "quote", "thesis"] and b[2]["parts"] == [look] and b[2]["speech"] == "Текст" and b[2]["id"] != "t1"
    done(ctx, pg)


# ---------- Две вкладки — один документ ----------

def test_both_tabs_see_each_other(browser, base_url):
    ctx, pg = opened(browser, base_url, RICH, view="slides")
    pg.evaluate("Promise.all(Object.keys(bibles).map(k => bibles[k].safe))")
    start = pg.evaluate("canon({ meta:state.meta, b:state.blocks })")
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    caret(pg, "t1", 0)
    pg.keyboard.type("Да! ")
    pg.evaluate("setView('slides')")
    assert pg.evaluate("selId") == "t1" and "Да! Бог сеет" in pg.locator(".stage .sl").inner_text().replace("\u00a0", " ")
    pg.locator(".speech .rich").click()
    pg.keyboard.press("End")
    pg.keyboard.type(" из «Слайдов»")
    pg.evaluate("moveTo(blockById('t1'), 1); duplicate(blockById('q1')); removeBlock(blockById('v1'))")
    pg.evaluate("selectBlock('t1'); setView('text')")
    pg.wait_for_selector(".paper .rows")
    rows = pg.evaluate("OL_EDITOR.doc().rows.map(r => [r.id, r.type, r.text])")
    ids = [r[0] for r in rows]
    assert ids[:2] == ["n0", "t1"] and rows[2][2] == "Текст тезиса из «Слайдов»" and "v1" not in ids and sum(r[1] == "quote" for r in rows) == 2
    # отмена идёт через обе вкладки и до самого начала, повтор — обратно
    end = pg.evaluate(DOC)
    steps = pg.evaluate("hist.undo.length")
    for k in range(steps):
        pg.keyboard.press("Control+z")
        if k == 2:
            pg.evaluate("setView('slides')")
        if k == 3:
            pg.evaluate("setView('text')")
            pg.wait_for_selector(".paper .rows")
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    assert not pg.evaluate("canUndo()") and pg.evaluate("canon({ meta:state.meta, b:state.blocks })") == start and pg.evaluate(SHEET) == ""
    for _ in range(steps):
        pg.locator(".hist-redo").click()
    assert pg.evaluate("s => { const k = x => canon(JSON.parse(x).blocks); return k(s) === k(JSON.stringify(state)); }", end) and pg.evaluate(SHEET) == ""
    done(ctx, pg)


def test_undo_returns_the_caret(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": "Первый<br><br>Второй"}, thesis("t1", "Мысль")))
    a, b = under(pg, "sp")
    caret(pg, b["id"], 3)
    pg.keyboard.type("ЖЖ")
    caret(pg, "t1", 2)
    pg.keyboard.type("Я")
    pg.keyboard.press("Control+z")
    assert pg.evaluate("[OL_EDITOR.car().id, OL_EDITOR.car().off]") == ["t1", 2]
    pg.keyboard.press("Control+z")
    assert pg.evaluate("[OL_EDITOR.car().id, OL_EDITOR.car().off]") == [b["id"], 3] and pg.evaluate("state.blocks[0].speech") == "Первый<br><br>Второй"
    pg.keyboard.type("!")
    assert pg.evaluate("state.blocks[0].speech") == "Первый<br><br>Вто!рой"
    done(ctx, pg)


ON = "[...document.querySelectorAll('.toc .it.on')].map(x => x.dataset.k).join()"
IT = ".toc .it[data-k='%s']"


def test_selection_goes_both_ways(browser, base_url):
    ctx, pg = opened(browser, base_url, RICH)
    caret(pg, under(pg, "m1~1")[1]["id"], 1)
    assert pg.evaluate(ON) == "m1~1" and pg.evaluate("selId") == "m1~1"
    caret(pg, "q1", 1)
    assert pg.evaluate(ON) == "q1"
    # слайд → строка
    pg.locator(IT % "t1" + " .go").click()
    pg.wait_for_timeout(700)
    n, scr = pg.locator(".ln[data-id=t1]").bounding_box(), pg.locator(".scr").bounding_box()
    assert scr["y"] <= n["y"] <= scr["y"] + 400 and "cur" in pg.locator(".ln[data-id=t1]").get_attribute("class") and pg.evaluate("selId") == "t1"
    # карандаш и нажатие на превью — «Слайды» на этом слайде, у отрывка — на этой части
    pg.locator(IT % "m1~1" + " .pv").click()
    pg.locator(IT % "m1~1" + " .pvw").click()
    pg.wait_for_selector(".film")
    assert pg.evaluate("selId") == "m1~1" and pg.locator(".film .st.on").get_attribute("data-id") == "m1~1"
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".toc .it")
    assert pg.evaluate(ON) == "m1~1"
    pg.locator(IT % "q1" + " .ih").hover()
    pg.locator(IT % "q1" + " .pen").click()
    pg.wait_for_selector(".film")
    assert pg.evaluate("view") == "slides" and pg.evaluate("ed.mode") == "edit" and pg.evaluate("selId") == "q1"
    done(ctx, pg)


def test_list_scrolls_by_itself(browser, base_url):
    """Прокрутки две: лист список не двигает; курсор ушёл к слайду, которого в списке не видно, — список подъезжает"""
    ctx, pg = opened(browser, base_url, sermon(*[thesis("t%d" % i, "Тезис %d" % i, "Абзац. " * 60) for i in range(40)]))
    top = "document.querySelector('.toc').scrollTop"
    pg.evaluate("document.querySelector('.scr').scrollTop = 4000")
    pg.wait_for_timeout(300)
    assert pg.evaluate(top) == 0 and pg.evaluate(ON) == "t0"
    caret(pg, "t35", 1)
    pg.wait_for_function(top + " > 100")
    a, b = pg.locator(IT % "t35").bounding_box(), pg.locator(".toc").bounding_box()
    assert b["y"] <= a["y"] and a["y"] + a["height"] <= b["y"] + b["height"] and pg.evaluate(ON) == "t35"
    y = pg.evaluate("document.querySelector('.scr').scrollTop")
    pg.evaluate("document.querySelector('.toc').scrollTop = 0")
    pg.wait_for_timeout(300)
    assert pg.evaluate(top) == 0 and pg.evaluate("document.querySelector('.scr').scrollTop") == y   # список прокрутили сами — стоит, где поставили
    done(ctx, pg)


def test_return_to_the_same_place(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon(*[thesis("t%d" % i, "Тезис %d" % i, "Абзац. " * 60) for i in range(12)]))
    pg.locator(".ln[data-id=t8]").scroll_into_view_if_needed()
    caret(pg, under(pg, "t7")[0]["id"], 11)
    pg.wait_for_timeout(200)
    y = pg.evaluate("document.querySelector('.scr').scrollTop")
    assert y > 500
    pg.evaluate("setView('slides')")
    pg.wait_for_selector(".film")
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    assert abs(pg.evaluate("document.querySelector('.scr').scrollTop") - y) < 2 and pg.evaluate("[document.activeElement.className, OL_EDITOR.car().off]") == ["rows", 11]
    pg.evaluate("setView('slides')")
    pg.evaluate("selectBlock('t2')")
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    assert pg.evaluate(ON) == "t2" and 0 <= pg.locator(".ln[data-id=t2]").bounding_box()["y"] - pg.locator(".scr").bounding_box()["y"] <= 200
    done(ctx, pg)


# ---------- Слайды справа ----------

GAPS = """() => { const n = [...document.querySelectorAll('.rows > .ln')], b = x => (x.querySelector('.box') || x).getBoundingClientRect(); return n.slice(1).map((x, i) => [n[i].classList.contains('t') || x.classList.contains('t') ? 't' : x.classList.contains('cont') ? 'c' : 's', Math.round(b(x).top - b(n[i]).bottom)]); }"""


@pytest.mark.parametrize("size", [(1920, 1000), (1440, 900), (1280, 720)])
def test_sheet_keeps_its_rhythm(browser, base_url, size):
    many = [thesis("t%d" % i, "Мысль %d" % i) for i in range(20)]
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": "Начало"}, passage("m1", {"mode": "verses", "per": 1, "breaks": [], "starts": [3, 4, 5, 6]}), *many, {"id": "end", "type": "quote", "text": "Мысль", "first": "", "last": "Льюис", "speech": "Абзац. " * 300}), viewport={"width": size[0], "height": size[1]})
    g = pg.evaluate(GAPS)
    assert {v for k, v in g if k == "s"} == {20} and {v for k, v in g if k == "c"} == {0} and {v for k, v in g if k == "t"} == {12}   # пустот из-за слайдов нет
    done(ctx, pg)


def test_previews_follow_typing_and_window(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash"}, thesis("t1", "Мысль"), thesis("t2", "Вторая")))
    assert pg.locator(".toc .sl").count() == 0
    pg.get_by_role("button", name="Развернуть все превью").click()
    pg.wait_for_function("document.querySelectorAll('.toc .sl').length === 3")
    slide = lambda k: "document.querySelector(\"%s .pvw\")" % (IT % k)
    caret(pg, "t1", 5)
    pg.keyboard.type(" щедрая")
    pg.wait_for_function(slide("t1") + ".textContent.includes('щедрая')")
    assert pg.locator(IT % "t1" + " .lb").inner_text() == "Мысль щедрая"
    other = pg.evaluate(slide("t2") + "._fp")
    pg.locator(".doc-t").click()
    pg.keyboard.press("End")
    pg.keyboard.type("!")
    pg.wait_for_function(slide("sp") + ".textContent.includes('!')")
    assert pg.evaluate(slide("t2") + "._fp") == other   # чужие слайды не перерисовываются
    for w, want in ((1920, 690), (1440, 388.8), (1100, 340)):
        pg.set_viewport_size({"width": w, "height": 900})
        pg.wait_for_function("(() => { const c = %s, s = c.querySelector('.sl'); return Math.abs(parseFloat(s.style.getPropertyValue('--s')) * 1920 - c.clientWidth) < 2; })()" % slide("t1"))
        assert abs(pg.locator(".toc").bounding_box()["width"] - want) < 1.5 and pg.evaluate("document.documentElement.scrollWidth") == w
    pg.set_viewport_size({"width": 1000, "height": 800})
    pg.wait_for_timeout(200)
    assert pg.locator(".toc").is_hidden() and pg.evaluate("document.documentElement.scrollWidth") == 1000
    done(ctx, pg)


@pytest.mark.parametrize("theme", ["light", "dark"])
def test_contents_list(browser, base_url, theme):
    ctx, pg = opened(browser, base_url, RICH, edit=False, color_scheme=theme)
    rows = pg.evaluate("[...document.querySelectorAll('.toc .it')].map(n => [n.querySelector('i').textContent, (n.querySelector('.ti-c svg') || { getAttribute:() => '' }).getAttribute('aria-label'), n.querySelector('.lb').textContent, n.classList.contains('kid')])")
    assert rows[:5] == [["1", "Заставка", "Заставка", False], ["", "Писание", "Марка 4:3–6", False], ["2", "", "4:3–4", True], ["3", "", "4:5–6", True], ["4", "Писание", "От Марка 4:3–6 · От Марка 4:3–6", False]]
    assert ["Тезис", "Цитата", "Картинка", "Видео", "Другое"] == [k for k in dict.fromkeys(r[1] for r in rows) if k not in ("Заставка", "Писание", "")]
    assert any(r[2].startswith("Мысль важная") for r in rows) and len(rows) == 15 and rows[-1][2] == "Заставка"
    # раскрыли два: ничего лишнего не нарисовано, список не прыгает; после перезагрузки они же и раскрыты
    y = pg.locator(IT % "m1").bounding_box()["y"]
    for k in ("m1", "t1"):
        b = pg.locator(IT % k + " .pv")
        assert b.get_attribute("aria-expanded") == "false"
        b.focus()
        pg.keyboard.press("Enter")
        assert b.get_attribute("aria-expanded") == "true" and pg.evaluate("document.activeElement.className") == "tb pv"
    pg.wait_for_function("document.querySelectorAll('.toc .sl').length === 2")
    assert "СЛУШАЙТЕ" in pg.locator(IT % "m1" + " .sl").inner_text().upper() and abs(pg.locator(IT % "m1").bounding_box()["y"] - y) < 1
    p, q = pg.locator(IT % "m1" + " .pvw").bounding_box(), pg.locator(".toc").bounding_box()
    assert abs(p["width"] / p["height"] - 16 / 9) < 0.02 and p["x"] >= q["x"] and p["x"] + p["width"] <= q["x"] + q["width"]
    pg.reload()
    pg.wait_for_function("document.querySelectorAll('.toc .sl').length === 2")
    assert pg.evaluate("[...document.querySelectorAll('.toc .pvw')].map(n => n.parentNode.dataset.k)") == ["m1", "t1"]
    # у другой конспекты — свои
    open_sermon(pg, sermon(thesis("t1", "Своя"), id="s2"), edit=False, view="text")
    pg.wait_for_function("state.id === 's2' && document.querySelectorAll('.toc .it').length === 1")
    assert pg.locator(".toc .pvw").count() == 0
    pg.get_by_role("button", name="Развернуть все превью").click()
    assert pg.locator(".toc .pvw").count() == 1
    pg.get_by_role("button", name="Свернуть все превью").click()
    assert pg.locator(".toc .pvw").count() == 0
    # полоса прокрутки тонкая и без дорожки; светлой заливки в тёмной теме нет
    bars = pg.evaluate("[...document.querySelectorAll('.cols .scr, .cols .lst, .toc')].map(n => [n.className, getComputedStyle(n).scrollbarWidth, getComputedStyle(n).scrollbarColor])")
    assert len(bars) == 3 and all(b[1] == ("none" if ENGINE == "firefox" else "thin") and b[2].replace(" ", "").endswith(("transparent", ",0)")) for b in bars), bars   # в Firefox полосы прячет сам Playwright
    done(ctx, pg)


def test_pencil_starts_editing_only_if_allowed(browser, base_url):
    mine, his = record(sermon(thesis("t1", "Моя"), id="m"), owner="a@x.pl"), record(sermon(thesis("t1", "Чужая"), id="h"), owner="b@x.pl")
    ctx, pg = opened(browser, base_url, None, user={"email": "a@x.pl", "name": "Анна"}, sermons={"m": mine, "h": his})
    for id, mode, label in (("h", "view", "Открыть слайд 1"), ("m", "edit", "Редактировать слайд 1")):
        pg.evaluate("id => navigate(sermonHash(id))", id)
        pg.wait_for_function("id => state && state.id === id && !ed.busy && document.querySelector('.toc .it')", arg=id)
        b = pg.locator(IT % "t1" + " .pen")
        assert b.get_attribute("aria-label") == label
        b.focus()
        assert pg.evaluate("getComputedStyle(document.activeElement).opacity") == "1"   # с клавиатуры карандаш виден
        pg.keyboard.press("Enter")
        pg.wait_for_selector(".film")
        pg.wait_for_function("m => ed.mode === m && !ed.busy", arg=mode)
        assert pg.evaluate("[view, selId]") == ["slides", "t1"]
    done(ctx, pg)


# ---------- Просмотр и правка, шапка, статус ----------

def test_right_side_of_slide_rows(browser, base_url):
    """Справа у строк-слайдов: в правке — всегда ×, в просмотре — ничего, кроме перевода и скрепки"""
    ctx, pg = opened(browser, base_url, RICH)
    side = """() => [...document.querySelectorAll('.ln:not(.t):not(.cont)')].map(n => { const b = n.querySelector('.rm'); return [n.dataset.id, !!b && b.querySelectorAll('svg').length === 1 && getComputedStyle(b.querySelector('svg')).opacity === '1']; })"""
    pg.mouse.move(5, 5)
    rows = pg.evaluate(side)
    assert len(rows) == 16 and all(x for _, x in rows), rows
    assert pg.locator(".ln[data-id=i1] .clip svg").is_visible() and pg.locator(".ln[data-id=i1] .clip").get_attribute("aria-label") == "Прикрепить файл" and pg.locator(".ln[data-id=i1] .clip").inner_text() == ""
    pg.locator(".hd-act").click()
    pg.wait_for_function("ed.mode === 'view'")
    assert pg.locator(".paper .rm").count() == 0 and pg.locator(".ln[data-id=m1] .tr").is_visible()
    assert pg.evaluate("[...document.querySelectorAll('.paper .row svg')].every(s => s.classList.contains('tic') || s.closest('.clip'))")
    done(ctx, pg)


@pytest.mark.parametrize("w", [1440, 1280])
def test_splash_settings_fit_the_narrow_panel(browser, base_url, w):
    ctx, pg = opened(browser, base_url, RICH, view="slides", viewport={"width": w, "height": 800})
    pg.evaluate("selectBlock('sp')")
    pg.wait_for_selector(".splash-kind")
    assert pg.evaluate("(() => { const s = document.querySelector('.side'); return s.scrollWidth <= s.clientWidth; })()")
    done(ctx, pg)


HEAD = "() => ['.hd-back', '.hd-title', '.stdrop', '.seg', '.hd-share', '.hd-act', '.hd-more'].map(s => { const r = document.querySelector('.topbar ' + s).getBoundingClientRect(); return [s, Math.round(r.left), Math.round(r.width)]; })"
LINES = "() => [...document.querySelectorAll('.ln')].map(n => { const r = n.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; })"


@pytest.mark.parametrize("size", [(1920, 1000), (1440, 900), (1280, 800)])
def test_view_and_edit_do_not_move_anything(browser, base_url, size):
    long = "Очень длинное название проповеди о сеятеле, почве и всём остальном"
    ctx, pg = opened(browser, base_url, dict(RICH, meta=dict(RICH["meta"], title=long)), edit=False, viewport={"width": size[0], "height": size[1]})
    a = pg.evaluate(HEAD)
    x = {k: (l, l + w) for k, l, w in a}
    assert x[".hd-title"][1] <= x[".stdrop"][0] and x[".stdrop"][1] <= x[".seg"][0] and x[".hd-more"][1] <= size[0] and pg.locator(".topbar").bounding_box()["height"] <= 66
    # в просмотре лист не правят
    assert pg.locator(".paper [contenteditable=true]").count() == 0 and pg.locator("button.rm").count() == 0 and pg.locator(".hist-undo").is_hidden()
    pg.locator(".ln[data-id=t1] .x").click()
    assert pg.locator(".hd-act.nudge").count() == 1 and pg.locator(".toast").count() == 0 and pg.evaluate("selId") == "t1"
    lines = pg.evaluate(LINES)
    pg.locator(".hd-act").click()
    pg.wait_for_function(EDIT)
    assert pg.evaluate(HEAD) == a and pg.evaluate(LINES) == lines and pg.locator(".hd-act").inner_text().strip() == "Сохранить"
    assert pg.locator(".hist-undo").is_visible() and pg.locator("button.rm").count() > 5
    r = pg.locator(".hist").bounding_box()
    assert r["x"] >= x[".seg"][1]
    pg.evaluate("setView('slides')")
    b = pg.evaluate(HEAD)
    assert b == a   # шапка одна на обеих вкладках
    pg.locator(".hd-act").click()
    pg.wait_for_function("ed.mode === 'view'")
    assert pg.evaluate(HEAD) == a
    done(ctx, pg)


def test_rare_actions_are_in_the_menu(browser, base_url):
    ctx, pg = opened(browser, base_url, RICH, edit=False)
    pg.locator(".hd-share").click()
    pg.wait_for_selector(".overlay.open [aria-label='Поделиться']")
    pg.keyboard.press("Escape")
    for view in ("text", "slides"):
        pg.evaluate("v => setView(v)", view)
        pg.locator(".hd-more").click()
        m = [t.strip() for t in pg.locator(".menu > button:visible").all_inner_texts()]
        assert "Показ" in m and "Экспорт" in m and "Поделиться" not in m
        assert pg.locator(".menu .theme-g").count() == (1 if view == "text" else 0)
        pg.keyboard.press("Escape")
    pg.evaluate("setView('text')")
    pg.locator(".hd-more").click()
    pg.locator(".menu > button", has_text="Экспорт").click()
    pg.wait_for_selector(".overlay.open [aria-label='Экспорт']")
    pg.keyboard.press("Escape")
    pg.locator(".hd-more").click()
    pg.locator(".menu .theme-g button", has_text="Тёмная").click()
    assert pg.evaluate("[document.documentElement.dataset.theme, localStorage.getItem('ol-theme'), document.body.classList.contains('light')]") == ["dark", "dark", False]
    done(ctx, pg)


LOOK_IS = """(() => { const t = document.querySelector('.ln[data-id=t1] .x'), c = getComputedStyle(t), r = document.documentElement.style;
  return [parseFloat(c.fontSize), parseFloat(c.lineHeight), ['--k', '--lk', '--pk'].map(k => r.getPropertyValue(k)).join(' ')]; })()"""


def look_open(pg):
    pg.locator(".hd-more").click()
    pg.get_by_role("button", name="Настройки текста").click()


def look_set(pg, name, v):
    pg.locator(".look input[aria-label='%s']" % name).evaluate("(i, v) => { i.value = v; i.dispatchEvent(new Event('input', { bubbles:true })); }", v)


def test_text_settings_live_cancel_and_save(browser, base_url):
    ctx, pg = opened(browser, base_url, RICH)
    is_ = lambda: pg.evaluate(LOOK_IS)
    doc, was = pg.evaluate("JSON.stringify(state.blocks)"), is_()
    look_open(pg)
    assert pg.locator(".look input").evaluate_all("a => a.map(i => [i.getAttribute('aria-label'), i.min, i.max, i.value])") == [
        ["Размер", "50", "150", "100"], ["Между строками", "70", "150", "100"], ["Между абзацами", "0", "300", "100"]]
    look_set(pg, "Размер", 50)
    assert is_()[0] == was[0] / 2 and pg.locator(".look output").first.inner_text() == "50 %"   # видно сразу
    pg.keyboard.press("Escape")
    assert is_() == was and pg.locator(".look").count() == 0   # закрыли без «Сохранить» — как было
    look_open(pg)
    look_set(pg, "Размер", 150)
    look_set(pg, "Между строками", 120)
    look_set(pg, "Между абзацами", 200)
    pg.locator(".look").get_by_role("button", name="Сохранить").click()
    now = is_()
    assert [round(now[0] / was[0], 2), round(now[1] / was[1], 2), now[2]] == [1.5, 1.8, "1.5 1.2 2"] and pg.locator(".look").count() == 0
    pg.reload()
    pg.wait_for_selector(".ln[data-id=t1] .x")
    assert is_() == now and pg.evaluate("JSON.stringify(state.blocks)") == doc
    look_open(pg)
    pg.locator(".look").get_by_role("button", name="Сбросить").click()
    pg.locator(".look").get_by_role("button", name="Сохранить").click()
    assert is_()[:2] == was[:2]
    look_open(pg)
    pg.evaluate("setView('slides')")
    pg.wait_for_function("view === 'slides'")
    assert pg.locator(".look").count() == 0
    done(ctx, pg)


def test_text_settings_belong_to_the_person(browser, base_url):
    ctx, pg = opened(browser, base_url, RICH)
    was = pg.evaluate(LOOK_IS)
    look_open(pg)
    look_set(pg, "Размер", 80)
    pg.locator(".look").get_by_role("button", name="Сохранить").click()
    mine = pg.evaluate("(async () => (await cloud.api.getPrefs(cloud.user)).text)()")
    assert mine == {"k": 80, "lk": 100, "pk": 100}
    pg.evaluate("layout.film = .2; saveLayout()")   # раскладка экрана пишется в ту же запись и настроек текста не теряет
    pg.wait_for_function("(async () => { const l = await cloud.api.getPrefs(cloud.user); return l.film === .2 && l.text && l.text.k === 80; })()")
    pg.evaluate("resetLayout()")
    pg.wait_for_function("(async () => { const l = await cloud.api.getPrefs(cloud.user); return !l.film && l.text && l.text.k === 80; })()")
    pg.evaluate("localStorage.removeItem('ol-look')")   # другой компьютер: здесь пусто, значения приходят из облака
    pg.reload()
    pg.wait_for_function("document.documentElement.style.getPropertyValue('--k') === '0.8'")
    assert pg.evaluate("(() => { LOOK.login('other@x.pl', null); return LOOK.pick; })()") == {"k": 100, "lk": 100, "pk": 100}   # за этим же браузером другой человек — обычный вид
    pg.evaluate("localStorage.removeItem('ol-look'); localStorage.setItem('ol-text', '110')")   # прежний «Размер текста»
    pg.evaluate("(async () => cloud.api.setPrefs(cloud.user, {}))()")
    pg.reload()
    pg.wait_for_selector(".ln[data-id=t1] .x")
    assert round(pg.evaluate(LOOK_IS)[0] / was[0], 2) == 1.1
    done(ctx, pg)


def test_text_settings_paragraph_gap(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon(thesis("t1", "Мысль", "Один<br><br>Два")))
    gap = """() => { const r = [...document.querySelectorAll('.ln.t .x')].slice(0, 2).map(x => { const g = document.createRange(); g.selectNodeContents(x); const c = getComputedStyle(x), b = x.getBoundingClientRect();
      return [b.top + parseFloat(c.paddingTop), b.top + parseFloat(c.paddingTop) + parseFloat(c.lineHeight)]; }); return Math.round((r[1][0] - r[0][1]) * 10) / 10; }"""
    assert pg.evaluate(gap) == 12
    look_open(pg)
    for v, want in ((0, 0), (200, 24), (300, 36)):
        look_set(pg, "Между абзацами", v)
        assert pg.evaluate(gap) == want, v
    done(ctx, pg)


def test_text_settings_on_phone(browser, base_url):
    ctx, pg = opened(browser, base_url, RICH, **IPHONE)
    size = "parseFloat(getComputedStyle(document.querySelector('.ln[data-id=t1] .x')).fontSize)"
    assert pg.evaluate(size) == 16
    look_open(pg)
    assert pg.locator(".look input").first.get_attribute("min") == "100"   # мельче iPhone сам увеличит страницу
    box = pg.locator(".look").bounding_box()
    assert box["x"] >= 0 and box["x"] + box["width"] <= 390 and pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
    look_set(pg, "Размер", 125)
    pg.locator(".look").get_by_role("button", name="Сохранить").click()
    assert pg.evaluate(size) == 20 and pg.evaluate("(async () => { const l = await cloud.api.getPrefs(cloud.user); return [l.textPhone.k, l.text]; })()") == [125, None]   # у компьютера свои
    done(ctx, pg)


@pytest.mark.parametrize("width", [1920, 1440, 1280])
def test_sheet_and_slides_stand_side_by_side(browser, base_url, width):
    ctx, pg = opened(browser, base_url, RICH)
    pg.set_viewport_size({"width": width, "height": 600})
    at = lambda: pg.evaluate("['.paper', '.toc .it'].flatMap(q => { const r = document.querySelector(q).getBoundingClientRect(); return [Math.round(r.x), Math.round(r.right)]; })")
    pg.wait_for_timeout(200)
    was = at()
    assert 0 < was[2] - was[1] < 50 and width - was[3] < 40   # слайды — вплотную к листу и до края окна
    pg.locator(".tgl").click()
    pg.wait_for_timeout(400)
    assert at() == was   # список слева скрыт — лист на месте
    assert set(pg.evaluate("[...document.querySelectorAll('.toc .lb')].map(e => Math.round(e.getBoundingClientRect().height))")) == {21}   # название — в одну строку
    top = pg.evaluate("(() => { const t = document.querySelector('.toc'); t.scrollTop = 120; return t.querySelector('.pnh').getBoundingClientRect().bottom - t.getBoundingClientRect().top; })()")
    assert top < 0   # «Слайды» уходят под шапку вместе со списком
    done(ctx, pg)


def test_list_comes_to_the_slide_of_the_caret(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon(*[thesis("t%d" % i, "Мысль %d" % i, "Абзац") for i in range(40)]))
    seen = "id => { const t = document.querySelector('.toc').getBoundingClientRect(), r = TX.items.get(id).firstChild.getBoundingClientRect(); return r.top >= t.top && r.bottom <= t.bottom; }"
    pg.evaluate("document.querySelector('.ln[data-id=t30]').scrollIntoView({ block:'center' })")
    assert not pg.evaluate(seen, "t30")
    pg.locator(".ln[data-id=t30] .x").click()
    pg.wait_for_function(seen, arg="t30")
    pg.wait_for_timeout(700)
    pg.evaluate("document.querySelector('.toc').scrollTop = 0")   # список увели — тот же слайд снова выводится на вид
    assert not pg.evaluate(seen, "t30")
    pg.locator(".ln[data-id=t30] .x").click(position={"x": 3, "y": 12})
    pg.wait_for_function(seen, arg="t30")
    done(ctx, pg)


@pytest.mark.parametrize("width", [1920, 1440, 1280])
def test_slide_does_not_jump_with_long_speech(browser, base_url, width):
    ctx, pg = opened(browser, base_url, sermon(thesis("a", "Коротко", "Абзац"), thesis("b", "Длинно", "<br><br>".join("Абзац %d" % i for i in range(60)))), viewport={"width": width, "height": 900})
    pg.evaluate("setView('slides')")
    pg.wait_for_selector(".stage-view .sl")
    look = "id => { selectBlock(id); const a = ['.stage-view', '.side', '.film'].flatMap(q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x, r.width]; }), s = document.querySelector('.stage'); return [a, s.scrollHeight > s.clientHeight]; }"
    a, b = pg.evaluate(look, "a"), pg.evaluate(look, "b")
    assert b[1] and (width == 1920 or not a[1]) and a[0] == b[0], (a, b)
    done(ctx, pg)


def test_status_is_only_a_signal(browser, base_url):
    """Два статуса, меняются и в просмотре; старые «У редактора» и «Готова» видны как «Готов» и автора не держат"""
    db = {"w": dict(record(sermon(thesis("t1", "Мысль"), id="w"), "a@x.pl"), status="work"), "r": dict(record(sermon(thesis("t2", "Мысль"), id="r", title="Чужая"), "b@x.pl"), status="ready")}
    ctx, pg = opened(browser, base_url, None, user={"email": "a@x.pl", "name": "Анна"}, sermons=db)
    assert pg.locator(".srow .stchip").all_inner_texts() == ["Готов", "Готов"] and pg.locator(".hf-status button").all_inner_texts() == ["В работе", "Готов"]
    pg.evaluate("navigate(sermonHash('w'))")
    pg.wait_for_selector(".paper .rows")
    S = pg.locator(".stdrop")
    assert S.inner_text().strip() == "Готов" and pg.locator(".hd-act").inner_text().strip() == "Редактировать" and pg.locator(".hd-act").is_enabled()
    S.click()
    assert pg.locator(".dd-list button").all_inner_texts() == ["В работе", "Готов"]
    pg.locator(".dd-list button").first.click()
    pg.wait_for_function("fakeCloud.db().sermons.w.status === 'draft'")
    assert S.inner_text().strip() == "В работе" and pg.evaluate("ed.mode") == "view" and pg.locator(".mine .on").inner_text().endswith("В работе")
    pg.locator(".hd-act").click()
    pg.wait_for_function(EDIT)
    S.click()
    pg.locator(".dd-list button").nth(1).click()
    pg.locator(".hd-act").click()
    pg.wait_for_function("ed.mode === 'view'")
    assert pg.evaluate("[fakeCloud.db().sermons.w.status, fakeCloud.db().sermons.w.lock]") == ["submitted", None]
    # чужая: только смотреть, статус — метка
    pg.evaluate("navigate(sermonHash('r'))")
    pg.wait_for_function("state.id === 'r' && TX.id === 'r'")
    assert S.count() == 0 and pg.locator(".topbar .stchip").inner_text().strip() == "Готов" and pg.locator(".paper [contenteditable=true]").count() == 0
    assert pg.locator(".hd-act").inner_text().strip() == "Сделать копию" and pg.evaluate("fakeCloud.db().sermons.r.status") == "ready"
    done(ctx, pg)


# ---------- «Мои конспекты» ----------

def many(n=5):
    return {"d%d" % i: record(sermon({"id": "s%d" % i, "type": "splash", "speech": "Текст %d" % i}, id="d%d" % i, title="Проповедь %d" % i, date="2026-12-%02d" % (10 + i)), at=1000 + i) for i in range(n)}


def test_other_sermon_saves_this_one(browser, base_url):
    db = many()
    db["x"] = record(sermon(thesis("z", "Чужая"), id="x", title="Чужая"), "b@x.pl")
    ctx, pg = opened(browser, base_url, None, sermons=db)
    pg.evaluate("navigate(sermonHash('d0'))")
    pg.wait_for_selector(".mine a")
    assert pg.evaluate("[...document.querySelectorAll('.mine .lst b')].map(b => b.textContent)") == ["Проповедь %d" % i for i in (4, 3, 2, 1, 0)]   # только свои
    pg.locator(".hd-act").click()
    pg.wait_for_function(EDIT)
    caret(pg, under(pg, "s0")[0]["id"], 7)
    pg.keyboard.type(" и ещё")
    pg.locator(".mine a", has_text="Проповедь 2").click()
    pg.wait_for_function("state.id === 'd2' && TX.id === 'd2'")
    pg.wait_for_function("fakeCloud.db().sermons.d0.lock === null && fakeCloud.db().sermons.d0.blocks[0].speech === 'Текст 0 и ещё'")
    assert pg.evaluate("ed.mode") == "view" and pg.locator(".mine .on b").inner_text() == "Проповедь 2" and pg.locator(".paper .rows").inner_text().strip().endswith("Текст 2")
    assert pg.evaluate("document.querySelector('.scr').scrollTop") == 0
    done(ctx, pg)


def test_quick_jumps_lose_nothing(browser, base_url):
    ctx, pg = opened(browser, base_url, None, sermons=many())
    pg.evaluate("navigate(sermonHash('d0'))")
    pg.wait_for_selector(".mine a")
    for i in range(5):
        pg.evaluate("id => { location.hash = sermonHash(id); }", "d%d" % i)
        pg.wait_for_function("id => state.id === id && TX.id === id && ed.id === id", arg="d%d" % i)
        pg.locator(".hd-act").click()
        pg.wait_for_function(EDIT)
        caret(pg, under(pg, "s%d" % i)[0]["id"], 7)
        pg.keyboard.type(" плюс")
        # сразу несколько нажатий: до следующей доходим не всегда, но набранное не теряется
        pg.evaluate("""() => { const a = [...document.querySelectorAll('.mine a')]; a[0].click(); a[3].click(); a[1].click(); a[2].click(); }""")
        pg.wait_for_function("state.id === 'd2' && TX.id === 'd2' && OL_EDITOR.on()")
    pg.wait_for_function("Object.values(fakeCloud.db().sermons).every(s => s.lock === null)")
    assert pg.evaluate("Object.values(fakeCloud.db().sermons).map(s => s.blocks[0].speech).sort()") == ["Текст %d плюс" % i for i in range(5)]
    assert pg.evaluate("Object.values(fakeCloud.db().sermons).map(s => s.meta.title).sort()") == ["Проповедь %d" % i for i in range(5)] and pg.evaluate("ed.mode") == "view"
    done(ctx, pg)


def test_jump_without_network_keeps_the_draft(browser, base_url):
    ctx, pg = opened(browser, base_url, None, sermons=many(2))
    pg.evaluate("navigate(sermonHash('d0'))")
    pg.wait_for_selector(".mine a")
    pg.locator(".hd-act").click()
    pg.wait_for_function(EDIT)
    caret(pg, under(pg, "s0")[0]["id"], 7)
    pg.keyboard.type(" без сети")
    pg.evaluate("localStorage.setItem('fake-offline', '1')")
    pg.locator(".mine a", has_text="Проповедь 1").click()
    pg.wait_for_timeout(500)
    pg.evaluate("localStorage.removeItem('fake-offline')")
    pg.evaluate("location.hash = '#list'")
    pg.wait_for_selector(".home-top")
    # как при уходе со «Слайдов»: набранное ждёт в браузере, строка списка — с ним; замок истёк — уходит в облако само
    assert pg.evaluate("[readDraft('d0').blocks[0].speech, isUnsaved(readDraft('d0'))]") == ["Текст 0 без сети", True]
    pg.evaluate("() => { const db = fakeCloud.db(); db.sermons.d0.lock = null; fakeCloud.put(db); }")
    pg.evaluate("location.hash = sermonHash('d0')")
    pg.wait_for_function("fakeCloud.db().sermons.d0.blocks[0].speech === 'Текст 0 без сети'")
    assert pg.locator(".paper .rows").inner_text().strip().endswith("Текст 0 без сети")
    done(ctx, pg)


# ---------- Вид листа: Писание, заметка, значки ----------

@pytest.mark.parametrize("theme", ["light", "dark"])
def test_scripture_is_calm_until_touched(browser, base_url, theme):
    ctx, pg = opened(browser, base_url, sermon({"id": "sp", "type": "splash", "speech": "Начало"}, passage("m1", {"mode": "manual", "per": 2, "breaks": [5], "starts": [3, 5]}), thesis("t1", "Мысль")), color_scheme=theme)
    bg = lambda: pg.evaluate("[...document.querySelectorAll('.sc .box')].map(b => getComputedStyle(b).backgroundColor)")
    cut = lambda: pg.evaluate("getComputedStyle(document.querySelector('.cut'), '::before').opacity")
    yellow = pg.evaluate("getComputedStyle(document.querySelector('.th .box')).backgroundColor")
    pg.mouse.move(5, 5)
    pg.wait_for_timeout(300)
    calm, h = bg(), pg.evaluate(LINES)
    assert yellow not in calm and cut() == "0"
    pg.locator(".sc.cont .v").hover()
    pg.wait_for_timeout(300)
    assert set(bg()) == {yellow} and cut() == "1" and pg.evaluate(LINES) == h
    pg.mouse.move(5, 5)
    pg.locator(".hd-act").click()
    pg.wait_for_function("ed.mode === 'view'")
    pg.locator(".sc.cont .v").hover()
    pg.wait_for_timeout(300)
    assert yellow not in bg() and cut() == "0"   # в просмотре — спокойное всегда
    # заметка: фиолетовая, белый текст читается
    lum = """c => { const [r, g, b] = c.match(/[\\d.]+/g).map(x => x / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }"""
    pg.evaluate("s => navigate(sermonHash('s1'))", 0)
    done(ctx, pg)
    ctx, pg = opened(browser, base_url, RICH, color_scheme=theme)
    c = pg.evaluate("(() => { const L = " + lum + ", s = getComputedStyle(document.querySelector('.nt .box')); return [L(s.backgroundColor), L(s.color), getComputedStyle(document.querySelector('.nt .x')).textTransform]; })()")
    assert (max(c[:2]) + .05) / (min(c[:2]) + .05) >= 4.5 and c[2] == "uppercase"
    assert pg.evaluate("['th', 'im', 'vi'].map(k => document.querySelector('.' + k + ' .tic').getAttribute('aria-label'))") == ["Тезис", "Картинка", "Видео"]
    assert "Тезис" not in pg.inner_text(".ln[data-id=t1]") and "Оператору" not in pg.evaluate("document.querySelector('.nt').textContent")
    done(ctx, pg)


@pytest.mark.parametrize("theme", ["light", "dark"])
@pytest.mark.parametrize("size", [{"viewport": {"width": 1440, "height": 900}}, IPHONE], ids=["web", "iphone"])
def test_speaker_has_the_same_look(browser, base_url, size, theme):
    """У проповедника — тот же лист: значки, фиолетовая заметка, 20 px между слайдами, спокойное место Писания"""
    from sheet_kit import clean, sheet
    mk = {"type": "scripture", "lang": "ru", "book": 41, "chapter": 4, "sel": [3, 4], "verses": [{"num": "3", "text": "слушайте"}, {"num": "4", "text": "и когда сеял"}]}
    ctx, pg = sheet(browser, base_url, size, "Начало", {"type": "thesis", "text": "Мысль"}, {"type": "image", "text": "Поле"}, {"type": "video", "text": "Ролик"}, {"type": "note", "text": "Свет"}, mk, "Конец", color_scheme=theme)
    assert pg.evaluate("[...document.querySelectorAll('.tic')].map(x => x.getAttribute('aria-label'))") == ["Тезис", "Картинка", "Видео"]
    assert [v for k, v in pg.evaluate(GAPS) if k == "s"] == [20] * 4
    look = pg.evaluate("s => [...document.querySelectorAll(s)].map(n => getComputedStyle(n)).map(c => [c.backgroundColor, c.textTransform])", ".nt .box, .nt .x")
    assert look[0][0] == ("rgb(106, 76, 147)" if theme == "light" else "rgb(125, 92, 171)") and look[1][1] == "uppercase"
    calm = pg.evaluate("getComputedStyle(document.querySelector('.sc .box')).backgroundColor")
    pg.locator(".sc .v").click()
    pg.wait_for_function("c => getComputedStyle(document.querySelector('.sc .box')).backgroundColor !== c", arg=calm)
    assert pg.locator(".toc .pen").count() == 0 and pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
    clean(pg)
    ctx.close()


# ---------- Телефон, скорость ----------

@pytest.mark.parametrize("theme", ["light", "dark"])
def test_phone_has_only_the_sheet(browser, base_url, theme):
    ctx, pg = opened(browser, base_url, RICH, color_scheme=theme, **IPHONE)
    assert pg.locator(".toc").is_hidden() and pg.locator(".mine").is_hidden() and pg.evaluate("document.documentElement.scrollWidth") == 390
    b = [pg.locator(".topbar " + s).bounding_box() for s in (".hd-back", ".hd-title", ".hd-more", ".stdrop", ".hist", ".hd-act")]
    assert all(x["x"] >= 0 and x["x"] + x["width"] <= 390 for x in b) and b[0]["y"] < 40 < b[3]["y"] and all(not (p["x"] < q["x"] + q["width"] and q["x"] < p["x"] + p["width"]) for p, q in ((b[3], b[4]), (b[4], b[5])))
    pg.locator(".ln[data-id=t1] .x").tap()
    pg.keyboard.type("Ж")
    assert "Ж" in pg.evaluate("blockById('t1').text") and pg.evaluate("window.scrollY") == 0
    assert pg.locator(".seg").count() == 0
    pg.evaluate("setView('slides')")   # и по ссылке «Слайды» на телефоне не открываются (этап 11.8)
    pg.wait_for_timeout(200)
    assert pg.evaluate("view") == "text" and pg.locator(".film").count() == 0
    pg.locator(".hd-more").tap()
    assert [t for t in ("Показ", "Поделиться", "Экспорт") if t in pg.locator(".menu").inner_text()] == ["Показ", "Поделиться", "Экспорт"]
    done(ctx, pg)


def test_hundred_slides_are_quick(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon(*[thesis("t%d" % i, "Мысль %d" % i, "<br><br>".join("Абзац %d. " % k + "Слово за словом. " * 6 for k in range(2))) for i in range(100)]))
    assert pg.evaluate("OL_EDITOR.doc().rows.length") == 300 and pg.locator(".toc .it").count() == 100
    pg.get_by_role("button", name="Развернуть все превью").click()
    pg.wait_for_selector(".toc .sl")
    pg.wait_for_timeout(500)
    assert 2 < pg.locator(".toc .sl").count() < 20   # рисуются только близкие
    caret(pg, under(pg, "t50")[0]["id"], 5)
    t = pg.evaluate("""async () => { const a = []; for (let i = 0; i < 40; i++){ const t = performance.now(); document.execCommand('insertText', false, 'ж'); document.body.offsetHeight; a.push(performance.now() - t); await new Promise(r => requestAnimationFrame(r)); } a.sort((x, y) => x - y); return a[30]; }""")
    assert t < 60, t
    assert pg.evaluate("blockById('t50').speech.includes('жжжжж')")
    done(ctx, pg)
