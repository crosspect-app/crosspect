"""Этап 20.7.6: «Анализ» (бывшие «Исследования»), подстрочник без подписи формы, «Места по: переводу | форме | книгам»,
шапка со знаком и плашкой места над основным окном, колонка «Под рукой», действия и размер текста в шапке каждого окна,
телефон: один стих и отдельный экран «Анализа»."""
import json
import pathlib

import pytest

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible_page, built  # noqa: F401
from test_bible_side import open_win

ROOT = pathlib.Path(__file__).resolve().parent.parent
ORIG = ROOT / "data" / "orig"
WIDE = {"width": 1500, "height": 950}


def load(name):
    return json.loads((ORIG / f"{name}.json").read_text(encoding="utf-8"))


def prefs(pg):
    """Что записано в аккаунт (people/{почта}/prefs/bible) в подменном облаке."""
    return pg.evaluate("(() => { const d = JSON.parse(localStorage.getItem('fake-cloud')); return d.bible && d.bible['a@x.pl'] || null; })()")


@pytest.fixture
def acts(browser, base_url, built):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=44&c=23&v=5", viewport=WIDE)
    pg.wait_for_selector(".vt .v")
    yield pg
    assert not pg.errors, pg.errors
    ctx.close()


# ----- данные: формы слова для «Места по форме» -----

def test_places_keep_word_form():
    """У каждого места — номер написания (последний элемент), у слова — таблица написаний с чтением."""
    b = load("b44")
    w = b["v"]["23:5"][0]   # ἔφη
    li = w[3][0][0]
    shard = load("c-g-%d" % (li % 64))
    forms, places = shard["f%d" % li], shard[str(li)]
    assert ["ἔφη", "э́фэ"] in forms
    here = next(p for p in places if p[:3] == [44, 23, 5])
    assert forms[here[8]][0] == "ἔφη" and len(here) == 9


# ----- шапка и плашка места -----

def test_header_mark_and_plaque_over_main(acts):
    pg = acts
    head = pg.locator(".bt").inner_text()
    assert "Crosspect" not in head and "Библия" not in head
    assert pg.locator(".tb").count() == 0   # строки над окнами больше нет
    plq = pg.locator(".plq")
    assert plq.locator(".plq-book").inner_text().replace("▾", "").strip() == "Деяния"
    assert plq.locator(".plq-ch").inner_text().replace("▾", "").strip() == "23"
    assert plq.locator(".plq-tr").inner_text().replace("▾", "").strip() == "Синодальный"
    left = lambda sel: pg.locator(sel).evaluate("e => e.getBoundingClientRect().left")
    assert abs(left(".plq") - left(".win.main")) < 1
    open_win(pg, "Анализ")
    right = lambda sel: pg.locator(sel).evaluate("e => e.getBoundingClientRect().right")
    assert abs(right(".plq") - right(".win.main")) < 1
    # тянут ширину — плашка тянется вместе с окном
    g = pg.locator(".grip").first.bounding_box()
    pg.mouse.move(g["x"] + 6, g["y"] + g["height"] / 2)
    pg.mouse.down()
    pg.mouse.move(g["x"] - 120, g["y"] + g["height"] / 2, steps=4)
    assert abs(right(".plq") - right(".win.main")) < 1
    pg.mouse.up()
    plq.locator(".plq-ch").click()
    pg.locator(".pop .ch", has_text="24").first.click()
    pg.wait_for_function("BV.c === 24")
    assert "«Слева»" not in pg.content()


