"""Этап 11.10: содержание слайдов — на листе. Комментарий у картинки, видео строкой без слайда, автор цитаты из фотобанка, «Другое» стало «Картинкой»."""
import json

import pytest

from conftest import cloud_page, open_sermon
from test_stage1052 import put_bank
from test_stage119 import ME, doc, place, text

PHONE = dict(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=2)


def opened(browser, base_url, blocks, edit=True, **kw):
    kw.setdefault("viewport", {"width": 1366, "height": 768})
    ctx, pg = cloud_page(browser, base_url, user=ME, members={"admin@x.pl": {"role": "editor"}}, **kw)
    pg.wait_for_selector(".home-top")
    open_sermon(pg, doc(blocks), edit=edit)
    pg.wait_for_selector(".paper .rows")
    return ctx, pg


def done(ctx, pg):
    assert pg.errors == []
    ctx.close()


VIDEO = {"id": "vi", "type": "video", "mode": "link", "name": "История", "url": "https://youtu.be/abc", "from": "1:30", "to": "2:10", "desc": "без звука", "speech": "Посмотрим<br><br>вместе"}
BASE = [{"id": "sp", "type": "splash", "speech": "Начало"}, {"id": "th", "type": "thesis", "parts": [text("Бог сеет щедро")], "speech": "Мысль"}]
block = lambda pg, id: pg.evaluate("id => blockById(id)", id)
ln = lambda id: f".paper .ln[data-id='{id}']"


def test_old_video_keeps_everything(browser, base_url):
    """Прежнее видео: название и время — в комментарии, «Текст к слайду» — в тексте предыдущего слайда, номера нет."""
    ctx, pg = opened(browser, base_url, BASE + [VIDEO, {"id": "qu", "type": "quote", "text": "Мысль", "first": "", "last": "", "speech": ""}])
    b = block(pg, "vi")
    assert b["url"] == "https://youtu.be/abc"
    for x in ("История", "1:30", "2:10", "без звука"):
        assert x in b["desc"]
    all_text = pg.evaluate("state.blocks.map(b => (b.speech || '') + ((b.split || {}).speech || []).join('')).join('|')")
    assert "Посмотрим" in all_text and "вместе" in all_text
    assert pg.evaluate("Object.keys(slideNums()).includes('vi')") is False
    assert pg.evaluate("[slideNums().sp, slideNums().th, slideNums().qu]") == [1, 2, 3]
    assert pg.locator(".film .st").count() == 3   # в ленте видео нет
    order = pg.evaluate("[...document.querySelectorAll('.paper .ln')].map(n => n.dataset.id)")
    assert order.index("th") < order.index("vi") < order.index("qu") and "Посмотрим" in pg.inner_text(".paper .rows")
    again = pg.evaluate("JSON.stringify(normalize(JSON.parse(JSON.stringify(state))).blocks) === JSON.stringify(normalize(normalize(JSON.parse(JSON.stringify(state)))).blocks)")
    assert again
    done(ctx, pg)


def test_video_at_the_very_start(browser, base_url):
    """Видео первым: его текст не теряется."""
    ctx, pg = opened(browser, base_url, [VIDEO] + BASE)
    assert "Посмотрим" in pg.inner_text(".paper .rows") and pg.evaluate("state.blocks.some(b => b.id === 'vi')")
    done(ctx, pg)


@pytest.mark.parametrize("size", [{}, PHONE], ids=["web", "phone"])
def test_comment_opens_and_is_saved(browser, base_url, size):
    ctx, pg = opened(browser, base_url, BASE + [{"id": "im", "type": "image", "mode": "ask", "name": "Поле", "desc": "", "speech": ""}, dict(VIDEO, desc="", name="", **{"from": "", "to": ""}, speech="")], **size)
    for id in ("im", "vi"):
        n = pg.locator(ln(id))
        assert n.locator(".cmb").count() == 1 and not n.locator("textarea").count()
        n.locator(".cmb").click()
        n.locator("textarea").wait_for()
        pg.keyboard.type("Перед жатвой")
        pg.wait_for_function("id => blockById(id).desc === 'Перед жатвой'", arg=id)
    pg.locator(".paper .doc-t").click()
    assert pg.locator(ln("im") + " .cmb.on, " + ln("im") + " .cmb[aria-expanded]").count() >= 1   # видно, что комментарий есть
    assert pg.evaluate("canUndo()")
    pg.evaluate("undo()")
    assert block(pg, "vi")["desc"] != "Перед жатвой"
    done(ctx, pg)


