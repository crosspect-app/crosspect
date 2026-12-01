"""Этап 20.7.4: окна Библии — ширина, обмен местами, «Глава», хранение в аккаунте, надписания псалмов, поиск, телефон."""
import json

import pytest

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible_page, built, long_press, sel  # noqa: F401
from test_bible_side import open_win, row

WIDE = {"width": 1500, "height": 900}


def open_at(browser, base_url, hash, **opts):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash=hash, **opts)
    pg.wait_for_selector(".vt .v")
    return ctx, pg


@pytest.fixture
def two(browser, base_url):
    ctx, pg = open_at(browser, base_url, "#t=ru&b=43&c=1", viewport=WIDE)
    open_win(pg, "Переводы")
    open_win(pg, "Анализ")
    yield pg
    assert not pg.errors, pg.errors
    ctx.close()


def widths(pg):
    return pg.eval_on_selector_all(".bw > .win", "els => els.map(e => Math.round(e.getBoundingClientRect().width))")


def kinds(pg):
    return pg.eval_on_selector_all(".win.side", "els => els.map(e => e.getAttribute('aria-label'))")


def cloud(pg):
    return pg.evaluate("(JSON.parse(localStorage.getItem('fake-cloud')).bible || {})['a@x.pl'] || null")


def flushed(pg):
    pg.wait_for_function("!PREFS.dirty && !localStorage.getItem('swp-bible-side-unsent')", timeout=8000)


def test_grip_resizes_and_double_click_evens(two):
    two.evaluate("SIDE.trayOpen = false; render()")   # с 20.7.6 слева колонка «Под рукой»: свёрнута — окнам шире
    w0 = widths(two)
    g = two.locator(".grip").first.bounding_box()
    two.mouse.move(g["x"] + 6, g["y"] + g["height"] / 2)
    two.mouse.down()
    two.mouse.move(g["x"] - 150, g["y"] + g["height"] / 2, steps=6)
    two.mouse.up()
    w1 = widths(two)
    assert w1[0] < w0[0] - 100 and w1[1] > w0[1] + 100 and abs(w1[2] - w0[2]) < 4
    two.locator(".grip").first.dblclick()
    w2 = widths(two)
    assert max(w2) - min(w2) <= 2   # поровну


def test_swap_side_windows_by_header(two):
    assert kinds(two) == ["Переводы", "Анализ"]
    a = two.locator(".win.side").nth(0).locator(".wh .sp").bounding_box()   # пустое место шапки
    b = two.locator(".win.side").nth(1).bounding_box()
    two.mouse.move(a["x"] + 5, a["y"] + 5)
    two.mouse.down()
    two.mouse.move(b["x"] + b["width"] * 0.8, a["y"] + 5, steps=10)
    two.mouse.up()
    two.wait_for_function("document.querySelector('.win.side').getAttribute('aria-label') === 'Анализ'")
    assert kinds(two) == ["Анализ", "Переводы"]
    assert two.locator(".bw > .win").first.get_attribute("aria-label") == "Чтение"   # основное на месте


def test_windows_order_and_width_kept_in_account(two):
    """Другое устройство: в браузере пусто, всё приходит из аккаунта."""
    g = two.locator(".grip").first.bounding_box()
    two.mouse.move(g["x"] + 6, g["y"] + 200)
    two.mouse.down()
    two.mouse.move(g["x"] - 120, g["y"] + 200, steps=5)
    two.mouse.up()
    two.locator(".vt .v[data-v='1']").click()
    two.wait_for_selector(".cmp-row[data-t='enk']")
    two.evaluate("moveTr('enk', 0)")
    flushed(two)
    saved = cloud(two)
    assert [w["kind"] for w in saved["wins"]] == ["tr", "comm"] and saved["cmp"][:2] == ["ru", "enk"] and len(saved["w"]) == 3   # ru — основной, скрыт на своём месте
    w_before = widths(two)
    two.evaluate("Object.keys(localStorage).filter(k => k.startsWith('swp-bible')).forEach(k => localStorage.removeItem(k))")
    two.reload()
    two.wait_for_selector(".win.side")
    two.wait_for_function("document.querySelectorAll('.win.side').length === 2")
    assert kinds(two) == ["Переводы", "Анализ"]
    assert all(abs(a - b) <= 3 for a, b in zip(widths(two), w_before))
    two.locator(".vt .v[data-v='2']").click()   # стих 1 уже выделен по адресу
    two.wait_for_selector(".cmp-row")
    assert two.eval_on_selector_all(".cmp-row", "els => els.map(e => e.dataset.t)")[0] == "enk"


