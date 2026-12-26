"""Этапы 20.7.2 и 20.7.4: боковые окна «Переводы» и «Толкования», режимы «Стих» и «Глава», нумерация переводов, страница стиха на телефоне."""
import re

import pytest

from conftest import ENGINE
from test_bible import AUTHOR, PHONE, bible_page, built, long_press  # noqa: F401  (built — сборка данных)


def open_at(browser, base_url, hash, **opts):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash=hash, **opts)
    pg.wait_for_selector(".vt .v")
    return ctx, pg


def open_win(pg, kind="Переводы"):
    pg.get_by_role("button", name="＋ Окно").click()
    pg.locator(".pop .tr-row", has_text=kind).click()


def ref(pg, i=0):
    return pg.locator(".win.side .wh-ref").nth(i).inner_text().replace("\n", " · ")


def row(pg, tid):
    return pg.locator(f".cmp-row[data-t='{tid}']").first


def order(pg):
    return pg.eval_on_selector_all(".win.side .cmp-row", "els => els.map(e => e.dataset.t)")


@pytest.fixture
def side(browser, base_url):
    ctx, pg = open_at(browser, base_url, "#t=ru&b=43&c=1", viewport={"width": 1400, "height": 900})
    open_win(pg)
    yield pg
    assert not pg.errors, pg.errors
    ctx.close()


# ----- нумерация -----

# (основной перевод, другой, книга, глава, стих, ожидаемые [глава, стих])
PLACES = [
    ("ru", "enk", 19, 22, 1, [[23, 1]]),
    ("ru", "enk", 19, 50, 3, [[51, 1]]),                    # два стиха надписания
    ("enk", "ru", 19, 51, 1, [[50, 1], [50, 2], [50, 3]]),
    ("ru", "enk", 19, 9, 22, [[10, 1]]),
    ("ru", "enk", 19, 9, 23, [[10, 2]]),
    ("ru", "enk", 19, 9, 39, [[10, 18]]),
    ("enk", "ru", 19, 10, 1, [[9, 22]]),
    ("enk", "ru", 19, 9, 1, [[9, 1], [9, 2]]),
    ("ru", "enk", 19, 113, 9, [[115, 1]]),
    ("enk", "ru", 19, 116, 10, [[115, 1]]),
    ("ru", "enk", 19, 147, 1, [[147, 12]]),
    ("ru", "pl", 19, 50, 3, [[51, 3]]),                     # в польском надписание тоже считается
    ("pl", "enk", 19, 23, 1, [[23, 1]]),
    ("ru", "enk", 45, 14, 24, [[16, 25]]),
    ("enk", "ru", 45, 16, 27, [[14, 26]]),
    ("enk", "ukh", 29, 2, 28, [[3, 1]]),
    ("ukh", "ru", 29, 4, 1, [[3, 1]]),
    ("pl", "enk", 29, 3, 6, [[3, 1]]),
    ("ru", "ukt", 39, 4, 1, [[3, 19]]),
    ("ru", "enk", 43, 3, 16, [[3, 16]]),
]


def test_numbering(browser, base_url):
    ctx, pg = open_at(browser, base_url, "#t=ru&b=43&c=1")
    bad = pg.evaluate("""async places => {
      const bad = [];
      for (const [a, z, b, c, v, want] of places){
        const got = mapVerses(await trIndex(a), await trIndex(z), b, c, [v]).refs;
        if (JSON.stringify(got) !== JSON.stringify(want)) bad.push([a, z, b, c, v, JSON.stringify(got)]);
      }
      return bad;
    }""", PLACES)
    ctx.close()
    assert not bad, "\n".join(map(repr, bad))


def test_every_psalm_verse_lands_on_text(browser, base_url):
    """Любой стих синодального псалма находится в западных и польских переводах."""
    ctx, pg = open_at(browser, base_url, "#t=ru&b=43&c=1")
    bad = pg.evaluate("""async () => {
      const ru = await trIndex('ru'), bad = [];
      for (const id of ['enk', 'pl', 'ukh', 'uk']){
        const to = await trIndex(id), book = await bookText(id, 19);
        for (const [c, n] of ru[19]) for (let v = 1; v <= n && c <= 150; v++){
          if (id === 'ukh' && c === 90 && v === 16) continue;   // у Хоменка в этом псалме на стих меньше
          const refs = mapVerses(ru, to, 19, c, [v]).refs;
          if (!refs.some(([rc, rv]) => (book[rc] || []).some(x => x[0] === rv))) bad.push([id, c, v, JSON.stringify(refs)]);
        }
      }
      return bad.slice(0, 15);
    }""")
    ctx.close()
    assert not bad, "\n".join(map(repr, bad))


def pick_translation(pg, name):
    pg.locator(".plq-tr").click()
    pg.get_by_role("button", name=name, exact=True).click()


