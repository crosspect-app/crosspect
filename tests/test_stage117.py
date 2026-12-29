"""Этап 11.7: Писание во вкладке «Текст» — деление между стихами и правка стихов на листе (outlines/ol-editor.js, js/textrows.js, docs/arch/text.md)."""
import json

import pytest

from conftest import ENGINE, open_sermon
from test_stage116 import DOC, GOOD, IPHONE, RANDOM_OPS, RICH, SHEET, caret, done, opened, passage, sermon, thesis, verses

T10 = ["И опять начал учить при море; и собралось к Нему множество народа, так что Он вошел в лодку и сидел на море, а весь народ был на земле, у моря.",
       "И учил их притчами много, и в учении Своем говорил им:", "слушайте: вот, вышел сеятель сеять;",
       "и, когда сеял, случилось, что иное упало при дороге, и налетели птицы и поклевали то.",
       "Иное упало на каменистое место, где немного было земли, и скоро взошло, потому что земля была неглубока;",
       "когда же взошло солнце, увяло и, как не имело корня, засохло.", "Иное упало в терние, и терние выросло, и заглушило семя, и оно не дало плода.",
       "И иное упало на добрую землю и дало плод, который взошел и вырос, и принесло иное тридцать, иное шестьдесят, и иное сто.",
       "И сказал им: кто имеет уши слышать, да слышит!", "Когда же остался без народа, окружающие Его, вместе с двенадцатью, спросили Его о притче."]


def ten(split=None, speech="", id="m1"):
    b = {"id": id, "type": "scripture", "speech": speech, "items": [{"kind": "scripture", "manual": False, "lang": "ru", "book": 41, "chapter": 4, "sel": list(range(1, 11)),
         "verses": verses(*enumerate(T10, 1)), "ref": "От Марка 4:1–10", "translation": "Синодальный"}]}
    if split:
        b["split"] = split
    return b


def book(*a, **kw):
    return sermon({"id": "sp", "type": "splash", "speech": "Начало"}, *a, thesis("t1", "Мысль"), **kw)


# Поля стихов показывают модель; «Сбросить правки» — только когда есть что сбрасывать
VERSES = """() => { const out = []; OL_EDITOR.doc().rows.forEach(r => { if (r.type !== 'scripture' || !r.verses || !r.verses.length) return; const n = OL_EDITOR.node(r.id), a = [...n.querySelectorAll('.y')], from = r.vs ? r.vs[0] : 0, to = r.vs ? r.vs[1] : r.verses.length;
  if (a.length !== to - from) return out.push(r.id + ': полей ' + a.length);
  a.forEach((y, k) => { const z = richRead(y), v = r.verses[from + k]; if (z.text.trim() !== v.text.trim() || (v.text.trim() && z.text.trim() === z.text && z.m.slice(0, v.text.length) !== (v.m || ''))) out.push(r.id + '/' + v.num + ': ' + JSON.stringify([z, v])); if (!v.tx && (y.previousSibling.value ?? y.previousSibling.textContent) !== v.num) out.push('номер ' + v.num); });
  const rs = n.querySelector('.rs'); if (rs && rs.hidden === txFixed(blockById(srcId(r.id)))) out.push(r.id + ': «Сбросить правки»'); });
  return out.join('; '); }"""
TOPS = "[...document.querySelectorAll('.y, .rows .x, .fix, .rt')].map(n => Math.round(n.getBoundingClientRect().top * 2) / 2)"
PARTS = "unitsOf(state.blocks.find(b => b.id === 'm1')).map(u => u.items[0].sel.length)"
text = lambda pg, i, id="m1": pg.evaluate("([id, i]) => state.blocks.find(b => b.id === id).items[0].verses[i].text", [id, i])
row_of = '.ln[data-id^="m1"]'


def split(pg, i):
    v = pg.locator(row_of + " .v").first
    v.hover(position={"x": 20, "y": v.bounding_box()["height"] - 8})   # низ отрывка: над выделением висит панель оформления
    pg.locator(f'{row_of} [data-gap="{i}"]').click()


