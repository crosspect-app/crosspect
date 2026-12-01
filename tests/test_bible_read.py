"""Этап 20.7.3: чтение Библии — «Aa» (размер, строки, стихи), выбор книги и главы «Сверху» и «Слева», телефон, группы книг."""
import re

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible, bible_page, built, head  # noqa: F401 — фикстуры


def at(pg, place):
    pg.wait_for_function("p => document.querySelector('.bt-place').textContent.startsWith(p)", arg=place)
    pg.wait_for_selector(".vt .v")


def size_of(pg, sel=".vt"):
    return pg.locator(sel).first.evaluate("e => parseFloat(getComputedStyle(e).fontSize)")


def line_of(pg):
    return pg.locator(".vt").evaluate("e => Math.round(parseFloat(getComputedStyle(e).lineHeight) / parseFloat(getComputedStyle(e).fontSize) * 100) / 100")


def test_text_size_and_lines_are_remembered(bible):
    assert size_of(bible) == 17 and line_of(bible) == 1.62
    bible.locator(".wh-aa").click()
    assert bible.locator(".aa-val").inner_text() == "17"
    bible.get_by_role("button", name="Крупнее").click()
    assert size_of(bible) == 18 and bible.locator(".aa-val").inner_text() == "18"
    bible.locator(".aa-range").fill("26")
    assert size_of(bible) == 26 and bible.get_by_role("button", name="Крупнее").is_disabled()
    bible.locator(".aa-range").fill("14")
    assert size_of(bible) == 14 and bible.get_by_role("button", name="Меньше").is_disabled()
    bible.locator(".aa-range").fill("22")
    bible.get_by_role("button", name="Свободно").click()
    assert line_of(bible) == 1.85
    assert bible.locator(".pop-aa").count() == 1   # список остаётся открытым
    bible.keyboard.press("Escape")
    assert bible.locator(".pop").count() == 0
    bible.reload()
    bible.wait_for_selector(".vt .v")
    assert size_of(bible) == 22 and line_of(bible) == 1.85
    # тот же размер — в боковом окне «Стих»
    bible.locator(".wh-add").click()
    bible.locator(".pop .tr-row", has_text="Переводы").click()
    bible.locator(".vt .v[data-v='1']").click()
    bible.wait_for_function("document.querySelector('.cmp-text')")
    bible.wait_for_function("parseFloat(getComputedStyle(document.querySelector('.cmp-text')).fontSize) === 22")