def test_place_bar_b3(browser, base_url, built):
    """20.7.6.1, вариант Б3: без жёлтой плашки, ‹ книга глава · перевод ›; при наведении на стрелку —
    бледно сбоку, куда листаем (другая книга — теплее); при листании стрелка мигает."""
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=44&c=28", viewport=WIDE, reduced_motion="no-preference")
    pg.wait_for_selector(".vt .v")
    order = pg.locator(".plq-in > *").evaluate_all("els => els.map(e => e.className.split(' ').filter(c => c !== 'nav-btn' && c !== 'flash').join(' '))")
    assert order == ["plq-hint prev", "plq-step prev", "plq-pick plq-book", "plq-pick plq-ch", "plq-sep", "plq-pick plq-tr", "plq-step next", "plq-hint next cross"]
    assert pg.locator(".plq").evaluate("e => getComputedStyle(e).borderTopWidth") == "0px"
    hint = pg.locator(".plq-hint.next")
    assert hint.inner_text() == "Иакова 1"   # в Синодальном за Деяниями — Соборные послания
    assert hint.evaluate("e => getComputedStyle(e).opacity") == "0"
    pg.locator(".plq-step.next").hover()
    pg.wait_for_function("getComputedStyle(document.querySelector('.plq-hint.next')).opacity === '1'")
    nb, hb = pg.locator(".plq-step.next").bounding_box(), hint.bounding_box()
    assert hb["x"] >= nb["x"] + nb["width"] and abs((hb["y"] + hb["height"] / 2) - (nb["y"] + nb["height"] / 2)) < 3   # сбоку, не снизу
    assert pg.locator(".plq-hint.prev").inner_text() == "Деяния 27"
    pg.locator(".plq-step.next").click()
    pg.wait_for_function("BV.b !== 44 && BV.c === 1")
    assert "flash" in pg.locator(".plq-step.next").get_attribute("class").split()
    assert pg.locator(".plq-hint.next").inner_text() == "Иакова 2"
    pg.mouse.move(700, 600)
    pg.keyboard.press("ArrowLeft")
    pg.wait_for_function("BV.b === 44 && BV.c === 28")
    assert "flash" in pg.locator(".plq-step.prev").get_attribute("class").split()
    assert not pg.errors, pg.errors
    ctx.close()


def test_plaque_is_min_width_of_main(acts):
    pg = acts
    open_win(pg, "Анализ")
    need = pg.evaluate("parseFloat(document.querySelector('.bw').style.getPropertyValue('--mainmin'))")
    assert need >= pg.locator(".plq-in").evaluate("e => [...e.children].filter(x => !x.classList.contains('plq-hint')).reduce((s, x) => s + x.getBoundingClientRect().width, 0)")
    g = pg.locator(".grip").first.bounding_box()
    pg.mouse.move(g["x"] + 6, g["y"] + g["height"] / 2)
    pg.mouse.down()
    pg.mouse.move(100, g["y"] + g["height"] / 2, steps=5)
    pg.mouse.up()
    assert pg.locator(".win.main").evaluate("e => e.getBoundingClientRect().width") >= need - 1


# ----- «Под рукой» -----

def test_tray_add_repeat_open_remove(acts):
    pg = acts
    hand = pg.locator(".win.main .a-hand")
    assert hand.get_attribute("aria-label") == "Под рукой"
    hand.click()
    pg.wait_for_selector(".tc[data-i='0']")
    assert pg.locator(".tc .tc-ref").inner_text() == "Деян 23:5" and pg.locator(".tc .tc-tr").inner_text() == "СП"
    assert hand.get_attribute("aria-label") == "Уже под рукой"
    hand.click()   # точный повтор не кладётся
    assert pg.locator(".tc").count() == 1
    # тот же стих в другом переводе и пересекающийся отрывок — можно
    pg.locator(".vt .v[data-v='4']").click(modifiers=["Shift"])
    hand.click()
    assert pg.locator(".tc").count() == 2 and pg.locator(".tc .tc-ref").first.inner_text() == "Деян 23:4–5"
    # открыть: основное окно переходит на перевод, главу и стихи места
    pg.evaluate("go('nrt', 43, 3, [16])")
    pg.wait_for_function("BV.t === 'nrt' && BV.b === 43")
    pg.locator(".tc[data-i='1']").hover()
    pg.locator(".tc[data-i='1'] .tc-open").click()
    pg.wait_for_function("BV.t === 'ru' && BV.b === 44 && BV.c === 23 && BV.v.join() === '5'")
    pg.locator(".tc[data-i='0']").hover()
    pg.locator(".tc[data-i='0'] .tc-x").click()
    assert pg.locator(".tc").count() == 1
    pg.wait_for_function("(() => { const d = JSON.parse(localStorage.getItem('fake-cloud')); return d.bible && d.bible['a@x.pl'] && d.bible['a@x.pl'].tray.length === 1; })()", timeout=5000)
    assert prefs(pg)["tray"] == [{"t": "ru", "b": 44, "c": 23, "v": [5]}]