def verse(pg, i, off=0, end=None, id="m1"):
    """Курсор или выделение в стихе i (по порядку)"""
    pg.evaluate("""([id, i, a, b]) => { const y = document.querySelector('.ln[data-id^="' + id + '"] .y[data-y="' + i + '"]'), n = y.textContent.length;
      const at = k => { const w = document.createTreeWalker(y, 4); let n, l = null; while ((n = w.nextNode())){ l = n; if (k <= n.length) return [n, k]; k -= n.length; } return l ? [l, l.length] : [y, 0]; };
      if (a < 0) a = n + 1 + a; y.focus({ preventScroll:true }); const p = at(a), q = at(b == null ? a : b); getSelection().setBaseAndExtent(p[0], p[1], q[0], q[1]); }""", [id, i, off, end])
    pg.wait_for_timeout(40)


def good(pg):
    assert pg.evaluate(SHEET) == "" and pg.evaluate(GOOD) == "" and pg.evaluate(VERSES) == ""


where = lambda pg: pg.evaluate("(() => { const a = document.activeElement, c = OL_EDITOR.car(); return [a.dataset.y === undefined ? '' : +a.dataset.y, c && c.off]; })()")


# ---------- Деление ----------

def test_ten_verses_split_three_three_four(browser, base_url):
    ctx, pg = opened(browser, base_url, book(ten(speech="Говорю после отрывка")))
    pg.wait_for_timeout(300)
    was = pg.evaluate(TOPS)
    split(pg, 3)
    split(pg, 6)
    assert pg.evaluate(PARTS) == [3, 3, 4] and pg.evaluate(TOPS) == was   # ни одна строка не сдвинулась
    assert pg.evaluate("[state.blocks[1].split.mode, state.blocks[1].split.breaks]") == ["manual", [4, 7]]
    assert pg.evaluate("unitsOf(state.blocks[1]).map(u => u.speech)") == ["", "", "Говорю после отрывка"]   # текст под отрывком остался под ним
    good(pg)
    # в ленте — три части одного отрывка со своими ссылками
    pg.wait_for_function("document.querySelectorAll('.film .st[data-id^=m1]').length === 3")
    refs = [t.replace("\xa0", " ") for t in pg.evaluate("[...document.querySelectorAll('.film .st[data-id^=m1] .sl')].map(n => n.textContent)")]
    assert all(t.startswith("От Марка " + r) for t, r in zip(refs, ["4:1–3", "4:4–6", "4:7–10"])), refs
    # деления убирают на листе по одному
    pg.locator(row_of + " .v").first.hover()
    pg.locator("[data-cut]").first.click()
    assert pg.evaluate("[...document.querySelectorAll('.sc')].map(n => n.querySelectorAll('.y').length)") == [6, 4]
    pg.locator(row_of + " .v").first.hover()
    pg.locator("[data-cut]").click()
    now = pg.evaluate(TOPS)
    assert pg.evaluate(PARTS) == [10] and all(abs((y - now[0]) - (z - was[0])) <= 1 for y, z in zip(now, was)) and len(now) == len(was)   # лист прокручен: полпикселя — округление
    for _ in range(4):
        pg.locator(".hist-undo").click()
    assert pg.evaluate(PARTS) == [10] and not pg.evaluate("canUndo()") and pg.evaluate("!state.blocks[1].split")
    good(pg)
    done(ctx, pg)


