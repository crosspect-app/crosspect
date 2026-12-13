"""Этап 20.7.9: «Хронология» — данные (tools/chron_data.py → data/chron/), окно на компьютере (шкала времени, масштаб,
«вы здесь», люди, карточка, поиск), страница на телефоне, размер окна в аккаунте, «Источники»."""
import collections
import json
import pathlib
import re
import sys

import pytest

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible_page, built  # noqa: F401
from test_bible_side import open_win

ROOT = pathlib.Path(__file__).resolve().parent.parent
CHRON = ROOT / "data" / "chron"
sys.path.insert(0, str(ROOT / "tools"))
import chron_data  # noqa: E402

WIDE = {"width": 1500, "height": 950}


def load(name):
    return json.loads((CHRON / name).read_text("utf-8"))


# ----- данные -----
def test_files_and_shape():
    t = load("time.json")
    assert [l["id"] for l in t["lanes"]] == ["era", "ev", "life", "ju", "ki", "kj", "emp", "rome", "hp", "pr", "book"]
    assert "Джонса" in t["note"]
    for l in t["lanes"]:
        for it in l["items"]:
            e = t["events"][it["e"]] if "e" in it else it
            assert e["f"] <= e["t"] and -4004 <= e["f"] and e["t"] <= 101, (l["id"], e)
            assert not re.search(r"\d\.\d", e["d"]), e["d"]                     # годы для показа — без дробей
    eras = [it["l"] for it in t["lanes"][0]["items"]]
    assert eras[0] == "До потопа" and eras[-1] == "Апостольская церковь"
    people = load("people.json")
    assert len(people) > 2500
    assert all(len(r) in (4, 5) and r[2][0] in "mf" for r in people)
    assert len(list(CHRON.glob("h*.json"))) == 66 and len(list(CHRON.glob("pv*.json"))) == 66
    assert len(list(CHRON.glob("pd*.json"))) == chron_data.SHARDS


def person(name, who=""):
    people = load("people.json")
    n = next(i for i, r in enumerate(people) if r[0] == name and who in r[1])
    return n, people[n], load(f"pd{n % chron_data.SHARDS}.json")[str(n)]


def test_person_card_data():
    n, row, d = person("Аарон")
    assert row[1].startswith("Брат Моисея") and row[3] == len(d["at"])   # «мест в Библии» — без повторов
    rel = d["rel"]
    names = lambda ids: {load("people.json")[i][0] for i in ids}
    assert names(rel["s"]) >= {"Моисей", "Мариам"} and names(rel["c"]) >= {"Надав", "Авиуд", "Елеазар", "Ифамар"}
    assert [2, 4, 14] in d["at"]


def test_people_are_persons_not_peoples():
    """«Иудеи» (Ин 6:41) — не Иуда, сын Иакова: строки TIPNR про народ и другое значение не считаются"""
    pv = load("pv43.json")
    people = load("people.json")
    in6 = {people[i][0] for v, ids in pv["6"] for i in ids}
    assert "Иуда" not in in6 and {"Иисус Христос", "Филипп", "Андрей", "Петр", "Иуда Искариот"} <= in6
    assert chron_data.not_person(["– Group", "Jews|Judah@Gen.29.35-Rev"])
    assert chron_data.not_person(["– (same form with alt. meaning)", "God|Israel@Gen.25.26-Rev"])
    assert not chron_data.not_person(["– Named", "Jacob|Israel@Gen.25.26-Rev"])
    assert not chron_data.not_person(["– Named", "Christ|Jesus@Isa.7.14-Rev"])


def test_name_choice_does_not_depend_on_order():
    a = chron_data.nominative(collections.Counter({"Махаф": 1, "Ахимоф": 1}), "Mahath")
    b = chron_data.nominative(collections.Counter({"Ахимоф": 1, "Махаф": 1}), "Mahath")
    assert a == b


def test_here_runs_cover_books():
    h43 = load("h43.json")
    bread = next(r for r in h43 if r[0] <= 6 <= r[2] and (r[0], r[1]) <= (6, 35) <= (r[2], r[3]))
    ev = load("time.json")["events"][bread[6]]
    assert ev["l"] == "Беседа о хлебе жизни"
    for b in range(1, 67):
        for c1, v1, c2, v2, f, t, i in load(f"h{b}.json"):
            assert (c1, v1) <= (c2, v2) and f <= t and i >= -2 - 60


