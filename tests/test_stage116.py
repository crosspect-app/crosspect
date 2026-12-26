"""Этап 11.6: вкладка «Текст» — лист «Конспектов» поверх блоков презентации (js/textrows.js, js/texttab.js, docs/arch/text.md)."""
import json
import random

import pytest

from conftest import FIXTURES, ME, cloud_page, open_sermon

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
    return {"id": id, "type": "thesis", "speech": speech, "parts": [dict({"kind": "text", "html": html, "align": "left", "scale": 90, "caps": True, "frame": True}, **kw)]}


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
  E.rows.forEach((r, i) => { const x = dom[i].querySelector('.x'); if (!x || r.text === undefined || r.cx !== undefined) return; const z = richRead(x), t = z.text.replace(/\\n$/, ''); if (t !== r.text.replace(/\\n$/, '')) out.push(r.id + ': ' + JSON.stringify([t, r.text])); });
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
      document.querySelector('.rows').focus(); const p = at(a), q = at(b == null ? a : b); getSelection().setBaseAndExtent(p[0], p[1], q[0], q[1]); }""", [id, off, end])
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
    for s in ("Марка 4:3–6", "Пояснение слова", "Десницкий", "Место не выбрано", "Верх", "Низ", "Просто христианство", "Своё название", "Надпись", "1:30–до конца", "Карта"):
        assert s.replace(" ", "") in t.replace("\u00a0", " ").replace(" ", ""), s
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
