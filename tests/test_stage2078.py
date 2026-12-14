"""Этап 20.7.8: «О книге» — данные (tools/book_data.py), окно на компьютере (структура, масштаб, «вы здесь», введение,
заметки, свои темы), страница на телефоне, хранение заметок в аккаунте."""
import json
import pathlib
import sys

import pytest

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible_page, built  # noqa: F401
from test_bible_side import open_win

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import book_data  # noqa: E402

WIDE = {"width": 1500, "height": 950}


# ----- данные -----
def test_built_data_matches_source():
    for src in sorted((ROOT / "data" / "book-src").glob("*.json")):
        b, out = book_data.build(src)
        saved = json.loads((ROOT / "data" / "book" / f"b{b}.json").read_text("utf-8"))
        assert saved == json.loads(json.dumps(out)), f"{src.name}: пересоберите python3 tools/book_data.py"
    idx = json.loads((ROOT / "data" / "book" / "index.json").read_text("utf-8"))
    assert 43 in idx["books"]


def test_john_structure():
    d = json.loads((ROOT / "data" / "book" / "b43.json").read_text("utf-8"))
    lanes = {l["id"]: l for l in d["lanes"]}
    assert [i[4] for i in lanes["parts"]["items"]] == ["Пролог", "Книга знамений", "Книга славы", "Эпилог"]
    assert lanes["parts"]["cover"] and lanes["sections"]["cover"] and lanes["stories"]["cover"]
    signs = [i for i in lanes["signs"]["items"] if len(i) < 7]
    assert len(signs) == 7                                   # семь знамений; улов рыбы — бледным
    iam = [i for i in lanes["iam"]["items"] if len(i) < 7]
    assert len(iam) == 7 and iam[0][:2] == [6, 35]
    words = {w["w"]: w["n"] for w in d["words"]}
    assert words["верить"] == 98 and words["мир"] == 78 and words["пребывать"] == 40
    assert {f[0] for f in d["facts"]} >= {"Автор", "Когда", "Где", "Зачем"}


def test_mark_structure():
    d = json.loads((ROOT / "data" / "book" / "b41.json").read_text("utf-8"))
    lanes = {l["id"]: l for l in d["lanes"]}
    assert [i[:4] for i in lanes["parts"]["items"]][1:3] == [[1, 14, 8, 26], [8, 27, 10, 52]]
    assert lanes["parts"]["cover"] and lanes["sections"]["cover"] and lanes["stories"]["cover"]
    assert [i[4] for i in lanes["cross"]["items"] if len(i) < 7] == [
        "Первое предсказание", "Второе предсказание", "Третье предсказание"]
    assert {w["w"]: w["n"] for w in d["words"]}["тотчас"] == 43
    assert {f[0] for f in d["facts"]} >= {"Автор", "Когда", "Где", "Зачем", "Окончание"}


def test_cover_lanes_are_checked(tmp_path, monkeypatch):
    src = json.loads((ROOT / "data" / "book-src" / "43.json").read_text("utf-8"))
    src["lanes"][0]["items"][1]["f"] = "1:20"                # дыра между частями
    p = tmp_path / "43.json"
    p.write_text(json.dumps(src, ensure_ascii=False), "utf-8")
    with pytest.raises(SystemExit, match="ожидалось начало 1:19"):
        book_data.build(p)
    src["lanes"][0]["items"][1]["f"] = "1:19"
    src["lanes"][3]["items"][0]["to"] = "2:30"               # такого стиха нет
    p.write_text(json.dumps(src, ensure_ascii=False), "utf-8")
    with pytest.raises(SystemExit, match="2:30"):
        book_data.build(p)


def test_rules_and_api_shape():
    api = (ROOT / "js" / "cloud-api.mjs").read_text("utf-8")
    assert "'books', String(b)" in api and "getBookNote" in api and "setBookNote" in api
    rules = (ROOT / "cloud" / "firestore.rules").read_text("utf-8")
    assert "match /people/{email}/books/{book}" in rules and "validBookNote" in rules
    assert "'main', 'tr', 'comm', 'book'" in rules