def test_chapter_mode_aligned_with_other_numbering(browser, base_url):
    ctx, pg = open_at(browser, base_url, "#t=ru&b=19&c=50", viewport=WIDE)
    open_win(pg)
    pg.locator(".win.side .seg-b", has_text="Глава").click()
    pg.locator(".wh-ctr").click()
    pg.locator(".pop-ctr").get_by_role("button", name="King James Version", exact=True).click()
    pg.wait_for_selector(".win.side .vt.al .v[data-v='3']")
    assert pg.locator(".win.side .chap-num").inner_text() == "Psalm 51"
    assert "Другая нумерация глав" in pg.locator(".win.side .xband").inner_text()
    # строки выровнены: стих 3 основного (Пс 50:3) напротив Psalm 51:1
    pg.wait_for_function("""() => { const a = document.querySelector('.win.main .vt .v[data-v="3"]'), b = document.querySelector('.win.side .vt.al .v[data-v="3"]');
      return a && b && Math.abs(a.getBoundingClientRect().height - b.getBoundingClientRect().height) < 1.5; }""")
    assert "Have mercy" in pg.locator(".win.side .vt.al .v[data-v='3']").inner_text()
    assert pg.locator(".win.side .vt.al .v[data-v='3'] .vn").inner_text() == "1"
    assert "d" in pg.locator(".win.side .vt.al .v[data-v='3'] .vn").get_attribute("class").split()   # номер другой — видом
    assert "в файле перевода его текста нет" in pg.locator(".win.side .vt.al .v[data-v='1']").inner_text()   # надписание у KJV без номера
    # наведение — подсветка в обоих окнах
    pg.locator(".win.main .vt .v[data-v='4']").hover()
    assert "hl" in pg.locator(".win.side .vt.al .v[data-v='4']").get_attribute("class").split()
    # прокрутка всегда вместе с основным, кнопки нет
    assert pg.locator(".wh-sync").count() == 0
    pg.locator(".win.main .wb").evaluate("e => { e.scrollTop = 320; e.dispatchEvent(new Event('scroll')); }")
    pg.wait_for_function("document.querySelector('.win.side .wb').scrollTop > 100")
    # ⧉ при наведении на строку «Главы» копирует стих этого перевода
    if ENGINE == "chromium":
        pg.context.grant_permissions(["clipboard-read", "clipboard-write"])
        pg.locator(".win.side .vt.al .v[data-v='3']").hover()
        pg.locator(".win.side .vt.al .v[data-v='3'] .hcp").click()
        pg.wait_for_function("document.querySelector('.toast')?.textContent === 'Скопировано: Psalm 51:1 (KJV)'")
        assert pg.evaluate("navigator.clipboard.readText()").startswith("Have mercy upon me")
        assert sel(pg) == ""   # нажатие на ⧉ не выделяет стих
    # нажатие на строку — стих выделяется в основном
    pg.locator(".win.side .vt.al .v[data-v='6']").click()
    assert sel(pg) == "Псалом 50:6"
    assert not pg.errors, pg.errors
    ctx.close()


def test_psalm_titles_in_verse_mode(browser, base_url):
    ctx, pg = open_at(browser, base_url, "#t=ru&b=19&c=50&v=1-2", viewport=WIDE)
    open_win(pg)
    pg.evaluate("SIDE.cmp = ['ru', 'ene', 'enk']; saveSides(); repaintSides()")
    pg.wait_for_selector(".cmp-row[data-t='ene'] .ps-title")
    esv = row(pg, "ene")
    assert esv.locator(".tlab").inner_text().lower() == "надписание · без номера"
    assert "NATHAN THE PROPHET" in esv.locator(".ttxt").inner_text().upper()
    assert esv.locator(".cmp-text").count() == 0          # сами стихи псалма не подставлены
    pg.wait_for_selector(".cmp-row[data-t='enk'] .cmp-msg")
    assert "в файле перевода его текста нет" in row(pg, "enk").inner_text()
    assert not pg.errors, pg.errors
    ctx.close()


def test_esv_psalm_title_split_off_verse_one(browser, base_url):
    ctx, pg = open_at(browser, base_url, "#t=ene&b=19&c=51")
    assert "NATHAN" in pg.locator(".main-title .ttxt").inner_text().upper()
    assert pg.locator(".vt .v[data-v='1']").inner_text().replace("\n", " ").startswith("1 Have mercy on me")
    ctx.close()