def test_switch_translation_renumbers(browser, base_url):
    ctx, pg = open_at(browser, base_url, "#t=ru&b=19&c=22")
    pick_translation(pg, "King James Version")
    pg.wait_for_function("location.hash === '#t=enk&b=19&c=23'")
    pg.wait_for_function("document.querySelector('.vt').textContent.includes('my shepherd')")
    pg.goto(base_url + "/bible/#t=ru&b=19&c=50&v=3")
    pg.wait_for_function("BV.chap && placeRef(BV.t, BV.b, BV.c, BV.v) === 'Псалом 50:3'")
    pick_translation(pg, "King James Version")
    pg.wait_for_function("location.hash === '#t=enk&b=19&c=51&v=1'")
    assert not pg.errors, pg.errors
    ctx.close()


# ----- боковые окна -----

def test_side_follows_main(side):
    assert side.locator(".win.side .cmp-empty").inner_text() == "Нажмите на стих в тексте или протяните по нескольким."
    assert side.locator(".win.side").get_attribute("aria-label") == "Переводы"
    side.locator(".vt .v[data-v='5']").click()
    assert ref(side) == "От Иоанна 1:5"   # «за основным» в шапке нет с 20.7.6
    assert order(side) == ["nrt", "bti", "enk"]   # Синодальный — в основном окне, в списке его нет (20.7.5)
    side.wait_for_function("document.querySelector(\".cmp-row[data-t='enk'] .cmp-text\")?.textContent.includes('light shineth')")
    side.locator(".vt .v[data-v='6']").click()
    assert ref(side).startswith("От Иоанна 1:6")
    side.keyboard.press("Escape")
    assert side.locator(".win.side .cmp-row").count() == 0


def test_each_kind_once_and_remembered(side):
    side.get_by_role("button", name="＋ Окно").click()
    rows = side.locator(".pop .tr-row").all_inner_texts()   # «Переводы» уже открыты; «О книге» — с 20.7.8, «Хронология» — с 20.7.9, «Синопсис» — с 20.7.10
    assert [r.split("\n")[0] for r in rows] == ["Анализ", "О книге", "Хронология", "Синопсис"]
    side.locator(".pop .tr-row", has_text="Анализ").click()
    assert side.eval_on_selector_all(".win.side", "els => els.map(e => e.getAttribute('aria-label'))") == ["Переводы", "Анализ"]
    assert side.get_by_role("button", name="＋ Окно").count() == 0
    side.reload()
    side.wait_for_selector(".vt .v")
    assert side.locator(".win.side").count() == 2
    side.locator(".win.side").first.get_by_role("button", name="Закрыть окно").click()
    assert side.locator(".win.side").count() == 1
    side.get_by_role("button", name="＋ Окно").click()
    rows = side.locator(".pop .tr-row").all_inner_texts()
    assert len(rows) == 4 and rows[0].startswith("Переводы") and rows[1].startswith("О книге")


def test_pin_and_return(side):
    side.locator(".vt .v[data-v='5']").click()
    side.get_by_role("button", name="Закрепить").click()
    side.locator(".plq").get_by_role("button", name="Следующая глава").click()
    side.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('От Иоанна 2')")
    side.locator(".vt .v[data-v='3']").click()
    assert ref(side) == "От Иоанна 1:5"   # закреплено
    side.locator(".win.side .wh-ref").click()   # место в боковом окне — основное переходит туда
    side.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('От Иоанна 1')")
    side.wait_for_selector(".vt .v.on[data-v='5']")
    side.get_by_role("button", name="Открепить").click()
    assert ref(side) == "От Иоанна 1:5"   # «за основным» в шапке нет с 20.7.6


def test_psalm_numbers_in_list(browser, base_url):
    ctx, pg = open_at(browser, base_url, "#t=ru&b=19&c=22&v=1", viewport={"width": 1400, "height": 900})
    open_win(pg)
    pg.wait_for_selector(".cmp-row[data-t='enk'] .cmp-text")
    assert row(pg, "enk").locator(".cmp-ref").inner_text() == "Psalm 23:1"
    assert "The LORD is my shepherd" in row(pg, "enk").locator(".cmp-text").inner_text()
    assert row(pg, "nrt").locator(".cmp-ref").count() == 0
    assert "diffn" in row(pg, "enk").get_attribute("class") and "diffn" not in row(pg, "nrt").get_attribute("class")   # другая нумерация видна сразу
    assert not pg.errors, pg.errors
    ctx.close()


