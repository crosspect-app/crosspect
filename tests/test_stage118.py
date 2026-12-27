"""Этап 11.8: один конспект вместо «конспекта» и «презентации» — перенос прежних конспектов, старый адрес, роли, телефон, обрыв связи, слова."""
import json
import re

import pytest

from conftest import ME, ROOT, cloud_page
from sheet_kit import ANDROID, IPHONE, IVAN, SPEAKER, TEL, WEB, YEAR, T, back, clean, done, offline, outline, put, ready, rows, saved, seed, sheet, start, texts
from test_bible import built  # noqa: F401  (тексты переводов: data/bible)

PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4nGP8z8Dwn4GBgQEADRMCAWwLrWgAAAAASUVORK5CYII="
PIC = {"img": PNG, "w": 2, "h": 2}
TWO = pytest.mark.parametrize("size", [WEB, IPHONE], ids=["web", "iphone"])
EVERY = ["Доброе утро, церковь!", {"type": "note", "text": "Свет\nпогромче"}, "Второй абзац", "", "После пустого",
         {"type": "scripture", "lang": "ru", "book": 41, "chapter": 4, "sel": [3, 4], "verses": [{"num": "3", "text": "слушайте: вот, вышел сеятель сеять;"}, {"num": "4", "text": "и, когда сеял"}]}, "О притче",
         {"type": "thesis", "text": "Бог сеет щедро,\nне выбирая"}, {"type": "quote", "text": "Вера от слышания", "first": "Чарльз", "last": "Сперджен"},
         {"type": "image", "text": "Поле в Галилее", "imageId": "pic1", "w": 2, "h": 2, "file": "поле.png"}, {"type": "image", "text": "Опишу потом"},
         {"type": "video", "text": "Ролик", "url": "https://youtu.be/abc"}, {"type": "video", "text": "Без ссылки", "url": ""}, {"type": "free", "text": "Карта\nпутешествий"},
         {"type": "новое", "text": "Незнакомая строка"}, {"type": "splash"}, "Конец", {"type": "note", "text": "Музыка"}]


def page(browser, base_url, outlines, size=WEB, user=IVAN, members=None, images=None, hash="#list", before=None, wait=True, extra=None, **kw):
    """Форма, в «облаке» которой уже лежат прежние конспекты. before — JS перед открытием (черновики, обрывы)."""
    ctx, pg = cloud_page(browser, base_url, user=user, members=SPEAKER if members is None else members, hash="#help", **size, **kw)
    pg.wait_for_function("cloudOn() && !MOVE.busy")
    pg.evaluate("""([d, js]) => { const db = fakeCloud.db(); Object.assign(db, d); localStorage.setItem('fake-cloud', JSON.stringify(db)); Object.keys(localStorage).filter(k => k.startsWith('swp-moved')).forEach(k => localStorage.removeItem(k)); if (js) (0, eval)(js); }""",
                [dict(extra or {}, outlines={o["id"]: o for o in outlines}, outlineImages=images or {}), before])
    pg.goto(base_url + "/index.html?1" + hash)
    if wait:
        moved(pg)
    return ctx, pg


def moved(pg):
    pg.wait_for_function("typeof MOVE !== 'undefined' && cloudOn() && MOVE.user && !MOVE.busy")


db = lambda pg: pg.evaluate("fakeCloud.db()")
titles = lambda pg: sorted([s["meta"]["title"], s["status"], bool(s.get("deletedAt"))] for s in db(pg)["sermons"].values())
note = lambda pg: [t for t in texts(pg, ".home-warn")]


def draft(o, base=1, baseC=None, sent=(), tab="t1", closed=True, at=5000):
    """Черновик прежней страницы, не ушедший в облако."""
    d = {"o": o, "base": base, "baseC": baseC, "sent": list(sent), "at": at, "closed": closed}
    return "localStorage.setItem('ol-draft|ivan@x.pl|sp1|%s|%s', %s);" % (o["id"], tab, json.dumps(json.dumps(d)))


# ---------- Перенос ----------