def test_chapter_head_and_toolbar(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=40&c=1")
    pg.wait_for_selector(".vt .v")
    assert pg.locator(".chap-book").text_content() == "Евангелие от Матфея"
    assert pg.locator(".chap-num").inner_text() == "Глава 1"
    assert pg.locator(".wh-step.prev .st-text").inner_text() == "Малахия 4"
    assert pg.locator(".wh-step.next .st-text").inner_text() == "Глава 2"
    assert pg.locator(".wh-book .wh-name").inner_text() == "От Матфея"
    assert pg.locator(".wh-ch .wh-name").inner_text() == "Глава 1"
    pg.locator(".wh-step.prev").click()
    at(pg, "Малахия 4")
    assert pg.locator(".wh-step.next .st-text").inner_text() == "От Матфея 1"
    assert not pg.errors, pg.errors
    ctx.close()


def test_book_groups_then_chapter(bible):
    bible.locator(".wh-book").click()
    assert bible.locator(".pop .bk-col h3").all_text_contents() == ["Ветхий Завет", "Новый Завет"]
    assert bible.locator(".pop .bk-group h4").all_text_contents() == [
        "Закон", "История", "Поэзия", "Большие пророки", "Малые пророки", "Евангелия", "Деяния", "Послания", "Откровение"]
    counts = bible.locator(".pop .bk-group").evaluate_all("gs => gs.map(g => g.querySelectorAll('.bk').length)")
    assert counts == [5, 12, 5, 5, 12, 4, 1, 21, 1]
    bible.locator(".pop .bk", has_text="От Марка").click()
    assert bible.locator(".pop-title").inner_text() == "От Марка · 16 глав"
    assert bible.locator(".pop .ch").count() == 16
    bible.keyboard.press("Escape")
    assert head(bible) == "От Иоанна 1"   # пока глава не выбрана, место не меняется
    bible.locator(".wh-ch").click()
    assert bible.locator(".pop-title").inner_text() == "От Иоанна · 21 глава"
    bible.locator(".pop .ch", has_text=re.compile(r"^3$")).click()
    at(bible, "От Иоанна 3")
    assert bible.locator(".pop").count() == 0
    bible.locator(".wh-book").click()
    bible.locator(".pop .bl-find").fill("рим 8:28")
    bible.locator(".pop .bl-find").press("Enter")
    at(bible, "Римлянам 8")
    assert bible.locator(".vt .v.on").get_attribute("data-v") == "28"


def test_psalms_are_called_psalms(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=19&c=22")
    pg.wait_for_selector(".vt .v")
    assert pg.locator(".chap-num").inner_text() == "Псалом 22"
    assert pg.locator(".wh-step.next .st-text").inner_text() == "Псалом 23"
    pg.locator(".wh-ch").click()
    assert pg.locator(".pop-title").inner_text() == "Псалтирь · 150 псалмов"
    assert not pg.errors, pg.errors
    ctx.close()


def test_books_on_the_left(bible):
    assert bible.locator(".bl-panel").count() == 0
    bible.locator(".wh-aa").click()
    bible.get_by_role("button", name="Слева").click()
    bible.keyboard.press("Escape")
    panel = bible.locator(".bl-panel")
    assert panel.is_visible() and bible.locator(".wh-book").count() == 0
    assert bible.locator(".wh-place").inner_text() == "От Иоанна 1"
    assert panel.locator(".seg-b.on").inner_text() == "Новый Завет"
    assert panel.locator(".bk.on").inner_text() == "От Иоанна"
    assert panel.locator(".ch").count() == 21
    panel.locator(".bk", has_text="От Марка").click()   # открывает главы, место пока то же
    assert panel.locator(".ch").count() == 16 and head(bible) == "От Иоанна 1"
    panel.locator(".ch", has_text=re.compile(r"^4$")).click()
    at(bible, "От Марка 4")
    assert panel.locator(".ch.on").inner_text() == "4"
    panel.get_by_role("button", name="Ветхий Завет").click()
    assert panel.locator(".bl-group h3").all_text_contents() == ["Закон", "История", "Поэзия", "Большие пророки", "Малые пророки"]
    panel.locator(".bl-find").fill("быт 3")
    panel.locator(".bl-find").press("Enter")
    at(bible, "Бытие 3")
    assert panel.locator(".bk.on").inner_text() == "Бытие" and panel.locator(".bl-find").input_value() == ""
    bible.reload()
    bible.wait_for_selector(".bl-panel .bk.on")
    # в узком окне панели нет — выбор книги сверху
    bible.set_viewport_size({"width": 900, "height": 800})
    bible.wait_for_selector(".wh-book")
    assert bible.locator(".bl-panel").count() == 0
    bible.set_viewport_size({"width": 1280, "height": 900})
    bible.wait_for_selector(".bl-panel")


def test_narrow_main_window_header_fits(bible):
    for kind in ("Переводы", "Исследования"):
        bible.locator(".wh-add").click()
        bible.locator(".pop .tr-row", has_text=kind).click()
    assert bible.locator(".wh-add").count() == 0   # открыты все окна — «＋ Окно» нет
    fits = bible.locator(".tb").evaluate(
        "e => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll('button')].every(b => b.getBoundingClientRect().right <= r.right + 1); }")
    assert fits


def test_phone_picker_and_aa(browser, base_url):
    if ENGINE == "firefox":
        import pytest
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1", **PHONE)
    pg.wait_for_selector(".vt .v")
    assert size_of(pg) == 17
    pg.locator(".bt-place").tap()
    sheet = pg.locator(".sheet.books")
    assert sheet.locator("h2").inner_text() == "Книга и глава"
    assert sheet.locator(".seg-b.on").inner_text() == "Новый Завет" and sheet.locator(".ch").count() == 21
    sheet.locator(".bk", has_text="Римлянам").tap()
    sheet.locator(".ch", has_text=re.compile(r"^8$")).tap()
    at(pg, "Римлянам 8")
    assert pg.locator(".sheet").count() == 0
    pg.get_by_role("button", name="Размер и вид текста").tap()
    low = pg.locator(".sheet.low")
    assert low.is_visible() and low.get_by_role("button", name="Слева").count() == 0
    low.get_by_role("button", name="Крупнее").tap()
    low.get_by_role("button", name="Сплошным текстом").tap()
    assert size_of(pg) == 18 and pg.locator(".vt.flow").count() == 1
    pg.locator(".sheet-wrap").tap(position={"x": 20, "y": 80})
    assert pg.locator(".sheet").count() == 0
    # всё в шапке помещается
    assert pg.evaluate("[...document.querySelectorAll('.bt button')].every(b => !b.offsetParent || b.getBoundingClientRect().right <= window.innerWidth)")
    assert pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    assert not pg.errors, pg.errors
    ctx.close()
