"""Этап 20.7.7: «Анализ → Толкования» — данные Лопухина (tools/comm_data.py), разбор модуля BibleQuote в браузере,
показ по Синодальной нумерации, свои модули и «свои толкования» (IndexedDB), телефон."""
import json
import pathlib
import re
import sys
import zipfile

import pytest

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible_page, built  # noqa: F401
from test_bible_side import open_win

ROOT = pathlib.Path(__file__).resolve().parent.parent
COMM = ROOT / "data" / "comm"
sys.path.insert(0, str(ROOT / "tools"))
import comm_data  # noqa: E402

WIDE = {"width": 1500, "height": 950}


def load(b, src="lop"):
    return json.loads((COMM / src / f"b{b}.json").read_text(encoding="utf-8"))


# ----- данные -----

def test_index_and_every_book():
    idx = json.loads((COMM / "index.json").read_text(encoding="utf-8"))["sources"]
    assert [s["id"] for s in idx] == ["lop"] and idx[0]["books"] == list(range(1, 67))
    assert "общественное достояние" in idx[0]["license"]
    for b in range(1, 67):
        assert load(b), b


def test_john_verses_and_intro():
    d = load(43)
    assert d["0"][0][0] == 0 and "Евангелие" in "".join(d["0"][0][2])      # введение в книгу
    e = next(x for x in d["1"] if x[0] == 1)
    assert e[1] == 1 and e[2][0].startswith("<i>В начале было Слово</i>")
    assert any(x[0] == 14 for x in d["1"])
    assert "13" in d and any(x[0] == 1 for x in d["13"])                    # в модуле у 13-й главы заголовок «12» — порядок верный


def test_ranges_titles_and_greek():
    gen = load(1)
    assert gen["1"][0][0] == 0 and "Первый день творения" in gen["1"][0][2][0]   # заголовок до 1-го стиха — «к главе»
    assert "βιβλος" in "".join(gen["0"][0][2])                                   # шрифт Symbol → греческий
    rng = [x for c in load(46).values() for x in c if x[1] > x[0]]
    assert rng and all(x[1] >= x[0] > 0 for x in rng)
    titled = [x for c in load(46).values() for x in c if len(x) > 3]
    assert all(isinstance(x[3], str) and x[3] for x in titled)


def test_only_safe_tags_and_no_nbsp():
    for b in (1, 19, 40, 43, 45, 66):
        for ch in load(b).values():
            for e in ch:
                for p in e[2]:
                    assert not re.search(r"<(?!/?(?:i|b|u)>|br>)", p), p[:80]
                    assert "\xa0" not in p and not p.startswith(" ")


def test_song_of_songs_file_alias():
    assert 22 in json.loads((COMM / "index.json").read_text(encoding="utf-8"))["sources"][0]["books"]
    ch = load(22)["1"]      # у Лопухина «Песнь песней» — разделами, без номеров стихов: всё это текст «к главе»
    assert ch[0][0] == 0 and sum(len(x[2]) for x in ch) > 3


def test_monotonic_verses_in_every_chapter():
    for b in range(1, 67):
        for c, ch in load(b).items():
            nums = [x[0] for x in ch if x[0] > 0]
            assert nums == sorted(nums), (b, c)


# ----- один разбор на Python и в браузере -----

def test_browser_parser_matches_python(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1")
    pg.wait_for_selector(".vt .v")
    zf = zipfile.ZipFile(ROOT / "data" / "comm-src" / "lopuhin.zip")
    names = {n.lower(): n for n in zf.namelist()}
    for f in ("Gen.htm", "Jn.htm", "Ps.htm", "Tit.htm", "1Co.htm", "Est.htm", "Neh.htm"):
        text = zf.read(names[f.lower()]).decode("cp1251", "replace")
        mine = pg.evaluate("t => JSON.parse(JSON.stringify(parseBQBook(t)))", text)
        want = json.loads(json.dumps(comm_data.parse_book(text)))
        assert mine == want, f
    assert not pg.errors, pg.errors
    ctx.close()


# ----- окно -----

def open_comm(browser, base_url, hash, **opts):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash=hash, viewport=WIDE, **opts)
    pg.wait_for_selector(".vt .v")
    open_win(pg, "Анализ")
    if "v=" in hash:
        pg.wait_for_selector(".il-w")
    pg.locator(".win.side .wh-modes .seg-b", has_text="Толкования").click()
    return ctx, pg