def test_find_by_typing_and_recent(browser, base_url):
    ctx, pg = open_at(browser, base_url, "#t=ru&b=43&c=1")
    pg.keyboard.press("Control+k")
    pg.wait_for_selector(".find .find-q")
    pg.keyboard.type("мф 2 5")
    pg.wait_for_function("document.querySelector('.find-it b')?.textContent === 'От Матфея 2:5'")
    pg.keyboard.press("Enter")
    pg.wait_for_function("BV.chap && placeRef(BV.t, BV.b, BV.c, BV.v) === 'От Матфея 2:5'")
    assert pg.locator(".find-wrap").count() == 0
    pg.keyboard.press("Escape")
    pg.keyboard.press("j")                       # просто начать печатать
    assert pg.locator(".find .find-q").input_value() == "j"
    pg.keyboard.press("Backspace")
    pg.locator(".find-h", has_text="Недавние").wait_for()
    assert pg.locator(".find-it b").first.inner_text() == "От Матфея 2:5"
    pg.keyboard.press("Escape")
    assert pg.locator(".find-wrap").count() == 0
    # слово из середины названия: «иоанн» — От Иоанна, потом послания
    pg.keyboard.press("Control+k")
    pg.keyboard.type("иоанн")
    pg.wait_for_function("document.querySelectorAll('.find-it').length >= 4")
    assert [b.split(" 1")[0] for b in pg.locator(".find-it b").all_inner_texts()][:4] == ["От Иоанна", "1 Иоанна", "2 Иоанна", "3 Иоанна"]
    pg.keyboard.type(" 3 16")
    pg.wait_for_function("document.querySelector('.find-it b')?.textContent === 'От Иоанна 3:16'")
    assert not pg.errors, pg.errors
    ctx.close()


def test_chapter_change_animates_and_progress(browser, base_url):
    ctx, pg = open_at(browser, base_url, "#t=ru&b=43&c=1", reduced_motion="no-preference")
    pg.locator(".win.main .wb").evaluate("e => { e.scrollTop = e.scrollHeight; e.dispatchEvent(new Event('scroll')); }")
    pg.wait_for_function("parseFloat(document.querySelector('.win.main .prog').style.width) > 90")
    pg.keyboard.press("ArrowRight")
    pg.wait_for_selector(".vt.in-r")
    assert pg.locator(".chap-n.roll-up").count() == 1
    assert pg.locator(".chap-num").inner_text() == "Глава 2"
    assert not pg.errors, pg.errors
    ctx.close()


def test_phone_swipe_changes_chapter(browser, base_url):
    if ENGINE == "firefox":
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = open_at(browser, base_url, "#t=ru&b=43&c=3", **PHONE)
    pg.locator(".vt").evaluate("""el => {
      const r = el.getBoundingClientRect(), y = r.top + 120, o = x => ({ pointerType:'touch', bubbles:true, clientX:x, clientY:y, pointerId:3, isPrimary:true });
      el.querySelector('.v').dispatchEvent(new PointerEvent('pointerdown', o(300)));
      for (let x = 290; x >= 120; x -= 20) window.dispatchEvent(new PointerEvent('pointermove', o(x)));
      window.dispatchEvent(new PointerEvent('pointerup', o(120)));
    }""")
    pg.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('От Иоанна 4')")
    long_press(pg, ".vt .v[data-v='2']")
    assert pg.locator(".vbar .vb-b").count() == 3   # с 20.7.6 — панель стиха вместо меню
    assert not pg.errors, pg.errors
    ctx.close()


def test_old_browser_settings_carry_over(browser, base_url):
    """До 20.7.4 окна и список хранились в трёх ключах — открываются как окно «Переводы»."""
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1", viewport=WIDE)
    pg.evaluate("""() => { localStorage.setItem('swp-bible-win', JSON.stringify([{ pin:null }, { pin:null }]));
      localStorage.setItem('swp-bible-cmp', JSON.stringify(['enk', 'ru'])); localStorage.removeItem('swp-bible-side');
      const db = JSON.parse(localStorage.getItem('fake-cloud')); delete db.bible; localStorage.setItem('fake-cloud', JSON.stringify(db)); }""")
    pg.reload()
    pg.wait_for_selector(".win.side")
    assert kinds(pg) == ["Переводы"]
    assert pg.evaluate("SIDE.cmp") == ["enk", "ru"]
    ctx.close()


def test_bible_prefs_api_shape():
    src = (__import__("pathlib").Path(__file__).resolve().parent.parent / "js" / "cloud-api.mjs").read_text(encoding="utf-8")
    assert "'prefs', 'bible'" in src and "getBible" in src and "setBible" in src
    rules = (__import__("pathlib").Path(__file__).resolve().parent.parent / "cloud" / "firestore.rules").read_text(encoding="utf-8")
    assert "validBible" in rules
    json.dumps({})