@TWO
def test_every_kind_of_row_is_moved(browser, base_url, size):
    src = outline("a", "Сеятель", status="ready", rows=T(*EVERY), rev=7)
    ctx, pg = page(browser, base_url, [src], size, images={"a": {"pic1": PIC}})
    d = db(pg)
    assert list(d["sermons"]) == ["m-ol-a"] and note(pg) == [] and pg.locator(".toast").count() == 0
    s = d["sermons"]["m-ol-a"]
    assert (s["status"], s["owner"], s["meta"]) == ("submitted", "ivan@x.pl", {"title": "Сеятель", "date": f"{YEAR}-11-15", "firstName": "Иван", "lastName": "Петров"})
    b = s["blocks"]
    assert [x["type"] for x in b] == ["splash", "note", "scripture", "thesis", "quote", "image", "image", "video", "video", "free", "splash", "note"]
    assert b[0]["speech"] == "Доброе утро, церковь!<br><br>Второй абзац<br><br><br><br>После пустого" and b[1]["text"] == "Свет\nпогромче" and b[1]["at"] == {"s": b[0]["id"], "n": 1}
    it = b[2]["items"][0]
    assert (it["lang"], it["book"], it["chapter"], it["sel"], [v["text"] for v in it["verses"]], b[2]["speech"]) == ("ru", 41, 4, [3, 4], ["слушайте: вот, вышел сеятель сеять;", "и, когда сеял"], "О притче")
    assert b[3]["parts"][0]["html"] == "Бог сеет щедро,<br>не выбирая" and (b[4]["text"], b[4]["first"], b[4]["last"]) == ("Вера от слышания", "Чарльз", "Сперджен")
    assert (b[5]["mode"], b[5]["desc"], b[5]["layers"][0]["imageId"]) == ("upload", "Поле в Галилее", "pic1") and (b[6]["mode"], b[6]["desc"]) == ("ask", "Опишу потом")
    assert (b[7]["url"], b[7]["desc"], b[8]["mode"], b[8]["desc"]) == ("https://youtu.be/abc", "Ролик", "ask", "Без ссылки") and b[9]["desc"] == "Карта\nпутешествий" and b[9]["speech"] == "Незнакомая строка"
    assert b[10]["speech"] == "Конец" and b[11]["text"] == "Музыка"
    assert d["slideImages"]["m-ol-a"]["pic1"]["img"] == PNG
    # прежняя запись цела: только пометка
    o = d["outlines"]["a"]
    assert (o.pop("movedTo"), o.pop("rev")) == ("m-ol-a", 8) and o == {k: v for k, v in src.items() if k != "rev"} and d["outlineImages"] == {"a": {"pic1": PIC}}
    # виден в списке и открывается; на листе — то же
    assert texts(pg, ".card-wrap .scard-title") == ["Сеятель"] and texts(pg, ".card-wrap .stchip") == ["Готов"]
    pg.locator(".card-wrap a").click()
    ready(pg, False)
    assert [r["type"] for r in rows(pg)] == ["splash", "text", "note", "text", "text", "text", "scripture", "text", "thesis", "quote", "image", "image", "video", "video", "free", "text", "splash", "text", "note"]
    done(ctx, pg)


def test_statuses_trash_and_repeat(browser, base_url):
    outs = [outline("w", "В деле"), outline("r", "Готовый", status="ready"), outline("t", "Удалённый", deletedAt=5), outline("p", "Чужой", owner="petr@x.pl", status="ready"), outline("e", "", rows=T())]
    ctx, pg = page(browser, base_url, outs)
    want = [["", "draft", False], ["В деле", "draft", False], ["Готовый", "submitted", False], ["Удалённый", "draft", True]]
    assert titles(pg) == want and "movedTo" not in db(pg)["outlines"]["p"]
    assert sorted(texts(pg, ".card-wrap .scard-title")) == ["Без названия", "В деле", "Готовый"] and texts(pg, "#home-trash .btn") == ["Корзина · 1"]
    n = pg.evaluate("fakeCloud.calls.save")
    for _ in range(2):   # ещё раз — ничего нового и лишнего
        pg.reload()
        moved(pg)
    assert titles(pg) == want and pg.evaluate("[fakeCloud.calls.save, fakeCloud.calls.myOutlines || 0]") == [0, 0] and n == 4
    # удалили навсегда — не воскресает
    pg.evaluate("() => { const d = fakeCloud.db(); delete d.sermons['m-ol-w']; fakeCloud.put(d); localStorage.removeItem('swp-moved|ivan@x.pl'); }")
    pg.reload()
    moved(pg)
    assert titles(pg) == [x for x in want if x[0] != "В деле"]
    done(ctx, pg)


@pytest.mark.parametrize("where", ["myOutlines:0", "outline:0", "outline:1", "getFresh:0", "getFresh:2", "save:0", "save:1", "putSlideImage:0", "putSlideImage:1", "markOutline:0", "markOutline:1"])
def test_broken_connection_is_continued(browser, base_url, where):
    """Связь пропала на любом шаге: сказано одной фразой, а следующий раз доводит до конца — без потерь и повторов."""
    outs = [outline("a", "Первый", rows=T("Текст", {"type": "image", "text": "Поле", "imageId": "p1", "w": 2, "h": 2}, {"type": "image", "text": "Лес", "imageId": "p2", "w": 2, "h": 2})), outline("b", "Второй", status="ready"), outline("c", "Третий", deletedAt=9)]
    ctx, pg = page(browser, base_url, outs, images={"a": {"p1": PIC, "p2": PIC}}, before=f"localStorage.setItem('fake-break', '{where}')")
    assert len(note(pg)) == 1 and "Проверьте интернет и обновите страницу." in note(pg)[0] and "не перенес" in note(pg)[0]
    assert any("movedTo" not in o for o in db(pg)["outlines"].values())
    pg.evaluate("() => { localStorage.removeItem('fake-break'); window.dispatchEvent(new Event('online')); }")   # связь вернулась — само
    pg.wait_for_function("!MOVE.busy && !MOVE.bad.length")
    assert titles(pg) == [["Второй", "submitted", False], ["Первый", "draft", False], ["Третий", "draft", True]] and note(pg) == []
    d = db(pg)
    assert sorted(d["sermons"]) == ["m-ol-a", "m-ol-b", "m-ol-c"] and sorted(d["slideImages"]["m-ol-a"]) == ["p1", "p2"] and [o["movedTo"] for o in d["outlines"].values()] == ["m-ol-a", "m-ol-b", "m-ol-c"]
    done(ctx, pg)


