"""Этап 11.12: слайд растягивается вместе с рамкой, новый слайд выбран сразу, курсив внутри маркера, подписи в ленте, видео одним полем;
«доработать», «Текст к слайду» и «Проверка» убраны."""
import itertools

import pytest

from sheet_kit import keys
from test_stage119 import doc, place, text
from test_stage1110 import PHONE, block, done, ln, opened

SP = {"id": "sp", "type": "splash", "speech": "Начало"}
TH = {"id": "th", "type": "thesis", "parts": [text("Бог сеет щедро")], "speech": "Мысль"}
KINDS = {"splash": "Заставка", "scripture": "Место Писания", "thesis": "Тезис", "quote": "Цитата", "image": "Картинка", "note": "Заметка"}

# Ширина нарисованного слайда против ширины его рамки — у всех видимых слайдов ленты и сцены
GAPS = """() => [...document.querySelectorAll('.film .sl, .stage .sl')].filter(s => s.clientWidth).map(s =>
  Math.abs(s.querySelector('.sl-stage').getBoundingClientRect().width - s.clientWidth))"""


def frame(pg):
    """Дождаться кадра: ResizeObserver срабатывает перед отрисовкой."""
    pg.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")


def test_slide_scales_while_dragging(browser, base_url):
    ctx, pg = opened(browser, base_url, [SP, TH, {"id": "sc", "type": "scripture", "items": [place([3, 4])]}], viewport={"width": 1536, "height": 864})
    pg.evaluate("selectBlock('sc')")
    # таймер предпросмотра во время движения не срабатывает: масштаб обязан меняться без него
    pg.evaluate("() => { const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => ms === 90 ? 0 : t(f, ms, ...a); }")
    grips = pg.locator(".cols [role=separator]:visible")
    assert grips.count() >= 1
    for i in range(grips.count()):
        was = pg.evaluate("[document.querySelector('.film .sl').clientWidth, document.querySelector('.stage .sl').clientWidth]")
        q = grips.nth(i).bounding_box()
        x, y = q["x"] + q["width"] / 2, q["y"] + q["height"] / 2
        pg.mouse.move(x, y)
        pg.mouse.down()
        for step in (12, 24, 36, 48):
            pg.mouse.move(x - step if x > 700 else x + step, y)
            frame(pg)
            gaps = pg.evaluate(GAPS)
            assert gaps and max(gaps) < 1, gaps
        assert pg.evaluate("[document.querySelector('.film .sl').clientWidth, document.querySelector('.stage .sl').clientWidth]") != was
        pg.mouse.up()
    for w in (1366, 1920):
        pg.set_viewport_size({"width": w, "height": 860})
        frame(pg)
        assert max(pg.evaluate(GAPS)) < 1
    done(ctx, pg)


@pytest.mark.parametrize("kind", list(KINDS))
def test_new_slide_is_picked_at_once(browser, base_url, kind):
    ctx, pg = opened(browser, base_url, [SP, TH])
    pg.evaluate("() => { const r = OL_EDITOR.doc().rows; OL_EDITOR.focus(r[r.length - 1].id, 'end'); }")
    pg.keyboard.press("Enter")
    pg.locator(f"#opts [data-add={kind}]").click()
    new = pg.evaluate("state.blocks[state.blocks.length - 1].id")
    assert block(pg, new)["type"] == kind and new != "th"
    assert pg.evaluate("[selId, stageEl._id, sideEl._b.id]") == [new] * 3   # справа и в ленте — новый, ещё до первой буквы
    assert pg.locator(".film .st.on").get_attribute("data-id") == new
    assert pg.locator(".film .st.on .st-name").inner_text() == KINDS[kind]
    done(ctx, pg)


@pytest.mark.parametrize("size", [{}, PHONE], ids=["web", "phone"])
def test_scripture_changed_my_mind(browser, base_url, size):
    """Место не выбрали: слайд снова становится пустой строкой, шага отмены не остаётся. Выбрали — отменяется одним шагом."""
    ctx, pg = opened(browser, base_url, [SP, TH], **size)
    ids = lambda: pg.evaluate("state.blocks.map(b => b.type)")

    def add():
        pg.evaluate("() => { const r = OL_EDITOR.doc().rows; OL_EDITOR.focus(r[r.length - 1].id, 'end'); }")
        if pg.evaluate("OL_EDITOR.doc().rows.slice(-1)[0].text"):
            pg.keyboard.press("Enter")
        pg.locator("#opts [data-add=scripture]").click()
        pg.wait_for_function("document.querySelectorAll('.stp button').length === 66")
        assert ids() == ["splash", "thesis", "scripture"]
    steps = pg.evaluate("hist.undo.length")
    add()
    pg.keyboard.press("Escape")
    pg.wait_for_function("state.blocks.length === 2")
    assert pg.evaluate("hist.undo.length") == steps and block(pg, "th")["speech"] == "Мысль"
    add()
    pg.evaluate("OL_EDITOR.focus('t', 0)")   # ушли в другое место листа
    pg.wait_for_function("state.blocks.length === 2")
    add()
    keys(pg, "мк 4 3")
    pg.wait_for_function("state.blocks[2].items[0].verses.some(v => v.text)")
    pg.keyboard.press("Enter")
    pg.evaluate("undo()")
    pg.wait_for_function("state.blocks.length === 2")
    done(ctx, pg)


