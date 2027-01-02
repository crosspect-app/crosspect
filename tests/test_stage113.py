"""Этап 11.3, с 11.8 — в форме: лист, место Писания, работа без сети и на двух устройствах. Компьютер, iPhone и Android."""
import pytest

from conftest import ME, only_chromium
from sheet_kit import ANDROID, IPHONE, IVAN, OPEN, SIZES, SPEAKER, TWO, WEB, T, add, back, bare, caret, clean, cloud, dom_ok, done, keys, kinds, last, lines, neat, offline, outline, paste, pick, png, put, ready, rows, saved, seed, sheet, start, status, texts
from test_bible import built  # noqa: F401  (тексты переводов: data/bible)


# ----- Вся проповедь -----

@SIZES
def test_whole_sermon_survives_reload(browser, base_url, size):
    tel = size is not WEB
    ctx, pg = sheet(browser, base_url, size)
    pg.locator(".ln.t .x").first.click(position={"x": 2, "y": 18})
    neat(pg, tel)
    pg.keyboard.type("Доброе утро, церковь!")
    pg.keyboard.press("Enter")
    pg.keyboard.type("Сегодня мы откроем притчу.")
    pg.keyboard.press("Enter")
    add(pg, "scripture")
    assert pg.evaluate("document.activeElement.className") == "bar"   # не поле ввода: клавиатура телефона не открывается
    pg.locator(".stp button", has_text="Марка").click()
    pg.locator(".stp button").nth(3).click()
    pg.locator(".stp button").nth(2).click()
    pg.locator(".stp button").nth(3).click()
    pg.wait_for_selector(".op .v p:nth-child(2)")
    neat(pg, tel)
    pg.keyboard.press("Enter")   # после стиха — пустая строка внутри блока
    pg.keyboard.press("Enter")   # ещё раз — в текст проповеди
    pg.keyboard.type("Обратите внимание на первое слово.")
    pg.keyboard.press("Enter")
    add(pg, "thesis")
    pg.keyboard.type("Семя одно и то же.")
    pg.keyboard.press("Enter")
    pg.keyboard.type("Почва разная.")
    pg.keyboard.press("ArrowDown")
    add(pg, "quote")
    pg.keyboard.type("Вера приходит от слышания")
    pg.keyboard.press("Enter")
    pg.keyboard.type("Чарльз")
    pg.keyboard.press("Enter")
    pg.keyboard.type("Сперджен")
    neat(pg, tel)
    pg.keyboard.press("Enter")
    pg.keyboard.press("Enter")   # ряд вариантов после слайда сам не открывается (этап 11.5)
    add(pg, "image")
    pg.keyboard.type("Вспаханное поле")
    pic = png(browser)
    if not tel:   # меню под слайдом догоняет только что вставленный слайд, когда курсор уйдёт из строки и вернётся
        pg.locator(".rows .ln.t .x").first.click()
        pg.locator(".rows .ln.im .x").click()
    with pg.expect_file_chooser() as f:
        pg.locator("[data-file]" if tel else ".side .pic-pick").click()   # на телефоне слайда рядом нет — скрепка у строки
    f.value.set_files(pic)
    pg.wait_for_function("OL_EDITOR.doc().rows.some(r => r.imageId)")
    if tel:
        assert pg.locator("[data-file]").get_attribute("aria-label") == "Заменить файл"
        pg.wait_for_selector(".clip.on svg")
        assert pg.locator("[data-file]").inner_text() == ""
    assert "поле.png" not in pg.inner_text(".rows")
    pg.locator(".rows .ln.im .x").click()
    pg.keyboard.press("End")
    pg.keyboard.press("Enter")
    pg.keyboard.press("Enter")   # ряд вариантов после слайда сам не открывается (этап 11.5)
    add(pg, "video")
    pg.keyboard.type("https://youtu.be/abc")
    pg.keyboard.press("Enter")
    pg.keyboard.press("Enter")   # ряд вариантов после слайда сам не открывается (этап 11.5)
    add(pg, "note")
    pg.keyboard.type("Приглушить свет")
    pg.keyboard.press("Enter")
    pg.keyboard.press("Enter")   # ряд вариантов после слайда сам не открывается (этап 11.5)
    pg.keyboard.type("Аминь.")
    status(pg, "Готов")
    neat(pg, tel)
    dom_ok(pg)
    saved(pg)
    before = rows(pg)
    assert [r["type"] for r in before] == ["splash", "text", "text", "scripture", "text", "thesis", "quote", "image", "video", "note", "text"]
    pg.reload()
    ready(pg)
    after = rows(pg)
    assert bare(after) == bare(before) and bare(cloud(pg)["rows"]) == bare(before) and cloud(pg)["status"] == "submitted"
    r = {x["type"]: x for x in after}
    assert (r["scripture"]["lang"], r["scripture"]["book"], r["scripture"]["chapter"], r["scripture"]["sel"]) == ("ru", 41, 4, [3, 4])
    assert (r["scripture"]["verses"][0]["num"], r["scripture"]["verses"][0]["text"]) == ("3", "слушайте: вот, вышел сеятель сеять;")
    assert r["thesis"]["text"] == "Семя одно и то же.\nПочва разная."
    assert (r["quote"]["first"], r["quote"]["last"], r["video"]["text"]) == ("Чарльз", "Сперджен", "https://youtu.be/abc")
    assert pg.evaluate("fakeCloud.db().slideImages.a[OL_EDITOR.doc().rows.find(r => r.imageId).imageId].w") == 900
    assert pg.locator(".rt").inner_text() == "Марка 4:3–4" and texts(pg, ".topbar .stdrop") == ["Готов"]
    neat(pg, tel)
    dom_ok(pg)
    back(pg)
    assert texts(pg, ".card-wrap .stchip") == ["Готов"] and pg.locator(".cloud-mark").count() == 0
    done(ctx, pg)