def test_commentary_for_selected_verse(browser, base_url):
    ctx, pg = open_comm(browser, base_url, "#t=ru&b=43&c=1&v=1")
    win = pg.locator(".win.side")
    win.locator(".cm-card").first.wait_for()
    assert win.locator(".wh-modes .seg-b.on").inner_text() == "Толкования"
    card = win.locator(".cm-card")
    assert card.count() == 1
    assert card.locator(".cm-ref").inner_text().lower().endswith("1:1") and card.locator(".cm-src").inner_text() == "Лопухин"
    assert "В начале было Слово" in card.inner_text()
    assert win.locator(".cm-chip.on").count() == 1
    win.locator(".cm-chip").click()                        # последний источник не выключить
    assert win.locator(".cm-chip.on").count() == 1
    pg.locator(".vt .v[data-v='2']").click()
    pg.wait_for_function("() => /1:2/.test(document.querySelector('.win.side .cm-ref').textContent)")
    assert not pg.errors, pg.errors
    ctx.close()


def test_long_text_is_cut_and_expands(browser, base_url):
    ctx, pg = open_comm(browser, base_url, "#t=ru&b=1&c=1&v=1")
    win = pg.locator(".win.side")
    win.locator(".cm-card").first.wait_for()
    more = win.locator(".cm-more")
    assert more.count() == 1
    before = win.locator(".cm-p").count()
    more.click()
    assert win.locator(".cm-more").count() == 0 and win.locator(".cm-p").count() > before
    assert "Показать полностью" not in win.inner_text()
    ctx.close()


def test_intro_and_chapter_text(browser, base_url):
    ctx, pg = open_comm(browser, base_url, "#t=ru&b=43&c=1&v=1")
    win = pg.locator(".win.side")
    win.locator(".cm-card").first.wait_for()
    intro = win.locator(".cm-xb", has_text="Введение к книге")
    chap = win.locator(".cm-xb", has_text="К главе 1")
    assert intro.count() == 1 and chap.count() == 1
    n = win.locator(".cm-card").count()
    intro.click()
    assert win.locator(".cm-card").count() == n + 1
    assert win.locator(".cm-xb.on").get_attribute("aria-expanded") == "true"
    assert win.locator(".cm-ref", has_text="Введение").count() == 1
    ctx.close()


def test_other_translation_uses_synodal_numbering(browser, base_url):
    """KJV Пс 51:3 — это Пс 50:5 Синодального: толкование ищется по Синодальному."""
    ctx, pg = open_comm(browser, base_url, "#t=en&b=19&c=51&v=3")
    win = pg.locator(".win.side")
    win.locator(".cm-card").first.wait_for()
    assert "50:" in win.locator(".cm-ref").first.inner_text()
    ctx.close()


def test_no_selection_message_and_empty_place(browser, base_url):
    ctx, pg = open_comm(browser, base_url, "#t=ru&b=43&c=1")
    win = pg.locator(".win.side")
    win.locator(".cm-chip").wait_for()
    assert "Нажмите на стих" in win.inner_text() and win.locator(".cm-chip").count() == 1
    ctx.close()


# ----- свои модули -----

def import_files(pg, button, paths):
    with pg.expect_file_chooser() as fc:
        pg.locator(".win.side .cm-btns .btn", has_text=button).click()
    fc.value.set_files(paths)


