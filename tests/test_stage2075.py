"""Этап 20.7.5: «Анализ → Язык оригинала» (до 20.7.6 — «Исследования») — подстрочник, карточка слова, как переведено, все места;
данные data/orig/ (tools/orig_data.py); перевод основного окна не повторяется в «Переводах»."""
import json
import pathlib
import sys
import unicodedata

import pytest

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible_page, built, long_press  # noqa: F401
from test_bible_side import open_win, order

ROOT = pathlib.Path(__file__).resolve().parent.parent
ORIG = ROOT / "data" / "orig"
sys.path.insert(0, str(ROOT / "tools"))
import orig_data  # noqa: E402

WIDE = {"width": 1500, "height": 950}


def load(name):
    return json.loads((ORIG / f"{name}.json").read_text(encoding="utf-8"))


# ----- данные -----

def test_john_19_30_tetelestai():
    b = load("b43")
    words = b["v"]["19:30"]
    w = next(x for x in words if x[0] == "Τετέλεσται")
    assert w[1] == "тете́лестай" and w[2] == "совершилось"
    lex = load("lex-g")[w[3][0][0]]
    assert lex[0] == "τελέω" and lex[2] == "G5055" and lex[3]
    morph = load("morph-g")[w[3][0][1]]
    assert morph[1:5] == ["verb", "perfect", "passive", "indicative"]
    assert lex[4] == sum(len(v) for k, v in load("c-g-%d" % (w[3][0][0] % 64)).items() if k == str(w[3][0][0]))


def test_versification_to_synodal():
    """Сдвиги к Синодальному формы найдены по словам, а не по номерам: псалмы, Рим 16:25 → 14:24, Иоиль 3:1 → 2:28."""
    assert load("b45")["s"]["16:25"] == ["14:24"]
    assert load("b29")["s"]["3:1"] == ["2:28"]
    ps = load("b19")
    assert ps["s"]["23:1"] == ["22:1"] and ps["s"]["51:3"] == ["50:3"]
    assert "8:37" not in load("b44")["v"]          # в Nestle 1904 Деян 8:37 нет
    assert "8:37" in load("r44")                   # в Синодальном есть


def test_every_book_and_links():
    rep = load("report")
    assert len(rep["books"]) == 66
    for name, r in rep["books"].items():
        assert r["content_linked"] > (0.9 if name in orig_data.USFM[39:] else 0.83), name   # знаменательные слова со словом Синодального
    assert rep["gloss_missing"] == {"g": 0, "h": 0}


def test_referent_points_to_word():
    """αὐτοῦ в Мф 1:2 обозначает Иуду из того же стиха."""
    b = load("b40")
    w = next(x for x in b["v"]["1:2"] if x[0] == "αὐτοῦ")
    k = w[3][0][3]
    c, v, i = k.split(":")
    assert b["v"][c + ":" + v][int(i)][0] == "Ἰούδαν"      # «Иуду и братьев его»


def test_translit():
    assert orig_data.translit_greek("λόγος") == "ло́гос"
    assert orig_data.translit_greek("καὶ") == "кай"                 # в односложном слове без ударения
    assert orig_data.translit_greek("ὑπέρ") == "хюпе́р"
    assert orig_data.translit_hebrew("bərēʾšiyṯ") == "берешит"
    assert orig_data.translit_hebrew("yahweh") == "яхве"
    assert orig_data.translit_hebrew("haššāmayim") == "хашшамаим"


def test_synodal_numbering_matches_reader():
    """Синодальный со Стронгом приведён к нумерации Синодального формы (у них расходится Быт 31–32, Исх 8…):
    все стихи r<книга> и сдвиги s есть в тексте формы, и текст стиха совпадает."""
    import bible_data
    ru = bible_data.parse(ROOT / "data" / "bibles" / "RussianSynodalBible.xml")
    bad = []
    for b in range(1, 67):
        r, s = load(f"r{b}"), load(f"b{b}").get("s", {})
        keys = set(r) | {k for v in s.values() for k in v}
        for k in keys:
            c, v = map(int, k.split(":"))
            if v not in ru[b].get(c, {}):
                bad.append((b, k))
    assert not bad, bad[:10]
    assert "".join(load("r1")["32:1"]).startswith("И встал Лаван") and "31:55" not in load("r1")
    assert "".join(load("r45")["14:24"]).startswith("Могущему же утвердить вас, по благовествованию моему")