def test_italic_inside_marks_stays_inline(browser, base_url):
    """Курсив в любых сочетаниях с Ж, Ч, маркером и «АА» — обычный текст, а не номер стиха, и при открытой полосе места тоже."""
    tags = {"b": ("<b>", "</b>"), "i": ("<i>", "</i>"), "u": ("<u>", "</u>"), "mark": ("<mark>", "</mark>"), "up": ('<span class="up">', "</span>")}
    sets = [c for n in range(1, 6) for c in itertools.combinations(tags, n) if "i" in c]
    html = " ".join("".join(tags[t][0] for t in c) + "вот вышел сеятель сеять" + "".join(tags[t][1] for t in reversed(c)) for c in sets)
    it = place([3, 4])
    it["verses"] = [{"num": "3", "text": html, "orig": "вот вышел сеятель сеять"}, it["verses"][1]]
    ctx, pg = opened(browser, base_url, [SP, {"id": "sc", "type": "scripture", "items": [it]}])
    bad = """() => [...document.querySelectorAll('.paper .v i:not(.n)')].filter(i => { const s = getComputedStyle(i); return s.display !== 'inline' || s.fontStyle !== 'italic' || s.fontSize !== getComputedStyle(i.closest('p')).fontSize; }).length"""
    many = "document.querySelectorAll('.paper .v i:not(.n)').length"
    assert pg.evaluate(many) >= len(sets) and pg.evaluate(bad) == 0
    pg.evaluate("OL_EDITOR.bar('sc')")
    pg.wait_for_selector(".paper .op .v p")
    assert pg.evaluate(many) >= len(sets) and pg.evaluate(bad) == 0
    assert pg.evaluate("getComputedStyle(document.querySelector('.paper .v .n')).display") == "inline-block"
    done(ctx, pg)


def test_film_names(browser, base_url):
    ctx, pg = opened(browser, base_url, [SP, {"id": "sc", "type": "scripture", "items": [place([3, 4, 5])]}, {"id": "qu", "type": "quote", "text": "Быть незваным и всё же принятым", "first": "Корри", "last": "тен Бум"},
                                         {"id": "im", "type": "image", "name": "Поле в Галилее"}, {"id": "i2", "type": "image", "name": ""}, dict(TH, parts=[text("1. Бог сеет<br>2. щедро")])])
    names = [t.replace("\xa0", " ") for t in pg.locator(".film .st-name").all_text_contents()]
    assert names == ["Заставка", "Марка 4:3–5", "Быть незваным и всё же принятым", "Поле в Галилее", "Картинка", "Бог сеет щедро"]
    assert pg.evaluate("slideName(blockById('sc'), 2)") == "[2] МК. 4_3-5"   # имя файла — прежнее
    done(ctx, pg)


def test_removed_todo_speech_time_checks(browser, base_url):
    """Прежний конспект с отметкой и запись отметок в базе открываются молча; ни кнопки, ни счётчика, ни «Проверки»."""
    ctx, pg = opened(browser, base_url, [SP, dict(TH, todo=True), {"id": "im", "type": "image", "name": "", "todo": True}])
    assert pg.evaluate("state.blocks.some(b => 'todo' in b)") is False
    for id in ("sp", "th", "im"):
        pg.evaluate("id => selectBlock(id)", id)
        t = pg.locator("body").inner_text().lower()
        assert not [w for w in ("доработать", "текст к слайду", "проверка", "замечаний", "меньше минуты") if w in t]
    assert pg.evaluate("pptxIsBlack(blockById('th'))") is False   # тезис уходит в PowerPoint слайдом, а не чёрным листом
    pg.evaluate("removeBlock(blockById('th'))")
    pg.wait_for_function("document.querySelector('.toast')")
    assert "текст" not in pg.locator(".toast").first.inner_text().lower() and block(pg, "sp")["speech"].endswith("Мысль")
    done(ctx, pg)


def test_quote_fields(browser, base_url):
    q = {"id": "qu", "type": "quote", "text": "Благодать", "first": "Корри", "last": "тен Бум", "caption": ""}
    ctx, pg = opened(browser, base_url, [SP, q])
    assert pg.locator(ln("qu") + " .auth input").evaluate_all("a => a.map(x => x.placeholder)") == ["Имя", "Фамилия", "Подпись"]
    done(ctx, pg)
    ctx, pg = opened(browser, base_url, [SP, q], edit=False)
    assert pg.locator(ln("qu") + " .sig").count() == 1   # пустая подпись места не занимает
    done(ctx, pg)