def test_tray_compact_full_collapse(acts):
    pg = acts
    pg.locator(".vt .v[data-v='1']").click()
    pg.locator(".vt .v[data-v='3']").click(modifiers=["Shift"])
    pg.locator(".win.main .a-hand").click()
    text = pg.locator(".tc-text")
    pg.wait_for_function("!document.querySelector('.tc-text').textContent.startsWith('Загружаю')")
    assert text.evaluate("e => getComputedStyle(e).whiteSpace") == "nowrap"
    pg.get_by_role("button", name="Стихи целиком").click()
    assert pg.locator(".tc-text").evaluate("e => getComputedStyle(e).whiteSpace") == "normal"
    assert pg.locator(".tc-text sup").count() == 3
    open_win(pg, "Анализ")
    main_w = pg.locator(".win.main").evaluate("e => e.getBoundingClientRect().width")
    side_w = pg.locator(".win.side").evaluate("e => e.getBoundingClientRect().width")
    pg.get_by_role("button", name="Свернуть «Под рукой»").click()
    pg.wait_for_timeout(450)
    rail = pg.locator(".tray.rail").evaluate("e => e.getBoundingClientRect().width")
    mark = pg.locator(".bt-logo").evaluate("e => e.getBoundingClientRect().width")
    assert rail == mark   # свёрнутая — шириной точно со знак
    assert abs(pg.locator(".win.main").evaluate("e => e.getBoundingClientRect().width") - main_w) < 2   # место забрал «Анализ»
    assert pg.locator(".win.side").evaluate("e => e.getBoundingClientRect().width") > side_w + 100
    pg.get_by_role("button", name="Развернуть «Под рукой»: 1").click()
    pg.wait_for_selector(".tray:not(.rail) .tc")


def test_tray_reorder_by_keys(acts):
    pg = acts
    for v in ("1", "2", "3"):
        pg.locator(".vt .v[data-v='%s']" % v).click()
        pg.locator(".win.main .a-hand").click()
    refs = lambda: pg.locator(".tc .tc-ref").all_inner_texts()
    assert refs() == ["Деян 23:3", "Деян 23:2", "Деян 23:1"]
    pg.locator(".tc[data-i='0']").focus()
    pg.keyboard.press("Alt+ArrowDown")
    assert refs() == ["Деян 23:2", "Деян 23:3", "Деян 23:1"]


def test_tray_drag(acts):
    pg = acts
    for v in ("1", "2"):
        pg.locator(".vt .v[data-v='%s']" % v).click()
        pg.locator(".win.main .a-hand").click()
    a = pg.locator(".tc[data-i='0']").bounding_box()
    b = pg.locator(".tc[data-i='1']").bounding_box()
    pg.mouse.move(a["x"] + 30, a["y"] + 10)
    pg.mouse.down()
    pg.mouse.move(a["x"] + 30, b["y"] + b["height"] - 2, steps=6)
    pg.mouse.up()
    pg.wait_for_function("SIDE.tray[0].v[0] === 1")


def test_tray_hand_only_in_main(acts):
    """20.7.6.1: класть в «Под рукой» можно только из основного окна — в боковых кнопки с ладонью нет."""
    pg = acts
    open_win(pg, "Переводы")
    open_win(pg, "Анализ")
    assert pg.locator(".win.side").count() == 2 and pg.locator(".win.side .a-hand").count() == 0
    labels = pg.locator(".win.side").first.locator(".wh .act").evaluate_all("els => els.map(e => e.getAttribute('aria-label'))")
    assert labels == ["Копировать", "Размер"]
    assert pg.locator(".win.main .a-hand").count() == 1


