"""Этап 20.7.10: «Синопсис» — данные (tools/syn_data.py → data/syn/syn.json: все стихи Евангелий в событиях, строки по смыслу),
окно на компьютере (оглавление по порядку и по темам, чтение колонками, полоса служения, «вы здесь», чтение подряд,
«≠ Различия», переход в текст, копирование, размер), страница на телефоне, «Источники»."""
import json
import pathlib
import re
import sys

import pytest

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible_page, built  # noqa: F401
from test_bible_side import open_win

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import syn_data  # noqa: E402

WIDE = {"width": 1600, "height": 950}


def load():
    return json.loads((ROOT / "data" / "syn" / "syn.json").read_text("utf-8"))


def ev(d, name):
    return next(e for e in d["events"] if e["n"] == name)


# ----- данные -----
def test_built_data_matches_source():
    """data/syn пересобран после правки источника или скрипта"""
    before = (ROOT / "data" / "syn" / "syn.json").read_text("utf-8")
    syn_data.main()
    assert (ROOT / "data" / "syn" / "syn.json").read_text("utf-8") == before, "пересоберите: python3 tools/syn_data.py"


def test_every_gospel_verse_once():
    d = load()
    idx = json.loads((ROOT / "data" / "bible" / "ru" / "index.json").read_text("utf-8"))["books"]
    for g, b in enumerate(syn_data.GOSPELS):
        seen = [code for e in d["events"] for row in e["rows"] for code in row[g]]
        want = [c * 1000 + v for c, n in idx[str(b)] for v in range(1, n + 1)]
        assert sorted(seen) == want, b                                     # каждый стих — ровно один раз
    assert len(d["periods"]) == 12 and d["periods"][0] == "Вступление" and d["periods"][-1] == "Воскресение и вознесение"
    assert len(d["events"]) > 200
    assert [e["p"] for e in d["events"]] == sorted(e["p"] for e in d["events"])


def test_rows_keep_gospel_order():
    """В колонке стихи идут в порядке источника; строки только ставят рядом сходное"""
    d = load()
    idx = json.loads((ROOT / "data" / "bible" / "ru" / "index.json").read_text("utf-8"))["books"]
    for e in d["events"]:
        for g, b in enumerate(syn_data.GOSPELS):
            counts = dict(idx[str(b)])
            want = []
            for c1, v1, c2, v2 in e["r"][g]:
                c, v = c1, v1
                while True:
                    want.append(c * 1000 + v)
                    if (c, v) == (c2, v2):
                        break
                    c, v = (c, v + 1) if v < counts[c] else (c + 1, 1)
            assert [code for row in e["rows"] for code in row[g]] == want, (e["n"], b)


def row_of(e, g, code):
    return next(row for row in e["rows"] if code in row[g])


def test_alignment_by_meaning():
    d = load()
    bap = ev(d, "Крещение Иисуса")
    assert 1011 in row_of(bap, 1, 1011)[1] and 3017 in row_of(bap, 1, 1011)[0] and 3022 in row_of(bap, 1, 1011)[2]   # глас с небес: Мф 3:17, Мк 1:11, Лк 3:22
    feed = ev(d, "Насыщение пяти тысяч")
    r = row_of(feed, 0, 14019)                                            # взял пять хлебов и две рыбы
    assert 6041 in r[1] and 9016 in r[2]
    sower = ev(d, "Притча о сеятеле")
    assert 4005 in row_of(sower, 0, 13005)[1]                              # на каменистом месте
    leper = ev(d, "Исцеление прокажённого")
    assert 8004 in row_of(leper, 1, 1044)[0] and 5014 in row_of(leper, 1, 1044)[2]
    # случайное общее слово не связывает строки (Мф 4:8 «гора» и Лк 4:13 «отошёл диавол»)
    tempt = ev(d, "Искушение в пустыне")
    assert 4013 not in row_of(tempt, 0, 4008)[2]


def test_only_and_themes():
    d = load()
    assert [t[0] for t in d["themes"]] == ["m", "p", "t", "d", "e"]
    assert "m" in ev(d, "Брак в Кане Галилейской")["g"] and "p" in ev(d, "Притча о блудном сыне")["g"]
    only = ev(d, "Притча о блудном сыне")
    assert [bool(x) for x in only["r"]] == [False, False, True, False]
    assert all(ev(d, "Насыщение пяти тысяч")["r"])


