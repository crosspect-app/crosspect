"""Работа редактора (этапы 7, 7.2 и 7.3): статусы «В работе» и «Готов», «доработать» только у редактора
(editor/state, вне замка), автосохранение, «автор», исчерпанный запас базы. Облако подменено: tests/fixtures/fake_cloud.js."""
import pytest

from conftest import cloud_page, set_status, st_label
from test_cloud import ADMIN, IVAN, MEMBERS, rec
from test_lock import open_sermon, start_edit, db_eval, status
from test_ui71 import menu_items


def full(id="s1", title="Вера", owner="ivan@x.pl", st="draft"):
    r = rec(id, title, owner=owner)
    r["status"] = st
    r["blocks"] = [{"id": "b1", "type": "splash", "speech": "привет"},
                   {"id": "b2", "type": "thesis", "text": "Мысль", "speech": "<b>раз</b>"},
                   {"id": "b3", "type": "image", "desc": "Фото"}]
    return r


def flags(page):
    return page.evaluate("fakeCloud.db().flags && fakeCloud.db().flags.s1 || {}")


def todo(page):
    return page.evaluate("state.blocks.map(b => b.todo)")


# ---------- статус (этап 11.6: «В работе» и «Готов» — только сигнал редактору, прав не меняет) ----------

def test_author_switches_status_while_editing(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=IVAN, members=MEMBERS, sermons={"s1": full()})
    page.wait_for_selector(".scard")
    assert "В работе" in page.inner_text(".scard")
    open_sermon(page, "s1")
    assert st_label(page) == "В работе" and "null" not in page.inner_text(".topbar")
    page.locator(".topbar .stdrop").click()
    assert [b.strip() for b in page.locator(".dd-list button").all_inner_texts()] == ["В работе", "Готов"]
    page.keyboard.press("Escape")
    start_edit(page)
    page.evaluate("state.blocks[1].speech = 'дописал'; change()")
    # статус — обычная правка: режим не меняется, в облако он уходит вместе с текстом
    saves = page.evaluate("fakeCloud.calls.save")
    set_status(page, "Готов")
    assert st_label(page) == "Готов"
    assert page.evaluate("ed.mode") == "edit" and page.evaluate("fakeCloud.calls.save") == saves, "отдельной записи нет"
    page.wait_for_function("fakeCloud.db().sermons.s1.status === 'submitted'", timeout=10000)
    assert page.evaluate("fakeCloud.db().sermons.s1.blocks[1].speech") == "дописал"
    assert page.evaluate("fakeCloud.db().sermons.s1.lock.email") == "ivan@x.pl"   # правка не закрылась
    # правка готовой презентации статус не сбрасывает
    page.evaluate("state.blocks[1].speech = 'другое'; change()")
    page.keyboard.press("Control+s")
    page.wait_for_function("fakeCloud.db().sermons.s1.blocks[1].speech === 'другое'")
    assert page.evaluate("fakeCloud.db().sermons.s1.status") == "submitted" and st_label(page) == "Готов"
    # и обратно — тоже без ограничений
    set_status(page, "В работе")
    page.get_by_role("button", name="Сохранить", exact=True).click()
    page.wait_for_function("ed.mode === 'view' && fakeCloud.db().sermons.s1.status === 'draft'")
    assert not page.evaluate("fakeCloud.calls.status"), "отдельная запись статуса в правке не нужна"
    assert st_label(page) == "В работе"
    assert not page.errors, page.errors
    ctx.close()


def test_status_is_not_undone(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=MEMBERS, sermons={"s1": full()})
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    start_edit(page)
    page.evaluate("state.blocks[1].speech = 'раз'; change()")
    set_status(page, "Готов")
    page.keyboard.press("Control+z")
    assert page.evaluate("state.blocks[1].speech") != "раз"
    assert st_label(page) == "Готов"
    ctx.close()