def test_two_tabs_at_once(browser, base_url):
    outs = [outline(f"o{i}", f"Конспект {i}", rows=T("Текст %d" % i)) for i in range(6)]
    ctx, a = page(browser, base_url, outs, wait=False)
    b = ctx.new_page()
    b.errors = []
    b.goto(base_url + "/index.html#list")
    moved(a)
    moved(b)
    assert len(db(b)["sermons"]) == 6 and all(o["rev"] == 2 for o in db(b)["outlines"].values())
    clean(a)
    done(ctx, b)


def test_two_devices_at_once(browser, base_url):
    """Замка браузера между устройствами нет: второе создаёт ту же проповедь на миг позже — её и видит."""
    ctx, pg = page(browser, base_url, [outline("a", "Общий", rows=T("Текст", {"type": "image", "text": "", "imageId": "p1", "w": 2, "h": 2}))], images={"a": {"p1": PIC}}, wait=False,
                   hash="#help", before="0")
    moved(pg)
    pg.evaluate("""async () => { const d = fakeCloud.db(); d.sermons = {}; d.slideImages = {}; d.outlines.a.rev = 1; delete d.outlines.a.movedTo; fakeCloud.put(d); LS.set(MOVED_KEY(), '[]');
      const A = CROSSPECT_FAKE_API, save = A.save, pic = A.putSlideImage; window.__twice = 0;
      A.save = async (...x) => { __twice++; await save(...x); throw Object.assign(new Error('уже есть'), { code:'permission-denied' }); };   // другое устройство успело раньше
      A.putSlideImage = async (...x) => { await pic(...x); throw Object.assign(new Error('уже есть'), { code:'permission-denied' }); };
      await moveOutlines(); A.save = save; A.putSlideImage = pic; }""")
    assert pg.evaluate("[__twice, MOVE.bad.length]") == [1, 0] and titles(pg) == [["Общий", "draft", False]] and list(db(pg)["slideImages"]["m-ol-a"]) == ["p1"]
    done(ctx, pg)


def made(id="x-ol-a", at=1000, up=1000, text="Из конспекта раньше", **kw):
    """Презентация, которую раньше сделали из конспекта a."""
    return dict({"id": id, "v": 2, "meta": {"title": "Сеятель", "date": f"{YEAR}-11-15", "firstName": "Иван", "lastName": "Петров"}, "settings": {}, "blocks": [{"id": "s0", "type": "splash", "speech": text}], "status": "draft",
                 "owner": "ivan@x.pl", "createdBy": "ivan@x.pl", "createdAt": at, "updatedAt": up, "updatedBy": "ivan@x.pl", "lock": None}, **kw)


@pytest.mark.parametrize("case", ["та же", "менялась", "в корзине", "правят", "чужая"])
def test_presentation_made_before(browser, base_url, case):
    was = made(**{"та же": {}, "менялась": {"up": 2000}, "в корзине": {"deletedAt": 5, "deletedBy": "ivan@x.pl"}, "правят": {"lock": {"email": "ivan@x.pl", "name": "И", "at": 9e12, "beat": 9e12}}, "чужая": {"owner": "ed@x.pl"}}[case])
    ctx, pg = page(browser, base_url, [outline("a", "Сеятель", status="ready", rows=T("Дописал позже", {"type": "thesis", "text": "Мысль"}), rev=4)], extra={"sermons": {"x-ol-a": was}})
    d = db(pg)
    if case == "та же":   # не менялась — обновлена, второй нет
        assert list(d["sermons"]) == ["x-ol-a"] and d["outlines"]["a"]["movedTo"] == "x-ol-a"
        s = d["sermons"]["x-ol-a"]
        assert s["blocks"][0]["speech"] == "Дописал позже" and s["blocks"][1]["type"] == "thesis" and s["status"] == "submitted"
        # прошлый раз оборвался до пометки, а её уже правят: не затираем и второй не делаем
        pg.evaluate("() => { const d = fakeCloud.db(), s = d.sermons['x-ol-a']; s.blocks[0].speech = 'Правка'; s.updatedAt += 5; delete d.outlines.a.movedTo; localStorage.removeItem('swp-moved|ivan@x.pl'); fakeCloud.put(d); }")
        pg.reload()
        moved(pg)
        d = db(pg)
        assert list(d["sermons"]) == ["x-ol-a"] and d["sermons"]["x-ol-a"]["blocks"][0]["speech"] == "Правка" and d["outlines"]["a"]["movedTo"] == "x-ol-a"
    else:
        assert sorted(d["sermons"]) == ["m-ol-a", "x-ol-a"] and d["sermons"]["x-ol-a"] == was and d["outlines"]["a"]["movedTo"] == "m-ol-a"
        assert d["sermons"]["m-ol-a"]["blocks"][0]["speech"] == "Дописал позже"
    done(ctx, pg)


# ---------- Черновики прежней страницы ----------

speech = lambda pg: sorted([s["meta"]["title"], s["blocks"][0]["speech"]] for s in db(pg)["sermons"].values())
keys_left = lambda pg: pg.evaluate("Object.keys(localStorage).filter(k => k.startsWith('ol-draft'))")
O = lambda *t, **kw: outline("a", "Сеятель", rows=T(*t), **kw)


def base_of(o):
    return {"v": 1, "title": o["title"], "date": o["date"], "firstName": "Иван", "lastName": "Петров", "status": o["status"], "rows": o["rows"]}