URL = "https://youtu.be/abc?t=5"


def test_video_is_one_field_with_live_link(browser, base_url):
    ctx, pg = opened(browser, base_url, [SP, {"id": "vi", "type": "video", "desc": ""}])
    x = pg.locator(ln("vi") + " .x")
    assert x.get_attribute("data-ph") == "Опишите видео и/или вставьте ссылку" and pg.locator(ln("vi") + " [data-note]").count() == 0
    pg.evaluate("OL_EDITOR.focus('vi', 0)")
    pg.keyboard.type("Закат " + URL + ", без звука")
    assert block(pg, "vi")["desc"] == "Закат " + URL + ", без звука"
    a = pg.locator(ln("vi") + " a")
    assert a.count() == 1 and a.get_attribute("href") == URL and a.inner_text() == URL
    pg.keyboard.type("!")   # курсор остался в конце
    assert block(pg, "vi")["desc"].endswith("без звука!")
    ctx.route("https://youtu.be/**", lambda r: r.fulfill(body="ok"))
    with ctx.expect_page() as p:
        a.click()
    assert p.value.url == URL
    p.value.close()
    assert pg.evaluate("opSnapshot(state).blocks.find(b => b.t === 'video')") == {"t": "video", "text": "Закат " + URL + ", без звука!"}
    op = pg.evaluate("""() => [{ t:'video', text:'Закат https://x.pl/a' }, { t:'video', url:'https://x.pl/b', text:'старый снимок' }].map(b => { const n = opBlock(b); return [n.querySelector('a').href, n.innerText || n.textContent]; })""")
    assert [o[0] for o in op] == ["https://x.pl/a", "https://x.pl/b"] and "старый снимок" in op[1][1]
    pdf = pg.evaluate("async () => new TextDecoder('latin1').decode(await (await operatorPdfFile()).arrayBuffer())")
    assert "/Subtype /Link" in pdf and "/URI (" + URL + ")" in pdf
    done(ctx, pg)


def test_link_html(page):
    got = page.evaluate("""() => ['см. https://a.pl/x.', '(www.b.pl)', 'https://ru.wikipedia.org/wiki/X_(y)', '<img src=x> http://c.pl"onclick', 'нет', 'https://'].map(linkHTML)""")
    hrefs = page.evaluate("a => a.map(x => { const d = document.createElement('div'); d.innerHTML = x; return [...d.querySelectorAll('*')].map(n => n.nodeName + ' ' + n.getAttribute('href')); })", got)
    assert hrefs == [["A https://a.pl/x"], ["A https://www.b.pl"], ["A https://ru.wikipedia.org/wiki/X_(y)"], ["A http://c.pl"], [], []]


def test_old_video_opens(browser, base_url):
    """Прежние «ссылка» и «комментарий» — в одном поле, ничего не пропало; повторное открытие ничего не добавляет."""
    ctx, pg = opened(browser, base_url, [SP, {"id": "vi", "type": "video", "mode": "link", "url": URL, "desc": "без звука"}, {"id": "v2", "type": "video", "mode": "ask", "url": "", "desc": "закат"}])
    assert block(pg, "vi")["desc"] == URL + "\nбез звука" and block(pg, "v2")["desc"] == "закат"
    assert pg.evaluate("normalize(JSON.parse(JSON.stringify(state))).blocks[1].desc") == URL + "\nбез звука"
    assert pg.locator(ln("vi") + " a").get_attribute("href") == URL
    done(ctx, pg)


def test_unpicked_place_is_not_stored(browser, base_url):
    """Пока место выбирают, пустого слайда нет ни в облаке, ни в черновике; текст под ним — у слайда перед ним."""
    ctx, pg = opened(browser, base_url, [SP, dict(TH, speech="Мысль<br><br>Дальше")])
    pg.evaluate("() => { const r = OL_EDITOR.doc().rows; OL_EDITOR.focus(r[r.length - 2].id, 'end'); }")
    pg.keyboard.press("Enter")
    pg.locator("#opts [data-add=scripture]").click()
    assert pg.evaluate("state.blocks.map(b => [b.type, b.speech])") == [["splash", "Начало"], ["thesis", "Мысль"], ["scripture", "Дальше"]]
    got = pg.evaluate("[txStored(state), JSON.parse((putDraft(state), LS.get('swp-sermon:' + state.id)))].map(s => s.blocks.map(b => [b.type, b.speech]))")
    assert got == [[["splash", "Начало"], ["thesis", "Мысль<br><br>Дальше"]]] * 2
    assert len(pg.evaluate("state.blocks")) == 3 and block(pg, "th")["speech"] == "Мысль"   # сам документ не тронут
    done(ctx, pg)