def test_tray_flight_lands_on_card(browser, base_url, built):
    """20.7.6.1: копия карточки садится ровно на место новой карточки, остальные расступаются,
    подпись «Уже под рукой» не раскрывается, пока курсор не уйдёт с кнопки."""
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=44&c=23&v=5", viewport=WIDE, reduced_motion="no-preference")
    pg.wait_for_selector(".vt .v")
    pg.locator(".vt .v[data-v='1']").click()
    pg.locator(".win.main .a-hand").click()
    pg.wait_for_selector(".tc[data-i='0']:not(.arriving)")
    pg.locator(".vt .v[data-v='6']").click()
    hand = pg.locator(".win.main .a-hand")
    hand.click()
    pg.wait_for_selector(".fly-card")
    assert pg.locator(".tc[data-i='0']").get_attribute("class").split().count("arriving") == 1
    assert hand.get_attribute("aria-label") == "Уже под рукой"
    assert "quiet" in hand.get_attribute("class").split()
    assert hand.locator(".al").evaluate("e => e.getBoundingClientRect().width") == 0   # курсор на кнопке, подпись свёрнута
    pg.wait_for_function("!document.querySelector('.fly-card')", timeout=3000)
    box = pg.locator(".tc[data-i='0']").bounding_box()
    assert "landed" in pg.locator(".tc[data-i='0']").get_attribute("class").split()
    assert pg.locator(".tc[data-i='0'] .tc-ref").inner_text() == "Деян 23:6"
    assert pg.locator(".tc[data-i='1']").bounding_box()["y"] > box["y"] + box["height"] - 1
    pg.mouse.move(5, 500)   # курсор ушёл — кнопка снова обычная
    assert "quiet" not in hand.get_attribute("class").split()
    assert not pg.errors, pg.errors
    ctx.close()


# ----- размер текста: у каждого окна свой -----

def test_size_per_window(acts):
    pg = acts
    open_win(pg, "Анализ")
    fs = lambda sel: pg.locator(sel).first.evaluate("e => parseFloat(getComputedStyle(e).fontSize)")
    main0, il0 = fs(".win.main .vt"), fs(".il-w .o")
    pg.locator(".win.main .a-size").click()
    dots = pg.locator(".win.main .szc-d")
    assert dots.count() == 5 and dots.nth(2).get_attribute("class").split() == ["szc-d", "on", "mid"]
    pg.locator(".win.main .szc-pm[aria-label='Крупнее']").click()
    assert fs(".win.main .vt") > main0 and fs(".il-w .o") == il0
    pg.keyboard.press("Escape")
    pg.locator(".win.side .a-size").click()
    pg.locator(".win.side .szc-d").nth(0).click()
    assert fs(".il-w .o") < il0
    assert pg.evaluate("SIDE.size") == {"main": 3, "comm": 0}
    pg.wait_for_function("(() => { const d = JSON.parse(localStorage.getItem('fake-cloud')); return d.bible && d.bible['a@x.pl'] && d.bible['a@x.pl'].size && d.bible['a@x.pl'].size.comm === 0; })()", timeout=5000)


def test_actions_pale_without_selection(acts):
    pg = acts
    pg.keyboard.press("Escape")
    assert pg.locator(".win.main .a-hand").is_disabled() and pg.locator(".win.main .a-copy").is_disabled()
    assert pg.locator(".win.main .a-size").is_enabled()
    labels = pg.locator(".win.main .wh .act").evaluate_all("els => els.map(e => e.getAttribute('aria-label'))")
    assert labels == ["Под рукой", "Копировать", "Размер"]


# ----- «Анализ» -----

def test_analysis_renamed_no_form_under_words(acts):
    pg = acts
    open_win(pg, "Анализ")
    side = pg.locator(".win.side")
    assert side.get_attribute("aria-label") == "Анализ"
    assert "за основным" not in side.locator(".wh").inner_text()
    pg.wait_for_selector(".il-w")
    assert pg.locator(".il-w .m").count() == 0
    assert "Исследования" not in pg.content()