@pytest.mark.parametrize("st", ["submitted", "work", "done", "ready"])
def test_ready_locks_nothing_for_the_author(browser, base_url, st):
    """Статусы, которые раньше закрывали автору правку, видны как «Готов»; править, убирать и копировать можно. В базе они остаются как были."""
    ctx, page = cloud_page(browser, base_url, user=IVAN, members=MEMBERS, sermons={"s1": full(st=st)})
    page.wait_for_selector(".scard")
    assert "Готов" in page.inner_text(".scard") and page.evaluate("fakeCloud.db().sermons.s1.status") == st
    open_sermon(page, "s1")
    assert st_label(page) == "Готов"
    assert status(page) == "" and page.locator(".topbar .lockbadge").count() == 0
    assert "Сделать копию" in menu_items(page)
    start_edit(page)
    page.evaluate("state.blocks[1].speech = 'снова правлю'; change()")
    page.keyboard.press("Control+s")
    page.wait_for_function("fakeCloud.db().sermons.s1.blocks[1].speech === 'снова правлю'")
    assert page.evaluate("fakeCloud.db().sermons.s1.status") == st   # правка статус не переписывает
    assert not page.errors, page.errors
    ctx.close()


def test_editor_takes_while_author_edits_rescues_copy(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=IVAN, members=MEMBERS, sermons={"s1": full()})
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    start_edit(page)
    page.evaluate("state.meta.title = 'Мои правки'; change()")   # ещё не ушло в облако
    # редактор забирает правку и ставит «Готов»
    db_eval(page, "r.lock = { email:'admin@x.pl', name:'Админ', at:Date.now() + 999999, beat:Date.now() + 999999 }; r.status = 'submitted'")
    page.wait_for_selector(".sheet[aria-label='Правку забрали']")
    copy = [r for k, r in page.evaluate("fakeCloud.db().sermons").items() if k != "s1"]
    assert len(copy) == 1 and copy[0]["meta"]["title"] == "Мои правки (копия)" and copy[0]["status"] == "draft"
    page.get_by_role("button", name="Понятно").click()
    assert st_label(page) == "Готов"
    assert page.locator("#app").get_by_role("button", name="Редактировать", exact=True).is_disabled()   # сейчас правит другой
    ctx.close()


def test_other_authors_sermon_shows_status_only(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=IVAN, members=MEMBERS, sermons={"s1": full(owner="petr@x.pl", st="submitted")})
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    assert not page.locator(".topbar .stdrop").count()
    assert page.locator(".topbar .stchip").inner_text() == "Готов"
    ctx.close()


def test_new_sermon_is_in_work(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=IVAN, members=MEMBERS)
    page.wait_for_selector(".home-top")
    page.evaluate("newSermon()")
    page.wait_for_selector(".sheet[aria-label='О проповеди']")
    page.evaluate("closeSettings(true)")   # этап 10.1.3: без автора окно не закрыть — закрываем без проверки
    assert st_label(page) == "В работе"
    page.evaluate("state.meta.title = 'Новая'; change()")
    page.keyboard.press("Control+s")
    page.wait_for_function("Object.values(fakeCloud.db().sermons).some(r => r.meta.title === 'Новая' && r.status === 'draft')")
    ctx.close()


# ---------- доработать ----------

def test_speaker_sees_todo_but_cannot_set_it(browser, base_url):
    """Этап 9.7: отметки «доработать» автор видит (лента, счётчик), но кнопки у него нет."""
    ctx, page = cloud_page(browser, base_url, user=IVAN, members=MEMBERS, sermons={"s1": full()})
    page.evaluate("() => { const db = fakeCloud.db(); db.flags = { s1:{ b3:{ t:1 } } }; fakeCloud.put(db); }")
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    start_edit(page)
    for i in range(3):
        page.locator(".film .st").nth(i).click()
        assert not page.locator(".stage-bar .btn.todo").count()
        assert not page.locator(".editor-box").count()
    assert page.locator(".film .st.todo").count() == 1
    assert "1 доработать" in page.inner_text("#film-count")
    assert not page.errors, page.errors
    ctx.close()