def test_source_errors_are_caught(tmp_path, monkeypatch):
    src = (ROOT / "data" / "syn-src" / "harmony.txt").read_text("utf-8")
    bad = tmp_path / "h.txt"
    bad.write_text(src.replace("Закхей | | | 19:1-10 | | e", "Закхей | | | 19:1-9 | | e"), "utf-8")
    monkeypatch.setattr(syn_data, "SRC", bad)
    monkeypatch.setattr(syn_data, "OUT", tmp_path)
    with pytest.raises(SystemExit) as e:
        syn_data.main()
    assert "без события" in str(e.value)


def test_rules_and_files():
    rules = (ROOT / "cloud" / "firestore.rules").read_text("utf-8")
    assert "['main', 'tr', 'comm', 'book', 'chron', 'syn']" in rules
    assert "kind: 'syn'" in (ROOT / "cloud" / "tests" / "rules.test.mjs").read_text("utf-8")
    html = (ROOT / "bible" / "index.html").read_text("utf-8")
    assert '<script src="bible-syn.js?v=__BUILD__"></script>' in html and html.index("bible-chron.js") < html.index("bible-syn.js")


# ----- компьютер -----
def open_syn(browser, base_url, hash="#t=ru&b=43&c=6&v=10", **opts):
    opts.setdefault("viewport", WIDE)
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash=hash, **opts)
    pg.wait_for_selector(".vt .v")
    open_win(pg, "Синопсис")
    pg.wait_for_selector(".win.side .sy-ev")
    return ctx, pg


def test_read_here_columns(browser, base_url):
    ctx, pg = open_syn(browser, base_url)
    win = pg.locator(".win.side")
    assert win.locator(".wh-modes .seg-b.on").inner_text() == "Чтение"
    here = win.locator(".sy-ev.here")
    assert here.count() == 1 and here.locator(".sy-t").inner_text() == "Насыщение пяти тысяч"
    assert here.locator(".sy-only").inner_text() == "у всех четырёх"
    assert here.locator(".sy-cr").all_inner_texts() == ["Мф 14:13–21", "Мк 6:30–44", "Лк 9:10–17", "Ин 6:1–14"]
    assert here.locator(".sy-v.on").count() == 1 and "Иисус сказал: велите им возлечь" in here.locator(".sy-v.on").inner_text()
    # «вы здесь» на экране, ниже полосы служения
    pg.wait_for_function("() => { const sc = document.querySelector('.syw .wb'), el = document.querySelector('.sy-ev.here');"
                         " const off = el.getBoundingClientRect().top - sc.getBoundingClientRect().top; return off >= synTop(sc) - 30 && off < sc.clientHeight; }")
    assert win.locator(".sy-tk.here").count() == 1 and win.locator(".sy-tk.cur").count() == 1
    assert win.locator(".sy-sp").inner_text().lower() == "обучение учеников"
    # одна строка — одна мысль: «взял пять хлебов» у трёх евангелистов рядом
    r = pg.evaluate("""() => { const v = Array.from(document.querySelectorAll('.sy-ev.here .sy-v')).find(x => x.title.startsWith('Мф 14:19'));
        return Array.from(v.closest('.sy-row').querySelectorAll('.sy-c'), c => (c.querySelector('.sy-v') || {}).title || ''); }""")
    assert [x.split(' —')[0] for x in r[:3]] == ["Мф 14:19", "Мк 6:41", "Лк 9:16"]
    # у кого события нет — узкая пустая колонка
    cana = pg.evaluate("""() => { synJump(synData().events.findIndex(e => e.n === 'Брак в Кане Галилейской')); }""")
    pg.wait_for_function("() => document.querySelector('.sy-ev[data-e] .sy-t') && Array.from(document.querySelectorAll('.sy-t')).some(t => t.textContent === 'Брак в Кане Галилейской')")
    cana = win.locator(".sy-ev", has=pg.locator(".sy-t", has_text="Брак в Кане Галилейской"))
    assert cana.locator(".sy-only").inner_text() == "только у Иоанна"
    assert cana.locator(".sy-ch .sy-no").count() == 3
    assert not pg.errors, pg.errors
    ctx.close()