@pytest.mark.parametrize("case", ["новее", "сложились", "разошлись", "такой же", "стёрт", "в корзине"])
def test_unsent_draft(browser, base_url, case):
    was = O("Начало", "Конец")
    cloud, d, want = {
        "новее": (O("Начало", "Конец"), draft(O("Начало и ещё", "Конец")), [["Сеятель", "Начало и ещё<br><br>Конец"]]),
        "сложились": (O("Начало", "Конец с телефона", rev=2), draft(O("Начало и ещё", "Конец"), baseC=base_of(was)), [["Сеятель", "Начало и ещё<br><br>Конец с телефона"]]),
        "разошлись": (O("Начало с телефона", "Конец", rev=2), draft(O("Начало и ещё", "Конец"), baseC=base_of(was)), [["Сеятель", "Начало с телефона<br><br>Конец"], ["Сеятель (вторая версия)", "Начало и ещё<br><br>Конец"]]),
        "такой же": (O("Начало", "Конец", rev=2), draft(O("Начало", "Конец")), [["Сеятель", "Начало<br><br>Конец"]]),
        "стёрт": (None, draft(O("Начало и ещё")), [["Сеятель", "Начало и ещё"]]),
        "в корзине": (O("Начало", deletedAt=5), draft(O("Начало и ещё")), [["Сеятель", "Начало"], ["Сеятель (вторая версия)", "Начало и ещё"]])}[case]
    ctx, pg = page(browser, base_url, [cloud] if cloud else [], before=d)
    assert speech(pg) == want and keys_left(pg) == [] and note(pg) == []
    pg.reload()
    moved(pg)
    assert speech(pg) == want
    done(ctx, pg)


@pytest.mark.parametrize("touched", [False, True], ids=["не трогали", "уже правили"])
def test_draft_after_other_device_moved(browser, base_url, touched):
    """Конспект уже перенесло другое устройство, а здесь остались неотправленные правки (и картинка)."""
    ctx, pg = page(browser, base_url, [O("Начало")])
    if touched:
        pg.evaluate("() => { const d = fakeCloud.db(), s = d.sermons['m-ol-a']; s.blocks[0].speech = 'Правлю в форме'; s.updatedAt += 9; fakeCloud.put(d); }")
    pg.evaluate("js => (0, eval)(js)", draft(O("Начало и ещё", {"type": "image", "text": "Поле", "imageId": "p9", "w": 2, "h": 2})))
    pg.evaluate("""b => new Promise((ok, no) => { const r = indexedDB.open('crosspect-outlines', 1); r.onupgradeneeded = () => r.result.createObjectStore('pics'); r.onerror = () => no(r.error);
      r.onsuccess = () => { const t = r.result.transaction('pics', 'readwrite'); t.objectStore('pics').put({ bytes:Uint8Array.from(atob(b), c => c.charCodeAt(0)), w:2, h:2 }, 'ivan@x.pl|sp1|a|p9'); t.oncomplete = () => { r.result.close(); ok(); }; }; })""", PNG)
    pg.reload()
    moved(pg)
    d = db(pg)
    if touched:
        assert speech(pg) == [["Сеятель", "Правлю в форме"], ["Сеятель (вторая версия)", "Начало и ещё"]]
    else:
        assert speech(pg) == [["Сеятель", "Начало и ещё"]]
    id = [k for k, s in d["sermons"].items() if s["blocks"][0]["speech"] == "Начало и ещё"][0]
    assert d["slideImages"][id]["p9"]["img"] == PNG and keys_left(pg) == []
    done(ctx, pg)


def test_open_old_tab_keeps_its_draft(browser, base_url):
    """Прежняя страница ещё открыта и пишет: её черновик не трогаем. Закрыли — забираем."""
    ctx, pg = page(browser, base_url, [O("Начало")], before="0")
    old = ctx.new_page()
    old.errors = []
    old.goto(base_url + "/data/config.json")
    old.evaluate("() => { navigator.locks.request('ol-tab|t7', () => new Promise(() => {})); }")
    pg.evaluate("js => (0, eval)(js)", draft(O("Начало и ещё"), tab="t7", closed=False))
    pg.reload()
    moved(pg)
    assert speech(pg) == [["Сеятель", "Начало"]] and len(keys_left(pg)) == 1
    old.close()
    pg.reload()
    moved(pg)
    assert speech(pg) == [["Сеятель", "Начало и ещё"]] and keys_left(pg) == []
    done(ctx, pg)


def test_picture_left_on_other_device(browser, base_url):
    """Текст ушёл, а картинка осталась на телефоне: место за ней сохраняется, телефон при входе её дошлёт."""
    ctx, pg = page(browser, base_url, [O("Начало", {"type": "image", "text": "Поле", "imageId": "p9", "w": 2, "h": 2})])
    assert db(pg)["sermons"]["m-ol-a"]["blocks"][1]["layers"][0]["imageId"] == "p9" and not db(pg).get("slideImages", {}).get("m-ol-a")
    pg.evaluate("""b => new Promise(ok => { const r = indexedDB.open('crosspect-outlines', 1); r.onupgradeneeded = () => r.result.createObjectStore('pics');
      r.onsuccess = () => { const t = r.result.transaction('pics', 'readwrite'); t.objectStore('pics').put({ bytes:Uint8Array.from(atob(b), c => c.charCodeAt(0)), w:2, h:2 }, 'ivan@x.pl|sp1|a|p9'); t.oncomplete = () => { r.result.close(); ok(); }; }; })""", PNG)
    pg.reload()
    moved(pg)
    pg.wait_for_function("((fakeCloud.db().slideImages || {})['m-ol-a'] || {}).p9")
    done(ctx, pg)