def test_rules_and_side_shape():
    rules = (ROOT / "cloud" / "firestore.rules").read_text("utf-8")
    assert "'main', 'tr', 'comm', 'book', 'chron'" in rules
    assert "kind: 'chron'" in (ROOT / "cloud" / "tests" / "rules.test.mjs").read_text("utf-8")
    html = (ROOT / "bible" / "index.html").read_text("utf-8")
    assert '<script src="bible-chron.js?v=__BUILD__"></script>' in html and html.index("bible-book.js") < html.index("bible-chron.js")


# ----- компьютер -----
def open_chron(browser, base_url, hash="#t=ru&b=43&c=6&v=35", **opts):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash=hash, viewport=WIDE, **opts)
    pg.wait_for_selector(".vt .v")
    open_win(pg, "Хронология")
    pg.wait_for_selector(".win.side .ch-it")
    pg.wait_for_function("() => CH.zoom > 1")                              # первый раз — эпоха, где «вы здесь»
    return ctx, pg


def inner_width(pg):
    return pg.evaluate("document.querySelector('.ch-sc .tl-in').getBoundingClientRect().width")


def test_time_here_and_levels(browser, base_url):
    ctx, pg = open_chron(browser, base_url)
    win = pg.locator(".win.side")
    assert win.locator(".wh-modes .seg-b.on").inner_text() == "Время"
    assert win.locator(".ch-lane.era .ch-it.here").text_content() == "Земная жизнь Иисуса"
    assert win.locator(".ch-here .tl-flag").inner_text().lower() == "вы здесь"
    hb = win.locator(".ch-hb").text_content()
    assert "Ин 6:35" in hb and "Беседа о хлебе жизни" in hb and "29 г." in hb
    assert "Тиверий" in hb and "Каиафа" in hb and "Понтий Пилат" in hb        # «В это время»
    assert "Джонса" in win.locator(".ch-note").first.text_content()
    view = pg.evaluate("document.querySelector('.ch-sc').clientWidth")
    win.locator(".tl-lb", has_text="Вся Библия").click()
    assert abs(inner_width(pg) - view) < 2 and win.locator(".tl-minus").is_disabled()
    win.locator(".tl-lb", has_text="Годы").click()
    pg.wait_for_function("() => document.querySelector('.ch-lane.ev .ch-it.here .ch-pl')")
    assert inner_width(pg) > view * 100
    assert win.locator(".ch-lane.ev .ch-it.here").text_content() == "Беседа о хлебе жизни"
    ticks = win.locator(".ch-tk:not(.ad)").all_inner_texts()
    assert "29 г." in ticks or "30 г." in ticks
    # подписи в ряду не налезают друг на друга
    overlaps = pg.evaluate("""() => {
      const bad = [];
      document.querySelectorAll('.ch-lane').forEach(lane => {
        const boxes = Array.from(lane.querySelectorAll('.ch-it:not(.nl)'), b => { const r = b.getBoundingClientRect(); return [r.left, r.right, r.top, b.textContent]; });
        boxes.forEach((a, i) => boxes.forEach((b, j) => { if (i < j && a[2] === b[2] && a[0] < b[1] - 1 && b[0] < a[1] - 1) bad.push(a[3] + ' / ' + b[3]); }));
      });
      return bad; }""")
    assert not overlaps, overlaps
    # другое место — «вы здесь» переезжает
    pg.locator(".vt .v[data-v='10']").click()
    pg.wait_for_function("() => (document.querySelector('.ch-hb') || {}).textContent.includes('Насыщение пяти тысяч')")
    assert not pg.errors, pg.errors
    ctx.close()


def test_same_year_events_spread():
    """События, у которых известен только год, разнесены внутри года, а не стоят в одной точке"""
    t = load("time.json")
    by = collections.Counter(int(e["f"]) for e in t["events"] if e.get("y") and e["k"] == "ev" and e["t"] - e["f"] < 1.01)
    year, n = by.most_common(1)[0]
    assert n > 1


