"""Правки 25 декабря: окно «Пространства» не меняет размер и не сдвигает строки — ни между вкладками, ни между просмотром и правкой;
«Фамилия» — первая колонка (по ней сортировка); прокрутка таблицы при перерисовке сохраняется; настройка времени правки."""
from conftest import cloud_page
from test_cloud import ADMIN, wait_home
from test_stage10 import FMT, PEOPLE, open_space, put_slides

SER = {"s1": {"name": "Псалмы", "active": True, "format": "f1"}, "s2": {"name": "Семь языков любви", "active": False, "format": ""}}
MANY = dict(PEOPLE, **{"p%02d@x.pl" % i: {"role": "preacher", "firstName": "Имя%d" % i, "lastName": "Фамилия%02d" % i, "tg": "user_%02d" % i} for i in range(25)})

GEO = """() => { const b = q => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
  return { sheet:b('.space-sheet'), tabs:b('.space-tabs'), side:b('.spw-side'), act:b('.sp-edit, .sp-save'), table:b('.sp-table') && b('.sp-table').slice(0, 3) }; }"""
ROWS = """() => [...document.querySelectorAll('.sp-table .sp-row[data-key], .sp-table .sp-row[data-id]')].map(r => { const b = r.getBoundingClientRect(), c = r.children[0], s = getComputedStyle(c);
  return [b.y, b.height, c.getBoundingClientRect().x + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth)]; })"""


def test_window_does_not_move(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=PEOPLE, series=SER, viewport={"width": 1920, "height": 960})
    wait_home(page)
    put_slides(page, FMT)
    open_space(page)
    page.wait_for_selector(".sp-people .sp-row[data-key]")
    base = page.evaluate(GEO)
    for tab in ("Люди", "Серии проповедей"):
        page.locator(".space-tabs button", has_text=tab).click()
        page.wait_for_selector(".sp-edit")
        assert page.evaluate(GEO) == base
        rows = page.evaluate(ROWS)
        page.locator(".sp-edit").click()
        assert page.evaluate(GEO) == base
        assert page.evaluate(ROWS) == rows
        if tab != "Люди":
            assert page.locator(".sp-series .switch .sw").first.is_visible()
        assert "Правка таблицы" not in page.inner_text(".space-sheet")
        page.locator(".sp-cancel").click()
    page.locator(".space-tabs button", has_text="Общее").click()
    g = page.evaluate(GEO)
    assert [g[k] for k in ("sheet", "tabs", "side")] == [base[k] for k in ("sheet", "tabs", "side")]
    ctx.close()


def test_last_name_first(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=PEOPLE)
    wait_home(page)
    open_space(page)
    page.wait_for_selector(".sp-people .sp-row[data-key]")
    assert page.locator(".sp-head span").all_inner_texts()[:2] == ["Фамилия", "Имя"]
    assert page.locator(".sp-row[data-email='ed@x.pl'] > *").all_inner_texts()[:2] == ["Редактов", "Эдуард"]
    page.locator(".sp-edit").click()
    assert page.locator(".sp-row[data-email='ed@x.pl'] input").first.input_value() == "Редактов"
    page.locator(".sp-addrow").click()
    assert page.evaluate("document.activeElement.getAttribute('aria-label')") == "Фамилия"
    ctx.close()


def test_scroll_kept_and_error_visible(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=MANY, viewport={"width": 1280, "height": 700})
    wait_home(page)
    open_space(page)
    page.wait_for_selector(".sp-people .sp-row[data-key]")
    top = "document.querySelector('.sp-table').scrollTop"
    page.evaluate(top + " = 400")
    page.locator(".sp-edit").click()
    assert page.evaluate(top) == 400
    page.evaluate("document.querySelector('.sp-row[data-email=\"p12@x.pl\"] .icon-btn').click()")   # убрали строку — список на месте
    assert page.evaluate(top) == 400
    page.evaluate("document.querySelector('.sp-row[data-email=\"p00@x.pl\"] input[type=email]').focus()")
    page.keyboard.press("Control+A")
    page.keyboard.type("плохая")
    page.evaluate(top + " = 9999")
    page.on("dialog", lambda d: d.accept())
    page.locator(".sp-save").click()
    page.wait_for_function("(() => { const e = [...document.querySelectorAll('.sp-err')].find(x => x.textContent), t = document.querySelector('.sp-table'); if (!e) return false; const a = e.getBoundingClientRect(), b = t.getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom; })()")
    ctx.close()