def test_follows_main_and_click_goes_to_text(browser, base_url):
    ctx, pg = open_syn(browser, base_url, hash="#t=ru&b=40&c=3&v=16")
    win = pg.locator(".win.side")
    assert win.locator(".sy-ev.here .sy-t").inner_text() == "Крещение Иисуса"
    # основное окно — в другое место: окно показывает его событие
    pg.evaluate("go('ru', 41, 4, [39])")
    pg.wait_for_function("() => (document.querySelector('.sy-ev.here .sy-t') || {}).textContent === 'Укрощение бури'")
    pg.wait_for_function("() => { const sc = document.querySelector('.syw .wb'), el = document.querySelector('.sy-ev.here');"
                         " const off = el.getBoundingClientRect().top - sc.getBoundingClientRect().top; return off > -40 && off < sc.clientHeight; }")
    # нажали на стих Луки — основное окно переходит туда
    win.locator(".sy-ev.here .sy-v[title^='Лк 8:24']").click()
    pg.wait_for_function("() => BV.b === 42 && BV.c === 8 && BV.v.join() === '24'")
    assert not pg.errors, pg.errors
    ctx.close()


def test_strip_and_reading_on(browser, base_url):
    ctx, pg = open_syn(browser, base_url, hash="#t=ru&b=40&c=1")
    win = pg.locator(".win.side")
    assert win.locator(".sy-sp").inner_text().lower() == "вступление"
    first = pg.evaluate("SY.p1")
    # прокрутка до конца периода подгружает следующий
    for _ in range(12):
        pg.evaluate("document.querySelector('.syw .wb').scrollTop += 4000")
        pg.wait_for_timeout(120)
    assert pg.evaluate("SY.p1") > first
    assert win.locator(".sy-ph").count() >= 2
    # кнопки ‹ › и нажатие на полосу листают события
    cur = pg.evaluate("SY.cur")
    win.locator(".sy-step[aria-label='Следующее событие']").click()
    pg.wait_for_function(f"() => SY.cur === {cur + 1}")
    last = pg.evaluate("synData().events.length - 1")
    win.locator(f".sy-tk[data-e='{last}']").click()
    pg.wait_for_function(f"() => SY.cur === {last} && document.querySelector('.sy-tk.cur').dataset.e === '{last}'")
    assert win.locator(".sy-sp").inner_text().lower() == "воскресение и вознесение"
    assert "Робертсона" in win.locator(".sy-note").inner_text()
    assert not pg.errors, pg.errors
    ctx.close()


def test_toc_order_themes_open(browser, base_url):
    ctx, pg = open_syn(browser, base_url)
    win = pg.locator(".win.side")
    win.locator(".wh-modes .seg-b", has_text="Оглавление").click()
    pg.wait_for_selector(".sy-toc")
    assert win.locator(".sy-pt").count() == 12
    assert win.locator(".sy-tr.here .sy-tn").inner_text() == "Насыщение пяти тысяч"
    assert win.locator(".sy-tr.here .sy-tg i.on").count() == 4
    win.locator(".sy-how .seg-b", has_text="По темам").click()
    assert win.locator(".sy-chip.on").inner_text().startswith("Чудеса")
    win.locator(".sy-chip", has_text="Только у Марка").click()
    names = win.locator(".sy-tr .sy-tn").all_inner_texts()
    assert any("Семени, которое растёт само".lower() in n.lower() for n in names)
    win.locator(".sy-chip", has_text="Притчи").click()
    win.locator(".sy-tr", has_text="Притча о блудном сыне").click()
    pg.wait_for_function("() => SY.cur >= 0 && synData().events[SY.cur].n === 'Притча о блудном сыне'")
    assert win.locator(".wh-modes .seg-b.on").inner_text() == "Чтение"
    pg.wait_for_function("() => { const sc = document.querySelector('.syw .wb'), el = Array.from(document.querySelectorAll('.sy-ev'))"
                         ".find(a => a.querySelector('.sy-t').textContent === 'Притча о блудном сыне');"
                         " const off = el.getBoundingClientRect().top - sc.getBoundingClientRect().top; return Math.abs(off - synTop(sc)) < 12; }")
    assert not pg.errors, pg.errors
    ctx.close()