def test_add_remove_reorder(side):
    side.locator(".vt .v[data-v='1']").click()
    row(side, "bti").get_by_role("button", name=re.compile("Убрать")).click()
    assert order(side) == ["nrt", "enk"]
    side.get_by_role("button", name="＋ Добавить перевод").click()
    assert side.locator(".pop-addtr .tr-row", has_text="Синодальный").count() == 0   # перевод основного окна не предлагается
    assert side.locator(".pop-addtr h3").all_inner_texts()[:2] == ["Русский", "Українська"] or side.locator(".pop-addtr h3").count() >= 2   # по языкам
    assert side.locator(".pop-addtr .tr-row", has_text="Новый русский перевод").is_disabled()
    side.locator(".pop-addtr .tr-row", has_text="Современный русский перевод").click()
    assert order(side) == ["nrt", "enk", "srp"]
    side.wait_for_selector(".cmp-row[data-t='srp'] .cmp-text")   # догрузка перерисовывает список и снимает фокус
    row(side, "srp").locator(".cmp-drag").focus()
    side.keyboard.press("ArrowUp")
    assert order(side) == ["nrt", "srp", "enk"]
    a, z = row(side, "enk").locator(".cmp-drag").bounding_box(), row(side, "nrt").bounding_box()
    side.mouse.move(a["x"] + 5, a["y"] + 5)
    side.mouse.down()
    side.mouse.move(a["x"] + 5, z["y"] + 4, steps=8)
    side.mouse.up()
    assert order(side) == ["enk", "nrt", "srp"]
    assert side.evaluate("SIDE.cmp") == ["ru", "enk", "nrt", "srp"]   # скрытый основной остался на своём месте
    side.reload()
    side.wait_for_selector(".win.side .cmp-row")
    assert order(side) == ["enk", "nrt", "srp"]


def test_differences(side):
    side.locator(".vt .v[data-v='5']").click()
    side.wait_for_selector(".cmp-row[data-t='nrt'] .cmp-text")
    side.get_by_role("button", name="≠ Различия").click()
    side.wait_for_selector(".cmp-row[data-t='bti'] .df")
    assert row(side, "nrt").locator(".df").count() == 0    # первый по списку — с ним сравнивают
    assert row(side, "enk").locator(".df").count() == 0    # единственный на английском
    assert "свет" not in [w.strip(".,;").lower() for w in row(side, "bti").locator(".df").all_inner_texts()]


# ----- телефон -----

def test_phone_verse_page(browser, base_url):
    if ENGINE == "firefox":
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = open_at(browser, base_url, "#t=ru&b=43&c=1", **PHONE)
    long_press(pg, ".vt .v[data-v='51']")   # с 20.7.6 — нажатие: стих выделен, внизу панель
    pg.locator(".vbar").get_by_role("button", name="Анализ").tap()
    pg.get_by_role("button", name="Переводы").tap()
    assert pg.locator(".vp-ref").inner_text() == "От Иоанна 1:51"
    assert "s=1" in pg.url
    pg.wait_for_selector(".vpage .cmp-row[data-t='enk'] .cmp-text")
    pg.get_by_role("button", name="Следующий стих").tap()
    pg.wait_for_function("document.querySelector('.vp-ref').textContent === 'От Иоанна 2:1'")
    pg.get_by_role("button", name="Предыдущий стих").tap()
    pg.wait_for_function("document.querySelector('.vp-ref').textContent === 'От Иоанна 1:51'")
    assert pg.evaluate("document.querySelector('.vpage').scrollWidth <= window.innerWidth")
    pg.go_back()
    pg.wait_for_selector(".vpage", state="detached")
    assert pg.locator(".win.side").count() == 0
    long_press(pg, ".vt .v[data-v='3']")
    pg.locator(".vbar").get_by_role("button", name="Анализ").tap()
    pg.get_by_role("button", name="Назад к тексту").tap()
    pg.wait_for_selector(".vpage", state="detached")
    assert not pg.errors, pg.errors
    ctx.close()


def test_many_translations_load_once(side):
    """Много переводов: каждый файл грузится один раз, перерисовок немного (была лавина и зависание)."""
    side.evaluate("""() => {
      window.__loads = {}; window.__paints = 0;
      const wrap = (name) => { const f = window[name]; window[name] = (...a) => { const k = name + a.join('/'); __loads[k] = (__loads[k] || 0) + 1; return f(...a); }; };
      const rp = repaintSides; window.repaintSides = () => { __paints++; return rp(); };
      wrap('trIndex'); wrap('bookText');
    }""")
    side.locator(".vt .v[data-v='5']").click()
    ids = ["ru", "nrt", "bti", "pls", "ukn", "ukh", "enk", "plp", "uk", "ene"]
    side.evaluate(f"SIDE.cmp = {ids}; saveSides(); repaintSides()")
    side.wait_for_function("![...document.querySelectorAll('.win.side .cmp-msg')].some(m => m.textContent.startsWith('Загружаю'))", timeout=15000)
    loads = side.evaluate("__loads")
    assert all(n == 1 for k, n in loads.items() if k.startswith("bookText")), loads
    assert side.evaluate("__paints") < 40
