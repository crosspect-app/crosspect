"""Этап 20.7.3: экран выбора «Библия» / «Конспекты» — адреса, возврат по Crosspect, оператор, телефон."""
from conftest import ENGINE, ME, cloud_page

OP = {"email": "op@x.pl", "name": "Оператор Иван"}
EDITOR = {"admin@x.pl": {"role": "editor"}}


def start(browser, base_url, user=ME, members=EDITOR, hash="#", **kw):
    ctx, pg = cloud_page(browser, base_url, user=user, members=members, hash=hash, **kw)
    return ctx, pg


def windows(pg):
    pg.wait_for_selector(".pk-wins")
    return pg.locator(".pk-win .pk-name span:first-child").all_inner_texts()


def test_windows_after_login_and_way_to_list_and_back(browser, base_url):
    ctx, pg = start(browser, base_url)
    assert windows(pg) == ["Библия", "Конспекты", "Презентации"]
    assert pg.title() == "Crosspect" and pg.locator(".home-top").count() == 0
    assert pg.locator(".pk-bible").get_attribute("href") == "bible/"
    assert pg.locator(".pk-scr").count() == 3   # текст, подстрочник, толкование
    assert "wall-phone.webp" in pg.evaluate("getComputedStyle(document.querySelector('.pk-notes .pk-art')).backgroundImage")
    assert not pg.evaluate("document.body.classList.contains('wall-on')")
    assert "админ" in pg.locator(".topbar .who").inner_text()
    pg.locator(".topbar .actions .icon-btn").click()
    assert pg.locator(".menu button").all_inner_texts() == ["Выйти"]
    pg.keyboard.press("Escape")
    pg.locator(".pk-notes").click()
    pg.wait_for_selector(".home-top")
    assert pg.evaluate("location.hash") == "#list"
    pg.reload()   # обновление страницы в списке оставляет в списке
    pg.wait_for_selector(".home-top")
    pg.locator(".topbar a.logo").click()
    assert windows(pg) == ["Библия", "Конспекты", "Презентации"]
    pg.go_back()
    pg.wait_for_selector(".home-top")
    assert not pg.errors, pg.errors
    ctx.close()


def test_sermon_link_opens_at_once_and_leads_to_list(browser, base_url, sermon):
    s = dict(sermon, id="s1", status="draft", owner="admin@x.pl", createdBy="admin@x.pl", createdAt=1, updatedAt=2, updatedBy="admin@x.pl", lock=None)
    ctx, pg = start(browser, base_url, sermons={"s1": s}, hash="#s=s1&sp=sp1")
    pg.wait_for_selector(".topbar .hd-title")
    assert pg.locator(".pk-wins").count() == 0
    pg.locator(".topbar a.logo-only").click()   # значок и «Конспекты» — к списку, как раньше
    pg.wait_for_selector(".home-top")
    assert pg.evaluate("location.hash") == "#list"
    assert not pg.errors, pg.errors
    ctx.close()


def test_operator_sees_both_windows_and_gets_message_for_notes(browser, base_url):
    ctx, pg = start(browser, base_url, user=OP, members={"op@x.pl": {"role": "operator"}})
    assert windows(pg) == ["Библия", "Презентации"]
    assert "оператор" in pg.locator(".topbar .who").inner_text()
    pg.locator(".pk-notes").click()
    pg.wait_for_selector(".pk-gate")
    text = pg.locator(".pk-gate").inner_text().replace(" ", " ")
    assert "Нет доступа" in text and "Аккаунт op@x.pl не добавлен в «Презентации»" in text and "swpoznan.media@gmail.com" in text
    assert pg.locator(".home-top").count() == 0
    pg.locator(".pk-gate button", has_text="Назад").click()
    assert windows(pg) == ["Библия", "Презентации"]
    pg.evaluate("location.hash = '#s=s1&sp=sp1'")   # ссылка на конспект — то же сообщение
    pg.wait_for_selector(".pk-gate")
    assert not pg.errors, pg.errors
    ctx.close()


def test_stranger_still_gets_no_access_at_once(browser, base_url):
    ctx, pg = start(browser, base_url, user={"email": "who@x.pl", "name": "Кто"})
    pg.wait_for_selector(".gate-card h1")
    assert pg.locator(".gate-card h1").inner_text() == "Нет доступа" and pg.locator(".pk-wins").count() == 0
    ctx.close()


def test_bible_header_returns_to_windows(browser, base_url):
    ctx, pg = start(browser, base_url)
    windows(pg)
    pg.goto(base_url + "/bible/#t=ru&b=43&c=1")
    pg.wait_for_selector(".bt-logo")
    assert pg.locator(".bt-logo").get_attribute("aria-label") == "Crosspect: все разделы"   # с 20.7.6 в шапке только знак
    pg.locator(".bt-user").click()
    assert pg.locator(".umenu a", has_text="Презентации").get_attribute("href") == "../#list"
    pg.keyboard.press("Escape")
    assert pg.locator(".bt-logo").get_attribute("href") == "../"
    ctx.close()


def test_windows_side_by_side_and_stacked_on_phone(browser, base_url):
    # одним вызовом: экран может перерисоваться, когда придут настройки из репозитория
    boxes = lambda pg: pg.evaluate("['.pk-bible', '.pk-notes'].map(s => document.querySelector(s).getBoundingClientRect().toJSON())")
    ctx, pg = start(browser, base_url)
    windows(pg)
    a, b = boxes(pg)
    assert abs(a["y"] - b["y"]) < 3 and b["x"] > a["x"] + a["width"]
    ctx.close()
    if ENGINE == "firefox":
        return   # телефон (is_mobile) Playwright не подменяет в Firefox
    ctx, pg = start(browser, base_url, viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    windows(pg)
    a, b = boxes(pg)
    assert abs(a["x"] - b["x"]) < 3 and b["y"] > a["y"] + a["height"] and b["y"] + b["height"] <= 844
    assert pg.locator(".topbar .logo .logo-t").is_visible()
    assert pg.evaluate("document.documentElement.scrollWidth") <= 390
    assert not pg.errors, pg.errors
    ctx.close()