# ---------- Прежний адрес ----------

@TWO
def test_old_address(browser, base_url, size):
    ctx, pg = page(browser, base_url, [outline("a", "Сеятель", rows=T("Текст")), outline("t", "Старый", deletedAt=7)], size)
    pg.goto(base_url + "/outlines/")
    pg.wait_for_url("**/#list")
    pg.wait_for_selector(".card-wrap")
    assert pg.locator("h1").inner_text() == "Конспекты"
    pg.goto(base_url + "/outlines/index.html#trash")
    pg.wait_for_selector(".trash-sheet .trash-row")
    assert texts(pg, ".trash-title") == ["Старый"]
    pg.goto(base_url + "/outlines/#o=a&sp=sp1")
    ready(pg, False)
    assert pg.evaluate("location.hash") == "#s=m-ol-a&sp=sp1" and texts(pg, ".doc-t") == ["Сеятель"]
    pg.goto(base_url + "/outlines/#o=zzz&sp=sp1")
    pg.wait_for_selector(".toast")
    assert texts(pg, ".toast span") == ["Этот конспект не найден"] and pg.evaluate("location.hash") == "#list"
    done(ctx, pg)


def test_old_link_first_time_and_after_login(browser, base_url):
    """По ссылке пришли раньше, чем конспект перенёсся, и без входа: вход, перенос и сам конспект — подряд."""
    ctx, pg = cloud_page(browser, base_url, members=SPEAKER, hash="#")
    pg.evaluate("o => { const d = fakeCloud.db(); d.outlines = { a:o }; fakeCloud.put(d); localStorage.setItem('fake-next-user', JSON.stringify({ email:'ivan@x.pl', name:'И' })); }", outline("a", "Сеятель", rows=T("Текст")))
    pg.goto(base_url + "/outlines/#o=a&sp=sp1")
    pg.locator(".gate .btn", has_text="Войти через Google").click()
    ready(pg, False)
    assert pg.evaluate("[state.id, location.hash]") == ["m-ol-a", "#s=m-ol-a&sp=sp1"]
    pg.go_back()
    done(ctx, pg)


# ---------- Кто что видит ----------

PEOPLE = {"sp@x.pl": {"role": "speaker", "firstName": "Семён", "lastName": "Проповедник"}, "pr@x.pl": {"role": "preacher", "firstName": "Анна", "lastName": "Ким"}, "ed@x.pl": {"role": "editor", "firstName": "Егор", "lastName": "Лис"}, "op@x.pl": {"role": "operator"}}


def as_role(browser, base_url, email, size=WEB, open="s-" + "mine", **kw):
    outs = [outline("s-mine", "Моя", owner=email, rows=T("Текст", {"type": "thesis", "text": "Мысль"})), outline("s-other", "Чужая", owner="zed@x.pl")]
    return start(browser, base_url, size, user={"email": email, "name": "Кто"}, members=PEOPLE, outlines=outs, open=open, edit=False, **kw)


@pytest.mark.parametrize("email", ["sp@x.pl", "pr@x.pl", "ed@x.pl", "admin@x.pl"])
def test_roles_on_computer(browser, base_url, email):
    big = {"viewport": {"width": 1440, "height": 900}}
    ctx, pg = as_role(browser, base_url, email, big)
    speaker = email == "sp@x.pl"
    assert pg.locator(".seg button").all_inner_texts() == ([] if speaker else ["Текст", "Слайды"])
    assert pg.locator(".toc .go").count() == 2 and pg.locator(".toc .pen").count() == (0 if speaker else 2)
    # превью видит и проповедник, но «Слайды» оно ему не открывает
    pg.locator(".toc .pv").nth(1).click()
    pg.wait_for_selector(".toc .pvw .sl")
    pg.locator(".toc .pvw").click()
    if speaker:
        assert pg.evaluate("[view, document.querySelector('.toc .pvw').tagName]") == ["text", "DIV"]
        pg.evaluate("navigate(sermonHash('s-mine', 'slides'))")
        pg.wait_for_timeout(200)
        assert pg.evaluate("view") == "text" and pg.locator(".film").count() == 0
        pg.keyboard.press("F5")
        assert pg.locator(".show-root, .show").count() == 0
    else:
        pg.wait_for_selector(".film")
        pg.locator(".seg button", has_text="Текст").click()
        pg.wait_for_selector(".paper")
    pg.locator(".hd-more").click()
    menu = pg.locator(".menu").inner_text()
    assert [x in menu for x in ("Показ", "Экспорт", "Сделать копию", "Тема", "Настройки текста")] == [not speaker, not speaker, True, True, True]
    assert ("Настройки слайдов" in menu) == (email in ("ed@x.pl", "admin@x.pl"))
    pg.keyboard.press("Escape")
    pg.locator(".hd-share").click()
    pg.wait_for_selector(".share")
    assert pg.locator(".share-sec").count() == (1 if speaker else 2)
    pg.keyboard.press("Escape")
    back(pg)
    seen = sorted(texts(pg, ".card-wrap .scard-title"))
    assert seen == (["Моя"] if speaker else ["Моя", "Чужая"])   # автор видит чужие, если пространство разрешает; проповедник — никогда
    done(ctx, pg)


