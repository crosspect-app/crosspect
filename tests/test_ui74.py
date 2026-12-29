"""Этап 7.4: меню заставки, «Дублировать» и «Удалить» значками на миниатюре, логотип и анимация сохранения. Облако подменено: tests/fixtures/fake_cloud.js."""
from conftest import cloud_page
from test_cloud import ADMIN, MEMBERS
from test_lock import open_sermon, start_edit
from test_ui71 import ED, MEMBERS_ED, three_slides, order

def editor_page(browser, base_url, **kw):
    ctx, page = cloud_page(browser, base_url, user=ED, members=MEMBERS_ED, sermons={"s1": three_slides()}, **kw)
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    page.wait_for_selector(".sv")
    return ctx, page


# ---------- поля заставки ----------

def test_splash_panel_has_only_settings(browser, base_url):
    """Этап 9.5: в настройках заставки нет названия, даты, автора и кнопки «Изменить…» — только размер, нижняя строка, своя заставка"""
    ctx, page = editor_page(browser, base_url)
    side = page.locator(".side")
    assert page.locator(".side .info-row").count() == 0
    assert side.get_by_role("button", name="Изменить название, дату, автора").count() == 0
    assert "Holyrics" not in side.inner_text()
    assert side.locator(".spl-row .ub-st").count() == 2   # 26.11: размер названия и размер имени и даты
    assert [t.strip() for t in side.locator(".spl-row > .ub-b").all_inner_texts()] == ["Название", "Имя и дата"]
    assert side.locator(".own-splash .hint").count() == 0   # пояснений под переключателем нет (этап 10.9.1.1)
    assert [t.strip() for t in side.locator(".splash-mode button").all_inner_texts()] == ["Текущий фон", "Свой фон"]   # этап 10.9.2.1
    assert not page.errors, page.errors
    ctx.close()


def test_splash_foot_switch_applies_to_all_splashes(browser, base_url):
    ctx, page = editor_page(browser, base_url, settings=None)
    start_edit(page)
    page.evaluate("state.blocks.splice(2, 0, newBlock('splash')); renderMain()")
    sp = "state.blocks.filter(b => b.type === 'splash')"
    assert page.evaluate(sp + ".length") >= 2
    page.locator(".side .spl-foot > .ub-b").click()
    assert page.evaluate("state.settings.splashFoot") is False
    page.wait_for_function("[...document.querySelectorAll('.st.t-splash .sl-sp-foot')].length >= 2 && [...document.querySelectorAll('.st.t-splash .sl-sp-foot')].every(f => getComputedStyle(f).display === 'none')")
    page.locator(".side .spl-foot > .ub-b").click()
    assert page.evaluate("state.settings.splashFoot") is True
    ctx.close()


def test_splash_foot_default_comes_from_space_settings(browser, base_url):
    ctx, page = editor_page(browser, base_url, settings=None)
    assert page.evaluate("splashFootOn(state.blocks.find(b => b.type === 'splash'))") is True
    page.evaluate("""() => { const db = fakeCloud.db(); db.slides = { kinds:{ splash:{ titleOnly:true } } }; fakeCloud.put(db); }""")
    page.wait_for_function("splashFootOn(state.blocks.find(b => b.type === 'splash')) === false", timeout=5000)
    page.wait_for_function("document.querySelector('.side .spl-foot > .ub-b').getAttribute('aria-pressed') === 'false'")
    # у проповеди своё значение важнее настроек пространства
    assert page.evaluate("(() => { state.settings.splashFoot = true; return splashFootOn(state.blocks.find(b => b.type === 'splash')); })()") is True
    ctx.close()


# ---------- значки на миниатюре ----------

def test_duplicate_and_delete_icons_on_thumbnail(browser, base_url):
    ctx, page = editor_page(browser, base_url)
    start_edit(page)
    # в панели справа кнопок «Дублировать» и «Удалить» больше нет
    assert page.locator(".side").get_by_role("button", name="Дублировать").count() == 0
    assert page.locator(".side").get_by_role("button", name="Удалить").count() == 0
    box = page.locator(".st-box[data-box='b2']")
    acts = box.locator(".st-acts")
    assert page.evaluate("getComputedStyle(document.querySelector(\".st-box[data-box='b2'] .st-acts\")).opacity") == "0"   # без наведения не видны
    box.hover()
    page.wait_for_function("getComputedStyle(document.querySelector(\".st-box[data-box='b2'] .st-acts\")).opacity === '1'")
    assert acts.get_by_role("button", name="Дублировать").get_attribute("title") == "Дублировать"
    assert acts.get_by_role("button", name="Удалить").get_attribute("title") == "Удалить"
    # значки не закрывают номер и «доработать»
    n, a = box.locator(".st-n").bounding_box(), acts.bounding_box()
    assert a["x"] > n["x"] + n["width"]
    # копия встаёт следом
    acts.get_by_role("button", name="Дублировать").click()
    ids = order(page)
    assert len(ids) == 4 and ids[:2] == ["b1", "b2"] and ids[2] not in ("b3",) and ids[3] == "b3"
    assert page.evaluate("selId") == ids[2]
    # корзина удаляет другой слайд, не выбранный
    page.locator(".st-box[data-box='b3']").hover()
    page.locator(".st-box[data-box='b3'] .st-acts").get_by_role("button", name="Удалить").click()
    assert order(page) == ids[:3]
    assert not page.errors, page.errors
    ctx.close()