def test_first_click_starts_from_what_is_seen(browser, base_url):
    ctx, pg = opened(browser, base_url, book(ten({"mode": "verses", "per": 4, "breaks": [2], "starts": [1, 5, 9], "speech": ["", "Вторая", "Третья"]}, "Первая")))
    assert pg.evaluate(PARTS) == [4, 4, 2]
    split(pg, 6)
    assert pg.evaluate(PARTS) == [4, 2, 2, 2] and pg.evaluate("unitsOf(state.blocks[1]).map(u => u.speech)") == ["Первая", "", "Вторая", "Третья"]
    good(pg)
    pg.keyboard.press("Control+z")
    pg.evaluate("undo()") if pg.evaluate("canUndo()") else None
    assert pg.evaluate("state.blocks[1].split.mode") == "verses"
    pg.locator(row_of + " .v").first.hover()
    pg.locator("[data-cut]").last.click()
    assert pg.evaluate(PARTS) == [4, 6] and pg.evaluate("unitsOf(state.blocks[1]).map(u => u.speech)") == ["Первая", "Вторая<br><br>Третья"]
    good(pg)
    done(ctx, pg)


def test_notes_stay_in_place_when_a_passage_is_split(browser, base_url):
    ctx, pg = opened(browser, base_url, book(ten({"mode": "manual", "per": 2, "breaks": [6], "starts": [1, 6], "speech": ["", "Б<br><br>В"]}, "А<br><br>Я"),
                                             {"id": "n1", "type": "note", "text": "после А", "at": {"s": "m1", "n": 1}}, {"id": "n2", "type": "note", "text": "после Б", "at": {"s": "m1~1", "n": 1}}))
    order = lambda: pg.evaluate("OL_EDITOR.doc().rows.filter(r => r.type === 'text' || r.type === 'note').map(r => r.text)")
    was = order()
    assert was == ["Начало", "А", "после А", "Я", "Б", "после Б", "В"]
    split(pg, 2)
    assert pg.evaluate(PARTS) == [2, 3, 5] and order() == was
    good(pg)
    pg.locator(row_of + " .v").first.hover()
    pg.locator("[data-cut]").last.click()
    assert pg.evaluate(PARTS) == [2, 8] and order() == was
    pg.locator(row_of + " .v").first.hover()
    pg.locator("[data-cut]").last.click()
    assert order() == was
    good(pg)
    done(ctx, pg)


def test_split_with_the_keyboard(browser, base_url):
    ctx, pg = opened(browser, base_url, book(ten()))
    verse(pg, 2, 4)
    pg.keyboard.press("Tab")
    pg.wait_for_timeout(200)
    assert pg.evaluate("getComputedStyle(document.activeElement).opacity") == "1" and pg.evaluate("document.activeElement.getAttribute('aria-label')") == "Разделить здесь"
    pg.keyboard.press("Enter")
    assert pg.evaluate(PARTS) == [3, 7] and pg.evaluate("document.activeElement.getAttribute('aria-label')") == "Убрать деление"
    pg.keyboard.press("Enter")
    assert pg.evaluate(PARTS) == [10] and pg.evaluate("document.activeElement.dataset.gap") == "3"
    good(pg)
    done(ctx, pg)


# ---------- Текст и оформление стихов ----------

@pytest.mark.parametrize("key, html, css", [
    ("b", "<b>вышел</b>", "fontWeight"), ("i", "<i>вышел</i>", "fontStyle"), ("u", "<u>вышел</u>", "textDecorationLine"), ("mark", "<mark>вышел</mark>", "color"), ("up", '<span class="up">вышел</span>', "textTransform")])