def test_places_by_translation_form_books(acts):
    pg = acts
    open_win(pg, "Анализ")
    pg.wait_for_selector(".il-w")
    pg.locator(".il-w").nth(0).click()   # ἔφη
    pg.wait_for_selector(".pl-count")
    count = lambda: pg.locator(".pl-count").inner_text()
    assert count() == "Все места: 66"
    assert pg.locator(".pr").first.locator(".pr-w").inner_text() == "сказать"
    pg.locator(".pr").first.click()
    assert count().startswith("Мест: 44 из 66")
    pg.get_by_role("button", name="форме").click()   # смена режима снимает выбор
    assert count() == "Все места: 66"
    first = pg.locator(".pr").first
    assert first.locator(".pr-o").inner_text() == "ἔφη" and first.locator(".pr-x").inner_text() == "э́фэ"
    assert "имперфект, 3-е лицо ед." in first.locator(".pr-sub").inner_text() and "в этом стихе" in first.locator(".pr-sub").inner_text()
    first.click()
    assert count() == "Мест: 44 из 66"
    pg.get_by_role("button", name="книгам").click()
    assert pg.locator(".pb-b").count() == 27
    pg.locator(".pb-b[aria-label^='Деяния']").click()
    assert count() == "Мест: 24 из 66"
    assert all(t.startswith("Деяния") for t in pg.locator(".pl-ref").all_inner_texts())


def test_copy_from_side_windows(acts):
    pg = acts
    pg.context.grant_permissions(["clipboard-read", "clipboard-write"]) if ENGINE == "chromium" else None
    open_win(pg, "Анализ")
    pg.wait_for_selector(".il-w")
    pg.locator(".win.side .a-copy").click()
    pg.wait_for_selector(".toast")
    assert pg.locator(".toast").inner_text() == "Скопировано: Деян 23:5 (греческий)"
    if ENGINE == "chromium":
        txt = pg.evaluate("navigator.clipboard.readText()")
        assert txt.startswith("ἔφη τε ὁ Παῦλος") and txt.endswith("Деяния 23:5 (греческий текст, Nestle 1904)")


# ----- телефон -----

def test_phone_one_verse_and_analysis_screen(browser, base_url, built):
    if ENGINE == "firefox":
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=44&c=23", **PHONE)
    pg.wait_for_selector(".vt .v")
    assert pg.locator(".tray").count() == 0 and pg.locator(".plq").count() == 0
    # В полном прогоне тест падал один раз: ждём, пока каждое нажатие отработает, и не даём панели внизу закрыть стих
    pg.locator(".vt .v[data-v='5']").tap()
    pg.wait_for_function("BV.v.join() === '5' && !!document.querySelector('.vbar')")
    pg.locator(".vt .v[data-v='6']").evaluate("e => e.scrollIntoView({ block:'center' })")
    pg.locator(".vt .v[data-v='6']").tap()   # выделяется только один стих
    pg.wait_for_function("BV.v.join() === '6'")
    pg.wait_for_function("(document.querySelector('.vbar .vb-ref') || {}).textContent === 'Деяния 23:6'")
    bar = pg.locator(".vbar")
    assert bar.locator(".vb-ref").inner_text() == "Деяния 23:6"
    assert [b.strip() for b in bar.locator(".vb-b").all_inner_texts()] == ["αβ\nАнализ", "¶\nТолкования", "Копировать"]
    assert bar.get_by_role("button", name="Толкования").is_enabled()      # с 20.7.7 включена (test_stage2077)
    bar.get_by_role("button", name="Анализ").tap()
    pg.wait_for_selector(".vpage .il-w")
    assert pg.locator(".vp-ref").inner_text() == "Деяния 23:6"
    pg.get_by_role("button", name="Следующий стих").tap()
    pg.wait_for_function("document.querySelector('.vp-ref').textContent === 'Деяния 23:7'")
    pg.get_by_role("button", name="Переводы").tap()
    pg.wait_for_selector(".vpage .cmp-row")
    pg.get_by_role("button", name="Назад к тексту").tap()
    pg.wait_for_selector(".vbar")
    assert pg.locator(".vpage").count() == 0
    assert not pg.errors, pg.errors
    ctx.close()