def test_spread_in_browser(browser, base_url):
    ctx, pg = open_chron(browser, base_url)
    got = pg.evaluate("""() => { const T = chronTime(), ev = T.lanes.find(l => l.id === 'ev').items;
      const by = {}; ev.filter(o => o.y && o.t - o.f <= 1.01).forEach(o => { (by[Math.floor(o.f)] = by[Math.floor(o.f)] || []).push(o.f); });
      return Object.values(by).filter(a => a.length > 1).map(a => new Set(a).size === a.length); }""")
    assert got and all(got)
    ctx.close()


def test_ruler_opens_card_and_back(browser, base_url):
    ctx, pg = open_chron(browser, base_url)
    win = pg.locator(".win.side")
    win.locator(".ch-hb .bk-hit", has_text="Каиафа").click()
    pg.wait_for_selector(".pp-card .bk-name")
    assert win.locator(".wh-modes .seg-b.on").inner_text() == "Люди"
    assert win.locator(".pp-card .bk-name").inner_text() == "Каиафа"
    win.locator(".pp-back").click()                                         # «К шкале»
    pg.wait_for_selector(".win.side .ch-time")
    assert win.locator(".wh-modes .seg-b.on").inner_text() == "Время"
    # нажали на событие — основное окно переходит к месту
    win.locator(".tl-lb", has_text="Годы").click()
    win.locator(".ch-lane.ev .ch-it.here").click()                         # «Беседа о хлебе жизни» — Ин 6:22–59
    pg.wait_for_function("() => BV.v.length > 0 && !(BV.b === 43 && BV.c === 6 && BV.v[0] === 35)")
    assert not pg.errors, pg.errors
    ctx.close()


def test_people_list_card_relatives_places(browser, base_url):
    ctx, pg = open_chron(browser, base_url, hash="#t=ru&b=2&c=4")
    win = pg.locator(".win.side")
    win.locator(".wh-modes .seg-b", has_text="Люди").click()
    pg.wait_for_selector(".pp-row")
    assert "В главе" in win.locator(".bk-sub").first.text_content()
    names = win.locator(".pp-row .pp-n").all_inner_texts()
    assert {"Моисей", "Аарон", "Иофор", "Сепфора"} <= set(names)
    win.locator(".pp-row", has_text="Аарон").first.click()
    card = win.locator(".pp-card")
    assert card.locator(".bk-name").inner_text() == "Аарон"
    facts = card.locator(".pp-facts").text_content()
    assert "1574–1452 до н. э." in facts and "Египет и пустыня" in facts
    assert "Все места · 332" in card.text_content()
    card.locator(".pp-rel", has_text="Моисей").click()
    assert win.locator(".pp-card .bk-name").inner_text() == "Моисей"
    win.locator(".pp-back", has_text="Назад").click()
    assert win.locator(".pp-card .bk-name").inner_text() == "Аарон"
    more = card.locator(".pp-more").first
    shown = card.locator(".pp-ref").count()
    more.click()
    assert win.locator(".pp-ref").count() > shown
    win.locator(".pp-bk", has_text="ЛЕВ").locator(".pp-ref").first.click()
    pg.wait_for_function("() => BV.b === 3")
    assert not pg.errors, pg.errors
    ctx.close()


def test_people_search(browser, base_url):
    ctx, pg = open_chron(browser, base_url)
    win = pg.locator(".win.side")
    win.locator(".wh-modes .seg-b", has_text="Люди").click()
    q = win.locator(".pp-q")
    q.fill("каиа")
    pg.wait_for_selector(".pp-res .pp-row")
    assert win.locator(".pp-res .pp-n").first.inner_text() == "Каиафа"
    q.fill("ёё-нет-такого")
    assert win.locator(".pp-res").inner_text() == "Никого не нашлось."
    q.fill("Пилат")
    q.press("Enter")
    pg.wait_for_selector(".pp-card")
    assert win.locator(".pp-card .bk-name").inner_text() == "Понтий Пилат"
    assert not pg.errors, pg.errors
    ctx.close()