def test_format_is_the_same_on_the_slide(browser, base_url, key, html, css):
    ctx, pg = opened(browser, base_url, book(ten({"mode": "manual", "per": 2, "breaks": [3], "starts": [1, 3]})))
    a = T10[2].index("вышел")
    verse(pg, 2, a, a + 5)
    pg.wait_for_selector("#fmt:not([hidden])")
    assert pg.locator("#fmt button:visible").count() == 6   # списков в стихе нет
    pg.locator(f"#fmt [data-f={key}]").click()
    assert text(pg, 2) == T10[2].replace("вышел", html)
    assert pg.evaluate("getSelection().toString()").lower() == "вышел" and pg.get_attribute(f"#fmt [data-f={key}]", "aria-pressed") == "true"
    good(pg)
    # слайд рисует то же слово тем же оформлением; «Слайды» хранят и правят ту же строку
    pg.wait_for_function("[...document.querySelectorAll('.stage .sl')].some(s => /сеятель/i.test(s.textContent))")
    look = """css => { const s = document.querySelector('.stage .sl'), w = document.createTreeWalker(s, 4); let n, hit = null, plain = null; while ((n = w.nextNode())){ if (/^вышел$/i.test(n.data.trim())) hit = n.parentElement; else if (/сеятель/i.test(n.data)) plain = n.parentElement; }
      const g = (e, k) => { while (e && k === 'textDecorationLine' && getComputedStyle(e)[k] === 'none' && e !== s) e = e.parentElement; return getComputedStyle(e)[k]; }; return hit && plain && [g(hit, css), g(plain, css)]; }"""
    pg.wait_for_function(look, arg=css)   # слайд перерисовывается чуть позже листа
    hit, rest = pg.evaluate(look, css)
    assert hit != rest or key == "up"   # заглавными слайд может писать всё
    if key == "mark":
        assert hit == "rgb(255, 222, 89)"
    if key == "up":
        assert hit == "uppercase"
    pg.locator(f"#fmt [data-f={key}]").click()
    assert text(pg, 2) == T10[2]
    done(ctx, pg)


def test_verse_is_edited_in_place(browser, base_url):
    ctx, pg = opened(browser, base_url, book(ten({"mode": "manual", "per": 2, "breaks": [3], "starts": [1, 3]})))
    verse(pg, 1, -1)
    pg.keyboard.type(" (своё)")
    assert text(pg, 1) == T10[1] + " (своё)"
    # край стиха: соседний, номер и структура целы
    n = pg.evaluate("OL_EDITOR.doc().rows.length")
    pg.keyboard.press("Delete")
    verse(pg, 2, 0)
    pg.keyboard.press("Backspace")
    pg.keyboard.press("Control+Backspace")
    assert text(pg, 1) == T10[1] + " (своё)" and text(pg, 2) == T10[2] and pg.evaluate(PARTS) == [2, 8] and pg.evaluate("OL_EDITOR.doc().rows.length") == n
    # Enter — в следующий стих, а не новая строка
    verse(pg, 0, 5)
    pg.keyboard.press("Enter")
    assert where(pg) == [1, 0] and text(pg, 0) == T10[0]
    # стих стёрт целиком: номер остаётся, правка переживает смену выбора и перезагрузку перевода
    verse(pg, 5, 0, len(T10[5]))
    pg.keyboard.press("Delete")
    assert text(pg, 5) == "" and pg.evaluate("[...document.querySelectorAll('.sc .vy > i')].map(n => n.textContent).join()") == "1,2,3,4,5,6,7,8,9,10"
    pg.evaluate("loadBible('ru')")
    pg.wait_for_timeout(500)
    assert text(pg, 5) == "" and text(pg, 1).endswith("(своё)")
    good(pg)
    done(ctx, pg)


def test_paste_into_a_verse_is_plain(browser, base_url):
    ctx, pg = opened(browser, base_url, book(ten()))
    verse(pg, 2, 10)
    pg.evaluate("""() => { const dt = new DataTransfer(); dt.setData('text/plain', 'из\\u00a0Word\\r\\nвторая'); dt.setData('text/html', '<p style="font-weight:700">из Word</p><p><b>вторая</b></p>'); document.activeElement.dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:dt })); }""")
    assert text(pg, 2) == T10[2][:10] + "из Word вторая" + T10[2][10:] and where(pg) == [2, 24]
    good(pg)
    done(ctx, pg)


