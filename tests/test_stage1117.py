"""Этап 11.17: люди из SWP Planner. Запись с полем src пишет служба приложения: в «Людях» у неё замок «из приложения», в правке она
только текстом, без удаления. Если в пространстве config/app.preachers, авторов и проповедников вручную не добавить, а в «О проповеди»
нет «Ввести вручную». Облако подменено: tests/fixtures/fake_cloud.js (config/app — поле app пространства)."""
from conftest import cloud_page
from test_cloud import wait_home
from test_stage8 import ED, space
from test_stage1012 import MEMBERS, open_window

APP = {"app@x.pl": {"role": "speaker", "firstName": "Иван", "lastName": "Приложенцев", "src": "app", "pid": "P1"},
       "app-p2": {"role": "operator", "firstName": "Оля", "tg": "olya_op", "src": "app", "pid": "P2"},
       "ed@x.pl": {"role": "editor", "firstName": "Эд"},
       "hand@x.pl": {"role": "preacher", "firstName": "Пётр", "lastName": "Ручной"}}


def test_app_people_locked_and_no_manual_preachers(browser, base_url):
    sp2 = space("sp2", "SWP", members=APP)
    sp2["app"] = {"preachers": True}
    ctx, page = cloud_page(browser, base_url, user=ED, members=MEMBERS, admins=(), spaces={"sp2": sp2})
    wait_home(page)
    page.evaluate("switchSpace('sp2')")
    page.wait_for_function("cloud.space === 'sp2' && cloud.appPreachers === true")
    open_window(page)
    page.locator(".spw-item", has_text="SWP").click()
    row = page.locator(".sp-row[data-email='app@x.pl']")
    row.wait_for()
    assert "из приложения" in row.inner_text()
    assert "из приложения" not in page.locator(".sp-row[data-email='hand@x.pl']").inner_text()
    page.locator(".sp-edit").click()
    page.wait_for_selector(".sp-table.editing")
    # запись из приложения — только текстом, без удаления
    locked = page.locator(".sp-row.sp-locked[data-email='app@x.pl']")
    assert locked.count() == 1 and locked.locator("input, select, button").count() == 0
    assert page.locator(".sp-row.sp-locked[data-key='app-p2']").count() == 1
    # прежний автор, добавленный вручную, остаётся автором; новым человеком автора не выбрать
    hand = page.locator(".sp-row[data-email='hand@x.pl'] select[aria-label='Роль'] option")
    assert "Автор" in hand.all_inner_texts()
    page.locator(".sp-people .sp-addrow").click()
    new = page.locator(".sp-people .sp-new").last
    assert new.locator("select[aria-label='Роль'] option").all_inner_texts() == ["Редактор", "Оператор"]
    new.locator("input[aria-label='Фамилия']").fill("Новый")
    page.locator(".sp-save").click()
    page.wait_for_function("Object.values(fakeCloud.db().spaces.sp2.members).some(m => m.lastName === 'Новый' && m.role === 'operator')")
    db = page.evaluate("fakeCloud.db().spaces.sp2.members")
    assert db["app@x.pl"]["src"] == "app" and db["app-p2"]["tg"] == "olya_op"   # записи приложения не тронуты
    assert not page.errors, page.errors
    ctx.close()


def test_space_without_app_works_as_before(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ED, members=MEMBERS, admins=())
    wait_home(page)
    page.wait_for_function("cloud.space === 'sp1'")
    assert page.evaluate("cloud.appPreachers") is False
    open_window(page)
    page.locator(".sp-edit").click()
    page.wait_for_selector(".sp-table.editing")
    page.locator(".sp-people .sp-addrow").click()
    opts = page.locator(".sp-people .sp-new").last.locator("select[aria-label='Роль'] option").all_inner_texts()
    assert opts == ["Редактор", "Автор", "Проповедник", "Оператор"]
    assert not page.errors, page.errors
    ctx.close()