def test_thumbnail_icons_not_in_view_mode_and_keyboard(browser, base_url):
    ctx, page = editor_page(browser, base_url)
    assert page.locator(".st-acts").count() == 0   # в просмотре значков нет
    start_edit(page)
    assert page.locator(".st-acts").count() == 3
    # с клавиатуры: фокус на значке — он виден
    page.locator(".st-box[data-box='b2'] .st-acts button").first.focus()
    page.wait_for_function("getComputedStyle(document.querySelector(\".st-box[data-box='b2'] .st-acts\")).opacity === '1'")
    # перетаскивание миниатюры по-прежнему работает (значки в нём не участвуют)
    page.evaluate("moveTo(state.blocks[2], 0)")
    assert order(page) == ["b3", "b1", "b2"]
    ctx.close()


def test_thumbnail_icons_always_visible_on_touch_screens(browser, base_url):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}, has_touch=True, is_mobile=True)
    import json, conftest
    db = {"members": MEMBERS_ED, "space": {"id": "sp1", "name": "Слово веры · тест", "settings": {}}, "sermons": {"s1": three_slides()}, "clock": 1000}
    ctx.add_init_script("if (!localStorage.getItem('fake-cloud')) localStorage.setItem('fake-cloud', %s);" % json.dumps(json.dumps(db)))
    ctx.add_init_script("localStorage.setItem('fake-user', %s);" % json.dumps(json.dumps(ED)))
    ctx.add_init_script(conftest.FAKE_CLOUD)
    page = ctx.new_page(); page.errors = []
    page.on("pageerror", lambda e: page.errors.append(str(e)))
    page.goto(base_url + "/index.html#list")
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    start_edit(page)
    assert page.evaluate("matchMedia('(hover: none)').matches")
    op = "id => getComputedStyle(document.querySelector(\".st-box[data-box='\" + id + \"'] .st-acts\")).opacity"
    sel = page.evaluate("selId")
    page.wait_for_timeout(250)
    assert page.evaluate(op, sel) == "1"   # у выбранной — всегда
    other = [b for b in ("b1", "b2", "b3") if b != sel][0]
    assert page.evaluate(op, other) == "0"
    assert not page.errors, page.errors
    ctx.close()


# ---------- логотип ----------

def test_logo_in_headers_gate_and_favicon(browser, base_url):
    ctx, page = cloud_page(browser, base_url)   # не вошли: экран входа
    page.wait_for_selector(".gate")
    assert page.locator(".gate-logo .logo-mark svg").count() == 1
    assert page.locator(".gate-logo .logo-t").text_content() == "Crosspect"
    assert page.evaluate("getComputedStyle(document.querySelector('.gate-logo .logo-t')).textTransform") == "uppercase"
    assert not page.locator(".topbar").is_visible()   # экран входа — без шапки (с 14.11)
    assert page.locator("link[rel=icon][type='image/svg+xml']").get_attribute("href") == "favicon.svg"
    ctx.close()
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=MEMBERS, sermons={"s1": three_slides()}, color_scheme="dark")
    page.wait_for_selector(".scard")
    assert page.locator(".topbar .logo .logo-mark svg path").count() == 3   # три части
    assert page.locator(".topbar .logo .logo-t").text_content() == "Crosspect"
    fills = page.evaluate("[...document.querySelectorAll('.topbar .logo-mark path')].map(p => getComputedStyle(p).fill)")
    assert fills == ["rgb(236, 223, 207)", "rgb(236, 223, 207)", "rgb(255, 222, 89)"]   # крем, крем, жёлтый клин
    open_sermon(page, "s1")
    assert page.locator(".topbar .logo-mark").count() == 0 and page.locator(".topbar .hd-back").is_visible()   # в шапке проповеди — «назад» и название (этап 11.6)
    assert not page.errors, page.errors
    ctx.close()


