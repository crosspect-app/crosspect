"""29 декабря 2026: тема — одна на всю программу; слайды добавляют только на листе; первой заставки может не быть (текст до первого слайда)."""
import pytest

from conftest import ME, cloud_page
from test_bible import AUTHOR, bible_page, built  # noqa: F401 — данные Библии
from test_stage116 import NARROW, done, kinds, opened, sermon, thesis

WIDE = {"width": 1400, "height": 900}
BG = "getComputedStyle(document.body).backgroundColor"
LIGHT, DARK = "rgb(247, 246, 243)", "rgb(14, 14, 14)"
BLOCKS = "state.blocks.map(b => b.type)"
LEAD = "state.settings.lead || ''"


# ---------- Тема ----------

@pytest.mark.parametrize("theme,bg", [("light", LIGHT), ("dark", DARK)])
def test_no_blink_between_list_and_sermon(browser, base_url, theme, bg):
    """Экран выбора, список, «О проповеди» и конспект — одного цвета, тема при переходе не меняется ни на кадр."""
    ctx, pg = cloud_page(browser, base_url, user=ME, members={"admin@x.pl": {"role": "editor"}}, color_scheme=theme, viewport=WIDE)
    pg.wait_for_selector(".home-top")
    assert pg.evaluate(BG) == bg
    pg.evaluate("""() => { window.__seen = new Set(); const f = () => { __seen.add(document.documentElement.dataset.theme + getComputedStyle(document.body).getPropertyValue('--surface').trim()); requestAnimationFrame(f); }; f(); }""")
    pg.locator(".home-top .btn.primary").click()
    pg.wait_for_selector(".sheet[aria-label='О проповеди']")
    pg.evaluate("closeSettings(true)")
    pg.wait_for_timeout(400)
    pg.evaluate("navigate('#')")
    pg.wait_for_selector(".pick")
    assert pg.evaluate("__seen.size") == 1 and pg.evaluate(BG) == bg
    done(ctx, pg)


def test_theme_is_chosen_anywhere_and_shared_with_bible(browser, base_url):
    ctx, pg = cloud_page(browser, base_url, user=ME, members={"admin@x.pl": {"role": "editor"}}, color_scheme="light", hash="#")
    pg.wait_for_selector(".pick")
    pg.locator(".hd-more").click()
    pg.locator(".theme-g button", has_text="Тёмная").click()
    assert pg.evaluate(BG) == DARK
    pg.goto(base_url + "/index.html#list")
    pg.wait_for_selector(".home-top")
    assert pg.evaluate(BG) == DARK
    pg.locator(".hd-more").click()
    assert pg.locator(".theme-g [aria-checked=true]").inner_text() == "Тёмная"
    pg.goto(base_url + "/bible/#t=ru&b=43&c=1")
    pg.wait_for_selector(".vt .v")
    assert pg.evaluate("document.documentElement.dataset.theme") == "dark" and pg.evaluate(BG) == DARK
    done(ctx, pg)


def test_bible_menu_changes_theme(browser, base_url):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1", color_scheme="dark")
    pg.wait_for_selector(".vt .v")
    assert pg.evaluate(BG) == DARK
    ink = pg.evaluate("getComputedStyle(document.querySelector('.vt')).color")
    pg.locator(".bt-user").click()
    pg.locator(".theme-g button", has_text="Светлая").click()
    assert pg.evaluate("document.documentElement.dataset.theme") == "light" and pg.evaluate(BG) != DARK
    assert pg.evaluate("getComputedStyle(document.querySelector('.vt')).color") != ink
    assert pg.evaluate("document.querySelector('meta[name=theme-color]').content") == "#f7f6f3"
    done(ctx, pg)


def test_show_stays_dark(browser, base_url):
    """Показ и пульт — тёмные и в светлой теме; поля слайдов из настроек при этом не сбиваются."""
    ctx, pg = opened(browser, base_url, sermon(thesis("t1", "Мысль")), color_scheme="light")
    pg.evaluate("document.body.append(h('div', { class:'slideshow', id:'x' }))")
    assert pg.evaluate("[getComputedStyle(x).getPropertyValue('--surface').trim(), getComputedStyle(x).getPropertyValue('--sl-x') === getComputedStyle(document.documentElement).getPropertyValue('--sl-x')]") == ["#141414", True]
    done(ctx, pg)


# ---------- Слайды — только через текст ----------

def test_no_adding_in_the_film(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon(thesis("t1", "Раз"), thesis("t2", "Два")), viewport=WIDE)
    pg.wait_for_selector(".film .st")
    assert pg.locator(".film-ins, .film-plate, .film-end").count() == 0
    assert "Добавить" not in pg.inner_text(".film")
    done(ctx, pg)


