"""20.7.7.1: правки по замечаниям — без ⧉ у стиха, «Под руку»/«Под рукой», «Анализ» без сносок,
место в «Анализе» не кнопка, «Открыть в тексте» ставит стих наверх, колонка «Под рукой» без анимации ширины."""
from test_bible import AUTHOR, bible_page, built  # noqa: F401
from test_bible_side import open_win
from test_stage2075 import open_orig
from test_stage2077 import open_comm
from test_stage2076 import WIDE


def test_hand_button_label_and_icon(browser, base_url, built):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=44&c=23&v=5", viewport=WIDE)
    pg.wait_for_selector(".vt .v")
    hand = pg.locator(".win.main .a-hand")
    assert hand.get_attribute("aria-label") == "Под руку"
    before = hand.inner_html()
    hand.click()
    pg.wait_for_selector(".tc[data-i='0']")
    assert hand.get_attribute("aria-label") == "Под рукой"
    assert hand.inner_html() != before                       # палец сменился кулаком
    assert pg.locator(".tray").get_attribute("aria-label") == "Под рукой"   # название области прежнее
    assert pg.locator(".hcp").count() == 0
    assert not pg.errors, pg.errors
    ctx.close()


def test_analysis_has_no_footnotes_and_static_ref(browser, base_url):
    ctx, pg = open_orig(browser, base_url, "#t=ru&b=43&c=19&v=30")
    win = pg.locator(".win.side")
    assert win.locator(".o-src, .o-hint").count() == 0
    assert "CC BY" not in win.inner_text()
    ref = win.locator(".wh .wh-ref")
    assert ref.evaluate("e => e.tagName") == "SPAN"          # не кнопка
    y = pg.locator(".win.main .wb").evaluate("e => e.scrollTop")
    ref.click(force=True)
    pg.wait_for_timeout(200)
    assert pg.locator(".win.main .wb").evaluate("e => e.scrollTop") == y
    pg.locator(".win.side .seg-b", has_text="Толкования").click()
    pg.wait_for_selector(".cm-card, .cm-empty, .comm")
    assert pg.locator(".win.side .o-src").count() == 0
    assert not pg.errors, pg.errors
    ctx.close()


def test_open_in_text_puts_verse_on_top(browser, base_url):
    ctx, pg = open_orig(browser, base_url, "#t=ru&b=43&c=19&v=30")
    win = pg.locator(".win.side")
    win.locator(".il-w", has_text="Τετέλεσται").click()
    pg.wait_for_selector(".pl-list .pl")
    win.locator(".pl-list .pl-go").nth(2).click()
    pg.wait_for_function("document.querySelector('.win.main .vt .v.on')")
    pg.wait_for_timeout(400)
    d = pg.evaluate("""() => { const wb = document.querySelector('.win.main .wb'), v = document.querySelector('.win.main .vt .v.on');
        return v.getBoundingClientRect().top - wb.getBoundingClientRect().top; }""")
    assert 0 <= d < 60, d
    assert not pg.errors, pg.errors
    ctx.close()


def test_tray_toggle_has_no_width_animation(browser, base_url, built):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=44&c=23&v=5", viewport=WIDE, reduced_motion="no-preference")
    pg.wait_for_selector(".vt .v")
    open_win(pg, "Анализ")
    w0 = pg.locator(".win.main").evaluate("e => e.getBoundingClientRect().width")
    pg.get_by_role("button", name="Свернуть «Под рукой»").click()
    assert pg.locator(".tray.anim").count() == 0
    w1 = pg.locator(".win.main").evaluate("e => e.getBoundingClientRect().width")   # сразу, без промежуточных кадров
    pg.wait_for_timeout(500)
    assert pg.locator(".win.main").evaluate("e => e.getBoundingClientRect().width") == w1
    assert not pg.errors, pg.errors
    ctx.close()


def test_cached_chapter_changes_without_blank_frame(browser, base_url, built):
    ctx, pg = bible_page(browser, base_url, user=AUTHOR, hash="#t=ru&b=43&c=1", viewport=WIDE)
    pg.wait_for_selector(".vt .v")
    pg.evaluate("go(BV.t, 43, 2, [])")
    pg.wait_for_function("BV.c === 2 && BV.chap")
    pg.evaluate("window.__st = []; const o = render; render = function(){ o(); __st.push(BV.status + ':' + !!BV.chap); }")
    pg.evaluate("go(BV.t, 43, 1, [])")
    assert set(pg.evaluate("__st")) == {":true"}             # ни «загрузки», ни пустого кадра между главами
    assert not pg.errors, pg.errors
    ctx.close()