def test_selection_people_and_copy(browser, base_url):
    ctx, pg = open_chron(browser, base_url, hash="#t=ru&b=43&c=6&v=71")
    win = pg.locator(".win.side")
    pg.evaluate("window.copied = ''; copyText = (t, label) => { window.copied = t; }")
    pg.locator(".win.side .act.a-copy").click()
    assert pg.evaluate("window.copied").startswith("Ин 6:71\n")
    win.locator(".wh-modes .seg-b", has_text="Люди").click()
    pg.wait_for_selector(".pp-row")
    assert "В выделенном" in win.locator(".bk-sub").first.text_content()
    assert set(win.locator(".pp-n").all_inner_texts()) == {"Иуда Искариот", "Симон"}
    pg.locator(".win.side .act.a-copy").click()
    assert "Иуда Искариот — Апостол, предавший Иисуса" in pg.evaluate("window.copied")
    ctx.close()


def test_window_and_size_saved(browser, base_url):
    ctx, pg = open_chron(browser, base_url)
    pg.locator(".win.side .wh-modes .seg-b", has_text="Люди").click()
    pg.locator(".win.side .act.a-size").click()
    pg.locator(".win.side .szc-pm[aria-label='Крупнее']").click()
    side = json.loads(pg.evaluate("localStorage.getItem('swp-bible-side')"))
    assert side["wins"] == [{"kind": "chron", "pin": None, "mode": "people"}]
    assert side["size"]["chron"] == 3
    got = pg.evaluate("normSide({ wins:[{ kind:'chron', mode:'xxx' }, { kind:'chron' }], size:{ chron:9, book:1 } })")
    assert got["wins"] == [{"kind": "chron", "pin": None, "mode": "time"}] and got["size"] == {"book": 1}
    ctx.close()


# ----- телефон -----
def test_phone_chron_page(browser, base_url):
    if ENGINE == "firefox":
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=6", **PHONE)
    pg.wait_for_selector(".vt .v")
    pg.locator(".bs-time").tap()
    pg.wait_for_selector(".cpage .ch-it")
    assert "k=2" in pg.url
    assert pg.locator(".cpage .vp-tabs .seg-b.on").inner_text() == "Время"
    assert "Насыщение пяти тысяч" in pg.locator(".cpage .ch-hb").text_content()   # вся 6-я глава
    pg.locator(".cpage .vp-tabs .seg-b", has_text="Люди").tap()
    pg.locator(".cpage .pp-row", has_text="Филипп").tap()
    pg.wait_for_selector(".cpage .pp-card")
    pg.locator(".cpage .pp-bk", has_text="ДЕЯН").locator(".pp-ref").first.tap()
    pg.wait_for_function("() => BV.b === 44 && !document.querySelector('.kpage')")
    assert "k=2" not in pg.url
    pg.go_back()                                                          # «Назад» — снова «Хронология»
    pg.wait_for_selector(".cpage")
    pg.locator(".cpage .vp-back").tap()
    pg.wait_for_function("() => !document.querySelector('.kpage')")
    # «О книге» по-прежнему открывается своей кнопкой
    pg.locator(".bs-about:not(.bs-time):not(.bs-syn)").tap()
    pg.wait_for_selector(".kpage:not(.cpage) .kc-row")
    assert "k=1" in pg.url
    assert not pg.errors, pg.errors
    ctx.close()


def test_sources_dialog_chron(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1")
    pg.wait_for_selector(".vt .v")
    pg.locator(".bt-user").click()
    pg.locator(".umenu-item", has_text="Источники").click()
    dlg = pg.get_by_role("dialog", name="Источники")
    text = dlg.text_content()
    assert "Theographic" in text and "Джонса" in text and "TIPNR" in text and "Истона" in text
    assert dlg.locator("a", has_text="CC BY-SA 4.0").count() == 1
    ctx.close()


def test_here_events_before_book_time(browser, base_url):
    """Быт 5 без выделения: сначала события главы, «Когда написана книга» — после; полоса «вы здесь» — по событиям, а не до Моисея"""
    ctx, pg = open_chron(browser, base_url, hash="#t=ru&b=1&c=5")
    labels = pg.locator(".ch-hb .ch-evl").all_inner_texts()
    assert labels[0] == "Адам" and "Когда написана книга" not in labels    # событий больше шести — время книги ушло в «И ещё»
    here = pg.evaluate("chronHere()")
    assert here["t"] < -2000                                                # 1491 до н. э. — время Пятикнижия — не в полосе
    assert not pg.errors, pg.errors
    ctx.close()