def test_arrows_walk_through_the_verses(browser, base_url):
    ctx, pg = opened(browser, base_url, book(ten({"mode": "manual", "per": 2, "breaks": [3], "starts": [1, 3]}, "Под первой")))
    caret(pg, pg.evaluate("OL_EDITOR.doc().rows.find(r => r.text === 'Начало').id"), 6)
    pg.keyboard.press("ArrowRight")
    assert pg.evaluate("document.activeElement.className") == "rt"   # место Писания: Enter — изменить
    pg.keyboard.press("ArrowDown")
    assert where(pg) == [0, 0]
    pg.keyboard.press("ArrowLeft")
    assert pg.evaluate("document.activeElement.className") == "rt"
    verse(pg, 0, -1)
    pg.keyboard.press("ArrowRight")
    assert where(pg) == [1, 0]
    pg.keyboard.press("ArrowLeft")
    assert where(pg) == [0, len(T10[0])]
    verse(pg, 1, -1)
    pg.keyboard.press("ArrowDown")   # за последним стихом части — её текст, за ним — следующая часть
    assert pg.evaluate("OL_EDITOR.car().id") == pg.evaluate("OL_EDITOR.doc().rows.find(r => r.text === 'Под первой').id")
    pg.keyboard.press("End")
    pg.keyboard.press("ArrowRight")
    assert where(pg) == [2, 0]
    pg.keyboard.press("ArrowDown")
    assert where(pg)[0] == 3
    pg.keyboard.press("ArrowUp")
    assert where(pg)[0] == 2
    # сквозь весь лист и обратно
    for k, last in (("ArrowDown", "t1"), ("ArrowUp", "t")):
        for _ in range(60):
            pg.keyboard.press(k)
        assert pg.evaluate("OL_EDITOR.car().id") == last or k == "ArrowDown"
    assert not pg.evaluate("isDirty()")
    done(ctx, pg)


def test_reset_returns_the_translation(browser, base_url):
    ctx, pg = opened(browser, base_url, book(ten()))
    rs = pg.locator(".rs:visible")
    assert rs.count() == 0
    split(pg, 3)
    assert rs.count() == 0   # деление — не правка текста
    verse(pg, 4, -1)
    pg.keyboard.type(" моё")
    assert rs.count() == 1 and rs.inner_text() == "Сбросить правки"
    a = T10[2].index("вышел")
    verse(pg, 2, a, a + 5)
    pg.locator("#fmt [data-f=b]").click()
    # правка переживает деление, склейку и вкладку «Слайды»
    split(pg, 5)
    pg.locator("[data-cut]").first.click()
    pg.evaluate("setView('slides')")
    pg.evaluate("Promise.all(Object.keys(bibles).map(k => bibles[k].safe))")
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    assert text(pg, 4).endswith(" моё") and "<b>вышел</b>" in text(pg, 2) and pg.evaluate(PARTS) == [5, 5]
    same = "canon(JSON.parse(" + DOC + "))"
    was = pg.evaluate(same)
    rs.click()
    assert [text(pg, i) for i in range(10)] == T10 and pg.evaluate(PARTS) == [5, 5] and rs.count() == 0
    good(pg)
    pg.evaluate("setView('slides')")
    pg.evaluate("undo()")
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    now = pg.evaluate(same)
    i = next((i for i, (a, b) in enumerate(zip(now, was)) if a != b), 0)
    assert now == was, now[i - 80:i + 80] + ' / ' + was[i - 80:i + 80]
    assert rs.count() == 1
    pg.evaluate("redo()")
    assert text(pg, 4) == T10[4]
    good(pg)
    done(ctx, pg)


def test_typing_is_one_step_and_undo_returns_the_caret(browser, base_url):
    ctx, pg = opened(browser, base_url, book(ten({"mode": "manual", "per": 2, "breaks": [3], "starts": [1, 3]})))
    same = "canon(JSON.parse(" + DOC + "))"   # после отмены ключи блока идут в другом порядке
    was = pg.evaluate(same)
    verse(pg, 3, 2)
    pg.keyboard.type("абв")
    pg.keyboard.press("Control+z")
    assert pg.evaluate(same) == was and where(pg) == [3, 2] and not pg.evaluate("canUndo()")
    pg.keyboard.press("Control+y")
    assert text(pg, 3) == T10[3][:2] + "абв" + T10[3][2:]
    good(pg)
    done(ctx, pg)