def test_empty_slides_tab_leads_to_text(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon(id="e1"), viewport=NARROW)
    pg.evaluate("setView('slides')")
    pg.wait_for_selector(".empty")
    assert pg.inner_text(".empty-title") == "Слайдов пока нет"
    pg.locator(".empty .btn", has_text="Открыть «Текст»").click()
    pg.wait_for_selector(".paper .rows")
    done(ctx, pg)


# ---------- Без первой заставки ----------

def test_new_sermon_has_no_splash(browser, base_url):
    ctx, pg = opened(browser, base_url, sermon(id="e1"), viewport=WIDE)
    assert kinds(pg) == ["text"] and pg.evaluate(BLOCKS) == []
    pg.locator(".doc-t").click()
    pg.keyboard.press("Enter")
    pg.keyboard.type("Вступление")
    assert kinds(pg) == ["text"] and pg.evaluate(BLOCKS) == [] and pg.evaluate(LEAD) == "Вступление"
    # перезагрузка: текст на месте
    pg.keyboard.press("Control+s")
    pg.wait_for_function("(fakeCloud.db().sermons.e1.settings || {}).lead === 'Вступление'")
    pg.reload()
    pg.wait_for_selector(".paper .rows")
    assert pg.inner_text(".paper .rows").strip() == "Вступление"
    done(ctx, pg)


def test_splash_from_the_sheet_is_a_slide_at_once(browser, base_url):
    """Заставка в пустом конспекте — сразу и на листе, и в ленте."""
    ctx, pg = opened(browser, base_url, sermon(id="e1"), viewport=WIDE)
    pg.locator(".doc-t").click()
    pg.keyboard.press("Enter")
    pg.locator("#opts button", has_text="Заставка").click()
    pg.wait_for_selector(".film .st")
    assert pg.evaluate(BLOCKS) == ["splash"] and kinds(pg) == ["splash", "text"]
    done(ctx, pg)


def test_first_splash_can_be_removed_and_returned(browser, base_url):
    doc = sermon({"id": "s", "type": "splash", "speech": "Под заставкой"}, thesis("t1", "Мысль", speech="После"))
    ctx, pg = opened(browser, base_url, doc, viewport=WIDE)
    pg.locator(".ln[data-id='s']").hover()
    pg.locator(".ln[data-id='s'] .rm").click()
    pg.wait_for_function("state.blocks.length === 1")
    assert pg.evaluate(BLOCKS) == ["thesis"] and pg.evaluate(LEAD) == "Под заставкой" and pg.evaluate("state.blocks[0].speech") == "После"
    pg.evaluate("undo()")
    pg.wait_for_function("state.blocks.length === 2")
    assert pg.evaluate("[state.blocks[0].speech, %s]" % LEAD) == ["Под заставкой", ""]
    # то же — корзиной в ленте
    pg.evaluate("removeBlock(state.blocks[0])")
    assert pg.evaluate("[%s, state.blocks[0].speech]" % LEAD) == ["Под заставкой", "После"]
    pg.locator(".toast button", has_text="Вернуть").click()
    assert pg.evaluate("[state.blocks[0].speech, %s]" % LEAD) == ["Под заставкой", ""]
    done(ctx, pg)


def test_lead_text_reaches_operator_print_and_search(browser, base_url):
    doc = sermon({"id": "n", "type": "note", "text": "Свет", "at": {"s": "", "n": 1}}, thesis("t1", "Мысль"))
    doc["settings"] = {"lead": "Первый<br><br>Второй"}
    ctx, pg = opened(browser, base_url, doc, viewport=WIDE)
    assert pg.evaluate("OL_EDITOR.doc().rows.map(r => r.type + ':' + (r.text || ''))")[:4] == ["text:Первый", "note:Свет", "text:Второй", "thesis:Мысль"]
    assert pg.evaluate("opSnapshot(state).blocks.map(b => b.t)") == ["text", "note", "thesis"] and pg.evaluate("opSnapshot(state).total") == 1
    assert pg.evaluate("opBlock(opSnapshot(state).blocks[0]).textContent") == "ПервыйВторой"
    pg.evaluate("findOpen()")
    pg.locator(".fb-q").fill("Второй")
    pg.wait_for_function("FIND.hits.length === 1")
    pg.keyboard.press("Enter")
    pg.wait_for_function("CSS.highlights.has('fr-cur')")
    done(ctx, pg)


def test_untitled_lead_text_is_not_lost(browser, base_url):
    """Черновик без названия и слайдов, но с текстом, — не пустой: форма его не стирает."""
    ctx, pg = opened(browser, base_url, sermon(id="e1", title=""), viewport=WIDE)
    pg.evaluate("state.meta.title = ''; state.settings.lead = 'Мысль'; change()")
    assert pg.evaluate("docFull(state) && isDirty()")
    assert pg.evaluate("normalize(JSON.parse(JSON.stringify(state))).settings.lead") == "Мысль"
    done(ctx, pg)
