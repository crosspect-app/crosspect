"""25 декабря 2026: настройки элементов слайда раскрывают и скрывают на карточке, карточка не меняет размер между вкладками,
«На весь слайд» рядом с поворотом, тексты режима «Попросить редактора»."""
from conftest import open_sermon
from test_stage1091 import img_sermon, open_img, png, upload
from test_stage1092 import layers, two_pics
from test_stage10952 import text_page

CARD = ".side .ly-card.on "


def test_added_picture_is_collapsed_and_toggles(page, sermon, tmp_path):
    open_img(page, sermon)
    upload(page, png(tmp_path, 800, 600))
    more = page.locator(CARD + ".ly-more")
    assert page.locator(".side .ly-body").count() == 0 and more.get_attribute("aria-expanded") == "false"
    more.click()
    assert page.locator(CARD + ".pic-tabs").is_visible() and more.get_attribute("aria-expanded") == "true"
    more.click()
    assert page.locator(".side .ly-body").count() == 0 and page.locator(".side .ly-card.on").count() == 1   # скрыты, но картинка выбрана
    page.locator(CARD + ".ly-name").click()   # щелчок по самой карточке — то же самое
    assert page.locator(CARD + ".pic-tabs").is_visible()
    assert not page.errors, page.errors


def test_added_text_is_open_and_can_be_collapsed(page, sermon):
    open_img(page, sermon, layers=[])
    page.locator(".side .pt-add").click()
    page.wait_for_function("document.activeElement.classList.contains('pt-text')")
    page.keyboard.type("Слово")
    page.locator(CARD + ".ly-more").click()
    assert page.locator(".side .ly-body").count() == 0
    assert page.locator(CARD + ".ly-sub").inner_text() == "Слово"   # свёрнут — видно, что за текст
    assert not page.errors, page.errors


def test_slide_click_keeps_settings_as_left(page, sermon):
    """Щелчок по элементу на слайде выбирает его, но настройки сам не раскрывает; раскрытые раньше — на месте. Двойной щелчок по тексту — к полю."""
    text_page(page, sermon)
    page.locator(".stage .pic-hit[data-l='t1']").click()
    assert page.locator(CARD + ".ly-name").inner_text() == "Текст" and page.locator(".side .ly-body").count() == 0
    page.locator(".side .ly-card[data-l='a'] .ly-more").click()
    assert page.locator(CARD + ".pic-tabs").count() == 1
    page.locator(".stage .pic-hit[data-l='t1']").dblclick()
    page.wait_for_function("document.activeElement.classList.contains('pt-text')")
    page.evaluate("picSelect('i1', 'a')")
    assert page.locator(CARD + ".pic-tabs").count() == 1
    assert not page.errors, page.errors


def test_card_size_same_on_every_tab(page, sermon):
    page.set_viewport_size({"width": 1920, "height": 960})
    two_pics(page, sermon)
    page.locator(CARD + ".ly-more").click()
    for width, rows in ((None, None), ("560px", 2)):   # панель как есть и широкая: фильтры в два ряда
        if width:
            page.evaluate("w => { document.querySelector('.side .grp-layers').style.width = w; }", width)
        sizes = set()
        for t in ("frame", "filter", "out", "shadow"):
            page.locator(CARD + f".pic-tab[data-tab='{t}']").click()
            b = page.locator(CARD).bounding_box()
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


def test_ask_mode_texts(page, sermon):
    open_sermon(page, img_sermon(sermon, mode="ask", todo=False))
    page.evaluate("selectBlock('i1')")
    page.wait_for_selector(".side .namebox")
    side = page.locator(".side")
    assert side.locator(".lbl", has_text="Требования к картинке").count() == 1 and side.locator(".hint").count() == 0
    assert side.locator("textarea").first.get_attribute("placeholder").replace("\u00a0", " ") == "Опишите картинку или отправьте её редактору в Телеграм."
    assert "Сделает редактор" in page.locator(".film .st").first.inner_text()
    # название и описание на сцене меняются вместе с полями
    side.locator(".namebox input").fill("Горы")
    side.locator("textarea").first.fill("Закат")
    assert page.locator(".stage .ph-name").inner_text() == "Горы" and page.locator(".stage .ph-line").inner_text() == "Закат"
    assert not page.errors, page.errors