def test_editor_sets_todo_outside_lock(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=MEMBERS, sermons={"s1": full()})
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    assert page.evaluate("readOnly()")
    assert todo(page) == [False, False, False]   # сама отметка не ставится, и у картинки тоже
    assert "доработать" not in page.inner_text("#film-count")
    page.locator(".film .st").nth(1).click()
    page.locator(".stage-bar .btn.todo").click()   # в просмотре, замок не нужен
    assert todo(page) == [False, True, False]
    assert page.evaluate("fakeCloud.db().sermons.s1.lock") is None
    page.wait_for_function("fakeCloud.db().flags && fakeCloud.db().flags.s1 && fakeCloud.db().flags.s1.b2")
    assert flags(page)["b2"]["t"] == 1
    assert page.evaluate("fakeCloud.calls.save") == 0   # проповедь не записывалась
    # переоткрыть: отметки на месте и в ленте, и на кнопке над слайдом (в боковой панели отметки больше нет)
    page.evaluate("navigate('#list')")
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    assert todo(page) == [False, True, False]
    assert page.locator(".film .st.todo").count() == 1
    page.locator(".film .st").nth(1).click()
    assert page.locator(".stage-bar .btn.todo.on").is_visible()
    assert page.locator(".side .editor-box").count() == 0
    assert not page.errors, page.errors
    ctx.close()


def test_todo_is_not_stored_in_the_sermon(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=MEMBERS, sermons={"s1": full()})
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    page.locator(".film .st").nth(2).click()
    page.locator(".stage-bar .btn.todo").click()
    start_edit(page)
    page.evaluate("state.blocks[1].speech = 'x'; change()")
    page.keyboard.press("Control+s")
    page.wait_for_function("fakeCloud.db().sermons.s1.blocks[1].speech === 'x'")
    assert page.evaluate("fakeCloud.db().sermons.s1.blocks.some(b => 'todo' in b || 'done' in b)") is False
    assert todo(page) == [False, False, True]   # редактору отметка видна по-прежнему
    ctx.close()


def test_todo_never_comes_back_by_itself(browser, base_url):
    """25 декабря 2026: отметку ставит только редактор. Снял — правки автора и свои её не возвращают, старая подпись (s) не читается."""
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=MEMBERS, sermons={"s1": full()})
    page.evaluate("() => { const db = fakeCloud.db(); db.flags = { s1:{ b2:{ t:0, s:'старая' }, b3:{ t:1, s:'старая' } } }; fakeCloud.put(db); }")
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    assert todo(page) == [False, False, True]
    page.locator(".film .st").nth(2).click()
    page.locator(".stage-bar .btn.todo").click()
    assert todo(page) == [False, False, False]
    page.wait_for_function("fakeCloud.db().flags.s1.b3.t === 0")
    db_eval(page, "r.blocks[2].desc = 'Другое фото'; r.updatedAt += 5000")   # правка автора
    page.wait_for_function("state.blocks[2].desc === 'Другое фото'", timeout=10000)
    assert todo(page) == [False, False, False]
    start_edit(page)
    page.evaluate("state.blocks[2].desc = 'Поправил сам'; change()")
    page.keyboard.press("Control+s")
    page.wait_for_function("fakeCloud.db().sermons.s1.blocks[2].desc === 'Поправил сам'")
    page.get_by_role("button", name="Сохранить", exact=True).click()
    page.wait_for_function("ed.mode === 'view'")
    page.reload()   # адрес #s=s1 открывает проповедь сам
    page.wait_for_function("state && state.id === 's1' && screen === 'sermon' && ed.id === 's1' && !ed.busy")
    assert todo(page) == [False, False, False]
    assert not page.errors, page.errors
    ctx.close()


def test_only_todo_filter(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=MEMBERS, sermons={"s1": full()})
    page.evaluate("() => { const db = fakeCloud.db(); db.flags = { s1:{ b3:{ t:1 } } }; fakeCloud.put(db); }")
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    assert page.locator(".film .st").count() == 3
    page.locator("#film-count .film-todo").click()
    assert page.locator(".film .st").count() == 1
    page.locator("#film-count .film-todo").click()
    assert page.locator(".film .st").count() == 3
    page.locator("#film-count .film-todo").click()
    page.locator(".film .st").click()   # единственный слайд в ленте — картинка
    page.locator(".stage-bar .btn.todo").click()   # сняли последнюю отметку: лента сама показывает всё
    assert page.locator(".film .st").count() == 3
    assert "доработать" not in page.inner_text("#film-count")
    ctx.close()