def home_page(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=MEMBERS, sermons={"s1": three_slides()}, color_scheme="dark")
    page.wait_for_selector(".scard")
    return ctx, page


def test_logo_animation_steps_and_colors(browser, base_url):
    ctx, page = home_page(browser, base_url)
    fill = "i => getComputedStyle(document.querySelectorAll('.topbar .logo-mark path')[i]).fill"
    page.evaluate("logoTo(4)")
    seen = []
    for _ in range(40):
        seen.append(page.evaluate("LG.level"))
        page.wait_for_timeout(60)
    assert seen[0] >= 1 and 4 in seen and seen[-1] in (0, 4)
    assert [x for i, x in enumerate(seen) if i == 0 or x != seen[i - 1]][:5] in ([1, 2, 3, 4, 0], [2, 3, 4, 0], [1, 2, 3, 4], [2, 3, 4])   # по порядку: 1 погасло, 2 левая, 3 верхняя правая, 4 клин
    page.wait_for_function("LG.level === 0", timeout=4000)   # всё вернулось
    page.wait_for_timeout(400)
    assert [page.evaluate(fill, i) for i in range(3)] == ["rgb(236, 223, 207)", "rgb(236, 223, 207)", "rgb(255, 222, 89)"]
    # по стадиям: после «2» горит одна левая часть, остальные серые
    page.evaluate("LG.STEP = 5000; logoTo(2)")   # шаг долгий: останавливаемся на стадии
    page.wait_for_function("LG.level === 1")
    page.evaluate("LG.timer && (clearTimeout(LG.timer), LG.timer = 0); LG.STEP = 1; logoTick()")
    page.wait_for_function("LG.level === 2")
    page.wait_for_timeout(450)
    assert [page.evaluate(fill, i) for i in range(3)] == ["rgb(90, 209, 122)", "rgb(46, 46, 46)", "rgb(46, 46, 46)"]
    page.evaluate("logoReset(); LG.STEP = 350")
    assert not page.errors, page.errors
    ctx.close()


def test_header_follows_real_save_stages(browser, base_url):
    """Ход сохранения — словами рядом с кнопкой: знака в шапке проповеди больше нет (этап 11.6)"""
    ctx, page = editor_page(browser, base_url)
    start_edit(page)
    sub = "document.getElementById('hd-sub').textContent"
    page.evaluate("window.__s = []; setInterval(() => { const v = %s, a = window.__s; if (a[a.length - 1] !== v) a.push(v); }, 5)" % sub)
    page.evaluate("state.meta.title = 'Новое'; change(); saveNow()")
    page.wait_for_function(sub + " === 'Сохранено'", timeout=8000)
    assert page.evaluate("fakeCloud.db().sermons.s1.meta.title") == "Новое"
    # нет сети: до облака не дошло
    page.evaluate("localStorage.setItem('fake-offline', '1'); state.meta.title = 'Без сети'; change(); saveNow()")
    page.wait_for_function(sub + " === 'Не сохранено'", timeout=6000)
    page.wait_for_timeout(700)
    assert page.evaluate(sub) == "Не сохранено"
    # сеть вернулась — запись прошла
    page.evaluate("localStorage.removeItem('fake-offline'); window.dispatchEvent(new Event('online'))")
    page.wait_for_function(sub + " === 'Сохранено'", timeout=20000)
    assert page.evaluate("fakeCloud.db().sermons.s1.meta.title") == "Без сети"
    assert not page.errors, page.errors
    ctx.close()


def test_logo_animation_ignores_reduced_motion(browser, base_url):
    """Решение Виталия: анимация идёт всегда, даже если в системе включено «уменьшить анимацию»"""
    ctx, page = home_page(browser, base_url)
    page.emulate_media(reduced_motion="reduce")
    page.evaluate("logoTo(4)")
    page.wait_for_function("LG.level >= 2", timeout=3000)
    page.wait_for_function("LG.level === 4", timeout=3000)
    page.wait_for_timeout(400)
    assert page.evaluate("getComputedStyle(document.querySelectorAll('.topbar .logo-mark path')[0]).fill") == "rgb(90, 209, 122)"
    assert not page.errors, page.errors
    ctx.close()


def test_logo_resets_on_home(browser, base_url):
    ctx, page = editor_page(browser, base_url)
    page.evaluate("LG.STEP = 50; logoTo(2)")
    page.wait_for_function("LG.level === 2")
    page.evaluate("navigate('#list')")
    page.wait_for_selector(".home-top")
    assert page.evaluate("LG.level") == 0
    assert page.evaluate("document.querySelector('.topbar .logo-mark').dataset.lg") == "0"
    ctx.close()