def test_new_place_treats_edits_as_the_slides_do(browser, base_url):
    """Добавили или сняли стих — правки остальных целы; другая глава или перевод — текст заново"""
    ctx, pg = opened(browser, base_url, book(ten()))
    pg.evaluate("Promise.all([loadBible('ru'), loadBible('uk'), trIndex('ru'), trIndex('uk')])")
    verse(pg, 2, 0)
    pg.keyboard.type("Он ")
    pg.locator("[data-ed]").click()
    pg.locator('.stp [data-z="n:1"]').click()
    pg.keyboard.press("Escape")
    assert text(pg, 1) == "Он " + T10[2] and pg.evaluate("state.blocks[1].items[0].sel.length") == 9
    good(pg)
    pg.locator("[data-tr]").click()
    pg.locator('.lgs [data-z="g:uk"]').click()
    pg.locator('.stp [data-z="t:uk"]').click()
    pg.keyboard.press("Escape")
    pg.wait_for_function("state.blocks[1].items[0].lang === 'uk' && state.blocks[1].items[0].verses.every(v => v.orig && v.text === esc(v.orig))")
    pg.wait_for_function("document.querySelectorAll('.sc .y').length === 9")
    good(pg)
    done(ctx, pg)


def test_italic_at_verse_start(browser, base_url):
    """Курсив с первого слова стиха — обычным размером: он не номер стиха"""
    ctx, pg = opened(browser, base_url, book(ten()))
    got = pg.evaluate("""(() => { const y = document.querySelector('.y'); y.innerHTML = '<i>Курсив</i> дальше'; const a = getComputedStyle(y), c = getComputedStyle(y.firstChild);
      return [c.display, c.fontStyle, c.fontSize === a.fontSize, c.fontWeight === a.fontWeight, c.color === a.color]; })()""")
    assert got == ["inline", "italic", True, True, True]
    done(ctx, pg)


# ---------- Сложные слайды, просмотр, старые конспекты ----------

def test_verses_of_complex_slides_are_edited_too(browser, base_url):
    """Несколько мест, «Текст», «Линия», свой перевод: стихи правятся, остальное не трогается, делить нельзя"""
    cx, own = (json.loads(json.dumps(b)) for b in RICH["blocks"][4:6])
    ctx, pg = opened(browser, base_url, book(cx, own))
    was = json.loads(pg.evaluate(DOC))["blocks"]
    assert pg.locator(".ps .gap").count() == 0 and pg.locator(".ps .plc").count() == 3
    verse(pg, 0, 0, id="cx")
    pg.keyboard.type("А ")
    verse(pg, 5, 0, id="cx")   # второе место того же слайда: между ними — поле «Текст»
    pg.keyboard.type("Б ")
    verse(pg, 0, 0, id="own")
    pg.keyboard.type("В ")
    now = json.loads(pg.evaluate(DOC))["blocks"]
    was[1]["items"][0]["verses"][0]["text"] = "А " + was[1]["items"][0]["verses"][0]["text"]
    was[1]["items"][3]["verses"][0]["text"] = "Б " + was[1]["items"][3]["verses"][0]["text"]
    was[2]["items"][0]["verses"][0]["text"] = "В " + was[2]["items"][0]["verses"][0]["text"]
    assert now == was
    good(pg)
    assert pg.locator(".rs:visible").count() == 1   # у своего перевода исходного текста нет
    pg.locator(".rs:visible").click()
    now = json.loads(pg.evaluate(DOC))["blocks"]
    assert all(v["text"] == v["orig"] for i in (0, 3) for v in now[1]["items"][i]["verses"]) and now[2] == was[2] and now[1]["items"][2] == was[1]["items"][2]
    good(pg)
    done(ctx, pg)