OWN = {"format": "crosspect-comm", "version": 1, "name": "Calvary Chapel — Иоанн", "short": "Calvary", "video": "https://www.youtube.com/watch?v=abc123",
       "items": [{"b": 43, "c": 1, "v": [1, 2], "title": "Слово", "text": "Слово — это Христос.\nОн был в начале.", "t": 754},
                 {"b": 43, "c": 3, "v": 16, "text": "Бог так возлюбил мир."}]}


def test_import_own_file_and_remove(browser, base_url, tmp_path):
    f = tmp_path / "own.json"
    f.write_text(json.dumps(OWN, ensure_ascii=False), encoding="utf-8")
    ctx, pg = open_comm(browser, base_url, "#t=ru&b=43&c=1&v=1")
    win = pg.locator(".win.side")
    win.locator(".cm-card").first.wait_for()
    win.locator(".cm-mine summary").click()
    import_files(pg, "Файл «своих толкований»", str(f))
    win.locator(".cm-chip.own").wait_for()
    assert win.locator(".cm-chip").count() == 2
    own = win.locator(".cm-card.own")
    own.first.wait_for()
    assert own.count() == 1 and "Слово — это Христос." in own.inner_text() and own.locator(".cm-title").inner_text() == "Слово"
    link = own.locator("a.cm-time")
    assert link.inner_text() == "▶ 12:34" and "t=754s" in link.get_attribute("href") and link.get_attribute("rel") == "noopener"
    assert own.locator(".cm-ref").inner_text().lower().endswith("1:1–2")
    # стих 16 из главы 3 — только у своих
    pg.goto(base_url + "/bible/#t=ru&b=43&c=3&v=16")
    pg.reload()
    pg.wait_for_selector(".vt .v")
    assert pg.locator(".win.side .cm-chip.own").count() == 1          # осталось после перезагрузки
    pg.locator(".win.side .cm-card.own").first.wait_for()
    # выключили «свои» — карточки пропали
    pg.locator(".win.side .cm-chip.own").click()
    assert pg.locator(".win.side .cm-card.own").count() == 0
    # убрать
    pg.locator(".win.side .cm-mine .link", has_text="Убрать").click()
    pg.wait_for_function("() => !document.querySelector('.win.side .cm-chip.own')")
    assert pg.locator(".win.side .cm-mine .cm-row").count() == 0
    assert not pg.errors, pg.errors
    ctx.close()


def test_own_file_errors(browser, base_url, tmp_path):
    bad = tmp_path / "bad.json"
    ctx, pg = open_comm(browser, base_url, "#t=ru&b=43&c=1&v=1")
    win = pg.locator(".win.side")
    win.locator(".cm-card").first.wait_for()
    win.locator(".cm-mine summary").click()
    for data, text in [("{не json", "не читается"), (json.dumps({"format": "x"}), "не файл «своих толкований»"),
                       (json.dumps(dict(OWN, items=[{"b": 99, "c": 1, "v": 1, "text": "x"}])), "книга b"),
                       (json.dumps(dict(OWN, video="http://x.pl")), "https://")]:
        bad.write_text(data, encoding="utf-8")
        import_files(pg, "Файл «своих толкований»", str(bad))
        pg.wait_for_selector(".toast:has-text('" + text + "')")
    assert win.locator(".cm-chip").count() == 1
    ctx.close()


def test_mybible_module_is_refused(browser, base_url, tmp_path):
    f = tmp_path / "RST.commentaries.SQLite3"
    f.write_bytes(b"SQLite format 3\x00")
    ctx, pg = open_comm(browser, base_url, "#t=ru&b=43&c=1&v=1")
    pg.locator(".win.side .cm-mine summary").click()
    import_files(pg, "Файл «своих толкований»", str(f))
    pg.wait_for_selector(".toast:has-text('MyBible')")
    assert pg.locator(".win.side .cm-chip").count() == 1
    ctx.close()