def test_no_synced_flags_for_speaker_even_if_stored(browser, base_url):
    """Отметки лежат там, где спикер их прочитать не может; в «облаке» у него их просто нет"""
    ctx, page = cloud_page(browser, base_url, user=IVAN, members=MEMBERS, sermons={"s1": full()})
    page.wait_for_selector(".scard")
    assert page.evaluate("CROSSPECT_FAKE_API.getFlags('sp1', 's1')") == {}
    ctx.close()


# ---------- автосохранение и запас базы ----------

def test_autosave_default_is_thirty_seconds(browser, base_url):
    ctx = browser.new_context()   # без подмены облака: форма как у людей
    pg = ctx.new_page()
    pg.goto(base_url + "/index.html")
    pg.wait_for_selector(".topbar", state="attached")   # на экране входа шапка скрыта (с 14.11)
    assert pg.evaluate("AUTOSAVE_MS") == 30000
    ctx.close()


def test_quota_exhausted_keeps_edits_in_browser(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=MEMBERS, sermons={"s1": full()})
    page.wait_for_selector(".scard")
    open_sermon(page, "s1")
    start_edit(page)
    page.evaluate("localStorage.setItem('fake-quota', '1')")
    page.evaluate("state.blocks[1].speech = 'в запас'; change()")
    page.wait_for_function("ed.quota === true", timeout=10000)
    assert "исчерпала лимит на сегодня" in status(page)
    assert "исчерпала бесплатный лимит" in page.inner_text(".toast")
    assert "нет прав" not in status(page).lower()
    assert page.evaluate("JSON.parse(localStorage.getItem('swp-sermon:s1')).blocks[1].speech") == "в запас"
    assert page.evaluate("fakeCloud.db().sermons.s1.blocks[1].speech") == "<b>раз</b>"
    # запас обновился — Ctrl+S пробует сразу
    page.evaluate("localStorage.removeItem('fake-quota')")
    page.keyboard.press("Control+s")
    page.wait_for_function("fakeCloud.db().sermons.s1.blocks[1].speech === 'в запас'", timeout=10000)
    assert page.evaluate("ed.quota") is False
    ctx.close()


# ---------- «автор» вместо «спикер» (этап 7.3) ----------

def test_role_is_called_author(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=IVAN, members=MEMBERS, sermons={"s1": full(owner="admin@x.pl")})
    page.wait_for_selector(".scard")
    assert "автор" in page.locator(".who").inner_text()
    assert "автор" in page.locator(".topbar input[type=search]").get_attribute("placeholder")
    open_sermon(page, "s1")
    assert "другого автора" in status(page)
    assert "спикер" not in page.inner_text("body").lower()
    ctx.close()


def test_no_speaker_word_anywhere(browser, base_url):
    """Слова «спикер» нет ни на главной, ни в проповеди, ни в окне «О проповеди», ни в подсказках"""
    ctx, page = cloud_page(browser, base_url, user=ADMIN, members=MEMBERS, sermons={"s1": full()})
    page.wait_for_selector(".scard")
    texts = [page.inner_text("body")]
    open_sermon(page, "s1")
    start_edit(page)
    texts.append(page.inner_text("body"))
    page.evaluate("openMeta()")
    page.wait_for_selector(".sheet[aria-label='О проповеди']")
    texts.append(page.inner_text(".sheet[aria-label='О проповеди']"))
    assert page.locator(".sheet[aria-label='О проповеди'] .lbl", has_text="Автор").count() == 1
    page.evaluate("closeSettings()")
    page.evaluate("openSlidesCfg()")
    texts.append(page.inner_text(".sheet.scfg"))
    texts.append(page.evaluate("[...document.querySelectorAll('[title],[aria-label],[placeholder]')].map(e => [e.title, e.getAttribute('aria-label'), e.placeholder].join(' ')).join(' ')"))
    for t in texts:
        assert "спикер" not in t.lower(), t[:200]
    ctx.close()