def test_view_has_no_editing(browser, base_url):
    ctx, pg = opened(browser, base_url, book(ten({"mode": "manual", "per": 2, "breaks": [4], "starts": [1, 4]}), passage("m2", None, "", True)), edit=False)
    was = pg.evaluate(TOPS)
    pg.locator(".sc .y").first.click()
    pg.keyboard.type("я")
    assert pg.locator(".y[contenteditable], .gap, [data-cut], .rs").count() == 0 and pg.evaluate("!isDirty()") and pg.locator(".y").count() == 14
    assert pg.evaluate(VERSES) == ""
    pg.locator(".hd-act").click()
    pg.wait_for_function("ed.mode === 'edit' && !ed.busy")
    pg.wait_for_selector(".y[contenteditable]")
    assert pg.evaluate(TOPS) == was   # просмотр и правка — на тех же местах
    done(ctx, pg)


def test_looking_changes_nothing(browser, base_url):
    """Старые конспекты: навели, прошли курсором, выделили — ни байта"""
    old = book(ten(), passage("m2", {"mode": "verses", "per": 2, "breaks": []}, "", True), RICH["blocks"][4], RICH["blocks"][5])
    old["blocks"][2]["items"][0]["verses"][1]["orig"] = ""   # очень старые: исходного текста в файле нет
    ctx, pg = opened(browser, base_url, old, view="slides")
    pg.evaluate("Promise.all(Object.keys(bibles).map(k => bibles[k].safe))")
    was = pg.evaluate(DOC)
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    for n in pg.locator(".sc .v").all():
        n.hover()
    for i in range(10):
        verse(pg, i, 0, 5)
    for i in range(4):
        verse(pg, i, 2, id="m2")
        pg.keyboard.press("ArrowRight")
    pg.locator(".hd-more").focus()
    assert pg.evaluate(DOC) == was and not pg.evaluate("isDirty()") and not pg.evaluate("canUndo()")
    good(pg)
    done(ctx, pg)


@pytest.mark.parametrize("theme", ["light", "dark"])
def test_phone_splits_and_edits_by_touch(browser, base_url, theme):
    if ENGINE == "firefox":
        pytest.skip("в Firefox нет эмуляции телефона")
    ctx, pg = opened(browser, base_url, book(ten()), color_scheme=theme, **IPHONE)
    gap = pg.locator(f'{row_of} [data-gap="3"]')
    seen = lambda: pg.evaluate("getComputedStyle(document.querySelector('[data-gap=\"3\"]')).opacity")
    assert seen() == "0"
    was = pg.evaluate(TOPS)
    pg.locator('.y[data-y="1"]').tap()
    pg.wait_for_timeout(200)
    assert seen() == "1" and pg.evaluate(TOPS)[1:] == was[1:]
    b = gap.bounding_box()
    assert b["width"] >= 32 and b["x"] + b["width"] <= 390
    gap.tap()
    assert pg.evaluate(PARTS) == [3, 7]
    pg.locator('.y[data-y="1"]').tap()
    pg.keyboard.type("я")
    assert "я" in text(pg, 1) and pg.locator(".rs:visible").count() == 1
    assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
    good(pg)
    pg.locator("[data-cut]").tap()
    assert pg.evaluate(PARTS) == [10]
    done(ctx, pg)


# ---------- Случайная работа ----------

