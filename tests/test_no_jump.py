"""Правка 25 декабря 2026: при наборе ничего не сдвигается — курсор в поле, первая буква, курсор убран.
Панель оформления стоит на месте всегда (без курсора приглушена), подсказка поля — в одну строку, в шапке отведено место под ход сохранения."""
import pytest

from conftest import cloud_page, open_sermon

ME = {"email": "admin@x.pl", "name": "Админ"}
V = lambda n: {"num": str(n), "text": "Стих %d: текст стиха для проверки" % n, "orig": ""}
SERMON = {
    "app": "swp-sermon", "v": 2, "id": "nj", "meta": {"title": "Проверочная проповедь", "date": "2026-12-27", "firstName": "Андрей", "lastName": "Матвиенко"},
    "settings": {"lang": "ru"},
    "blocks": [
        {"id": "th", "type": "thesis", "speech": "Раз", "parts": [{"kind": "text", "html": "", "caps": True}, {"kind": "text", "html": ""}]},
        {"id": "qt", "type": "quote", "speech": "Два", "text": "", "first": "Корри", "last": "тен Бум"},
        {"id": "sc", "type": "scripture", "speech": "Три", "items": [
            {"kind": "scripture", "manual": True, "mBook": "Иакова", "mChapter": "1", "mVerses": "1-12", "translation": "свой", "verses": [V(n) for n in range(1, 13)]},
            {"kind": "text", "html": ""}]},
    ],
}
# места всех видимых элементов: шапка, правая панель, сцена (в «Тексте» — все строки листа). Само поле и слайд не считаем: в них меняется текст
RECTS = """() => [...document.querySelectorAll('.topbar *, .side *, .stage-bar *, .cols .rows > *, .cols > .film *')]
  .filter(e => !e.closest('.sl') && !e.closest('.rich *') && !e.closest('.count') && !e.closest('svg') && !e.closest('.prose-box > .fmtbar') && e.id !== 'hd-sub')
  .map(e => { const r = e.getBoundingClientRect(); return [e.tagName + '.' + e.className, r.x, r.y, r.width, r.height].map(v => typeof v === 'number' ? Math.round(v * 2) / 2 : v.replace(/ (on|off)\\b/g, '')); })"""


def same(page, before, what):
    page.wait_for_timeout(120)
    after = page.evaluate(RECTS)
    assert len(after) == len(before), what
    diff = [(a, b) for a, b in zip(before, after) if a[1:] != b[1:]]
    assert not diff, (what, diff[:4])


def press_steps(page, field, what):
    """Курсор в поле → буква → курсор убран: места те же."""
    field.evaluate("e => e.scrollIntoView({ block:e.closest('.side') ? 'end' : 'center' })")   # слайд над меню закреплён: поле — ниже него
    page.wait_for_timeout(80)
    before = page.evaluate(RECTS)
    field.click()
    same(page, before, what + ": курсор в поле")
    page.keyboard.type("к")
    same(page, before, what + ": первая буква")
    page.keyboard.press("Control+s")
    page.wait_for_timeout(500)
    same(page, before, what + ": сохранено")
    page.evaluate("document.activeElement.blur()")
    same(page, before, what + ": курсор убран")


@pytest.mark.parametrize("size", [(1920, 960), (1280, 800), (1060, 800)])
def test_nothing_moves_while_typing(browser, base_url, size):
    ctx, page = cloud_page(browser, base_url, user=ME, members={"admin@x.pl": {"role": "editor"}}, viewport={"width": size[0], "height": size[1]})
    page.wait_for_selector(".home-top")
    open_sermon(page, SERMON)
    for bid, n in (("th", 2), ("qt", 1), ("sc", 3)):
        page.evaluate("id => selectBlock(id)", bid)
        page.wait_for_timeout(300)
        for i in range(n):
            press_steps(page, page.locator(".side .bbody .rich").nth(i if bid != "sc" else (0, 11, 12)[i]), "%s, поле %d" % (bid, i + 1))
    page.wait_for_selector(".paper .rows")   # три колонки (этап 11.9): текст к слайду набирают на листе, поля справа нет
    page.wait_for_timeout(300)
    lines = page.locator(".paper .ln.t .x")
    assert lines.count() == 3   # под каждым из трёх слайдов — свой текст
    for i in range(3):
        page.evaluate("id => selectBlock(id)", ("th", "qt", "sc")[i])   # слайд выбран заранее: щелчок по строке не меняет меню справа
        page.wait_for_timeout(300)
        press_steps(page, lines.nth(i), "лист, абзац %d" % (i + 1))
    page.evaluate("selectBlock('qt')")
    page.wait_for_timeout(300)
    press_steps(page, page.locator(".paper .ln[data-id=qt] .x"), "лист, цитата")
    assert not page.errors, page.errors
    ctx.close()


def test_bar_dim_without_caret_and_works_from_idle(page):
    open_sermon(page, SERMON)
    page.evaluate("selectBlock('th')")
    rich, bar = page.locator(".side .bbody .rich").first, page.locator(".side .fmtbar").first
    assert rich.get_attribute("data-ph") == "Мысль, пункт плана или пояснение слова"
    assert bar.is_visible() and page.locator(".fmtbar.on").count() == 0
    # щелчок по кнопке без курсора: курсор встаёт в поле этой панели, а не соседней
    page.locator(".side .bbody .rich").nth(1).click()
    bar.get_by_role("button", name="Жирный").click()
    assert page.evaluate("document.activeElement === document.querySelector('.side .bbody .rich')")
    assert page.locator(".fmtbar.on").count() == 1
    page.keyboard.type("Вера")
    assert "<b>Вера</b>" in page.evaluate("state.blocks.find(b => b.id === 'th').parts[0].html")
    page.evaluate("document.activeElement.blur()")   # щелчок по серому фону колонок курсор не забирает (ol-panels.js, cols)
    page.wait_for_timeout(100)
    assert page.locator(".fmtbar.on, .fbtn.on").count() == 0 and bar.is_visible()
    assert not page.errors, page.errors


def test_bar_inactive_in_view(page):
    open_sermon(page, SERMON, edit=False)
    page.evaluate("selectBlock('th')")
    assert page.evaluate("[...document.querySelectorAll('.fmtbar')].every(b => b.closest('[inert]'))")
    page.evaluate("setView('text')")
    page.wait_for_selector(".paper .rows")
    assert not page.locator("#fmt").is_visible()


def test_verse_bar_stays_on_scroll(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ME, members={"admin@x.pl": {"role": "editor"}}, viewport={"width": 1500, "height": 700})
    page.wait_for_selector(".home-top")
    open_sermon(page, SERMON)
    page.evaluate("selectBlock('sc')")
    page.locator(".side .vtext").nth(10).click()
    page.wait_for_timeout(150)
    b, side = page.locator(".side .verses > .fmtbar").bounding_box(), page.locator(".side").bounding_box()
    assert side["y"] - 1 <= b["y"] <= side["y"] + side["height"] - b["height"]
    ctx.close()