def test_speaker_requests_only_his_own(browser, base_url):
    ctx, pg = as_role(browser, base_url, "sp@x.pl")
    assert pg.evaluate("[...cloud.list.keys()]") == ["s-mine"] and pg.evaluate("cloud.people.map(p => p.email)") == ["sp@x.pl"] and pg.evaluate("canEditSlidesCfg() || canSpace() || canFlag()") is False
    pg.evaluate("navigate('#s=s-other&sp=sp1')")
    pg.wait_for_selector(".toast")
    assert "не найден" in texts(pg, ".toast span")[0]
    pg.wait_for_selector(".home-top")
    # в корзину и обратно — сам
    pg.locator(".card-del").first.click(force=True)
    pg.wait_for_function("fakeCloud.db().sermons['s-mine'].deletedAt")
    pg.locator(".toast button", has_text="Вернуть").click()
    pg.wait_for_function("!fakeCloud.db().sermons['s-mine'].deletedAt")
    done(ctx, pg)


@pytest.mark.parametrize("size", [IPHONE, ANDROID], ids=["iphone", "android"])
@pytest.mark.parametrize("email", ["sp@x.pl", "pr@x.pl", "admin@x.pl"])
def test_phone_is_only_text(browser, base_url, size, email):
    ctx, pg = as_role(browser, base_url, email, size)
    assert pg.locator(".seg, .film").count() == 0 and pg.locator(".toc").is_hidden() and pg.locator(".mine").is_hidden()
    pg.locator(".hd-more").tap()
    menu = pg.locator(".menu").inner_text()
    assert ("Показ" in menu) == (email != "sp@x.pl") and "отдельном окне" not in menu and "Настройки слайдов" not in menu and "Настройки текста" in menu
    pg.keyboard.press("Escape")
    pg.locator(".hd-act", has_text="Редактировать").tap()
    pg.wait_for_function("ed.mode === 'edit' && TX.mine")
    pg.locator(".rows .ln.t").first.tap()
    pg.keyboard.type("!")
    pg.locator(".hd-act", has_text="Сохранить").tap()
    pg.wait_for_function("ed.mode === 'view'")
    assert "!" in db(pg)["sermons"]["s-mine"]["blocks"][0]["speech"]
    done(ctx, pg)


def test_operator_and_first_page(browser, base_url):
    ctx, pg = cloud_page(browser, base_url, user={"email": "op@x.pl", "name": "О"}, members=PEOPLE, admins=(), hash="#")
    pg.wait_for_selector(".pk-win")
    assert texts(pg, ".pk-name span:first-child") == ["Библия", "Конспекты"]
    pg.locator(".pk-win", has_text="Конспекты").click()
    pg.wait_for_selector(".pk-gate")
    done(ctx, pg)


# ---------- Связь ----------

@TWO
def test_offline_while_typing(browser, base_url, size):
    """Связь пропала посреди набора: сказано, лист не сдвинулся, перезагрузка и уход к списку ничего не теряют, связь вернулась — ушло само."""
    ctx, pg = sheet(browser, base_url, size, "Начало")
    y = pg.locator(".doc-t").bounding_box()["y"]
    offline(pg, True)
    put(pg, 1, 6)
    pg.keyboard.type(" и продолжение")
    pg.wait_for_function("ed.offline")
    assert pg.locator("#hd-save").is_visible() and "Нет связи" in pg.locator("#hd-save").inner_text() and pg.locator(".doc-t").bounding_box()["y"] == y
    pg.reload()
    pg.wait_for_selector(".doc-t")
    pg.wait_for_function("OL_EDITOR.doc().rows[1].text === 'Начало и продолжение'")
    pg.evaluate("navigate(LIST_HASH)")
    pg.wait_for_selector(".cloud-mark")
    assert db(pg)["sermons"]["a"]["blocks"][0]["speech"] == "Начало"
    offline(pg, False)
    pg.wait_for_function("fakeCloud.db().sermons.a.blocks[0].speech === 'Начало и продолжение'")
    pg.wait_for_selector(".cloud-mark", state="detached")
    done(ctx, pg)


@pytest.mark.parametrize("how", ["список", "сам конспект"])
def test_closed_tab_loses_nothing(browser, base_url, how):
    """Вкладку закрыли (телефон выгрузил) сразу после набора: правка цела и уходит, даже если открыли только список."""
    ctx, pg = sheet(browser, base_url, WEB, "Начало")
    offline(pg, True)
    put(pg, 1, 6)
    pg.keyboard.type("!")
    pg.wait_for_timeout(300)
    pg.close(run_before_unload=False)
    p2 = ctx.new_page()
    p2.errors = []
    p2.goto(base_url + "/index.html" + ("#list" if how == "список" else "#s=a&sp=sp1"))
    if how == "список":
        p2.wait_for_selector(".card-wrap")
    else:
        p2.wait_for_function("OL_EDITOR.doc() && OL_EDITOR.doc().rows[1].text === 'Начало!'")
    offline(p2, False)
    p2.wait_for_function("fakeCloud.db().sermons.a.blocks[0].speech === 'Начало!'")
    if how == "список":
        p2.wait_for_function("!fakeCloud.db().sermons.a.lock")
    done(ctx, p2)


