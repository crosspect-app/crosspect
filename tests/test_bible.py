"""Этап 20.7.1: Библия — данные по книгам (tools/bible_data.py), вход и окно чтения (/bible/)."""
import json
import pathlib
import re
import sys

import pytest

from conftest import ENGINE, FAKE_CLOUD, ROOT, only_chromium

sys.path.insert(0, str(ROOT / "tools"))
import bible_data  # noqa: E402

DATA = ROOT / "data" / "bible"


@pytest.fixture(scope="session", autouse=True)
def built():
    """Данные Библии собираются один раз (в репозиторий не кладутся, .gitignore); без изменений в data/bibles — не пересобираются."""
    bible_data.build(DATA)


def bible_page(browser, base_url, *, user=None, members=None, admins=("admin@x.pl",), hash="", **ctx_opts):
    opts = dict(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    opts.update(ctx_opts)
    ctx = browser.new_context(**opts)
    db = {"members": members if members is not None else {"a@x.pl": {"role": "preacher"}}, "space": {"id": "sp1", "name": "Т", "settings": {}},
          "sermons": {}, "clock": 1000, "admins": list(admins), "spaces": {}, "shares": {}, "series": {}}
    ctx.add_init_script("if (!localStorage.getItem('fake-cloud')) localStorage.setItem('fake-cloud', %s);" % json.dumps(json.dumps(db)))
    if user:
        ctx.add_init_script("if (!localStorage.getItem('fake-user')) localStorage.setItem('fake-user', %s);" % json.dumps(json.dumps(user)))
    ctx.add_init_script(FAKE_CLOUD)
    pg = ctx.new_page()
    pg.errors = []
    pg.on("pageerror", lambda e: pg.errors.append(str(e)))
    # «downloadable font: STAT…» — Firefox ворчит на таблицу в Noto Sans Hebrew, шрифт при этом работает
    pg.on("console", lambda m: pg.errors.append(m.text) if m.type == "error" and "downloadable font:" not in m.text else None)
    pg.goto(base_url + "/bible/" + hash)
    return ctx, pg


AUTHOR = {"email": "a@x.pl", "name": "Автор"}


@pytest.fixture
def bible(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1")
    pg.wait_for_selector(".vt .v")
    yield pg
    assert not pg.errors, pg.errors
    ctx.close()


def sel(pg):
    """Выделенное место (плашки внизу с 20.7.4 нет)."""
    return pg.evaluate("BV.v.length ? placeRef(BV.t, BV.b, BV.c, BV.v) : ''")


def head(pg):
    return pg.locator(".bt-place").inner_text().replace("▾", "").strip()


# ----- данные -----

def test_data_layout():
    idx = json.loads((DATA / "ru" / "index.json").read_text(encoding="utf-8"))["books"]
    assert len(idx) == 66 and len(idx["43"]) == 21 and idx["43"][0] == [1, 51]
    jn = json.loads((DATA / "ru" / "43.json").read_text(encoding="utf-8"))
    assert jn["3"][15] == [16, "Ибо так возлюбил Бог мир, что отдал Сына Своего Единородного, дабы всякий верующий в Него, не погиб, но имел жизнь вечную."]
    srp = json.loads((DATA / "srp" / "index.json").read_text(encoding="utf-8"))["books"]
    assert "1" not in srp and "43" in srp   # СРП — только Новый Завет


def test_zefania_and_cleaning(tmp_path):
    p = tmp_path / "z.xml"
    p.write_text('<XMLBIBLE><BIBLEBOOK bnumber="43"><CHAPTER cnumber="1">'
                 '<VERS vnumber="1">В нача́ле[1] было<f>сноска</f> Слово.И <NOTE>x</NOTE>Слово - у Бога</VERS>'
                 '<VERS vnumber="2">***</VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>', encoding="utf-8")
    assert bible_data.parse(p) == {43: {1: {1: "В начале было Слово. И Слово — у Бога", 2: ""}}}


@pytest.mark.parametrize("tid", ["ru", "des", "ukn", "pl", "ene"])
def test_same_text_as_form(browser, base_url, tid):
    """Текст стихов в данных Библии — тот же, что форма берёт из XML (verseText + cleanVerse в js/bible.js)."""
    only_chromium("долго в Firefox и WebKit; разбор XML один и тот же")
    ctx = browser.new_context()
    pg = ctx.new_page()
    # пустая страница в кодировке UTF-8: иначе скрипты с кириллицей в регулярках браузер прочтёт не в той кодировке
    pg.route("**/__blank.html", lambda r: r.fulfill(body='<meta charset="utf-8">', content_type="text/html; charset=utf-8"))
    pg.goto(base_url + "/__blank.html")
    for f in ("defaults", "util", "refs", "bible"):
        pg.add_script_tag(url=base_url + f"/js/{f}.js")
    cfg = json.loads((ROOT / "data" / "config.json").read_text(encoding="utf-8"))
    t = next(x for x in cfg["translations"] if x["id"] == tid)
    xml = "/data/" + (("bibles/" + t["file"]) if t.get("file") else t["url"])
    bad = pg.evaluate("""async ([xml, tid]) => {
      const doc = new DOMParser().parseFromString(await (await fetch(xml)).text(), 'application/xml');
      const zef = doc.getElementsByTagName('BIBLEBOOK').length > 0;
      const T = zef ? ['BIBLEBOOK', 'CHAPTER', 'VERS', 'bnumber', 'cnumber', 'vnumber'] : ['book', 'chapter', 'verse', 'number', 'number', 'number'];
      const idx = (await (await fetch('/data/bible/' + tid + '/index.json')).json()).books, bad = [];
      for (const bk of doc.getElementsByTagName(T[0])){
        const b = +bk.getAttribute(T[3]);
        const mine = await (await fetch('/data/bible/' + tid + '/' + b + '.json')).json();
        for (const ch of bk.getElementsByTagName(T[1])){
          const c = +ch.getAttribute(T[4]), got = new Map(mine[c] || []);
          for (const v of ch.getElementsByTagName(T[2])){
            const n = +v.getAttribute(T[5]), want = cleanVerse(verseText(v));
            const title = n === 1 && (mine.titles || {})[c], have = title ? title + ' ' + got.get(n) : got.get(n);   // надписание ESV отделено (20.7.4)
            if (have !== want) bad.push([b, c, n, want, have]);
          }
        }
        if (!idx[b]) bad.push(['нет в index.json', b]);
      }
      return bad.slice(0, 5);
    }""", [xml, tid])
    ctx.close()
    assert not bad, "\n".join(repr(x) for x in bad)


def test_firebase_version_matches_form():
    form = re.search(r"FIREBASE_VERSION = '([^']+)'", (ROOT / "js" / "cloud.js").read_text(encoding="utf-8")).group(1)
    mine = re.search(r"BV_FIREBASE = '([^']+)'", (ROOT / "bible" / "bible-app.js").read_text(encoding="utf-8")).group(1)
    assert form == mine


# ----- вход -----

def test_sign_in_opens_john(browser, base_url):
    ctx, pg = bible_page(browser, base_url)
    pg.get_by_role("button", name="Войти через Google").click()   # подмена входит админом
    pg.wait_for_selector(".vt .v")
    assert head(pg) == "От Иоанна 1"
    assert pg.locator(".vt .v").first.inner_text().endswith("В начале было Слово, и Слово было у Бога, и Слово было Бог.")
    assert not pg.errors, pg.errors
    ctx.close()


def test_stranger_has_no_access(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user={"email": "x@y.pl", "name": "Чужой"})
    pg.wait_for_selector(".gate h1")
    assert pg.locator(".gate h1").inner_text() == "Нет доступа"
    assert "x@y.pl" in pg.locator(".gate-text").inner_text()
    ctx.close()


@pytest.mark.parametrize("role", ["preacher", "editor", "operator"])
def test_any_member_reads(browser, base_url, role):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, members={"a@x.pl": {"role": role}})
    pg.wait_for_selector(".vt .v")
    ctx.close()


def test_sign_out(bible):
    bible.locator(".bt-user").click()
    bible.get_by_role("menuitem", name="Выйти").click()
    bible.get_by_role("button", name="Войти через Google").wait_for()


# ----- чтение -----

def test_link_opens_place_with_verses(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=19&c=22&v=2-3")
    pg.wait_for_selector(".vt .v.on")
    assert head(pg) == "Псалтирь 22"
    assert pg.locator(".chap-num").inner_text().replace("\n", " ") == "Псалом 22"
    assert pg.locator(".vt .v.on").count() == 2
    assert sel(pg) == "Псалом 22:2–3"
    ctx.close()


def test_select_and_copy(bible, browser):
    only_chromium("права буфера обмена")
    bible.context.grant_permissions(["clipboard-read", "clipboard-write"])
    bible.locator(".vt .v[data-v='1']").click()
    bible.locator(".vt .v[data-v='3']").click(modifiers=["Shift"])
    assert sel(bible) == "От Иоанна 1:1–3"
    assert "v=1-3" in bible.url
    assert bible.locator(".selbar").count() == 0             # без плашки внизу
    bible.locator(".vt .v[data-v='2']").hover()
    assert bible.locator(".hcp").count() == 0                   # значка ⧉ у стиха больше нет — копирование в шапке
    bible.locator(".win.main .act.a-copy").click()
    bible.wait_for_function("document.querySelector('.toast')?.textContent === 'Скопировано: Ин 1:1–3 (СП)'")
    text = bible.evaluate("navigator.clipboard.readText()")
    lines = text.split("\n")
    assert lines[0].startswith("1 В начале было Слово") and lines[2].startswith("3 Все чрез Него")
    assert lines[-1] == "От Иоанна 1:1–3 (Синодальный)"
    bible.keyboard.press("Escape")
    assert bible.locator(".vt .v.on").count() == 0


def test_click_toggles_single_verse(bible):
    v = bible.locator(".vt .v[data-v='5']")
    v.click()
    assert bible.locator(".vt .v.on").count() == 1
    bible.locator(".vt .v[data-v='9']").click()
    assert sel(bible) == "От Иоанна 1:9"
    bible.locator(".vt .v[data-v='9']").click()
    assert sel(bible) == "" and bible.locator(".vt .v.on").count() == 0


def test_drag_selects_one_block_and_ctrl_c(bible, browser):
    """Протянуть мышью по стихам — отрывок одним блоком; Ctrl+C копирует (этап 20.7.4)."""
    a, z = bible.locator(".vt .v[data-v='3']").bounding_box(), bible.locator(".vt .v[data-v='6']").bounding_box()
    bible.mouse.move(a["x"] + 60, a["y"] + 8)
    bible.mouse.down()
    bible.mouse.move(z["x"] + 60, z["y"] + 8, steps=6)
    bible.mouse.up()
    assert sel(bible) == "От Иоанна 1:3–6" and bible.locator(".vt .v.on").count() == 4
    assert bible.locator(".win.main .wh .cpy").count() == 0   # без кнопки в шапке
    assert bible.evaluate("String(getSelection())") == ""      # буквы не выделились
    bible.locator(".vt .v[data-v='8']").click(modifiers=["Shift"])
    assert sel(bible) == "От Иоанна 1:3–8"
    if ENGINE == "chromium":
        bible.context.grant_permissions(["clipboard-read", "clipboard-write"])
        bible.keyboard.press("Control+c")
        bible.wait_for_selector(".toast")
        assert bible.evaluate("navigator.clipboard.readText()").startswith("3 Все чрез Него")


def test_chapters_and_books_in_a_row(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=21")
    pg.wait_for_selector(".vt .v")
    pg.keyboard.press("ArrowRight")
    pg.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('Деяния 1')")   # синодальный порядок: после Иоанна — Деяния
    pg.get_by_role("button", name="Предыдущая глава").click()
    pg.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('От Иоанна 21')")
    pg.go_back()
    pg.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('Деяния 1')")
    pg.goto(base_url + "/bible/#t=ru&b=1&c=1")
    pg.wait_for_selector(".vt .v")
    assert pg.locator(".plq .plq-step.prev").is_disabled() and pg.locator(".plq .plq-step.next").is_enabled()   # раньше Бытия ничего нет
    ctx.close()


def test_book_and_chapter_picker(bible):
    bible.locator(".plq-book").click()
    bible.locator(".pop .bk", has_text="Римлянам").click()
    bible.locator(".pop .ch", has_text=re.compile(r"^8$")).click()
    bible.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('Римлянам 8')")
    assert bible.locator(".pop").count() == 0
    bible.locator(".plq-book").click()
    bible.locator(".pop .bl-find").fill("1 кор 13:4")
    assert bible.locator(".pop .bk").all_inner_texts() == ["1 Коринфянам"]
    bible.locator(".pop .bl-find").press("Enter")
    bible.wait_for_selector(".vt .v.on")
    assert sel(bible) == "1 Коринфянам 13:4"
    bible.locator(".plq-book").click()
    bible.locator(".pop .bl-find").fill("иуд")
    assert bible.locator(".pop .bk").all_inner_texts() == ["Иуды"]
    bible.locator(".pop .bl-find").press("Enter")   # одна глава — сразу текст
    bible.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('Иуды 1')")


def test_translation_without_book(bible):
    bible.goto(bible.url.split("#")[0] + "#t=ru&b=1&c=1")
    bible.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('Бытие 1')")
    bible.locator(".plq-tr").click()
    bible.locator(".tr-row", has_text="Современный русский перевод").click()
    bible.wait_for_selector(".vt-msg")
    assert "нет книги «Бытие»" in bible.locator(".vt-msg").inner_text()
    bible.get_by_role("button", name="Выбрать книгу").click()
    assert bible.locator(".pop .bk.off").count() == 39   # Ветхого Завета в этом переводе нет
    bible.locator(".pop .bk", has_text="От Марка").click()
    bible.locator(".pop .ch", has_text=re.compile(r"^1$")).click()
    bible.wait_for_selector(".vt .v")
    assert "t=srp" in bible.url


def test_switch_translation_keeps_place(bible):
    bible.locator(".vt .v[data-v='14']").click()
    bible.locator(".plq-tr").click()
    bible.get_by_role("button", name="King James Version", exact=True).click()
    bible.wait_for_function("document.querySelector('.vt .v.on') && document.querySelector('.vt .v.on').textContent.includes('the Word was made flesh')")
    assert head(bible) == "John 1"
    assert sel(bible) == "John 1:14"


def test_flow_text_is_remembered(bible):
    bible.locator(".bt-view").click()
    bible.get_by_role("button", name="Сплошным текстом").click()
    assert bible.locator(".vt.flow").count() == 1
    bible.reload()
    bible.wait_for_selector(".vt.flow .v")
    bible.locator(".bt-view").click()
    bible.get_by_role("button", name="С новой строки").click()
    assert bible.locator(".vt.flow").count() == 0


def test_last_place_is_remembered(bible):
    bible.locator(".plq").get_by_role("button", name="Следующая глава").click()
    bible.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('От Иоанна 2')")
    bible.goto(bible.url.split("#")[0])
    bible.wait_for_selector(".vt .v")
    assert head(bible) == "От Иоанна 2"


# ----- телефон -----

def long_press(pg, selector):
    """Долгое нажатие пальцем: Playwright так не умеет — события указателя вручную."""
    pg.locator(selector).evaluate("""el => {
      const r = el.getBoundingClientRect(), o = { pointerType:'touch', bubbles:true, clientX:r.left + 40, clientY:r.top + 8, pointerId:7, isPrimary:true };
      el.dispatchEvent(new PointerEvent('pointerdown', o));
      return new Promise(res => setTimeout(() => { window.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('click', { bubbles:true })); res(); }, 600));
    }""")
    pg.wait_for_selector(".vbar")


PHONE = dict(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=2)


def test_phone_strip_and_tap_select(browser, base_url):
    if ENGINE == "firefox":
        pytest.skip("Firefox не умеет is_mobile")
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=3", **PHONE)
    pg.wait_for_selector(".vt .v")
    assert pg.locator(".bs-seg").count() == 21
    assert pg.locator(".bs-seg.on").get_attribute("aria-label") == "Глава 3"
    assert pg.locator(".bs-here").inner_text().lower() == "вы здесь"
    assert pg.locator(".bt-tr-abbr").inner_text() == "СП"
    pg.locator(".vt .v[data-v='16']").tap()
    assert sel(pg) == "От Иоанна 3:16"
    pg.locator(".vt .v[data-v='18']").tap()   # с 20.7.6 на телефоне выделяется один стих
    assert sel(pg) == "От Иоанна 3:18"
    assert pg.locator(".vbar .vb-ref").inner_text() == "От Иоанна 3:18"
    pg.locator(".vbar").get_by_role("button", name="Копировать").tap()
    pg.wait_for_function("document.querySelector('.toast')?.textContent === 'Скопировано: Ин 3:18 (СП)'")
    pg.locator(".bs-seg").nth(4).tap()
    pg.wait_for_function("document.querySelector('.bt-place').textContent.startsWith('От Иоанна 5')")
    assert pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    assert not pg.errors, pg.errors
    ctx.close()


def test_resize_before_last_script(bible):
    """Окно меняет размер, пока bible-app.js ещё грузится (телефон, медленная сеть): ошибки быть не должно"""
    seen = []

    def late(route):
        bible.wait_for_function("typeof placePop === 'function'")   # bible-nav.js уже выполнился
        bible.evaluate("window.dispatchEvent(new Event('resize'))")
        seen.append(1)
        route.continue_()

    bible.route("**/bible-app.js*", late)
    bible.reload()
    bible.wait_for_selector(".vt .v")
    assert seen
