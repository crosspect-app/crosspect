"""Этап 11.2: «Конспекты» — роль «Проповедник», экран выбора, список, создание, корзина, просмотр. В двух размерах: компьютер и телефон."""
import datetime
import re

import pytest

from conftest import ME, ROOT, cloud_page

WEB = {"viewport": {"width": 1080, "height": 800}}
TEL = {"viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True, "device_scale_factor": 2}
SIZES = pytest.mark.parametrize("size", [WEB, TEL], ids=["web", "tel"])
IVAN = {"email": "ivan@x.pl", "name": "Ivan P"}
SPEAKER = {"ivan@x.pl": {"role": "speaker", "firstName": "Иван", "lastName": "Петров"}}
YEAR = datetime.date.today().year


def outline(id, title="Сеятель и почва", owner="ivan@x.pl", status="work", date=f"{YEAR}-11-15", rows=None, **kw):
    return dict({"id": id, "v": 1, "title": title, "date": date, "firstName": "Иван", "lastName": "Петров", "status": status, "owner": owner, "rev": 1,
                 "rows": rows or [{"id": "r1", "type": "splash"}], "createdAt": 1000, "updatedAt": 1000}, **kw)


def start(browser, base_url, size, user=IVAN, members=None, outlines=None, hash="", spaces=None, extra=None, **kw):
    """Страница «Конспекты» на поддельном облаке. outlines — конспекты первого пространства ({id: запись})."""
    ctx, pg = cloud_page(browser, base_url, user=user, members=SPEAKER if members is None else members, spaces=spaces, hash="#", **size, **kw)
    if outlines or extra:
        pg.evaluate("d => { const db = JSON.parse(localStorage.getItem('fake-cloud')); Object.assign(db, d); localStorage.setItem('fake-cloud', JSON.stringify(db)); }",
                    dict(extra or {}, outlines={o["id"]: o for o in outlines or []}))
    pg.goto(base_url + "/outlines/index.html" + hash)
    return ctx, pg


def texts(pg, sel):
    return [t.replace("\xa0", " ") for t in pg.locator(sel).all_inner_texts()]


def fits(pg):
    """Страница не шире экрана, кнопки и ссылки не ниже 36 px, поля — от 16 px."""
    bad = pg.evaluate("""() => {
      const out = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push('ширина ' + document.documentElement.scrollWidth);
      document.querySelectorAll('button,a,input,select').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && !e.matches('.gate-mail') && r.height < 36) out.push(e.className + ' ' + r.height); if (r.width && (r.right > innerWidth + 1 || r.left < -1)) out.push(e.className + ' за краем'); });
      document.querySelectorAll('input,select').forEach(e => { if (parseFloat(getComputedStyle(e).fontSize) < 16) out.push(e.name + ' мелкий'); });
      document.querySelectorAll('[title]').forEach(e => out.push('подсказка ' + e.title));
      return out; }""")
    assert not bad, bad


def clean(pg):
    """Ошибок скриптов нет. Не в счёт: WebKit не знает interactive-widget (нужен Android), Firefox жалуется на шрифты, не успевшие загрузиться до ухода со страницы."""
    bad = [e for e in pg.errors if "interactive-widget" not in e and "downloadable font" not in e]
    assert not bad, bad


def done(ctx, pg):
    clean(pg)
    ctx.close()


@SIZES
@pytest.mark.parametrize("hash", ["#", "#list", "#s=s1&sp=sp1"])
def test_speaker_goes_straight_to_own_outlines(browser, base_url, size, hash):
    ctx, pg = cloud_page(browser, base_url, user=IVAN, members=SPEAKER, hash=hash, **size)
    pg.wait_for_url("**/outlines/")
    # страница отдаётся по адресу папки: общие файлы подключаются
    pg.wait_for_selector("#new")
    assert texts(pg, ".msg") == ["Конспектов пока нет"]
    assert pg.evaluate("fakeCloud.calls.list") == 0   # список презентаций не запрашивался
    fits(pg)
    pg.locator(".user").click()
    assert texts(pg, ".menu [role=menuitem]") == ["Библия", "Выйти"]
    fits(pg)
    done(ctx, pg)


@SIZES
def test_create_outline_name_from_people(browser, base_url, size):
    ctx, pg = start(browser, base_url, size)
    pg.locator("#new").click()
    d = pg.locator("dialog")
    assert texts(pg, "dialog .fld:visible span, dialog .lbl") == ["Название", "Дата"]   # имя и фамилия есть в «Людях», пространство одно
    assert pg.locator(".date-chip").count() == 3 and "ближайшее" in pg.locator(".date-chip.on").inner_text()
    sunday = datetime.date.fromisoformat(pg.evaluate("sundaysAhead(3)[0]"))
    assert sunday.weekday() == 6 and 0 <= (sunday - datetime.date.today()).days < 8
    fits(pg)
    d.locator("[type=submit]").click()
    assert texts(pg, "dialog .err") == ["Укажите название"]
    pg.locator("[name=title]").fill("Сеятель и почва")
    second = pg.evaluate("sundaysAhead(3)[1]")
    pg.locator(".date-chip").nth(1).click()
    d.locator("[type=submit]").click()
    pg.wait_for_selector(".doc-t")
    assert re.fullmatch(r"#o=\w+&sp=sp1", pg.evaluate("location.hash"))
    assert pg.locator("dialog").count() == 0
    assert pg.locator(".doc-t").inner_text() == "Сеятель и почва" and "Иван Петров" in pg.locator(".doc-sub").inner_text()
    o = list(pg.evaluate("fakeCloud.db().outlines").values())[0]
    assert (o["firstName"], o["lastName"], o["status"], o["owner"], o["rev"], o["date"]) == ("Иван", "Петров", "work", "ivan@x.pl", 1, second)
    assert [r["type"] for r in o["rows"]] == ["splash", "text"]
    if size is TEL:   # на компьютере размеры кнопок листа — из прототипа
        fits(pg)
    pg.reload()   # адрес конспекта открывает его же
    pg.wait_for_selector(".doc-t")
    pg.locator(".back").click()
    pg.wait_for_selector(".list")
    assert texts(pg, ".r-t") == ["Сеятель и почва"] and texts(pg, ".list .chip") == ["В работе"]
    done(ctx, pg)


@SIZES
def test_list_order_status_and_trash(browser, base_url, size):
    ctx, pg = start(browser, base_url, size, outlines=[
        outline("a", "Старая", date=f"{YEAR}-01-04"), outline("b", "Новая", status="ready", date=f"{YEAR}-12-27"),
        outline("p", "Чужая", owner="petr@x.pl", status="ready"), outline("t", "Лежит", deletedAt=int(datetime.datetime.now().timestamp() * 1000))])
    pg.wait_for_selector(".list")
    assert texts(pg, ".r-t") == ["Новая", "Старая"] and texts(pg, ".list .chip") == ["Готово", "В работе"]
    assert "27 декабря" in texts(pg, ".r-d")[0] and str(YEAR) not in texts(pg, ".r-d")[0]
    fits(pg)
    pg.locator("li[data-id=a] .icon").click()
    pg.wait_for_selector(".toast")
    assert texts(pg, ".r-t") == ["Новая"] and texts(pg, ".toast span") == ["«Старая» в корзине"]
    assert texts(pg, ".top a.btn")[0].strip() == "Корзина · 2"
    pg.locator(".toast button").click()
    pg.wait_for_selector("li[data-id=a]")
    pg.locator("li[data-id=a] .icon").click()
    pg.wait_for_selector("li[data-id=a]", state="detached")
    pg.locator(".top a.btn").click()
    pg.wait_for_selector(".t-row")
    assert sorted(texts(pg, ".r-t")) == ["Лежит", "Старая"] and "удалится" in texts(pg, ".r-d")[0]
    fits(pg)
    pg.locator("li[data-id=a] .btn", has_text="Восстановить").click()
    pg.wait_for_selector("li[data-id=a]", state="detached")
    pg.locator("li[data-id=t] .btn.danger").click()
    assert "Вернуть этот конспект будет нельзя" in pg.locator("dialog").inner_text()
    fits(pg)
    pg.locator("dialog .btn", has_text="Отмена").click()
    assert "t" in pg.evaluate("fakeCloud.db().outlines")
    pg.locator("li[data-id=t] .btn.danger").click()
    pg.locator("dialog .btn.danger").click()
    pg.wait_for_selector("li[data-id=t]", state="detached")
    pg.wait_for_selector("dialog", state="detached")
    assert texts(pg, ".msg") == ["Корзина пуста"]
    db = pg.evaluate("fakeCloud.db().outlines")
    assert sorted(db) == ["a", "b", "p"] and "deletedAt" not in db["a"]
    done(ctx, pg)


@SIZES
def test_open_outline_rows_and_status(browser, base_url, size):
    rows = [{"id": "1", "type": "splash"}, {"id": "2", "type": "text", "text": "Доброе утро, церковь!"},
            {"id": "3", "type": "scripture", "lang": "ru", "book": 41, "chapter": 4, "sel": [3, 4], "verses": [{"num": "3", "text": "слушайте"}, {"num": "4", "text": "и когда сеял"}]},
            {"id": "4", "type": "quote", "text": "Мысль", "first": "Чарльз", "last": "Сперджен"}, {"id": "5", "type": "note", "text": "Выключить свет"}]
    ctx, pg = start(browser, base_url, size, outlines=[outline("a", rows=rows)], hash="#o=a&sp=sp1")
    pg.wait_for_selector(".doc-t")
    body = pg.locator(".doc").inner_text()
    for t in ("Марка 4:3–4", "слушайте", "ВЫКЛЮЧИТЬ СВЕТ", "Заставка"):
        assert t in body
    assert pg.locator(".nt .ntag").get_attribute("data-l") == "Оператору" and rows[4]["text"] == "Выключить свет"   # заглавные — только на виде
    assert pg.locator("[data-f=last]").input_value() == "Сперджен"
    if size is TEL:
        fits(pg)
    pg.locator(".st [data-st=ready]").click()
    pg.wait_for_function("fakeCloud.db().outlines.a.status === 'ready'")
    assert pg.locator(".st [aria-pressed=true]").inner_text() == "Готово"
    assert pg.evaluate("fakeCloud.db().outlines.a.rev") == 2
    # другое устройство сменило статус и текст — видно сразу
    pg.evaluate("() => { const d = fakeCloud.db(); Object.assign(d.outlines.a, { status:'work', title:'Другое', rev:3 }); fakeCloud.put(d); }")
    pg.wait_for_function("document.querySelector('.doc-t').textContent === 'Другое'")
    assert pg.locator(".st [aria-pressed=true]").inner_text() == "В работе"
    # без связи статус ждёт вместе с остальными правками (этап 11.3)
    pg.evaluate("localStorage.setItem('fake-offline', '1')")
    pg.locator(".st [data-st=ready]").click()
    pg.wait_for_selector(".toast")
    assert "Нет связи" in texts(pg, ".toast")[0] and pg.locator(".st [aria-pressed=true]").inner_text() == "Готово"
    pg.evaluate("localStorage.removeItem('fake-offline'); window.dispatchEvent(new Event('online'))")
    pg.wait_for_function("fakeCloud.db().outlines.a.status === 'ready'")
    # конспект убрали в корзину на другом устройстве
    pg.evaluate("() => { const d = fakeCloud.db(); d.outlines.a.deletedAt = Date.now(); fakeCloud.put(d); }")
    pg.wait_for_selector("#new")
    assert "в корзине" in texts(pg, ".toast")[0] and pg.evaluate("location.hash") == ""
    done(ctx, pg)


def test_foreign_outline_only_ready_and_only_for_editor(browser, base_url):
    people = {"admin@x.pl": {"role": "editor"}, "ivan@x.pl": {"role": "speaker"}, "anna@x.pl": {"role": "preacher", "firstName": "Анна", "lastName": "Л"}}
    docs = [outline("w", owner="petr@x.pl"), outline("r", owner="petr@x.pl", status="ready")]
    for user, ok in ((ME, True), (IVAN, False), ({"email": "anna@x.pl", "name": "Анна"}, False)):
        ctx, pg = start(browser, base_url, WEB, user=user, members=people, outlines=docs, hash="#o=w&sp=sp1", admins=())
        pg.wait_for_selector(".toast")
        assert "не открыть" in texts(pg, ".toast")[0]
        assert texts(pg, ".msg") == ["Конспектов пока нет"]   # чужих в своём списке нет ни у кого
        pg.evaluate("location.hash = '#o=r&sp=sp1'")
        if ok:
            pg.wait_for_selector(".doc-t")
            assert pg.locator(".st").count() == 0 and pg.locator(".hd .chip").inner_text() == "Готово"   # чужой только читают
        else:
            pg.wait_for_function("location.hash === ''")
        done(ctx, pg)


def test_two_spaces_choice_and_missing_name(browser, base_url):
    second = {"sp2": {"space": {"id": "sp2", "name": "Краков", "settings": {}}, "members": {"ivan@x.pl": {"role": "speaker"}}, "sermons": {},
                      "outlines": {"k": outline("k", "Из Кракова")}},
              "sp3": {"space": {"id": "sp3", "name": "Оператор тут", "settings": {}}, "members": {"ivan@x.pl": {"role": "operator"}}, "sermons": {}}}
    for size in (WEB, TEL):
        ctx, pg = start(browser, base_url, size, outlines=[outline("a")], spaces=second)
        pg.wait_for_selector("li[data-id=k]")
        assert sorted(texts(pg, ".r-sp")) == ["Краков", "Слово веры · тест"]
        fits(pg)
        pg.locator("#new").click()
        assert sorted(texts(pg, "dialog option")) == ["Краков", "Слово веры · тест"]
        pg.locator("dialog select").select_option("sp1")
        assert pg.locator("[name=first]").is_visible() is False
        pg.locator("dialog select").select_option("sp2")   # там имя в «Людях» не заполнено
        pg.locator("[name=title]").fill("Вера")
        pg.locator("dialog [type=submit]").click()
        assert texts(pg, "dialog .err") == ["Укажите имя и фамилию"]
        fits(pg)
        pg.locator("[name=first]").fill("Иван")
        pg.locator("[name=last]").fill("Петров")
        pg.keyboard.press("Enter")
        pg.wait_for_selector(".doc-t")
        assert len(pg.evaluate("fakeCloud.db().spaces.sp2.outlines")) == 2 and "sp=sp2" in pg.evaluate("location.hash")
        done(ctx, pg)


def test_no_connection_is_not_an_empty_list(browser, base_url):
    """Пустая копия из браузера без ответа базы — это «Нет связи», а не «Конспектов пока нет»; связь появилась — список на месте."""
    ctx, pg = start(browser, base_url, WEB, outlines=[outline("a")])
    pg.wait_for_selector(".list")
    pg.evaluate("() => { const f = AUTH.api.watchOutlines; AUTH.api.watchOutlines = (s, o, cb) => { cb([], { fromCache:true }); return () => {}; }; listenLists(); AUTH.api.watchOutlines = f; }")
    assert texts(pg, ".msg") == ["Загружаю…"]
    pg.wait_for_selector(".msg [role=alert]")
    assert "Нет связи" in texts(pg, ".msg p")[0] and "пока нет" not in pg.locator(".page").inner_text()
    pg.locator(".msg .btn").click()
    pg.wait_for_selector("li[data-id=a]")
    assert pg.locator(".msg").count() == 0
    done(ctx, pg)


def test_create_error_keeps_dialog(browser, base_url):
    ctx, pg = start(browser, base_url, WEB)
    pg.locator("#new").click()
    pg.locator("[name=title]").fill("Вера")
    pg.evaluate("localStorage.setItem('fake-offline', '1')")
    pg.keyboard.press("Enter")
    pg.wait_for_function("document.querySelector('dialog .err').textContent !== ''")
    assert pg.locator("[name=title]").input_value() == "Вера" and pg.locator("dialog [type=submit]").is_enabled()
    pg.keyboard.press("Escape")
    pg.wait_for_selector("dialog", state="detached")
    done(ctx, pg)


@SIZES
def test_three_windows_and_back(browser, base_url, size):
    for role in ("editor", "preacher"):
        ctx, pg = cloud_page(browser, base_url, user=IVAN, members={"ivan@x.pl": {"role": role, "firstName": "Иван", "lastName": "Петров"}}, hash="#", **size)
        pg.wait_for_selector(".pk-wins")
        assert texts(pg, ".pk-name span:first-child") == ["Библия", "Конспекты", "Презентации"]
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
        pg.locator(".pk-outlines").click()
        pg.wait_for_selector("#new")
        pg.locator(".user").click()
        assert texts(pg, ".menu [role=menuitem]") == ["Библия", "Презентации", "Выйти"]
        pg.keyboard.press("Escape")
        pg.locator(".hd .logo").click()
        pg.wait_for_selector(".pk-wins")
        done(ctx, pg)


def test_operator_has_no_outlines(browser, base_url):
    ctx, pg = start(browser, base_url, WEB, members={"ivan@x.pl": {"role": "operator"}})
    pg.wait_for_selector(".gate-card h1")
    assert pg.locator(".gate-card h1").inner_text() == "Нет доступа" and pg.evaluate("fakeCloud.calls.outlines") is None
    pg.goto(base_url + "/bible/index.html")
    pg.locator(".bt-user").click()
    assert "Конспекты" not in texts(pg, ".umenu")[0] and "Презентации" in texts(pg, ".umenu")[0]
    ctx.close()


def test_speaker_and_author_in_different_spaces(browser, base_url):
    """Проповедник в одном пространстве и автор в другом: в «Презентациях» только второе — и роль там автора, а не редактора."""
    second = {"sp2": {"space": {"id": "sp2", "name": "Краков", "settings": {}}, "members": {"ivan@x.pl": {"role": "preacher"}}, "sermons": {}}}
    ctx, pg = cloud_page(browser, base_url, user=IVAN, members=SPEAKER, spaces=second, hash="#list", **WEB)
    pg.wait_for_selector(".home-top")
    assert pg.evaluate("[cloud.spaces.map(s => s.id), cloud.role, canSpace()]") == [["sp2"], "preacher", False]
    done(ctx, pg)


def test_bible_menu_of_speaker(browser, base_url):
    ctx, pg = start(browser, base_url, WEB)
    pg.goto(base_url + "/bible/index.html")
    pg.locator(".bt-user").click()
    assert pg.locator(".umenu a").all_inner_texts() == ["Конспекты"]
    assert pg.locator(".umenu a").get_attribute("href") == "../outlines/" and pg.locator(".bt-logo").get_attribute("href") == "../outlines/"
    ctx.close()


def test_role_in_people_and_telegram(browser, base_url):
    people = {"admin@x.pl": {"role": "editor", "firstName": "Виталий", "lastName": "А", "tg": "vitaly_a"},
              "ivan@x.pl": {"role": "speaker", "firstName": "Иван", "lastName": "Петров", "tg": "ivan_petrov"}}
    ctx, pg = cloud_page(browser, base_url, user=ME, members=people, **WEB)
    pg.wait_for_selector(".home-top")
    pg.wait_for_function("cloud.people && cloud.people.length === 2")
    assert pg.evaluate("Object.values(ROLE_LABEL)") == ["Редактор", "Автор", "Проповедник", "Оператор"]
    assert pg.evaluate("tgGroups().map(g => [g.title, g.list.length])") == [["Проповедники", 1], ["Редакторы", 1]]
    assert pg.evaluate("PREACHERS.slice()") == ["Петров Иван"]   # проповедника можно выбрать автором презентации
    done(ctx, pg)


def test_space_with_outlines_is_not_deleted(browser, base_url):
    ctx, pg = start(browser, base_url, WEB, user=ME, members={}, outlines=[outline("a")])
    r = pg.evaluate("AUTH.api.deleteSpace('sp1').then(() => 'ok', e => [e.code, e.outlines])")
    assert r == ["not-empty", 1]
    done(ctx, pg)


def test_dark_theme_and_model(browser, base_url):
    ctx, pg = start(browser, base_url, dict(TEL, color_scheme="dark"))
    pg.wait_for_selector("#new")
    assert pg.evaluate("getComputedStyle(document.body).backgroundColor") == "rgb(23, 22, 20)"
    r = pg.evaluate("normOutline({ title:'x', rows:[{ type:'quote', text:5, last:'С' }, { type:'новое', data:{ a:1 } }] }).rows")
    assert [x["type"] for x in r] == ["splash", "quote", "новое"]   # заставка добавлена, незнакомая строка цела
    assert (r[1]["text"], r[1]["first"], r[1]["last"]) == ("", "", "С") and r[2]["data"] == {"a": 1}
    done(ctx, pg)


def test_conflict_between_two_devices(browser, base_url):
    """Основа для 11.3: запись со старым номером версии не затирает чужую правку, повтор той же записи — не конфликт."""
    ctx, pg = start(browser, base_url, WEB, outlines=[outline("a")])
    pg.wait_for_selector(".list")
    r = pg.evaluate("""async () => {
      const api = AUTH.api, a = normOutline(await api.outline('sp1', 'a')), b = normOutline(await api.outline('sp1', 'a'));
      a.title = 'С телефона'; const s = await api.saveOutline('sp1', a, a.rev);
      const again = await api.saveOutline('sp1', a, a.rev);
      b.title = 'С компьютера'; const e = await api.saveOutline('sp1', b, b.rev).then(() => null, e => [e.code, e.remote.title]);
      const f = await api.saveOutline('sp1', b, b.rev, { force:true });
      return [s.rev, again.rev, e, f.rev, f.title]; }""")
    assert r == [2, 2, ["conflict", "С телефона"], 3, "С компьютера"]
    done(ctx, pg)


def test_page_is_deployed_and_uses_same_sdk():
    ci = (ROOT / ".github" / "workflows" / "ci.yml").read_text("utf-8")
    assert re.search(r"cp -r [^\n]* outlines _site/", ci) and "_site/outlines/index.html" in ci
    ver = lambda p, name: re.search(name + r" = '([^']+)'", (ROOT / p).read_text("utf-8")).group(1)
    assert ver("outlines/ol-app.js", "OL_FIREBASE") == ver("js/cloud.js", "FIREBASE_VERSION")
    html = (ROOT / "outlines" / "index.html").read_text("utf-8")
    for f in sorted((ROOT / "outlines").glob("*.js")):
        assert html.count(f'src="{f.name}?v=__BUILD__"') == 1, f.name