# ----- окно -----

def open_orig(browser, base_url, hash, **opts):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash=hash, viewport=WIDE, **opts)
    pg.wait_for_selector(".vt .v")
    open_win(pg, "Анализ")
    pg.wait_for_selector(".il-w")
    return ctx, pg


def test_interlinear_card_and_places(browser, base_url):
    ctx, pg = open_orig(browser, base_url, "#t=ru&b=43&c=19&v=30")
    win = pg.locator(".win.side")
    assert win.get_attribute("aria-label") == "Анализ"
    assert win.locator(".wh-modes .seg-b.on").inner_text() == "Язык оригинала"
    assert win.locator(".il-w").count() == 16
    word = win.locator(".il-w", has_text="Τετέλεσται")
    assert "совершилось" in word.inner_text() and "перф." not in word.inner_text()   # форма — только в карточке (20.7.6)
    word.click()
    card = win.locator(".wc")
    assert card.locator(".wc-lemma").inner_text() == "τελέω" and card.locator(".wc-strong").inner_text() == "G5055"
    assert "Перфект: действие завершено" in card.inner_text()
    assert "Роль" in card.inner_text() and "сказуемое" in card.inner_text()
    pg.wait_for_selector(".pl-list .pl")
    total = int(win.locator(".pl-count").inner_text().split()[-1])
    assert total == 28
    win.get_by_role("button", name="окончить 4", exact=True).click()
    assert win.locator(".pl-list .pl").count() == 4 and "из 28" in win.locator(".pl-count").inner_text()
    pg.wait_for_selector(".pl-list .pl mark")
    assert win.locator(".pl-list .pl mark").first.inner_text().lower().startswith("оконч")
    win.locator(".pl-list .pl-go").first.click()
    pg.wait_for_function("BV.b === 40 && BV.c === 11 && BV.v.join() === '1'")
    assert not pg.errors, pg.errors
    ctx.close()


def test_hebrew_from_kjv_psalm(browser, base_url):
    ctx, pg = open_orig(browser, base_url, "#t=enk&b=19&c=23&v=1")
    win = pg.locator(".win.side")
    assert win.locator(".il-ref").first.inner_text() == "23:1 · в Синодальном 22:1"
    assert win.locator(".il-row").first.get_attribute("dir") == "rtl"
    w = win.locator(".il-w", has_text="Пастырь")
    w.click()
    assert win.locator(".wc-strong").inner_text() == "H7473"   # רֹעֶה «пастух» — у MACULA свой номер
    assert "кал" in win.locator(".wc").inner_text()
    assert not pg.errors, pg.errors
    ctx.close()


def test_hebrew_word_parts(browser, base_url):
    ctx, pg = open_orig(browser, base_url, "#t=ru&b=1&c=1&v=1")
    win = pg.locator(".win.side")
    win.locator(".il-w").first.click()          # בְּרֵאשִׁית: «в» + «начало»
    assert win.locator(".wc-parts .chip").count() == 2
    assert win.locator(".wc-parts .chip.on").count() == 1 and "начал" in win.locator(".wc-parts .chip.on").inner_text()
    win.locator(".wc-parts .chip").first.click()
    assert unicodedata.normalize("NFC", win.locator(".wc-lemma").inner_text()) == unicodedata.normalize("NFC", "בְּ")
    assert "очень часто" in win.locator(".wc").inner_text()        # служебное слово — без списка мест
    assert not pg.errors, pg.errors
    ctx.close()


def test_verse_missing_in_original(browser, base_url):
    ctx, pg = open_orig(browser, base_url, "#t=ru&b=44&c=8&v=36-37")
    assert "В греческом тексте (Nestle 1904) нет стиха 8:37." in pg.locator(".win.side .cmp-warn").inner_text()
    assert pg.locator(".win.side .il").count() == 1
    ctx.close()