# ----- компьютер -----
def open_book(browser, base_url, hash="#t=ru&b=43&c=6&v=35", **opts):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash=hash, viewport=WIDE, **opts)
    pg.wait_for_selector(".vt .v")
    open_win(pg, "О книге")
    pg.wait_for_selector(".win.side .tl-it")
    return ctx, pg


def test_structure_and_here(browser, base_url):
    ctx, pg = open_book(browser, base_url)
    win = pg.locator(".win.side")
    assert win.locator(".wh-modes .seg-b.on").inner_text() == "Структура"
    names = win.locator(".tl-n").all_inner_texts()
    for n in ["Главы", "Части", "Разделы", "Истории", "Знамения", "«Я есмь»", "Праздники", "Места", "Герои"]:
        assert n in names
    assert win.locator(".tl-lane.stories .tl-it.here").text_content() == "Хлеб жизни"
    assert win.locator(".tl-lane.ch .tl-it.here").text_content() == "6"
    assert win.locator(".tl-here .tl-flag").inner_text().lower() == "вы здесь"
    here = win.locator(".bk-here").text_content()
    assert "Ин 6:35" in here and "Я есмь хлеб жизни" in here and "Капернаум" in here and "Пасха близко" in here
    # другое место — «вы здесь» переезжает
    pg.locator(".vt .v[data-v='1']").click()
    pg.wait_for_function("() => document.querySelector('.win.side .tl-lane.stories .tl-it.here').textContent === 'Насыщение пяти тысяч'")
    # нажали на историю — основное окно переходит туда и выделяет её стихи
    win.locator(".tl-lane.stories .tl-it", has_text="Слепорождённый").click()
    pg.wait_for_function("() => BV.c === 9 && BV.v.length === 41")
    assert "c=9" in pg.url
    assert not pg.errors, pg.errors
    ctx.close()


def test_zoom_levels_and_buttons(browser, base_url):
    ctx, pg = open_book(browser, base_url)
    win = pg.locator(".win.side")
    width = lambda: pg.evaluate("document.querySelector('.tl-in').getBoundingClientRect().width")
    view = pg.evaluate("document.querySelector('.tl-sc').clientWidth")
    assert abs(width() - view) < 2 and win.locator(".tl-minus").is_disabled()
    win.locator(".tl-lb", has_text="История").click()
    assert width() > view * 10                                # «Хлеб жизни» (38 стихов) на всю ширину
    pg.wait_for_timeout(50)
    left = pg.evaluate("document.querySelector('.tl-sc').scrollLeft")
    assert left > 0
    win.locator(".tl-lb", has_text="Книга").click()
    assert abs(width() - view) < 2
    win.locator(".tl-plus").click()
    assert width() > view * 1.5 and win.locator(".tl-minus").is_enabled()
    # масштаб сохраняется при перерисовке окна
    w1 = width()
    pg.locator(".vt .v[data-v='3']").click()
    pg.wait_for_function("() => BV.v[0] === 3")
    assert abs(width() - w1) < 2
    assert not pg.errors, pg.errors
    ctx.close()


def test_keyword_lane(browser, base_url):
    ctx, pg = open_book(browser, base_url)
    win = pg.locator(".win.side")
    assert win.locator(".tl-n.word").inner_text().startswith("верить")
    assert win.locator(".tl-tick").count() == 85              # 98 раз в 85 стихах
    win.locator(".bk-words .cm-chip", has_text="знамение").click()
    pg.wait_for_function("() => document.querySelectorAll('.tl-tick').length === 17")
    assert win.locator(".tl-n.word").inner_text().startswith("знамение")
    ctx.close()