def test_diff_copy_and_saved(browser, base_url):
    ctx, pg = open_syn(browser, base_url, hash="#t=ru&b=40&c=3&v=17")
    win = pg.locator(".win.side")
    assert win.locator("mark.df").count() == 0
    win.locator(".cmp-diff").click()
    pg.wait_for_selector(".sy-ev.here mark.df")
    marks = pg.evaluate("""() => { const v = document.querySelector('.sy-ev.here .sy-v.on'); return Array.from(v.closest('.sy-row').querySelectorAll('.sy-c[data-g="0"] mark'), m => m.textContent); }""")
    assert "есть" in marks and "возлюбленный" not in marks                 # Мф: «Сей есть Сын Мой возлюбленный», у Мк и Лк — «Ты Сын Мой возлюбленный»
    pg.evaluate("navigator.clipboard.writeText = t => { window.copied = t; return Promise.resolve(); }")
    win.locator(".act.a-copy").click()
    text = pg.evaluate("window.copied")
    assert text.startswith("Крещение Иисуса\n") and "Мф 3:13–17 (СП)" in text and "\n17 И се, глас с небес" in text and "Лк 3:21–22 (СП)" in text
    win.locator(".act.a-size").click()
    win.locator(".szc-pm[aria-label='Крупнее']").click()
    side = json.loads(pg.evaluate("localStorage.getItem('swp-bible-side')"))
    assert side["wins"] == [{"kind": "syn", "pin": None, "mode": "read", "diff": True}]
    assert side["size"]["syn"] == 3
    got = pg.evaluate("normSide({ wins:[{ kind:'syn', mode:'xxx', diff:'да' }], size:{ syn:9 } })")
    assert got["wins"] == [{"kind": "syn", "pin": None, "mode": "read", "diff": False}] and got["size"] == {}
    assert not pg.errors, pg.errors
    ctx.close()


def test_other_translation_text(browser, base_url):
    ctx, pg = open_syn(browser, base_url, hash="#t=enk&b=41&c=1&v=11")
    here = pg.locator(".sy-ev.here")
    assert here.locator(".sy-t").inner_text() == "Крещение Иисуса"
    assert "beloved Son" in here.locator(".sy-v.on").inner_text()
    assert not pg.errors, pg.errors
    ctx.close()


def test_narrow_window_stacks(browser, base_url):
    ctx, pg = open_syn(browser, base_url, viewport={"width": 1100, "height": 900})
    pg.evaluate("SIDE.w = [3, 1]; render()")
    pg.wait_for_selector(".sy-ev.here")
    disp = pg.evaluate("getComputedStyle(document.querySelector('.sy-ev.here .sy-row.r')).display")
    assert disp == "block"
    label = pg.evaluate("getComputedStyle(document.querySelector('.sy-ev.here .sy-c[data-l]'), '::before').content")
    assert re.fullmatch(r'"(Мф|Мк|Лк|Ин)"', label), label
    assert not pg.errors, pg.errors
    ctx.close()


# ----- телефон -----
def test_phone_syn_page(browser, base_url):
    if ENGINE == "firefox":
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=6&v=10", **PHONE)
    pg.wait_for_selector(".vt .v")
    pg.locator(".bs-syn").tap()
    pg.wait_for_selector(".spage .sy-ev.here")
    assert "k=3" in pg.url
    assert pg.locator(".spage .vp-tabs .seg-b.on").inner_text() == "Чтение"
    assert pg.locator(".spage .sy-ev.here .sy-t").inner_text() == "Насыщение пяти тысяч"
    assert pg.evaluate("getComputedStyle(document.querySelector('.spage .sy-row.r')).display") == "block"
    pg.locator(".spage .vp-tabs .seg-b", has_text="Оглавление").tap()
    pg.locator(".spage .sy-tr", has_text="Хождение по водам").tap()
    pg.wait_for_function("() => SY.mode === 'read' && synData().events[SY.cur].n === 'Хождение по водам'")
    pg.locator(".spage .sy-ev", has=pg.locator(".sy-t", has_text="Хождение по водам")).locator(".sy-v[title^='Мф 14:25']").tap()
    pg.wait_for_function("() => BV.b === 40 && BV.c === 14 && !document.querySelector('.kpage')")
    # в книгах не из Евангелий кнопки нет
    pg.evaluate("go('ru', 44, 1, [])")
    pg.wait_for_function("() => BV.b === 44")
    assert pg.locator(".bs-syn").count() == 0
    assert not pg.errors, pg.errors
    ctx.close()


def test_sources_dialog_syn(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1")
    pg.wait_for_selector(".vt .v")
    pg.locator(".bt-user").click()
    pg.locator(".umenu-item", has_text="Источники").click()
    text = pg.get_by_role("dialog", name="Источники").text_content()
    assert "Робертсона" in text and "Синопсис" in text
    ctx.close()