def test_main_translation_not_in_translations(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1&v=1", viewport=WIDE)
    pg.wait_for_selector(".vt .v")
    open_win(pg, "Переводы")
    pg.wait_for_selector(".win.side .cmp-row")
    assert order(pg) == ["nrt", "bti", "enk"]
    pg.locator(".plq-tr").click()
    pg.locator(".tr-row", has_text="Новый русский перевод").first.click()
    pg.wait_for_function("BV.t === 'nrt'")
    pg.wait_for_selector(".win.side .cmp-row[data-t='ru']")
    assert order(pg) == ["ru", "bti", "enk"]                       # Синодальный вернулся на своё место
    assert pg.evaluate("SIDE.cmp") == ["ru", "nrt", "bti", "enk"]
    pg.get_by_role("button", name="Глава", exact=True).click()
    assert pg.locator(".wh-ctr .wh-tr-full").inner_text() != "Новый русский перевод (НРП)"
    pg.locator(".wh-ctr").click()
    assert pg.locator(".pop-ctr .tr-row", has_text="Новый русский перевод").count() == 0
    assert not pg.errors, pg.errors
    ctx.close()


def test_phone_menu_opens_original(browser, base_url):
    if ENGINE == "firefox":
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1", **PHONE)
    pg.wait_for_selector(".vt .v")
    long_press(pg, ".vt .v[data-v='1']")
    pg.locator(".vbar").get_by_role("button", name="Анализ").tap()
    pg.wait_for_selector(".vpage .il-w")
    assert pg.locator(".vpage .vp-tabs .seg-b.on").inner_text() == "Язык оригинала"
    pg.locator(".vpage .il-w", has_text="λόγος").first.tap()
    pg.wait_for_selector(".vpage .wc")
    assert pg.evaluate("document.querySelector('.vpage').scrollWidth <= window.innerWidth")
    pg.locator(".vpage .vp-tabs .seg-b", has_text="Переводы").tap()
    pg.wait_for_selector(".vpage .cmp-row")
    assert not pg.errors, pg.errors
    ctx.close()


def test_screen_does_not_jump(browser, base_url):
    """Деян 23:5, φημί: «отвечать» сужает список до одного места — строка остаётся на том же месте экрана;
    нажатие на место переводит основное окно, а разбор слова, фильтр и строка места остаются на месте (Виталий, 1 декабря)."""
    ctx, pg = open_orig(browser, base_url, "#t=ru&b=44&c=23&v=5")
    win = pg.locator(".win.side")
    win.locator(".il-w", has_text="ἔφη").click()
    pg.wait_for_selector(".win.side .pl-list .pl")
    loaded = "![...document.querySelectorAll('.win.side .pl-text')].some(p => p.textContent === 'Загружаю…')"
    pg.wait_for_function(loaded)
    chip = win.get_by_role("button", name="отвечать 1", exact=True)
    pg.evaluate("document.querySelector('.win.side .wb').scrollTop = 260")
    y0 = chip.bounding_box()["y"]
    chip.click()
    assert win.locator(".pl-list .pl").count() == 1
    pg.wait_for_function(loaded)
    y1 = pg.evaluate("[...document.querySelectorAll('.win.side .pr')].find(b => b.textContent.startsWith('отвечать')).getBoundingClientRect().top")
    assert abs(y1 - y0) < 2
    win.get_by_role("button", name="отвечать 1", exact=True).click()       # снова все места
    win.get_by_role("button", name="сказать 44", exact=True).click()
    row = win.locator(".pl-list .pl").nth(2)
    row.scroll_into_view_if_needed()
    ry = row.bounding_box()["y"]
    ref = row.locator(".pl-ref").inner_text()
    row.locator(".pl-go").click()
    pg.wait_for_function("BV.b !== 44 || BV.c !== 23")
    pg.wait_for_selector(".win.side .pl.on")
    pg.wait_for_timeout(300)
    assert win.locator(".wc-lemma").inner_text() == "φημί"                   # разбор слова остался
    assert win.get_by_role("button", name="сказать 44", exact=True).get_attribute("aria-pressed") == "true"
    on = win.locator(".pl.on")
    assert on.locator(".pl-ref").inner_text() == ref and abs(on.bounding_box()["y"] - ry) < 3
    assert win.locator(".il-w.on").count() == 1                              # то же слово в новом стихе выбрано
    assert not pg.errors, pg.errors
    ctx.close()