VERSE_OPS = """const TEXT = {
    vtype(){ return Y((y, n) => { yput(y, rnd(n + 1)); type(pick(['слово ', 'Ы', ' и ', '«да»'])); }); },
    vback(){ return Y((y, n) => { yput(y, rnd(2) ? 0 : rnd(n + 1)); yev('deleteContentBackward') || document.execCommand('delete'); }); },
    vdel(){ return Y((y, n) => { const a = rnd(n + 1), b = rnd(n + 1); yput(y, Math.min(a, b), Math.max(a, b)); yev('deleteContentForward') || document.execCommand('forwardDelete'); }); },
    venter(){ return Y((y, n) => { yput(y, rnd(n + 1)); yev('insertParagraph') || document.execCommand('insertParagraph'); }); },
    vfmt(){ return Y((y, n) => { const a = rnd(n + 1); yput(y, a, Math.min(n, a + 1 + rnd(12))); const b = [...document.querySelectorAll('#fmt button:not([hidden])')]; if (document.querySelector('#fmt').hidden) return 'нет'; pick(b).click(); }); },
    vpaste(){ return Y((y, n) => { yput(y, rnd(n + 1)); const dt = new DataTransfer(); dt.setData('text/plain', pick(['вставка', 'раз\\n\\nдва'])); y.dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:dt })); }); },
    cut(){ const b = [...document.querySelectorAll('.gap')]; if (!b.length) return 'нет'; const k = pick(b); k.click(); return k.dataset.gap; },
    cut2(){ return this.cut(); },
    reset(){ const b = [...document.querySelectorAll('.rs:not([hidden])')]; if (!b.length) return 'нет'; pick(b).click(); return 'да'; },
"""
VERSE_HELP = """const yput = (y, a, b) => { y.focus(); const p = at(y, a), q = at(y, b == null ? a : b); getSelection().setBaseAndExtent(p[0], p[1], q[0], q[1]); document.dispatchEvent(new Event('selectionchange')); };
  const yev = t => { const e = new InputEvent('beforeinput', { inputType:t, bubbles:true, cancelable:true }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; };
  const Y = f => { const a = [...document.querySelectorAll('.y[data-y]')]; if (!a.length) return 'нет'; const y = pick(a), s = y.closest('.ln').dataset.id + '/' + y.dataset.y; return s + ' ' + (f(y, y.textContent.length) || ''); };
  """
OPS = RANDOM_OPS
for a, b in [("const TEXT = {\n", VERSE_HELP + VERSE_OPS), ("const ev = (type, data) => { const e", "const ev = (type, data) => { const T = document.activeElement.dataset.y !== undefined ? document.activeElement : R(); const e"), ("R().dispatchEvent(e); return e.defaultPrevented; };\n  const type", "T.dispatchEvent(e); return e.defaultPrevented; };\n  const type"),
             ("  const SLIDES = {\n", "  const SLIDES = {\n    verse(){ const b = pick(state.blocks.filter(x => x.type === 'scripture')); if (!b) return ''; const it = pick(b.items.filter(x => x.verses && x.verses.length)); if (!it) return ''; pick(it.verses).text = pick(['Из «Слайдов»', 'с <b>жирным</b> словом', '']); change(); renderMain(); return b.id; },\n"),
             ("sheet = " + SHEET + ";", "sheet = () => (" + SHEET + ")() || (" + VERSES + ")();")]:
    assert OPS.count(a) == 1, a
    OPS = OPS.replace(a, b)
SEEDS = range(4)


@pytest.mark.parametrize("seed", SEEDS)
def test_random_work_with_passages(browser, base_url, seed):
    doc = sermon({"id": "sp", "type": "splash", "speech": "Начало"}, ten({"mode": "verses", "per": 4, "breaks": []}, "Под отрывком<br><br>ещё"), {"id": "n9", "type": "note", "text": "Свет"}, *RICH["blocks"][3:7], {"id": "sp2", "type": "splash", "speech": "Конец"})
    ctx, pg = opened(browser, base_url, doc)
    pg.evaluate("Promise.all([trIndex('ru'), bookText('ru', 41)])")
    pg.evaluate("setView('slides')")
    pg.evaluate("Promise.all(Object.keys(bibles).map(k => bibles[k].safe))")
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    bad = pg.evaluate(OPS, seed * 6007 + 5)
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
    pg.evaluate("Promise.all(Object.keys(bibles).map(k => bibles[k].safe))")
    assert pg.evaluate(strip) == was and pg.evaluate(SHEET) == "" and pg.evaluate(VERSES) == ""
    done(ctx, pg)
