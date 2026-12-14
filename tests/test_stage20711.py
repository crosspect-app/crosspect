"""Этап 20.7.11: «Анализ → Предложение» — части предложения цветными блоками по деревьям MACULA
(tools/sent_data.py → data/orig/s<книга>.json), придаточные строками ниже, несколько стихов подряд, пояснение роли,
карточка слова, легенда, телефон."""
import json
import pathlib

import pytest

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible_page, built, long_press  # noqa: F401
from test_bible_side import open_win

ROOT = pathlib.Path(__file__).resolve().parent.parent
ORIG = ROOT / "data" / "orig"
WIDE = {"width": 1500, "height": 950}


def load(name):
    return json.loads((ORIG / f"{name}.json").read_text(encoding="utf-8"))


def text(b, s, k, leaves):
    words = b["v"][k]
    if s["l"] == "g":
        return " ".join(words[x][0] for x in leaves)
    return "".join(words[x // 8][3][x % 8][4] for x in leaves)


# ----- данные -----

def test_every_book_every_word():
    """Все 66 книг; каждое слово дерева совпало со словом подстрочника; у каждого стиха оригинала есть разбор."""
    rep = load("sent-report")
    assert len(rep) == 66
    for name, r in rep.items():
        assert set(r) == {"leaves", "blocks", "verses"}, (name, r)     # нет text_diff, bad_leaf, no_verse, empty
    for b in (1, 19, 43, 45):
        assert set(load(f"s{b}")["v"]) == set(load(f"b{b}")["v"]), b


def test_john_1_1_and_19_30():
    s, b = load("s43"), load("b43")
    rows = s["v"]["1:1"]
    assert [[bl[0] for bl in r[2]] for r in rows] == [["p", "vc", "s"], ["cj", "s", "vc", "p"], ["cj", "p", "vc", "s"]]
    assert rows[0][2][2][2] == "Слово" and text(b, s, "1:1", rows[1][2][3][1]) == "πρὸς τὸν Θεόν"
    r = s["v"]["19:30"]
    assert [bl[0] for bl in r[0][2]] == ["adv", "cj", "s", "v", "v"]
    assert r[1][:2] == [1, "adv"] and [bl[0] for bl in r[1][2]] == ["cj", "v", "o"]          # «когда вкусил уксуса» — строкой ниже
    assert r[1][2][2][2] == "уксуса"


def test_nested_rows_only_when_useful():
    """Вложенная строка — только если в ней хотя бы две части; глубина растёт на один."""
    for b in (43, 45, 1):
        for k, rows in load(f"s{b}")["v"].items():
            prev = 0
            for d, parent, blocks in rows:
                assert d <= prev + 1, (b, k)
                if d:
                    assert parent and sum(bl[0] not in ("cj", "x") for bl in blocks) >= 2, (b, k)
                assert [bl[1][0] for bl in blocks] == sorted(bl[1][0] for bl in blocks)          # по порядку текста
                prev = d


def test_hebrew_genesis_1_1_parts():
    s, b = load("s1"), load("b1")
    row = s["v"]["1:1"][0][2]
    assert [bl[0] for bl in row] == ["pp", "v", "s", "o"]
    assert [bl[2] for bl in row[:3]] == ["начале", "сотворил", "Бог"]
    r = s["v"]["1:3"][0][2]                                     # וַיֹּאמֶר: «и» — союз, «сказал» — действие
    assert r[0][0] == "cj" and len(r[0][1]) == 1 and r[1][0] == "v" and r[1][2] == "сказал"


# ----- окно -----

def open_sent(browser, base_url, hash, **opts):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash=hash, viewport=WIDE, **opts)
    pg.wait_for_selector(".vt .v")
    open_win(pg, "Анализ")
    pg.wait_for_selector(".il-w")
    pg.locator(".win.side .wh-modes .seg-b", has_text="Предложение").click()
    pg.wait_for_selector(".sn-b")
    return ctx, pg


def test_blocks_explain_and_word_card(browser, base_url):
    ctx, pg = open_sent(browser, base_url, "#t=ru&b=43&c=19&v=30")
    win = pg.locator(".win.side")
    assert win.locator(".wh-modes .seg-b.on").inner_text() == "Предложение"
    assert win.locator(".sn-v .il-ref").count() == 0                       # один стих — без номера
    first = win.locator(".sn-row").first
    assert first.locator(".sn-l").all_inner_texts()[:3] == ["ГДЕ / КОГДА / КАК", "СВЯЗКА", "КТО"]
    assert "↳ внутри «где / когда / как»" in win.locator(".sn-par").first.inner_text()
    win.locator(".sn-b[data-role='s']").first.locator(".sn-r").click()
    ex = win.locator(".sn-ex")
    assert ex.count() == 1 and "Подлежащее: кто действует" in ex.inner_text() and ex.locator(".wc").count() == 0
    win.locator(".sn-w", has_text="Τετέλεσται").click()
    assert win.locator(".sent > .wc .wc-lemma").inner_text() == "τελέω"
    assert "Сказуемое-глагол" in win.locator(".sn-ex").inner_text()
    win.locator(".wh-modes .seg-b", has_text="Язык оригинала").click()     # то же слово выбрано и в подстрочнике
    assert pg.locator(".il-w.on").inner_text().startswith("Τετέλεσται")
    win.locator(".wh-modes .seg-b", has_text="Предложение").click()
    win.locator(".sn-b.on .sn-l").click()                                   # повторное нажатие снимает выбор
    assert win.locator(".sn-ex").count() == 0
    assert pg.evaluate("SIDE.wins[0].mode") == "sent"
    assert not pg.errors, pg.errors
    ctx.close()


def test_several_verses_and_legend(browser, base_url):
    ctx, pg = open_sent(browser, base_url, "#t=ru&b=43&c=1&v=1-2")
    win = pg.locator(".win.side")
    assert win.locator(".sn-v .il-ref").all_inner_texts() == ["1:1", "1:2"]
    lg = win.locator(".sn-legend .sn-lg")
    assert "кто" in lg.all_inner_texts() and "«есть»" in lg.all_inner_texts()
    win.locator(".sn-legend .sn-lg", has_text="кто").click()
    assert win.locator(".sn-b.dim").count() > 0 and win.locator(".sn-b[data-role='s'].dim").count() == 0
    win.locator(".sn-legend .sn-lg", has_text="кто").click()
    assert win.locator(".sn-b.dim").count() == 0
    assert not pg.errors, pg.errors
    ctx.close()


def test_hebrew_rtl_and_part_card(browser, base_url):
    ctx, pg = open_sent(browser, base_url, "#t=ru&b=1&c=1&v=3")
    win = pg.locator(".win.side")
    assert win.locator(".sn-bl").first.get_attribute("dir") == "rtl"
    cj = win.locator(".sn-b[data-role='cj']").first
    cj.locator(".sn-w").click()                                            # «וַ» — часть слова וַיֹּאמֶר
    assert "Союз" in win.locator(".sn-ex").inner_text()
    assert win.locator(".sent .wc-parts .chip.on").count() == 1
    assert win.locator(".sent .wc-parts .chip").first.get_attribute("aria-pressed") == "true"
    assert not pg.errors, pg.errors
    ctx.close()


def test_phone_tab(browser, base_url):
    if ENGINE == "firefox":
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=3", **PHONE)
    pg.wait_for_selector(".vt .v")
    long_press(pg, ".vt .v[data-v='16']")
    pg.locator(".vbar").get_by_role("button", name="Анализ").tap()
    pg.wait_for_selector(".vpage .il-w")
    pg.locator(".vpage .vp-tabs .seg-b", has_text="Предложение").tap()
    pg.wait_for_selector(".vpage .sn-b")
    assert pg.locator(".vpage .sn-par").count() >= 2
    assert pg.evaluate("document.querySelector('.vpage').scrollWidth <= window.innerWidth")
    pg.locator(".vpage .sn-w", has_text="ἠγάπησεν").tap()
    pg.wait_for_selector(".vpage .sent > .wc")
    assert not pg.errors, pg.errors
    ctx.close()


def test_sources_dialog(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1")
    pg.wait_for_selector(".vt .v")
    pg.locator(".bt-user").click()
    pg.locator(".umenu-item", has_text="Источники").click()
    text = pg.get_by_role("dialog", name="Источники").text_content()
    assert "Язык оригинала и «Предложение»" in text and "синтаксической разметке" in text
    ctx.close()