def test_title_and_date(browser, base_url):
    ctx, pg = sheet(browser, base_url, WEB, "Текст")
    pg.locator(".doc-t").click()
    pg.keyboard.press("End")
    pg.keyboard.type("! ")
    pg.keyboard.type("Начало")
    pg.keyboard.press("Enter")
    assert pg.evaluate("OL_EDITOR.doc().title") == "Сеятель и почва! Начало" and kinds(pg) == ["splash", "text"]   # Enter в названии — к тексту, без новой пустой строки
    day = pg.evaluate("sundaysAhead(3)[1]")
    pg.locator(".dt").click()
    pg.locator(".date-pop .date-chip").nth(1).click()
    assert pg.locator(".dt").inner_text() == pg.evaluate("d => olDay(d)", day) and pg.title().startswith("Сеятель и почва! Начало")
    saved(pg)
    assert (cloud(pg)["title"], cloud(pg)["date"]) == ("Сеятель и почва! Начало", day)
    pg.keyboard.press("Control+z")
    assert pg.evaluate("OL_EDITOR.doc().date") != day
    done(ctx, pg)


# ----- Пустая строка, Enter, Backspace, Delete -----

@TWO
def test_options_lie_over_the_sheet(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Первая", "Вторая")
    put(pg, 1, 6)
    y = lambda: [pg.locator(".rows .ln").nth(i).bounding_box()["y"] for i in range(3)]
    pg.keyboard.press("Enter")
    assert pg.locator("#opts").is_visible() and texts(pg, "#opts button") == ["Заставка", "Писание", "Тезис", "Цитата", "Картинка", "Видео", "Оператору"]
    pos = y()
    pg.keyboard.press("ArrowRight")
    pg.keyboard.press("ArrowRight")
    assert texts(pg, "#opts .on") == ["Писание"]
    pg.keyboard.press("ArrowLeft")
    assert texts(pg, "#opts .on") == ["Заставка"]
    pg.keyboard.type("а")
    assert pg.locator("#opts").is_hidden() and y() == pos
    pg.keyboard.press("Backspace")
    assert pg.locator("#opts").is_visible() and y() == pos and lines(pg) == ["Первая", "", "Вторая"]
    pg.keyboard.press("Escape")
    assert pg.locator("#opts").is_hidden()
    pg.keyboard.type("Ещё")
    assert lines(pg) == ["Первая", "Ещё", "Вторая"]
    dom_ok(pg)
    done(ctx, pg)


@TWO
def test_enter_backspace_delete(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Первая строка", "Вторая")
    put(pg, 1, 6)
    pg.keyboard.press("Enter")
    assert lines(pg) == ["Первая", "строка", "Вторая"] and caret(pg) == [2, 0]
    pg.keyboard.press("Backspace")
    assert lines(pg) == ["Перваястрока", "Вторая"] and caret(pg) == [1, 6]
    pg.keyboard.type(" ")
    put(pg, 1, 13)
    pg.keyboard.press("Delete")
    assert lines(pg) == ["Первая строкаВторая"] and caret(pg) == [1, 13]
    put(pg, 1, 0)
    pg.keyboard.press("Enter")   # в начале строки — пустая строка сверху
    assert lines(pg) == ["", "Первая строкаВторая"] and caret(pg) == [1, 0]
    pg.keyboard.press("Enter")   # из пустой вторую пустую не делаем
    assert len(rows(pg)) == 3
    pg.keyboard.press("Backspace")
    assert kinds(pg)[0] == "splash"
    dom_ok(pg)
    done(ctx, pg)


def test_android_events_only(browser, base_url):
    """На Android клавиши приходят как 229: Enter и Backspace обязаны работать по одному beforeinput."""
    ctx, pg = sheet(browser, base_url, ANDROID, "Первая строка", "Вторая", {"type": "splash"}, "")
    fire = lambda t, data=None: pg.evaluate("""([t, d]) => { const r = document.querySelector('.rows'); r.dispatchEvent(new KeyboardEvent('keydown', { keyCode:229, key:'Unidentified', bubbles:true, cancelable:true }));
        return !r.dispatchEvent(new InputEvent('beforeinput', { inputType:t, data:d, bubbles:true, cancelable:true })); }""", [t, data])
    put(pg, 1, 6)
    assert fire("insertParagraph") and lines(pg) == ["Первая", "строка", "Вторая", ""]
    pg.wait_for_timeout(50)
    assert fire("deleteContentBackward") and lines(pg)[0] == "Перваястрока"
    put(pg, 1, 6)
    assert fire("insertText", "\n") and lines(pg)[:2] == ["Первая", "строка"]
    put(pg, 1, 6)
    assert fire("insertLineBreak") and lines(pg)[:3] == ["Первая", "", "строка"]   # «заглавная» включена сама — это тоже Enter
    # Backspace под второй заставкой: первое нажатие выделяет её, второе удаляет; клавиатура (фокус) остаётся
    n = len(rows(pg)) - 1
    put(pg, n, 0)
    assert fire("deleteContentBackward") and kinds(pg).count("splash") == 2 and pg.locator(".ln.sp.cur").count() == 1
    assert pg.evaluate("document.activeElement.className") == "rows"
    assert fire("deleteContentBackward") and kinds(pg).count("splash") == 1
    assert pg.evaluate("document.activeElement.className") == "rows"
    dom_ok(pg)
    done(ctx, pg)


def test_ime_does_not_double_letters(browser, base_url):
    """Составной ввод и автозамена, как у клавиатур телефона (Chromium, протокол отладки)."""
    only_chromium()
    ctx, pg = sheet(browser, base_url, ANDROID)
    put(pg, 1, 0)
    c = ctx.new_cdp_session(pg)
    comp = lambda s: c.send("Input.imeSetComposition", {"text": s, "selectionStart": len(s), "selectionEnd": len(s)})
    for w in ("Доброе", " утро"):
        for i in range(1, len(w) + 1):
            comp(w[:i])
        c.send("Input.insertText", {"text": w})
    assert lines(pg) == ["Доброе утро"]
    pg.keyboard.press("Enter")
    comp("црк")
    comp("цер")
    c.send("Input.insertText", {"text": "церковь"})   # автозамена
    pg.wait_for_timeout(50)
    assert lines(pg) == ["Доброе утро", "церковь"]
    comp(" Го")
    comp("")
    pg.wait_for_timeout(50)
    pg.keyboard.press("Enter")
    pg.keyboard.type("Дальше")
    assert [x.strip() for x in lines(pg)] == ["Доброе утро", "церковь", "Дальше"]
    dom_ok(pg)
    # выделено несколько строк — составной ввод заменяет их
    pick(pg, 1, 7, 3, 3)
    comp("Х")
    c.send("Input.insertText", {"text": "Х"})
    pg.wait_for_timeout(50)
    assert lines(pg) == ["Доброе Хьше"]
    dom_ok(pg)
    done(ctx, pg)


def test_browser_merged_rows_itself(browser, base_url):
    """Событие не отменить (Android во время составного ввода): браузер сам склеил строки — модель собирается по листу."""
    ctx, pg = sheet(browser, base_url, ANDROID, "Первая", "Вторая", {"type": "thesis", "text": "Тезис"}, "Конец")
    put(pg, 1, 6)
    pg.evaluate("""() => { const R = document.querySelector('.rows'), l = R.querySelectorAll('.ln'); l[1].querySelector('.x').append('Вторая'); l[2].remove(); const d = document.createElement('div'); d.textContent = 'Новая'; l[1].after(d);
      R.dispatchEvent(new InputEvent('input', { inputType:'insertCompositionText', bubbles:true })); }""")
    assert kinds(pg) == ["splash", "text", "text", "thesis", "text"] and lines(pg) == ["ПерваяВторая", "Новая", "Конец"]
    dom_ok(pg)
    pg.locator(".hist-undo").click()
    assert lines(pg) == ["Первая", "Вторая", "Конец"]
    dom_ok(pg)
    done(ctx, pg)


# ----- Выделение, вставка, отмена -----

@TWO
def test_selection_through_rows(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Первая строка", {"type": "scripture", "lang": "ru", "book": 43, "chapter": 3, "sel": [16], "verses": [{"num": "16", "text": "Ибо так возлюбил Бог мир"}]}, "Вторая строка", "Третья")
    pick(pg, 1, 7, 3, 7)
    pg.keyboard.press("Backspace")
    assert kinds(pg) == ["splash", "text", "text"] and lines(pg) == ["Первая строка", "Третья"] and caret(pg) == [1, 7]
    pg.keyboard.press("Control+z")
    assert kinds(pg) == ["splash", "text", "scripture", "text", "text"]
    pick(pg, 3, 0, 4, 3)
    pg.keyboard.type("А")
    assert lines(pg) == ["Первая строка", "Атья"]
    put(pg, 1, 0)
    pg.keyboard.press("Control+a")   # всё сразу: остаётся пустая строка
    pg.keyboard.press("Backspace")
    assert kinds(pg) == ["text"] and lines(pg) == [""]
    pg.keyboard.type("Заново")
    assert lines(pg) == ["Заново"] and pg.evaluate("OL_EDITOR.doc().title") == "Сеятель и почва"
    dom_ok(pg)
    done(ctx, pg)


def test_mouse_selects_through_rows(browser, base_url):
    ctx, pg = sheet(browser, base_url, WEB, "Первая строка", {"type": "thesis", "text": "Тезис"}, "Вторая строка")
    a, b = (pg.locator(".rows .x").nth(i).bounding_box() for i in (0, 2))
    pg.mouse.move(a["x"] + 2, a["y"] + 18)
    pg.mouse.down()
    pg.mouse.move(a["x"] + 40, a["y"] + 18, steps=4)
    assert pg.locator("#opts").is_hidden()
    pg.mouse.up()
    pg.wait_for_selector("#opts.pick:not([hidden])")   # отпустили — ряд появился
    pg.mouse.click(a["x"] + 300, a["y"] + 18)
    pg.mouse.move(a["x"] + 2, a["y"] + 18)
    pg.mouse.down()
    pg.mouse.move(b["x"] + 40, b["y"] + 18, steps=8)
    assert pg.locator("#opts").is_hidden()   # под мышью ничего не встаёт, пока ведут
    pg.mouse.up()
    s = pg.evaluate("getSelection().toString()")
    assert "Первая" in s and "Тезис" in s
    pg.keyboard.press("Delete")
    assert len(lines(pg)) == 1 and lines(pg)[0].endswith("строка") and kinds(pg) == ["splash", "text"]
    done(ctx, pg)


@TWO
def test_copy_and_paste_rows(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Первая", {"type": "quote", "text": "Мысль", "first": "Чарльз", "last": "Сперджен"}, "Вторая", "")
    pick(pg, 1, 0, 3, 6)
    copied = pg.evaluate("""() => { const d = new DataTransfer(); document.querySelector('.rows').dispatchEvent(Object.defineProperty(new Event('copy', { bubbles:true, cancelable:true }), 'clipboardData', { value:d })); window.D = d; return d.getData('text/plain'); }""")
    assert copied == "Первая\nМысль\nЧарльз Сперджен\nВторая"
    put(pg, 4, 0)
    pg.evaluate("document.querySelector('.rows').dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:D }))")
    assert kinds(pg) == ["splash", "text", "quote", "text", "text", "quote", "text"] and len({r["id"] for r in rows(pg)}) == 7
    dom_ok(pg)
    done(ctx, pg)


@TWO
def test_paste_is_plain_paragraphs(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Начало конец", {"type": "thesis", "text": ""})
    put(pg, 1, 7)
    paste(pg, "Из Word:\r\n\r\n  второй\u00a0абзац \r\nтретий ", "<p class=MsoNormal><b>Из Word:</b></p><p>второй абзац</p>")
    assert lines(pg) == ["Начало Из Word:", "второй абзац", "третийконец"] and caret(pg) == [3, 6]
    assert pg.locator(".rows b, .rows p").count() == 0
    pg.keyboard.press("Control+z")
    assert lines(pg) == ["Начало конец"]
    put(pg, 2, 0)
    paste(pg, "Первая\n\nВторая")   # Telegram, Google Docs; в тезисе абзацы — его строки
    assert rows(pg)[2]["text"] == "Первая\nВторая"
    put(pg, 1, 0)
    paste(pg, "одно слово ")
    assert lines(pg) == ["одно словоНачало конец"]
    pg.evaluate("""() => { const d = new DataTransfer(); d.setData('text/html', '<p>Из <i>HTML</i></p><p>два</p>'); document.activeElement.dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:d })); }""")
    assert lines(pg) == ["одно словоИз HTML", "дваНачало конец"]
    dom_ok(pg)
    done(ctx, pg)


@TWO
def test_undo_redo(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size)
    put(pg, 1, 0)
    pg.keyboard.type("Один")
    pg.keyboard.press("Enter")
    pg.keyboard.type("Два")
    pg.keyboard.press("Control+z")
    assert lines(pg)[0] == "Один" and "Два" not in lines(pg)   # пустая строка в конце живёт только на листе
    pg.keyboard.press("Control+z")
    assert lines(pg)[0] in ("Один", "")
    pg.keyboard.press("Control+z")
    assert lines(pg) == [""] and pg.locator(".hist-undo").is_disabled()
    for k in ("Control+y", "Control+Shift+z", "Control+y"):
        pg.keyboard.press(k)
    assert [x for x in lines(pg) if x] == ["Один", "Два"] and pg.locator(".hist-redo").is_disabled()
    pg.locator(".hist-undo").click()
    assert [x for x in lines(pg) if x] == ["Один"] and pg.evaluate("document.activeElement.className") == "rows"   # клавиатура не прячется
    pg.keyboard.press("Enter")
    pg.keyboard.type("Три")
    assert [x for x in lines(pg) if x] == ["Один", "Три"] and pg.locator(".hist-redo").is_disabled()
    pg.wait_for_timeout(1700)   # пауза — новый шаг
    pg.keyboard.type("!")
    pg.keyboard.press("Control+z")
    assert [x for x in lines(pg) if x] == ["Один", "Три"]
    saved(pg)
    assert [r.get("text") for r in cloud(pg)["rows"][1:]] == ["Один", "Три"]
    done(ctx, pg)


@TWO
def test_selected_text_becomes_slide(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "До. Мысль проповеди. После", "Как сказано в Мк 4:3–4, вышел сеятель", "Один", "Два")
    pick(pg, 1, 4, 1, 20)
    assert texts(pg, "#opts button") == ["Тезис", "Цитата", "Оператору"]
    add(pg, "thesis")
    assert [(r["type"], r.get("text")) for r in rows(pg)[1:4]] == [("text", "До."), ("thesis", "Мысль проповеди."), ("text", "После")]
    pick(pg, 4, 0, 4, 30)
    assert texts(pg, "#opts button")[0] == "Писание"
    add(pg, "scripture")
    pg.wait_for_function("OL_EDITOR.doc().rows.some(r => r.type === 'scripture' && r.verses.length === 2)")
    assert kinds(pg) == ["splash", "text", "thesis", "text", "text", "scripture", "text", "text"] and rows(pg)[5]["sel"] == [3, 4]
    pick(pg, 6, 0, 7, 3)
    add(pg, "quote")   # несколько строк — один слайд
    assert kinds(pg)[-2:] == ["quote", "text"] and rows(pg)[-2]["text"] == "Один\nДва" and last(pg)["text"] == ""   # под слайдом — строка для текста
    dom_ok(pg)
    done(ctx, pg)


def test_rows_removed_by_button_first_splash_too(browser, base_url):
    ctx, pg = sheet(browser, base_url, WEB, {"type": "thesis", "text": "Тезис"}, {"type": "splash"}, {"type": "note", "text": "Свет"})
    assert pg.locator(".rm").count() == 4
    pg.locator(".ln.sp .fix").first.click()
    pg.keyboard.press("Backspace")
    assert [k for k in kinds(pg) if k != "text"] == ["thesis", "splash", "note"]
    for _ in range(3):
        pg.locator("button.rm").first.click()
    assert set(kinds(pg)) == {"text"}
    for _ in range(4):
        pg.keyboard.press("Control+z")
    assert [k for k in kinds(pg) if k != "text"] == ["splash", "thesis", "splash", "note"]   # пустая строка могла остаться: в документе её нет
    done(ctx, pg)


@TWO
def test_arrows_between_rows(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Первая", {"type": "quote", "text": "Мысль", "first": "Чарльз", "last": "Сперджен"}, {"type": "scripture", "lang": "ru", "book": 65, "chapter": 1, "sel": [], "verses": []}, "Конец")
    f = lambda: pg.evaluate("(document.activeElement.dataset.f || document.activeElement.className)")
    put(pg, 1, 6)
    pg.keyboard.press("ArrowDown")
    assert caret(pg) == [2, 0]
    pg.keyboard.press("ArrowDown")
    assert f() == "first"
    pg.keyboard.press("End")
    pg.keyboard.press("ArrowRight")
    assert f() == "last"
    pg.keyboard.press("ArrowDown")
    assert f() == "caption"
    pg.keyboard.press("ArrowDown")
    assert f() == "rt"
    pg.keyboard.press("ArrowDown")
    assert f() == "rows" and caret(pg) == [4, 0]
    pg.keyboard.press("ArrowUp")
    pg.keyboard.press("ArrowUp")
    assert f() == "first"
    pg.keyboard.press("ArrowUp")
    pg.keyboard.press("ArrowUp")
    assert f() == "rows" and caret(pg)[0] == 1
    pg.keyboard.press("Home")
    pg.keyboard.press("ArrowUp")
    pg.keyboard.press("ArrowUp")
    assert "doc-t" in f()
    done(ctx, pg)


# ----- Место Писания -----

@TWO
def test_scripture_bar(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size)
    put(pg, 1, 0)
    add(pg, "scripture")
    pg.wait_for_function("document.querySelectorAll('.stp button').length === 66")
    h = lambda: round(pg.locator(".bar").bounding_box()["height"], 2)
    assert h() == 44
    keys(pg, "мк 4 3-4")
    pg.wait_for_selector(".op .v p:nth-child(2)")
    assert (last(pg)["book"], last(pg)["chapter"], last(pg)["sel"]) == (41, 4, [3, 4]) and h() == 44
    assert [b.strip() for b in texts(pg, ".pl button")] == ["Марка", "4:"] and texts(pg, ".trb") == ["СИН"]
    if size is WEB:
        pg.locator(".stp button").nth(6).click(modifiers=["Shift"])   # Shift — до нажатого
        assert last(pg)["sel"] == [3, 4, 5, 6, 7]
        pg.locator(".stp button").nth(6).click()
        pg.keyboard.press("Backspace")
        pg.keyboard.press("Backspace")
    assert last(pg)["sel"] == [3, 4]
    y = pg.locator(".sc").bounding_box()
    pg.keyboard.press("Escape")
    assert pg.locator(".bar").count() == 0 and pg.locator(".sc").bounding_box() == y   # закрылось без изменения высоты
    pg.locator(".rt").click()
    assert pg.locator(".sc").bounding_box() == y
    pg.locator(".pl button").nth(1).click()   # глава
    assert pg.locator(".stp button").count() == 16 and texts(pg, ".stp .on") == ["4"]
    pg.locator(".pl button").nth(0).click()   # книга
    assert pg.locator(".stp button").count() == 66 and texts(pg, ".stp .on") == ["Марка"] and h() == 44
    pg.locator(".pl button").nth(0).click()
    pg.locator(".stp button").nth(0).click()
    assert (last(pg)["chapter"], last(pg)["sel"]) == (1, [])
    pg.keyboard.press("Enter")   # выбрана только глава — берётся вся, курсор в пустой строке блока
    pg.keyboard.press("Enter")
    assert kinds(pg) == ["splash", "scripture", "text"] and pg.locator(".rt").inner_text().startswith("Марка 1")
    put(pg, 2, 0)   # полоса без места — снова пустая строка
    pg.keyboard.press("Enter")
    add(pg, "scripture")
    pg.locator(".doc-t").click()
    pg.wait_for_function("!document.querySelector('.bar')")
    assert kinds(pg) == ["splash", "scripture", "text"]
    dom_ok(pg)
    done(ctx, pg)


@TWO
def test_bar_closed_without_place_is_saved(browser, base_url, size):
    """Полосу открыли, автосохранение прошло, место не выбрали: и в облаке, и после перезагрузки — пустая строка, как ни закрывай."""
    ctx, pg = sheet(browser, base_url, size, "Начало", "")

    def bar():
        if last(pg)["text"]:   # после перезагрузки пустой строки в конце нет
            put(pg, len(rows(pg)) - 1, len(last(pg)["text"]))
            pg.keyboard.press("Enter")
        else:
            pg.locator(".rows .x").last.click(position={"x": 2, "y": 18})
        add(pg, "scripture")
        pg.wait_for_selector(".stp button")
        saved(pg)   # на экране пустой слайд уже есть (этап 11.12), в облаке его нет
        assert "scripture" in kinds(pg) and "scripture" not in [r["type"] for r in cloud(pg)["rows"]]

    def closed():
        saved(pg)
        assert "scripture" not in kinds(pg) and [r["type"] for r in cloud(pg)["rows"]] == kinds(pg)[:len(cloud(pg)["rows"])]
        dom_ok(pg)

    for how in ("Escape", "Enter", "Backspace", "ушли из строки"):
        bar()
        if how == "ушли из строки":
            pg.locator(".doc-t").click()
            pg.wait_for_function("!document.querySelector('.bar')")
        else:
            pg.keyboard.press(how)
            assert pg.locator(".bar").count() == 0
        closed()
    bar()   # отмена и повтор пустого Писания тоже не оставляют
    pg.keyboard.press("Control+z")
    assert "scripture" not in kinds(pg)
    pg.keyboard.press("Control+y")
    closed()
    bar()   # перезагрузили с открытой полосой
    pg.reload()
    ready(pg)
    closed()
    bar()   # ушли к списку с открытой полосой
    back(pg)
    pg.locator(".card-wrap a").click()
    ready(pg)
    closed()
    done(ctx, pg)


def test_video_address_kept_when_leaving(browser, base_url):
    ctx, pg = sheet(browser, base_url, WEB, {"type": "video", "text": ""})
    put(pg, 1, 0)
    pg.keyboard.type("https://youtu.be/abc")
    back(pg)
    pg.wait_for_function("fakeCloud.db().sermons.a.blocks[1].desc === 'https://youtu.be/abc'")
    done(ctx, pg)


def test_typed_places(browser, base_url):
    ctx, pg = sheet(browser, base_url, WEB)
    got = pg.evaluate("""() => ['мк 4 3-4', 'Мк. 4:3–4,7', '1кор 13', '1 Кор. 13:4', 'пс 118 105', 'иуд 3', 'иуды 1:3-5', 'Иуды 1', 'ин 3 16', 'ин 3-', 'абв 1', 'John 3:16', 'Псалом 22', 'Івана 3 16', 'Флп 4:13'].map(t => { const p = olSplit(t); return p && [p.b, p.c, olNums(p.v)]; })""")
    assert got == [[41, 4, [3, 4]], [41, 4, [3, 4, 7]], [46, 13, []], [46, 13, [4]], [19, 118, [105]], [65, 1, [3]], [65, 1, [3, 4, 5]], [65, 1, []], [43, 3, [16]], None, None, [43, 3, [16]],
                   [19, 22, []], [43, 3, [16]], [50, 4, [13]]]
    put(pg, 1, 0)
    add(pg, "scripture")
    pg.wait_for_selector(".stp button")
    keys(pg, "иу")
    assert texts(pg, ".stp button") == ["Иуды"]
    pg.keyboard.press("Enter")   # в книге одна глава — сразу стихи
    assert pg.locator(".stp button").count() == 25 and texts(pg, ".pl")[0].split() == ["Иуды", "1:"]
    keys(pg, "3-5")
    pg.wait_for_selector(".op .v p:nth-child(3)")
    assert last(pg)["sel"] == [3, 4, 5]
    pg.keyboard.press("Enter")
    assert pg.locator(".rt").inner_text() == "Иуды 1:3–5"
    done(ctx, pg)


@TWO
def test_translation_keeps_the_place(browser, base_url, size):
    """Псалом 118:105 Синодального — это 119:105 в KJV; «туда и обратно» возвращает те же стихи."""
    ctx, pg = sheet(browser, base_url, size, {"type": "scripture", "lang": "ru", "book": 19, "chapter": 118, "sel": [105], "verses": []}, {"type": "scripture", "lang": "ru", "book": 19, "chapter": 50, "sel": [3, 4], "verses": []})
    pg.wait_for_function("OL_EDITOR.doc().rows.slice(1).every(r => r.verses.length === r.sel.length)")   # текста не было — дотянулся
    place = lambda i: [r for r in rows(pg) if r["type"] == "scripture"][i]

    def tr(i, lang, code):
        pg.locator(".tr").nth(i).click() if pg.locator(".bar").count() == 0 else pg.locator(".trb").click()
        pg.locator(".lgs button", has_text=lang).click()
        pg.locator(f".stp [data-z='t:{code}']").click()
        pg.wait_for_function("([i, c]) => { const r = OL_EDITOR.doc().rows.filter(r => r.type === 'scripture')[i]; return r.lang === c && r.verses.length && r.verses.length === r.sel.length; }", arg=[i, code])
        r = place(i)
        return r["chapter"], r["sel"]
    assert rows(pg)[1]["verses"][0]["text"].startswith("Слово Твое")
    assert tr(0, "EN", "enk") == (119, [105]) and "lamp" in rows(pg)[1]["verses"][0]["text"]
    assert tr(0, "PL", "pl") == (119, [105])
    assert tr(0, "RU", "ru") == (118, [105])
    pg.keyboard.press("Enter")
    assert tr(1, "EN", "enk") == (51, [1, 2])   # надписание у Синодального — два стиха, у KJV — ни одного
    assert pg.locator(".pl").inner_text().split() == ["Psalm", "51:"]
    assert tr(1, "RU", "ru") == (50, [3, 4])
    dom_ok(pg)
    done(ctx, pg)


def test_all_translations(browser, base_url):
    ctx, pg = sheet(browser, base_url, WEB, {"type": "scripture", "lang": "ru", "book": 43, "chapter": 3, "sel": [16], "verses": []})
    seen = []
    pg.locator(".tr").click()
    for lang, n in (("RU", 7), ("UA", 5), ("PL", 7), ("EN", 4)):
        pg.locator(".lgs button", has_text=lang).click()
        codes = pg.evaluate("[...document.querySelectorAll('.stp button')].map(b => b.dataset.z.slice(2))")
        assert codes[-1] == "__own"   # последняя ячейка — «Свой перевод»
        codes = codes[:-1]
        assert len(codes) == n
        seen += codes
    assert sorted(seen) == sorted(pg.evaluate("Object.keys(OL_TR)")) and len(seen) == 23
    for c in seen:
        pg.locator(".lgs button").nth(pg.evaluate("c => ['ru', 'uk', 'pl', 'en'].indexOf(LANGS[c].group)", c)).click()
        pg.locator(f".stp [data-z='t:{c}']").click()
        pg.wait_for_function("c => { const r = OL_EDITOR.doc().rows[1]; return r.lang === c && r.verses.length === 1 && r.verses[0].text.length > 20; }", arg=c)
        assert (rows(pg)[1]["chapter"], rows(pg)[1]["sel"]) == (3, [16])
        pg.locator(".trb").click()
    pg.keyboard.press("Escape")
    pg.locator(".pl button").first.click()   # Бытие: нет переводов только Нового Завета и Десницкого (у него не все книги)
    pg.locator(".stp [data-z='b:1']").click()
    pg.locator(".stp button").first.click()
    pg.locator(".trb").click()
    pg.locator(".lgs button", has_text="RU").click()
    pg.wait_for_function("document.querySelectorAll('.stp button').length === 5")   # четыре перевода и «Свой»
    done(ctx, pg)


def test_book_file_unavailable(browser, base_url):
    ctx, pg = sheet(browser, base_url, WEB)
    pg.route("**/data/bibles/**", lambda r: r.abort())   # и перевод целиком: с ним текст пришёл бы и без файла книги
    pg.route("**/data/bible/ru/41.json*", lambda r: r.abort())
    put(pg, 1, 0)
    add(pg, "scripture")
    pg.wait_for_selector(".stp button")
    keys(pg, "мк 4 3")
    pg.wait_for_selector(".op .fail")
    pg.keyboard.press("Enter")
    pg.wait_for_function("[...document.querySelectorAll('.sc .v')].some(n => n.innerText.replace(/\\u00a0/g, ' ').includes('Текст не загрузился'))")   # курсор вышел из строки выбора — текст пробуют загрузить ещё раз
    pg.unroute("**/data/bible/ru/41.json*")
    pg.evaluate("window.dispatchEvent(new Event('online'))")
    pg.wait_for_function("OL_EDITOR.doc().rows[1].verses.some(v => v.num === '3' && v.text)")
    assert "вышел сеятель" in texts(pg, ".sc .v")[0]
    saved(pg)
    assert cloud(pg)["rows"][1]["verses"][0]["num"] == "3"
    done(ctx, pg)


# ----- Сохранение: без сети, закрытая вкладка, второе устройство — test_stage118.py и test_lock.py -----

@TWO
def test_bad_picture_is_told(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, "Начало", {"type": "image", "text": ""})
    pick_file = "[data-file]" if size is not WEB else ".side .pic-pick"
    if size is WEB:
        pg.locator(".rows .ln.im .x").click()
    with pg.expect_file_chooser() as f:
        pg.locator(pick_file).click()
    f.value.set_files({"name": "x.png", "mimeType": "image/png", "buffer": b"not a picture"})
    pg.wait_for_selector(".toast")
    assert not rows(pg)[2].get("imageId")
    if size is WEB:
        pg.wait_for_selector(".side .pic-pick")
    else:
        pg.wait_for_function("document.querySelector('[data-file]').getAttribute('aria-label') === 'Прикрепить файл'")
    done(ctx, pg)


# ----- Телефон, длинный конспект, чужой конспект -----

def test_caret_stays_above_keyboard(browser, base_url):
    ctx, pg = sheet(browser, base_url, IPHONE, *[f"Строка {i} — " + "слова " * 12 for i in range(20)])
    put(pg, 12, 5)
    pg.evaluate("document.querySelector('.scr').scrollTop = document.querySelectorAll('.ln')[12].offsetTop - 500")
    pg.set_viewport_size({"width": 390, "height": 430})   # выехала клавиатура
    pg.wait_for_function("getComputedStyle(document.documentElement).getPropertyValue('--vh') === '430px'")
    pg.wait_for_timeout(100)
    y = pg.evaluate("getSelection().getRangeAt(0).getBoundingClientRect().bottom")
    assert 60 < y < 430
    assert pg.locator(".topbar").bounding_box()["y"] == 0 and pg.evaluate("window.scrollY") == 0
    put(pg, 12, len(rows(pg)[12]["text"]))
    for _ in range(4):
        pg.keyboard.press("Enter")
        pg.keyboard.type("Ещё строка")
    assert pg.evaluate("getSelection().getRangeAt(0).getBoundingClientRect().bottom") < 430
    pg.keyboard.press("Enter")
    o = pg.locator("#opts").bounding_box()
    assert o["y"] + o["height"] <= 430   # и ряд вариантов виден
    done(ctx, pg)


def test_long_sermon(browser, base_url):
    ctx, pg = sheet(browser, base_url, WEB, *["Абзац %d. " % i + "Слово за словом. " * 8 for i in range(300)])
    put(pg, 150, 3)
    ms = pg.evaluate("""() => { const R = document.querySelector('.rows'), t = performance.now(); for (let i = 0; i < 30; i++){ document.execCommand('insertText', false, 'а'); } return (performance.now() - t) / 30; }""")
    assert ms < 60, ms
    pg.keyboard.press("Enter")
    pg.keyboard.type("Середина")
    assert rows(pg)[151]["text"].startswith("Середина") and len(rows(pg)) == 302
    saved(pg)
    pg.reload()
    ready(pg)
    assert len(rows(pg)) == 302
    dom_ok(pg)
    done(ctx, pg)


def test_reading_does_not_change(browser, base_url):
    """Просмотр: полей, кнопок и истории на листе нет, набор ничего не меняет."""
    ctx, pg = start(browser, base_url, WEB, outlines=[outline("a", status="ready", rows=T("Текст", {"type": "quote", "text": "Мысль", "first": "Чарльз", "last": "Сперджен"},
                    {"type": "image", "text": "Поле"}, {"type": "video", "text": "", "url": "https://youtu.be/abc"}, {"type": "новое", "text": "Что-то"}))], open=OPEN, edit=False)
    assert pg.locator(".doc [contenteditable=true], .rows button").count() == 0
    assert pg.locator(".rows a.vl").get_attribute("href") == "https://youtu.be/abc" and "СПЕРДЖЕН" in pg.locator(".rows").inner_text() and "Что-то" in pg.locator(".rows").inner_text()
    pg.locator(".rows .x").first.click()
    pg.keyboard.type("а")
    pg.wait_for_timeout(600)
    assert pg.evaluate("fakeCloud.calls.save") == 0 and rows(pg)[1]["text"] == "Текст"
    done(ctx, pg)


@SIZES
def test_new_outline(browser, base_url, size):
    ctx, pg = start(browser, base_url, size)
    pg.locator(".home-top .btn.primary").click()
    pg.wait_for_selector(".meta-sheet")
    assert pg.locator(".meta-sheet .author-field .dtext").inner_text() == "Иван Петров"
    assert pg.locator(".meta-sheet .field .lbl").all_inner_texts() == ["НАЗВАНИЕ", "ДАТА", "АВТОР"]   # серия и фон — дело автора и редактора
    pg.locator(".meta-sheet input").first.fill("Вера")
    pg.locator(".meta-sheet .btn.primary").click()
    ready(pg)
    pg.locator(".rows .ln.t").first.click(position={"x": 4, "y": 12})
    pg.wait_for_selector("#opts:not([hidden])")
    pg.keyboard.type("Слава Богу!")
    pg.wait_for_function("Object.values(fakeCloud.db().sermons).some(s => s.owner === 'ivan@x.pl' && s.meta.title === 'Вера' && !s.blocks.length && s.settings.lead === 'Слава Богу!')", timeout=9000)
    back(pg)
    assert texts(pg, ".card-wrap .scard-title") == ["Вера"]
    done(ctx, pg)


# ----- Прокрутка на телефоне (замечание Виталия 26 декабря): лист не уезжает из-под пальцев -----
LONG = " ".join(["Милость превозносится над судом, и об этом говорит вся глава."] * 45)   # абзац выше экрана
top_of = lambda pg: pg.evaluate("Math.round(document.querySelector('.scr').scrollTop)")


def caret_y(pg):
    """Верх буквы перед курсором и границы листа (место самого курсора движки сообщают не всегда)."""
    return pg.evaluate("""() => { const s = getSelection(), r = document.createRange(); r.setStart(s.focusNode, Math.max(0, s.focusOffset - 1)); r.setEnd(s.focusNode, Math.max(1, s.focusOffset));
      const g = r.getBoundingClientRect(), w = document.querySelector('.scr').getBoundingClientRect(); return [g.top, w.top, w.bottom]; }""")


def aim(pg, i, off, y=250):
    """Курсор в строку i на место off, лист прокручен так, что он на высоте y."""
    put(pg, i, off)
    pg.evaluate("y => { const s = getSelection(), r = document.createRange(); r.setStart(s.focusNode, s.focusOffset - 1); r.setEnd(s.focusNode, s.focusOffset); document.querySelector('.scr').scrollTop += r.getBoundingClientRect().top - y; }", y)
    pg.wait_for_timeout(80)


@pytest.mark.parametrize("size", [IPHONE, ANDROID], ids=["iphone", "android"])
def test_typing_inside_long_text_does_not_scroll(browser, base_url, size):
    ctx, pg = sheet(browser, base_url, size, LONG, LONG, LONG)
    bad = []
    for off in list(range(700, 780, 7)) + [1500]:
        aim(pg, 2, off)
        was = top_of(pg)
        pg.keyboard.type("а")
        pg.wait_for_timeout(40)
        if abs(top_of(pg) - was) > 2:
            bad.append((off, top_of(pg) - was))
        pg.keyboard.press("Backspace")
        pg.wait_for_timeout(40)
    assert not bad, bad
    done(ctx, pg)


@pytest.mark.parametrize("size", [IPHONE, ANDROID], ids=["iphone", "android"])
def test_reading_away_from_caret_is_not_interrupted(browser, base_url, size):
    """Вставили текст (курсор в конце), листаем вверх; полоска подсказок над клавиатурой появилась и пропала — лист на месте."""
    ctx, pg = sheet(browser, base_url, size, "", "хвост")
    put(pg, 1, 0)
    pg.evaluate("""t => { const d = new DataTransfer(); d.setData('text/plain', t); document.querySelector('.rows').dispatchEvent(new ClipboardEvent('paste', { clipboardData:d, bubbles:true, cancelable:true })); }""", "\n".join([LONG] * 4))
    pg.wait_for_timeout(200)
    v = size["viewport"]
    pg.evaluate("() => { document.querySelector('.scr').scrollTop = 600; }")
    pg.wait_for_timeout(80)
    was = top_of(pg)
    for h in (v["height"] - 45, v["height"], v["height"] - 90):
        pg.set_viewport_size({"width": v["width"], "height": h})
        pg.wait_for_timeout(150)
        assert abs(top_of(pg) - was) <= 2, (h, was, top_of(pg))
    done(ctx, pg)


@pytest.mark.parametrize("size", [IPHONE, ANDROID], ids=["iphone", "android"])
def test_keyboard_keeps_caret_in_long_text_visible(browser, base_url, size):
    """Клавиатура выехала на место курсора — лист поднимается ровно до него, а не до конца абзаца."""
    ctx, pg = sheet(browser, base_url, size, LONG, LONG, LONG)
    v = size["viewport"]
    aim(pg, 2, 900, y=v["height"] - 120)
    was = top_of(pg)
    pg.set_viewport_size({"width": v["width"], "height": v["height"] - 340})
    pg.wait_for_timeout(200)
    y, a, b = caret_y(pg)
    assert a < y < b - 20 and 0 < top_of(pg) - was < 340, (y, a, b, was, top_of(pg))
    done(ctx, pg)