def test_book_without_structure(browser, base_url):
    ctx, pg = open_book(browser, base_url, hash="#t=ru&b=8&c=2")
    win = pg.locator(".win.side")
    assert "только главы" in win.inner_text()
    assert win.locator(".tl-lane.ch .tl-it").count() == 4     # Руфь: 4 главы
    assert win.locator(".tl-here.band").count() == 1          # без выделения — вся глава
    win.locator(".wh-modes .seg-b", has_text="Введение").click()
    win.locator(".bk-name").wait_for()
    assert "Сведений об этой книге пока нет" in win.inner_text()
    assert "4 главы, 85 стихов" in win.locator(".bk-count").inner_text()
    ctx.close()


def test_intro_facts_and_commentary(browser, base_url):
    ctx, pg = open_book(browser, base_url)
    win = pg.locator(".win.side")
    win.locator(".wh-modes .seg-b", has_text="Введение").click()
    win.locator(".bk-intros .cm-card").wait_for()
    assert win.locator(".bk-name").inner_text() == "Евангелие от Иоанна"
    assert "21 глава, 879 стихов" in win.locator(".bk-count").inner_text()
    assert win.locator(".bk-facts dt").all_text_contents()[:4] == ["Автор", "Когда", "Где", "Зачем"]
    assert "20:31" in win.locator(".bk-facts").inner_text()
    card = win.locator(".bk-intros .cm-card")
    assert card.locator(".cm-src").inner_text() == "Лопухин" and card.locator(".cm-more").count() == 1
    # режим запоминается в окне
    pg.reload()
    pg.wait_for_selector(".win.side .bk-facts")
    assert pg.locator(".win.side .wh-modes .seg-b.on").inner_text() == "Введение"
    assert not pg.errors, pg.errors
    ctx.close()


def stored_note(pg, b=43):
    return pg.evaluate("((JSON.parse(localStorage.getItem('fake-cloud')).bookNotes || {})['a@x.pl'] || {})[%d] || null" % b)


def test_notes_saved_to_account(browser, base_url):
    ctx, pg = open_book(browser, base_url)
    win = pg.locator(".win.side")
    win.locator(".wh-modes .seg-b", has_text="Заметки").click()
    ta = win.locator(".bk-note")
    ta.fill("Семь знамений — семь дверей к вере.")
    pg.wait_for_function("() => document.querySelector('.bk-saved').textContent === 'Сохранено'", timeout=5000)
    assert stored_note(pg)["note"] == "Семь знамений — семь дверей к вере."
    # перерисовка боковых окон (выделение, догрузка данных) не мешает печатать: окно с курсором не трогаем
    ta.focus()
    pg.evaluate("repaintSides()")
    assert pg.evaluate("document.activeElement.classList.contains('bk-note')")
    # в другом браузере (без копии) — из аккаунта
    pg.evaluate("localStorage.removeItem('swp-bible-note-43')")
    pg.reload()
    pg.locator(".win.side .bk-note").wait_for()
    pg.wait_for_function("() => document.querySelector('.bk-note').value.startsWith('Семь знамений')")
    assert not pg.errors, pg.errors
    ctx.close()


def test_own_theme_lane(browser, base_url):
    ctx, pg = open_book(browser, base_url)
    win = pg.locator(".win.side")
    win.locator(".bk-add").click()
    form = win.locator(".bk-form")
    form.locator(".bk-in").first.fill("Вера")
    form.locator(".bk-in").nth(1).fill("3:16; 6:29, 35; 25:1")
    form.get_by_role("button", name="Сохранить").click()
    assert "Нет такого места: 25:1" in win.locator(".bk-err").inner_text()
    form.locator(".bk-in").nth(1).fill("3:16; 6:29, 35; 20:30–31")
    form.get_by_role("button", name="Сохранить").click()
    win.locator(".bk-th").wait_for()
    assert win.locator(".tl-n.own").inner_text() == "Вера"
    assert win.locator(".tl-lane.own .tl-it").count() == 4
    assert win.locator(".tl-lane.own .tl-it.here").count() == 1           # 6:35
    assert "Вера" in win.locator(".bk-here").text_content()
    pg.wait_for_function("() => document.querySelector('.bk-saved') === null || true")
    pg.wait_for_timeout(1300)
    assert stored_note(pg)["themes"] == [{"n": "Вера", "p": "3:16; 6:29, 35; 20:30–31"}]
    win.get_by_role("button", name="Удалить тему «Вера»").click()
    assert win.locator(".tl-n.own").count() == 0
    assert not pg.errors, pg.errors
    ctx.close()