def test_draft_is_fresh_while_typing_nonstop(browser, base_url):
    """Печатают без единой паузы — черновик в браузере всё равно свежий."""
    ctx, pg = sheet(browser, base_url, WEB, "")
    put(pg, 1, 0)
    got = pg.evaluate("""async () => { let worst = 0; for (let i = 0; i < 40; i++){ document.execCommand('insertText', false, 'а'); await new Promise(r => setTimeout(r, 50)); const d = JSON.parse(localStorage.getItem('swp-sermon:a') || '{"blocks":[]}'), n = d.blocks.length ? (d.blocks[0].speech || '').length : 0; worst = Math.max(worst, i + 1 - n); } return worst; }""")
    assert got <= 12, got
    done(ctx, pg)


def test_other_device_took_over(browser, base_url):
    """Пока связи не было, конспект правили на другом устройстве: в облаке — та правка, эта — копией. Ничего не пропало."""
    ctx, pg = sheet(browser, base_url, WEB, "Начало")
    offline(pg, True)
    put(pg, 1, 6)
    pg.keyboard.type(" здесь")
    pg.wait_for_function("ed.offline")
    pg.evaluate("ed.adoptUntil = 0")   # правку начали давно
    pg.evaluate("() => { const d = fakeCloud.db(), s = d.sermons.a; s.blocks[0].speech = 'Начало там'; s.updatedAt = Date.now() + 9e6; s.updatedBy = 'ivan@x.pl'; s.lock = { email:'ivan@x.pl', name:'И', at:Date.now() + 9e6, beat:Date.now() + 9e6 }; localStorage.removeItem('fake-offline'); fakeCloud.put(d); window.dispatchEvent(new Event('online')); }")
    pg.wait_for_function("Object.values(fakeCloud.db().sermons).length === 2")
    assert speech(pg) == [["Сеятель и почва", "Начало там"], ["Сеятель и почва (копия)", "Начало здесь"]]
    done(ctx, pg)


def test_newer_in_cloud_keeps_both(browser, base_url):
    """Черновик остался, а в облаке уже новее: какую версию ни выбери, вторая не пропадает."""
    ctx, pg = sheet(browser, base_url, WEB, "Начало")
    offline(pg, True)
    put(pg, 1, 6)
    pg.keyboard.type(" здесь")
    pg.wait_for_timeout(300)
    pg.close(run_before_unload=False)
    p2 = ctx.new_page()
    p2.errors = []
    p2.goto(base_url + "/index.html#list")
    p2.wait_for_selector(".card-wrap")
    p2.evaluate("() => { const d = fakeCloud.db(), s = d.sermons.a; s.blocks[0].speech = 'Начало там'; s.updatedAt = Date.now() + 9e6; s.updatedBy = 'ivan@x.pl'; s.lock = null; localStorage.removeItem('fake-offline'); fakeCloud.put(d); }")
    p2.on("dialog", lambda d: d.dismiss())
    p2.wait_for_timeout(300)
    assert speech(p2) == [["Сеятель и почва", "Начало там"]]   # само поверх чужого не записалось
    p2.locator(".card-wrap a").click()
    p2.wait_for_function("Object.values(fakeCloud.db().sermons).length === 2")
    assert speech(p2) == [["Сеятель и почва", "Начало там"], ["Сеятель и почва (копия)", "Начало здесь"]]
    done(ctx, p2)


def test_other_person_on_same_computer(browser, base_url):
    """Чужие несохранённые правки в том же браузере не видны и под чужим именем не уходят."""
    ctx, pg = sheet(browser, base_url, WEB, "Начало")
    pg.evaluate("() => { const s = JSON.parse(JSON.stringify(state)); s.id = 'zz'; s.meta.title = 'Тайна'; s.cloudAt = 0; s.updatedAt = Date.now(); s.savedAt = 0; s.draftBy = 'petr@x.pl'; localStorage.setItem('swp-sermon:zz', JSON.stringify(s)); }")
    back(pg)
    pg.evaluate("flushDrafts(true)")
    pg.wait_for_timeout(300)
    assert texts(pg, ".card-wrap .scard-title") == ["Сеятель и почва"] and "zz" not in db(pg)["sermons"]
    done(ctx, pg)


def test_no_connection_is_said_only_when_there_is_none(browser, base_url):
    ctx, pg = start(browser, base_url, WEB)
    pg.evaluate("""() => { const A = CROSSPECT_FAKE_API; window.__l = A.listen; A.listen = (s, r, on) => { window.__on = on; setTimeout(() => on([], true), 0); return () => {}; }; stopListen(); cloud.list = null; cloud.listError = ''; startListen(); renderHomeList(); }""")
    pg.wait_for_timeout(600)   # ответила только пустая копия браузера
    assert note(pg) == [] and "Пока нет" not in pg.locator("#home-list").inner_text()
    pg.wait_for_function("document.querySelector('.home-warn')", timeout=8000)
    assert note(pg) == ["Нет связи с облаком. Проверьте интернет."]
    pg.evaluate("__on([], false)")
    pg.wait_for_function("document.querySelector('.empty-title')")
    assert note(pg) == [] and texts(pg, ".empty-title") == ["Пока нет ни одного конспекта"]
    done(ctx, pg)


# ---------- Случайная работа на перенесённом ----------