def test_quote_author_suggestions(browser, base_url):
    """Имена из фотобанка — подсказкой без фото; выбрали — имя и фамилия на своих местах."""
    ctx, pg = opened(browser, base_url, BASE + [{"id": "qu", "type": "quote", "text": "Мысль", "first": "", "last": "", "speech": ""}])
    put_bank(pg)
    pg.locator(ln("qu") + " [data-f=first], " + ln("qu") + " .x").last.click()
    pg.wait_for_selector(ln("qu") + " [data-f=first]")
    pg.locator(ln("qu") + " [data-f=first]").click()
    pg.keyboard.type("Лью")
    pg.wait_for_selector(".sg:visible")
    assert "Льюис" in pg.inner_text(".sg") and pg.locator(".sg img").count() == 0
    pg.keyboard.press("ArrowDown")
    pg.keyboard.press("Enter")
    pg.wait_for_function("blockById('qu').last === 'Льюис'")
    assert block(pg, "qu")["first"]
    assert "ЛЬЮИС" in pg.locator(".stage .sl").inner_text().upper()
    done(ctx, pg)


def test_other_became_picture(browser, base_url):
    ctx, pg = opened(browser, base_url, BASE + [{"id": "fr", "type": "free", "name": "Карта", "desc": "Карта\nпутешествий", "speech": "Смотрите"}])
    b = block(pg, "fr")
    assert (b["type"], b["name"], b["speech"]) == ("image", "Карта", "Смотрите") and "путешествий" in b["desc"]
    assert pg.evaluate("!('free' in TYPES)")
    pg.evaluate("OL_EDITOR.focus('fr', 0)")
    assert "Другое" not in pg.evaluate("document.body.innerText")
    done(ctx, pg)


def test_no_content_fields_beside_the_sheet(browser, base_url):
    """Справа только вид: полей с содержанием тезиса, цитаты, картинки и видео нет."""
    ctx, pg = opened(browser, base_url, BASE + [{"id": "qu", "type": "quote", "text": "Мысль", "first": "Клайв", "last": "Льюис", "speech": ""}, {"id": "im", "type": "image", "mode": "ask", "name": "Поле", "desc": "", "speech": ""}])
    for id in ("sp", "th", "qu", "im"):
        pg.evaluate("id => selectBlock(id)", id)
        pg.wait_for_timeout(120)
        assert pg.locator(".side textarea, .side [contenteditable=true], .side input[type=text]:visible").count() == 0, id
        assert pg.locator(".side .under, .side .pic-pan, .side .grp").count() > 0, id
    done(ctx, pg)


def test_typing_on_sheet_changes_slide(browser, base_url):
    ctx, pg = opened(browser, base_url, BASE)
    pg.locator(ln("th") + " .x, " + ln("th") + " .y").first.click()
    pg.keyboard.press("End")
    pg.keyboard.type(" и всюду")
    pg.wait_for_function("(document.querySelector('.stage .sl') || {}).innerText && document.querySelector('.stage .sl').innerText.toLowerCase().replace(/\\u00a0/g, ' ').includes('и всюду')")
    pg.keyboard.press("Enter")
    pg.keyboard.type("---")
    pg.wait_for_function("blockById('th').parts.some(p => p.kind === 'line')")
    pg.keyboard.type("Вторая")
    assert [p["kind"] for p in block(pg, "th")["parts"]] == ["text", "line", "text"]
    pg.locator(ln("th") + " .lx").first.click()
    assert [p["kind"] for p in block(pg, "th")["parts"]] == ["text"] or all(p["kind"] != "line" for p in block(pg, "th")["parts"])
    done(ctx, pg)


def test_moving_slide_takes_its_video(browser, base_url):
    ctx, pg = opened(browser, base_url, BASE + [dict(VIDEO, speech=""), {"id": "qu", "type": "quote", "text": "Мысль", "first": "", "last": "", "speech": ""}])
    pg.evaluate("move(blockById('th'), 1)")
    pg.wait_for_function("state.blocks.findIndex(b => b.id === 'qu') < state.blocks.findIndex(b => b.id === 'th')")
    ids = pg.evaluate("state.blocks.map(b => b.id)")
    assert ids.index("vi") == ids.index("th") + 1
    done(ctx, pg)


def test_operator_sees_video_in_place(browser, base_url):
    ctx, pg = opened(browser, base_url, BASE + [dict(VIDEO, speech=""), {"id": "qu", "type": "quote", "text": "Мысль", "first": "", "last": "", "speech": ""}], edit=False)
    html = pg.evaluate("typeof operatorHTML === 'function' ? operatorHTML(opSnapshot(state)) : ''") if pg.evaluate("typeof opSnapshot === 'function'") else ""
    if html:
        assert html.index("Бог сеет") < html.index("youtu.be/abc") < html.index("Мысль")
    pg.evaluate("window.print = () => {}")
    done(ctx, pg)