def test_parse_theme_places(browser, base_url):
    ctx, pg = open_book(browser, base_url)
    got = pg.evaluate("""() => { const A = bookAxis(43); return [
      parseThemePlaces('3:16; 5:24–29, 31; 6', A), parseThemePlaces('1:1–2:3', A), parseThemePlaces('3:40; x; 22', A)]; }""")
    assert got[0]["items"] == [[3, 16, 3, 16], [5, 24, 5, 29], [5, 31, 5, 31], [6, 1, 6, 999]] and not got[0]["bad"]
    assert got[1]["items"] == [[1, 1, 2, 3]]
    assert got[2]["bad"] == ["3:40", "x", "22"]
    ctx.close()


def test_copy_outline(browser, base_url):
    ctx, pg = open_book(browser, base_url)
    pg.evaluate("window.copied = ''; copyText = (t, label) => { window.copied = t; }")
    pg.locator(".win.side .act.a-copy").click()
    text = pg.evaluate("window.copied")
    assert text.startswith("Евангелие от Иоанна\n\nПролог (1:1–18)\n  Слово стало плотью (1:1–18)")
    assert "    Хлеб жизни (6:22–59)" in text
    ctx.close()


# ----- телефон -----
def test_phone_book_page(browser, base_url):
    if ENGINE == "firefox":
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=6", **PHONE)
    pg.wait_for_selector(".vt .v")
    pg.locator(".bs-about:not(.bs-time):not(.bs-syn)").tap()
    pg.wait_for_selector(".kpage .kc-row")
    assert "k=1" in pg.url
    assert pg.locator(".kpage .vp-tabs .seg-b.on").inner_text() == "Структура"
    assert pg.locator(".kc-row.here").count() == 4                       # вся 6-я глава: четыре истории
    assert pg.locator(".kc-b.here").count() == 2                         # часть и раздел
    assert pg.locator(".kpage .kc-here").count() == 1
    pg.locator(".kc-row", has_text="Слепорождённый").tap()
    pg.wait_for_function("() => BV.c === 9 && !document.querySelector('.kpage')")
    assert "k=1" not in pg.url
    pg.go_back()                                                          # «Назад» — снова «О книге»
    pg.wait_for_selector(".kpage")
    pg.locator(".kpage .vp-tabs .seg-b", has_text="Введение").tap()
    pg.locator(".kpage .bk-facts").wait_for()
    pg.locator(".kpage .vp-back").tap()
    pg.wait_for_function("() => !document.querySelector('.kpage')")
    assert not pg.errors, pg.errors
    ctx.close()


def test_sources_dialog(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1")
    pg.wait_for_selector(".vt .v")
    pg.locator(".bt-user").click()
    pg.locator(".umenu-item", has_text="Источники").click()
    dlg = pg.get_by_role("dialog", name="Источники")
    text = dlg.text_content()
    assert "MACULA" in text and "Clear Bible" in text and "STEPBible" in text and "Лопухина" in text
    assert dlg.locator("a", has_text="CC BY 4.0").count() == 3          # MACULA, TBES, TIPNR (20.7.9)
    dlg.get_by_role("button", name="Закрыть").click()
    assert pg.get_by_role("dialog", name="Источники").count() == 0
    assert not pg.errors, pg.errors
    ctx.close()