@pytest.mark.parametrize("n", range(3))
def test_random_work_on_moved(browser, base_url, n):
    from test_stage116 import RANDOM_OPS, SHEET
    ctx, pg = page(browser, base_url, [outline("a", "Сеятель", rows=T(*EVERY))], {"viewport": {"width": 1440, "height": 900}}, user=ME, members={"admin@x.pl": {"role": "editor"}}, images={"a": {"pic1": PIC}},
                   before="(() => { const d = fakeCloud.db(); d.outlines.a.owner = 'admin@x.pl'; localStorage.setItem('fake-cloud', JSON.stringify(d)); })()")
    pg.evaluate("navigate('#s=m-ol-a&sp=sp1')")
    ready(pg)
    pg.evaluate("Promise.all([trIndex('ru'), bookText('ru', 41)])")
    pg.evaluate("setView('slides')")
    pg.evaluate("Promise.all(Object.keys(bibles).map(k => bibles[k].safe))")
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    pg.evaluate("OL_EDITOR.focus(OL_EDITOR.doc().rows.find(r => r.type === 'text').id, 0)")
    bad = pg.evaluate(RANDOM_OPS, n * 104729 + 5)
    assert bad == "", bad
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".paper .rows")
    pg.locator(".hd-act", has_text="Сохранить").click()
    pg.wait_for_function("ed.mode === 'view' && !ed.saving")
    was = pg.evaluate("canon(state.blocks.map(b => b.id + b.type + (b.speech || '')))")
    pg.reload()
    pg.wait_for_selector(".paper .rows")
    assert pg.evaluate("canon(state.blocks.map(b => b.id + b.type + (b.speech || '')))") == was and pg.evaluate(SHEET) == ""
    done(ctx, pg)


# ---------- Слова ----------

def test_no_old_word_anywhere():
    """«Презентаций» в форме, Библии и текстах ошибок нет совсем — и в пояснениях к коду (кроме истории переноса)."""
    bad = []
    for f in [ROOT / "index.html", ROOT / "outlines" / "index.html", *(ROOT / "js").iterdir(), *(ROOT / "css").iterdir(), *(ROOT / "bible").iterdir()]:
        if f.is_file() and f.suffix in (".js", ".mjs", ".css", ".html") and f.name != "moveoutlines.js":
            bad += [f"{f.name}:{i}" for i, l in enumerate(f.read_text("utf-8").splitlines(), 1) if re.search("презентац", l, re.I)]
    code = re.sub(r"/\*.*?\*/|//[^\n]*", "", (ROOT / "js" / "moveoutlines.js").read_text("utf-8"), flags=re.S)
    assert not bad and not re.search("презентац|Готово»", code, re.I), bad


def test_words_on_screens(browser, base_url):
    ctx, pg = start(browser, base_url, {"viewport": {"width": 1440, "height": 900}}, user=ME, members=PEOPLE, outlines=[outline("a", "Моя", owner="admin@x.pl", rows=T("Текст"))])
    seen = []
    look = lambda: seen.append(pg.evaluate("document.title + ' ' + document.body.innerText + ' ' + [...document.querySelectorAll('[aria-label],[title],[placeholder]')].map(e => [e.getAttribute('aria-label'), e.title, e.placeholder].join(' ')).join(' ')"))
    look()
    assert pg.title().startswith("Конспекты") and texts(pg, "h1") == ["Конспекты"] and "Новый конспект" in seen[0]
    for js in ("openSpaces()", "openSlidesCfg()", "openTrash()", "navigate('#help')", "navigate('')", "navigate('#s=a&sp=sp1')"):
        pg.evaluate(js)
        pg.wait_for_timeout(400)
        look()
        pg.evaluate("closeSettings(true)")
    ready(pg, False)
    assert texts(pg, ".mine .pnh span")[0] == "Мои конспекты"
    pg.locator(".hd-share").click()
    pg.wait_for_timeout(300)
    look()
    assert not [s for s in seen if re.search("презентац", s, re.I)]
    done(ctx, pg)


def test_phone_header_is_level(browser, base_url):
    """Телефон: «‹», название и «⋯» — на одной линии"""
    ctx, pg = sheet(browser, base_url, IPHONE, "Строка")
    mid = [b["y"] + b["height"] / 2 for b in (pg.locator(s).bounding_box() for s in (".hd-back", ".hd-name", ".hd-more"))]
    assert max(mid) - min(mid) <= 1, mid
    done(ctx, pg)


def test_slides_have_the_same_numbers_everywhere(browser, base_url):
    """Вторая заставка — с обычным номером: и в оглавлении «Текста», и в «Слайдах», и у оператора"""
    from test_stage116 import opened, sermon, thesis
    ctx, pg = opened(browser, base_url, sermon({"id": "s1", "type": "splash"}, thesis("t1", "Мысль"), {"id": "s2", "type": "splash"}, {"id": "q1", "type": "quote", "text": "Слова"}))
    pg.wait_for_function("document.querySelectorAll('.toc .go i').length === 4")
    toc = pg.locator(".toc .go i").all_inner_texts()
    assert toc == ["1", "2", "3", "4"]
    op = pg.evaluate("opSnapshot(state).blocks.filter(b => b.n).map(b => String(b.n))")
    pg.evaluate("setView('slides')")
    pg.wait_for_selector(".film .st")
    assert pg.locator(".film .st .st-n").all_inner_texts() == toc == op
    done(ctx, pg)
