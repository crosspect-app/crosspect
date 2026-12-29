from test_no_jump import *
def test_probe(page):
    open_sermon(page, SERMON)
    page.evaluate("selectBlock('th')")
    page.wait_for_timeout(500)
    print(page.evaluate("OL_EDITOR.doc().rows.map(r=>[r.type,r.id,r.text])"))
    page.locator(".side .bbody .rich").nth(1).click()
    page.locator(".side .fmtbar").first.get_by_role("button", name="Жирный").click()
    page.keyboard.type("Вера")
    page.locator(".stage-bar .cap").click()
    page.wait_for_timeout(300)
    print(page.evaluate("[...document.querySelectorAll('.fmtbar.on, .fbtn.on')].map(e=>[e.className, e.parentElement.className, e.id, e.title, e.closest('#fmt')&&'fmt', !!e.offsetParent, getComputedStyle(e).visibility])"), page.evaluate("[document.activeElement.className]"))
