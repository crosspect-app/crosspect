"""Этап 20.7.3: чтение Библии — вид (размер, строки, стихи), выбор книги и главы, телефон, группы книг.
С 20.7.6 книга и глава — в плашке над основным окном, размер — у каждого окна свой, «Слева» нет."""
import re

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible, bible_page, built, head  # noqa: F401 — фикстуры


def at(pg, place):
    pg.wait_for_function("p => document.querySelector('.bt-place').textContent.startsWith(p)", arg=place)
    pg.wait_for_selector(".vt .v")


def size_of(pg, sel=".vt"):
    # Firefox округляет размер шрифта до 1/60 px (20.7333 вместо 20.74) — сравниваем с шагом 0,02 px
    return round(pg.locator(sel).first.evaluate("e => parseFloat(getComputedStyle(e).fontSize)") * 50) / 50


def line_of(pg):
    return pg.locator(".vt").evaluate("e => Math.round(parseFloat(getComputedStyle(e).lineHeight) / parseFloat(getComputedStyle(e).fontSize) * 100) / 100")


def test_text_size_and_lines_are_remembered(bible):
    assert size_of(bible) == 17 and line_of(bible) == 1.62
    bible.locator(".win.main .a-size").click()
    bible.get_by_role("button", name="Крупнее").click()
    assert size_of(bible) == 18.7
    bible.get_by_role("button", name="Крупнее").click()
    assert size_of(bible) == 20.74 and bible.get_by_role("button", name="Крупнее").is_disabled()
    bible.keyboard.press("Escape")
    bible.locator(".bt-view").click()
    bible.get_by_role("button", name="Свободно").click()
    assert line_of(bible) == 1.85
    assert bible.locator(".pop-aa").count() == 1   # список остаётся открытым
    bible.keyboard.press("Escape")
    assert bible.locator(".pop").count() == 0
    bible.reload()
    bible.wait_for_selector(".vt .v")
    assert size_of(bible) == 20.74 and line_of(bible) == 1.85
    # у бокового окна «Переводы» — свой размер
    bible.locator(".wh-add").click()
    bible.locator(".pop .tr-row", has_text="Переводы").click()
    bible.locator(".vt .v[data-v='1']").click()
    bible.wait_for_function("document.querySelector('.cmp-text')")
    bible.wait_for_function("parseFloat(getComputedStyle(document.querySelector('.cmp-text')).fontSize) === 17")


def test_chapter_head_and_toolbar(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=40&c=1")
    pg.wait_for_selector(".vt .v")
    assert pg.locator(".chap-book").text_content() == "Евангелие от Матфея"
    assert pg.locator(".chap-num").inner_text() == "Глава 1"
    assert pg.locator(".plq-step.prev").get_attribute("title") == "Предыдущая глава: Малахия 4 (←)"
    assert pg.locator(".plq-step.next").get_attribute("title") == "Следующая глава: Глава 2 (→)"
    assert pg.locator(".plq-book .plq-name").inner_text() == "От Матфея"
    assert pg.locator(".plq-ch").inner_text().replace("▾", "").strip() == "1"
    pg.locator(".plq-step.prev").click()
    at(pg, "Малахия 4")
    assert pg.locator(".plq-step.next").get_attribute("title") == "Следующая глава: От Матфея 1 (→)"
    assert not pg.errors, pg.errors
    ctx.close()


def test_book_groups_then_chapter(bible):
    bible.locator(".plq-book").click()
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
    bible.locator(".plq-ch").click()
    assert bible.locator(".pop-title").inner_text() == "От Иоанна · 21 глава"
    bible.locator(".pop .ch", has_text=re.compile(r"^3$")).click()
    at(bible, "От Иоанна 3")
    assert bible.locator(".pop").count() == 0
    bible.locator(".plq-book").click()
    bible.locator(".pop .bl-find").fill("рим 8:28")
    bible.locator(".pop .bl-find").press("Enter")
    at(bible, "Римлянам 8")
    assert bible.locator(".vt .v.on").get_attribute("data-v") == "28"


def test_psalms_are_called_psalms(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=19&c=22")
    pg.wait_for_selector(".vt .v")
    assert pg.locator(".chap-num").inner_text() == "Псалом 22"
    assert pg.locator(".plq-step.next").get_attribute("title") == "Следующая глава: Псалом 23 (→)"
    pg.locator(".plq-ch").click()
    assert pg.locator(".pop-title").inner_text() == "Псалтирь · 150 псалмов"
    assert not pg.errors, pg.errors
    ctx.close()


def test_narrow_main_window_header_fits(bible):
    for kind in ("Переводы", "Анализ"):
        bible.locator(".wh-add").click()
        bible.locator(".pop .tr-row", has_text=kind).click()
    assert bible.locator(".wh-add").count() == 0   # открыты все окна — «＋ Окно» нет
    for sel in (".plq", ".win.main .wh", ".win.side .wh"):
        fits = bible.locator(sel).first.evaluate(
            "e => { const r = e.getBoundingClientRect(); return [...e.querySelectorAll('button')].every(b => b.getBoundingClientRect().right <= r.right + 1); }")
        assert fits, sel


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
    assert size_of(pg) == 18.7 and pg.locator(".vt.flow").count() == 1
    pg.locator(".sheet-wrap").tap(position={"x": 20, "y": 80})
    assert pg.locator(".sheet").count() == 0
    # всё в шапке помещается
    assert pg.evaluate("[...document.querySelectorAll('.bt button')].every(b => !b.offsetParent || b.getBoundingClientRect().right <= window.innerWidth)")
    assert pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    assert not pg.errors, pg.errors
    ctx.close()