BQ_INI = """BibleName = Мой модуль
BibleShortName = МОЙ
ChapterZero = N
ChapterSign = <h2
VerseSign = <p

BookQty = 2

PathName = jn.htm
FullName = От Иоанна
ShortName = Ин. Ин Иоанна
ChapterQty = 1

PathName = Zzz.htm
FullName = Неведомая книга
ShortName = Нев
ChapterQty = 1
"""
BQ_JN = ("<h2>1</h2>\r\n<p><b>Пролог</b>\r\n<p>1 <i>Слово</i> — это <font face=\"Symbol\">logoV</font>.\r\n<p>Второй абзац &#133; к стиху.\r\n"
         "<p>2-3 Он был в начале.&nbsp;Всё чрез Него.\r\n")


def test_import_bq_folder_cp1251(browser, base_url, tmp_path):
    d = tmp_path / "mod"
    d.mkdir()
    (d / "bibleqt.ini").write_bytes(BQ_INI.encode("cp1251"))
    (d / "Jn.htm").write_bytes(BQ_JN.encode("cp1251"))
    (d / "Zzz.htm").write_bytes(BQ_JN.encode("cp1251"))
    ctx, pg = open_comm(browser, base_url, "#t=ru&b=43&c=1&v=1")
    win = pg.locator(".win.side")
    win.locator(".cm-card").first.wait_for()
    win.locator(".cm-mine summary").click()
    import_files(pg, "Папка модуля BibleQuote", str(d))
    win.locator(".cm-chip", has_text="МОЙ").wait_for()
    mine = win.locator(".cm-card[data-src^='u']")
    mine.first.wait_for()
    assert mine.count() == 1 and "Слово — это λογος." in mine.inner_text() and "Второй абзац … к стиху." in mine.inner_text()
    pg.locator(".vt .v[data-v='3']").click()
    pg.wait_for_function("() => /1:2–3/.test(document.querySelector('.win.side .cm-card[data-src^=u] .cm-ref').textContent)")
    assert "Всё чрез Него" in win.locator(".cm-card[data-src^='u']").inner_text()
    win.locator(".cm-xb", has_text="К главе 1 · МОЙ").click()      # заголовок «Пролог» до первого стиха — «к главе»
    assert "Пролог" in win.locator(".cm-card[data-src^='u']").nth(1).inner_text()
    assert not pg.errors, pg.errors
    ctx.close()


def test_copy_commentary(browser, base_url):
    ctx, pg = open_comm(browser, base_url, "#t=ru&b=43&c=1&v=1")
    ctx.grant_permissions(["clipboard-read", "clipboard-write"]) if ENGINE == "chromium" else None
    win = pg.locator(".win.side")
    win.locator(".cm-card").first.wait_for()
    pg.evaluate("() => { window.__copied = null; copyText = (t, l) => { window.__copied = t; }; }")
    win.locator(".wh-acts button, .wh button[aria-label^='Копировать']").first.click()
    got = pg.evaluate("() => window.__copied")
    assert got and "В начале было Слово" in got and "<i>" not in got and "Лопухин" in got
    ctx.close()


# ----- телефон -----

def test_phone_commentary_tab(browser, base_url):
    if ENGINE == "firefox":
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1", **PHONE)
    pg.wait_for_selector(".vt .v")
    pg.locator(".vt .v[data-v='1']").tap()
    btn = pg.locator(".vb-comm")
    assert btn.is_enabled()
    btn.tap()
    pg.locator(".vpage .cm-card").first.wait_for()
    assert pg.locator(".vpage .vp-tabs .seg-b.on").inner_text() == "Толкования"
    assert "В начале было Слово" in pg.locator(".vpage .cm-card").inner_text()
    pg.locator(".vpage .vp-tabs .seg-b", has_text="Язык оригинала").tap()
    pg.locator(".vpage .il-w").first.wait_for()
    assert not pg.errors, pg.errors
    ctx.close()
