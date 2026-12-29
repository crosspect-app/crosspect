"""25 декабря 2026 (этап 11.9 — под слайдом): настройки выбранного элемента слайда, блок настроек не меняет размер между вкладками,
«На весь слайд» рядом с поворотом, режим «Попросить редактора» в ленте."""
from conftest import open_sermon
from test_stage1091 import img_sermon, open_img, png, upload
from test_stage1092 import layers, two_pics
from test_stage10952 import text_page

CARD = ".side .ly-body "   # настройки выбранного элемента (этап 11.9)


def test_slide_click_shows_settings_of_clicked(page, sermon):
    """Щелчок по элементу на слайде выбирает его и показывает его настройки. Двойной щелчок по тексту — к полю."""
    text_page(page, sermon)
    page.locator(".stage .pic-hit[data-l='a']").click(position={"x": 8, "y": 8})
    assert page.locator(CARD + ".pic-tabs").count() == 1 and page.locator(".side .ly-card.on").get_attribute("data-l") == "a"
    page.locator(".stage .pic-hit[data-l='t1']").click()
    assert page.locator(".side .ly-card.on").get_attribute("data-l") == "t1"
    assert page.locator(CARD + ".pt-bar").count() == 1 and page.locator(CARD + ".pic-tabs").count() == 0
    page.locator(".stage .pic-hit[data-l='t1']").dblclick()
    page.wait_for_function("document.activeElement.classList.contains('pt-text')")
    page.evaluate("picSelect('i1', 'a')")
    assert page.locator(CARD + ".pic-tabs").count() == 1
    assert not page.errors, page.errors


def test_card_size_same_on_every_tab(page, sermon):
    page.set_viewport_size({"width": 1920, "height": 960})
    two_pics(page, sermon)
    for width, rows in ((None, None), ("560px", 2)):   # панель как есть и широкая: фильтры в два ряда
        if width:
            page.evaluate("w => { document.querySelector('.side .ly-body').style.width = w; }", width)
        sizes = set()
        for t in ("frame", "filter", "out", "shadow"):
            page.locator(CARD + f".pic-tab[data-tab='{t}']").click()
            b = page.locator(".side .ly-body").bounding_box()
            sizes.add((round(b["y"]), round(b["height"])))
            assert page.locator(CARD + ".pic-pane").evaluate_all("p => p.filter(x => getComputedStyle(x).visibility === 'visible').length") == 1
        assert len(sizes) == 1, sizes
        if rows:
            assert page.evaluate("new Set([...document.querySelectorAll('.side .pic-flt')].map(x => Math.round(x.getBoundingClientRect().top))).size") == rows
    assert not page.errors, page.errors


def test_full_slide_button(page, sermon):
    two_pics(page, sermon)
    before = layers(page)[1]["place"]
    btn = page.locator(".stage .pic-hit[data-l='b'] .c-full")
    assert btn.get_attribute("title") == "На весь слайд"
    btn.click()
    assert layers(page)[1]["place"] == {"cover": True}
    r = page.evaluate("picGeom(picLayers(blockById('i1'))[1]).rect")
    assert r["left"] <= 0.5 and r["top"] <= 0.5 and r["left"] + r["width"] >= 1919.5 and r["top"] + r["height"] >= 1079.5
    # рамка и кнопки — в пределах слайда, хотя картинка 4:3 выше его
    s, h, c = (page.locator(x).bounding_box() for x in (".stage .stage-slide", ".stage .pic-hit[data-l='b']", ".stage .pic-hit[data-l='b'] .c-full"))
    assert abs(h["height"] - s["height"]) < 3 and s["y"] < c["y"] and c["y"] + c["height"] < s["y"] + s["height"]
    assert btn.get_attribute("title") == "Вернуть прежний размер"
    btn.click()
    assert layers(page)[1]["place"] == before
    assert page.locator(".stage .pic-hit-text .c-full").count() == 0
    assert not page.errors, page.errors


def test_ask_mode_in_film(page, sermon):
    open_sermon(page, img_sermon(sermon, mode="ask", todo=False))
    page.evaluate("selectBlock('i1')")
    page.wait_for_selector(".side .pic-panel")
    assert page.locator(".side .hint").count() == 0
    thumb = page.locator(".film .st[data-id='i1']")
    assert thumb.locator(".ph-thumb").inner_text() == "Картинка"   # картинки ещё нет — название (этап 11.10)
    # название и описание (комментарий) пишут на листе — видны в ленте
    ln = page.locator(".paper .ln[data-id='i1']")
    ln.locator(".x").click()
    page.keyboard.press("End")
    page.keyboard.type(" Горы")
    ln.locator(".cmb").click()
    ln.locator("textarea").fill("Закат")
    page.wait_for_function("blockById('i1').desc === 'Закат' && blockById('i1').name.endsWith('Горы')")
    page.wait_for_function("document.querySelector(\".film .st[data-id='i1'] .st-name\").textContent.includes('Горы')")
    assert thumb.locator(".ph-thumb").inner_text().endswith("Горы")
    assert not page.errors, page.errors
