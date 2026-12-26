"""Этап 11.4: «Новая презентация» → «Пустая» / «Из конспекта» — список, права, поиск, сборка, «Что доделать». Компьютер и телефон."""
import base64
import datetime
import json

import pytest

from conftest import ME, ROOT, cloud_page
from test_bible import built  # noqa: F401  (тексты переводов: data/bible)

WEB = {"viewport": {"width": 1080, "height": 800}}
TEL = {"viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True, "device_scale_factor": 2}
SIZES = pytest.mark.parametrize("size", [WEB, TEL], ids=["web", "tel"])
AUTHOR = {"email": "a@x.pl", "name": "Автор"}
EDITOR = {"email": "e@x.pl", "name": "Редактор"}
PEOPLE = {"a@x.pl": {"role": "preacher", "firstName": "Анна", "lastName": "Котова"}, "e@x.pl": {"role": "editor"},
          "ivan@x.pl": {"role": "speaker", "firstName": "Иван", "lastName": "Петров"}}
PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="


def day(n):
    """Дата через n дней."""
    return (datetime.date.today() + datetime.timedelta(days=n)).isoformat()


def ol(id, title, date, status="ready", owner="ivan@x.pl", first="Иван", last="Петров", rows=None, **kw):
    return dict({"id": id, "v": 1, "title": title, "date": date, "firstName": first, "lastName": last, "status": status, "owner": owner, "rev": 1,
                 "rows": [{"id": "r0", "type": "splash"}] + [dict({"id": f"r{i + 1}"}, **r) for i, r in enumerate(rows or [])], "createdAt": 1000, "updatedAt": 1000}, **kw)


def scr(lang, book, chapter, sel):
    """Строка «Писание» с текстом перевода — как её пишут «Конспекты»."""
    d = dict(json.loads((ROOT / "data" / "bible" / lang / f"{book}.json").read_text("utf-8"))[str(chapter)])
    return {"type": "scripture", "lang": lang, "book": book, "chapter": chapter, "sel": sel, "verses": [{"num": str(n), "text": d[n]} for n in sel]}


def txt(t):
    return {"type": "text", "text": t}


def start(browser, base_url, size, outlines, user=EDITOR, images=None, sermons=None, admins=(), **kw):
    ctx, pg = cloud_page(browser, base_url, user=user, members=PEOPLE, sermons=sermons, admins=admins, hash="#", **size, **kw)
    pg.evaluate("d => { const db = JSON.parse(localStorage.getItem('fake-cloud')); Object.assign(db, d); localStorage.setItem('fake-cloud', JSON.stringify(db)); }",
                {"outlines": {o["id"]: o for o in outlines}, "outlineImages": images or {}})
    pg.goto(base_url + "/index.html?1#list")
    pg.wait_for_selector(".home-top")
    return ctx, pg


def pick(pg):
    pg.get_by_role("button", name="Новая презентация").first.click()
    pg.get_by_role("option", name="Из конспекта").click()
    pg.wait_for_selector(".olp-row, .olp-note:not(:text('Загружаю'))")


def shown(pg):
    """[[заголовок, [название, …]], …] — как на экране."""
    return pg.evaluate("[...document.querySelectorAll('.olp-group')].map(g => [g.querySelector('.olp-h').textContent, [...g.querySelectorAll('.olp-title')].map(x => x.textContent)])")


def take(pg, title):
    pg.locator("button.olp-row", has_text=title).click()
    pg.wait_for_function("screen === 'sermon' && editing() && !ed.busy && !OLP")


def fits(pg, sel):
    """Окно и всё в нём — в пределах экрана; на телефоне строки — под палец."""
    bad = pg.evaluate("""sel => { const out = [], r = document.querySelector(sel).getBoundingClientRect();
      if (r.left < 0 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > innerHeight + 1) out.push('окно');
      if (document.documentElement.scrollWidth > innerWidth) out.push('страница шире экрана');
      document.querySelectorAll(sel + ' *').forEach(e => { const q = e.getBoundingClientRect(); if (q.width && (q.right > r.right + 1 || q.left < r.left - 1)) out.push(e.className); });
      document.querySelectorAll(sel + ' [class$="-row"]').forEach(e => { if (e.getBoundingClientRect().height < 44) out.push('низкая ' + e.textContent); });
      document.querySelectorAll(sel + ' [title]').forEach(e => { if (e.title !== 'Закрыть') out.push('подсказка ' + e.title); });
      return out; }""", sel)
    assert not bad, bad


def done(ctx, pg):
    assert not pg.errors, pg.errors
    ctx.close()


LIST = [ol("p1", "Прошлая", day(-3)), ol("p2", "Давняя", day(-30)), ol("n1", "Ближайшая", day(2)), ol("n2", "Тоже ближайшая", day(2), first="Пётр", last="Зёрнов"),
        ol("f1", "Через месяц", day(30)), ol("w1", "Недописанная", day(1), status="work"), ol("w2", "Черновая", day(-1), status="work"),
        ol("t1", "Выброшенная", day(2), deletedAt=5000), ol("a1", "Своя", day(9), owner="a@x.pl", first="Анна", last="Котова")]


def test_blank_is_as_before(browser, base_url):
    ctx, pg = start(browser, base_url, WEB, [])
    pg.get_by_role("button", name="Новая презентация").first.click()
    assert pg.locator(".dd-list [role=option]").all_inner_texts() == ["Пустая", "Из конспекта"]
    pg.get_by_role("option", name="Пустая").click()
    pg.wait_for_selector(".meta-sheet")
    assert pg.evaluate("[state.blocks.length, outlineIdOf(state.id), document.activeElement.getAttribute('aria-label')]") == [0, "", "Название проповеди"]
    done(ctx, pg)


@SIZES
def test_list_order_search_and_work(browser, base_url, size):
    ctx, pg = start(browser, base_url, size, LIST)
    pick(pg)
    near = pg.evaluate("s => rowDate(s)", day(2))
    # ближайшая дата, остальные «Готово» (будущие, потом прошедшие), «В работе»; корзины нет
    got = shown(pg)
    assert [g[0] for g in got] == [near, "Другие даты", "В работе"]
    assert sorted(got[0][1]) == ["Ближайшая", "Тоже ближайшая"] and got[1][1] == ["Своя", "Через месяц", "Прошлая", "Давняя"] and got[2][1] == ["Недописанная", "Черновая"]
    fits(pg, ".olp-sheet")
    # «В работе» — автор, название, дата видны, но это не кнопка
    w = pg.locator(".olp-row.off").first
    assert w.evaluate("e => e.tagName") == "DIV" and "Иван Петров" in w.inner_text() and pg.evaluate("s => rowDate(s)", day(1)) in w.inner_text()
    w.click()
    assert pg.evaluate("[screen, !!OLP.busy, Object.keys(fakeCloud.db().sermons).length]") == ["home", False, 0]
    # поиск: имя и название, порядок слов и «ё» не важны
    for q, want in (("зернов петр", ["Тоже ближайшая"]), ("МЕСЯЦ", ["Через месяц"]), ("петров недо", ["Недописанная"])):
        pg.fill(".olp-sheet input", q)
        assert [t for g in shown(pg) for t in g[1]] == want
    pg.fill(".olp-sheet input", "нет такого")
    assert pg.locator(".olp-note").inner_text() == "Ничего не нашлось"
    pg.get_by_role("button", name="Закрыть").click()
    assert pg.evaluate("OLP") is None
    done(ctx, pg)


def test_only_past_ready(browser, base_url):
    """Ошибка в дате ничего не прячет; ближайшей даты нет — просто «Готово»."""
    ctx, pg = start(browser, base_url, WEB, [ol("p", "Год перепутан", day(-365))])
    pick(pg)
    assert shown(pg) == [["Готово", ["Год перепутан"]]]
    take(pg, "Год перепутан")
    assert pg.evaluate("state.meta.date") == day(-365)
    done(ctx, pg)


@SIZES
def test_author_sees_only_own(browser, base_url, size):
    ctx, pg = start(browser, base_url, size, LIST, user=AUTHOR)
    pick(pg)
    assert [g[1] for g in shown(pg)] == [["Своя"]]
    take(pg, "Своя")
    s = pg.evaluate("Object.values(fakeCloud.db().sermons)[0]")
    assert s["owner"] == "a@x.pl" and s["status"] == "draft" and [s["meta"]["firstName"], s["meta"]["lastName"]] == ["Анна", "Котова"]
    done(ctx, pg)


def test_author_without_outlines(browser, base_url):
    ctx, pg = start(browser, base_url, WEB, [ol("x", "Чужая", day(2))], user=AUTHOR)
    pick(pg)
    assert pg.locator(".olp-note").inner_text() == "Конспектов пока нет"
    done(ctx, pg)


def full():
    """Полная проповедь: все виды строк, заметки подряд, текст сразу после заставки, пустые строки."""
    return [txt("Доброе утро, <друзья>!"), txt(""), txt("Откройте Библии."),
            scr("ru", 41, 4, [3, 4]), txt("Сеятель вышел."), {"type": "note", "text": "Свет убавить"}, {"type": "note", "text": "Музыку тише"}, txt("Он сеял щедро."),
            {"type": "thesis", "text": "Бог сеет\nщедро & везде"},
            {"type": "quote", "text": "Мужество — не отсутствие страха", "first": "Нельсон", "last": "Мандела"},
            {"type": "splash"}, txt("Говорю без слайда."),
            {"type": "image", "text": "Карта Галилеи, крупно озеро"},
            {"type": "image", "text": "На весь экран", "imageId": "img1", "w": 1, "h": 1, "file": "поле.png"},
            {"type": "image", "text": "", "imageId": "img2", "w": 1, "h": 1, "file": "Каменистая почва.jpg"},
            {"type": "image", "text": "", "imageId": "gone", "w": 5, "h": 5, "file": "потеряна.jpg"},
            {"type": "video", "text": "Как растёт зерно", "url": ""}, {"type": "video", "text": "Со звуком", "url": "https://youtu.be/abc"},
            {"type": "free", "text": "Три перевода рядом"}, scr("en", 43, 3, [16]), scr("ru", 41, 4, list(range(1, 21))), txt("После чтения."),
            {"type": "thesis", "text": "Слово " * 80}, {"type": "новое", "text": "Из новой версии"}, {"type": "note", "text": "Конец"}]


@SIZES
def test_full_sermon(browser, base_url, size):
    ctx, pg = start(browser, base_url, size, [ol("o1", "Сеятель и почва", day(2), rows=full())],
                    images={"o1": {"img1": {"img": PNG, "w": 1, "h": 1}, "img2": {"img": PNG, "w": 1, "h": 1}}})
    before = pg.evaluate("fakeCloud.db().outlines.o1")
    pick(pg)
    take(pg, "Сеятель и почва")
    s = pg.evaluate("Object.values(fakeCloud.db().sermons)[0]")
    assert s["meta"] == {"title": "Сеятель и почва", "date": day(2), "firstName": "Иван", "lastName": "Петров"} and s["owner"] == "e@x.pl" and s["status"] == "draft"
    b = s["blocks"]
    assert [x["type"] for x in b] == ["splash", "scripture", "note", "note", "thesis", "quote", "splash", "image", "image", "image", "image", "video", "video", "free",
                                     "scripture", "scripture", "thesis", "note"]
    assert len({x["id"] for x in b}) == len(b)
    splash, mark, n1, n2, thesis, quote, splash2, ask, pic, pic2, lost, vask, vlink, free, en, long, big, n3 = b
    # заставка — обычная; текст до первого слайда — у неё; абзацы — через пустую строку, знаки < > целы
    assert s["settings"] == {} and splash["speech"] == "Доброе утро, &lt;друзья&gt;!<br><br>Откройте Библии."
    # Писание: перевод, стихи с номерами, текст
    it = mark["items"][0]
    assert [it["lang"], it["book"], it["chapter"], it["sel"], it["manual"]] == ["ru", 41, 4, [3, 4], False] and it["ref"].endswith("Марка 4:3–4")
    assert [v["num"] for v in it["verses"]] == ["3", "4"] and it["verses"][0]["text"] == full()[3]["verses"][0]["text"]
    # текст по обе стороны от заметок — у слайда выше, заметки — отдельно и по порядку
    assert mark["speech"] == "Сеятель вышел.<br><br>Он сеял щедро." and [n1["text"], n2["text"], n3["text"]] == ["Свет убавить", "Музыку тише", "Конец"]
    assert thesis["parts"][0]["html"] == thesis["text"] == "Бог сеет<br>щедро &amp; везде" and len(thesis["parts"]) == 1
    assert [quote["text"], quote["first"], quote["last"], quote["photo"]] == ["Мужество — не отсутствие страха", "Нельсон", "Мандела", None]
    assert splash2["speech"] == "Говорю без слайда."
    assert [ask["mode"], ask["desc"], ask["name"]] == ["ask", "Карта Галилеи, крупно озеро", "Карта Галилеи, крупно озеро"]
    # файл скопирован: своя картинка в slideImages, а не ссылка на конспект; описание к файлу цело
    imgs = pg.evaluate("id => fakeCloud.db().slideImages[id]", s["id"])
    assert [pic["mode"], pic["desc"], pic["name"]] == ["upload", "На весь экран", "На весь экран"] and pic2["name"] == "Каменистая почва"
    ids = [x["layers"][0]["imageId"] for x in (pic, pic2)]
    assert sorted(imgs) == sorted(ids) and not set(ids) & {"img1", "img2"} and imgs[ids[0]]["img"] == PNG
    assert lost["mode"] == "ask" and lost["desc"] == "Файл «потеряна.jpg» из конспекта не загрузился."
    assert [vask["mode"], vask["desc"], vask["name"]] == ["ask", "Как растёт зерно", "Как растёт зерно"]
    assert [vlink["mode"], vlink["url"], vlink["desc"], vlink["name"]] == ["link", "https://youtu.be/abc", "Со звуком", "Со звуком"]
    assert [free["desc"], free["name"]] == ["Три перевода рядом", "Три перевода рядом"]
    assert en["items"][0]["lang"] == "en" and en["items"][0]["ref"] == "John 3:16" and en["items"][0]["translation"] == pg.evaluate("trOf({ lang:'en' })") and "split" not in en
    # длинное место — «Отрывок по слайдам»: слайды читаются, текст под ним — у последнего
    assert long["split"]["mode"] == "verses" and long["items"][0]["sel"] == list(range(1, 21)) and long["speech"] == ""
    parts = pg.evaluate("id => unitsOf(blockById(id)).map(u => [u._part.on, u.speech, Math.round(outlineFit(u) * 100) >= slidesCfg().kinds.scripture.min])", long["id"])
    assert len(parts) > 2 and all(p[2] for p in parts) and [p[1] for p in parts] == [""] * (len(parts) - 1) + ["После чтения."]
    # незнакомая строка — её текст у слайда выше
    assert big["speech"] == "Из новой версии"
    # «Что доделать» открылось само
    todo = pg.evaluate("[...document.querySelectorAll('.olt-row')].map(r => [r.dataset.id, r.querySelector('.olt-l').textContent, r.querySelector('.olt-t').textContent])")
    assert [t[:2] for t in todo] == [[ask["id"], "Картинка"], [lost["id"], "Картинка"], [vask["id"], "Видео"], [free["id"], "Свободный слайд"], [big["id"], "Тезис"]]
    assert todo[0][2] == "Карта Галилеи, крупно озеро" and todo[4][2].startswith("Много текста: 479 из ")
    assert all(pg.evaluate("[...document.querySelectorAll('.olt-row')].map(r => +r.querySelector('.olt-n').textContent === slideNums()[r.dataset.id])"))
    fits(pg, ".olt-sheet")
    # пункт ведёт к слайду, список открывается снова; сделанное из него пропадает
    pg.locator(".olt-row").nth(2).click()
    assert pg.evaluate("[selId, settingsOverlay.classList.contains('open')]") == [vask["id"], False]
    pg.evaluate("id => { const b = blockById(id); b.mode = 'link'; b.url = 'https://youtu.be/x'; change(); }", vask["id"])
    pg.get_by_role("button", name="Ещё").click()
    pg.locator("#menu button", has_text="Что доделать").click()
    assert pg.locator(".olt-row").count() == 4
    pg.get_by_role("button", name="Закрыть").click()
    # описание к загруженной картинке видно на панели и в «Тексте»
    pg.evaluate("id => selectBlock(id)", pic["id"])
    assert "На весь экран" in pg.evaluate("[...document.querySelectorAll('.side textarea')].map(x => x.value)")
    pg.wait_for_function("id => { const i = document.querySelector('.film .st[data-id=\"' + id + '\"] .sl-pic img'); return i && i.src.startsWith('blob:'); }", arg=pic["id"])
    pg.evaluate("setView('text')")
    pg.wait_for_selector(".tv-doc")
    t = pg.locator(".tv-doc").inner_text()
    for x in ("Доброе утро, <друзья>!", "Он сеял щедро.", "СВЕТ УБАВИТЬ", "МУЗЫКУ ТИШЕ", "На весь экран", "После чтения.", "Из новой версии", "https://youtu.be/abc", "Со звуком"):
        assert x.lower() in t.lower(), x
    # конспект не изменился; правка презентации его не трогает, и наоборот
    pg.evaluate("() => { state.meta.title = 'Другое'; change(); }")
    assert pg.evaluate("fakeCloud.db().outlines.o1") == before
    pg.evaluate("() => { const d = fakeCloud.db(); d.outlines.o1.title = 'Из конспекта'; delete d.outlineImages; fakeCloud.put(d); }")
    assert pg.evaluate("state.meta.title") == "Другое"
    done(ctx, pg)


def test_taken_mark_and_again(browser, base_url):
    ctx, pg = start(browser, base_url, WEB, LIST)
    pick(pg)
    assert pg.locator(".olp-has").count() == 0
    take(pg, "Через месяц")
    assert pg.locator(".olt-sheet").count() == 0   # доделывать нечего — список не открывается
    pg.evaluate("navigate(LIST_HASH)")
    pg.wait_for_selector(".home-top")
    pick(pg)
    assert pg.evaluate("[...document.querySelectorAll('.olp-has')].map(x => [x.textContent, x.closest('.olp-row').dataset.id])") == [["Есть презентация", "f1"]]
    take(pg, "Через месяц")
    ids = pg.evaluate("Object.keys(fakeCloud.db().sermons)")
    assert len(ids) == 2 and len(set(ids)) == 2
    # обе в корзине — пометки нет
    pg.evaluate("navigate(LIST_HASH)")
    pg.wait_for_selector(".home-top")
    pg.evaluate("() => { const d = fakeCloud.db(); Object.values(d.sermons).forEach(s => { s.deletedAt = Date.now(); s.lock = null; }); fakeCloud.put(d); }")
    pick(pg)
    assert pg.locator(".olp-has").count() == 0
    done(ctx, pg)


def test_missing_author_goes_to_meta(browser, base_url):
    ctx, pg = start(browser, base_url, WEB, [ol("x", "Без автора", day(2), first="", last="", rows=[{"type": "image", "text": ""}])])
    pick(pg)
    take(pg, "Без автора")
    assert [t.split("\n")[-2:] for t in pg.locator(".olt-row").all_inner_texts()] == [["О проповеди", "нет автора"], ["Картинка", "нет описания"]]
    pg.locator(".olt-row").first.click()
    assert pg.locator(".meta-sheet").count() == 1
    done(ctx, pg)


def test_failures_do_not_leave_half(browser, base_url):
    """Нет связи или конспект вернули в работу — презентации нет, окно на месте, можно повторить."""
    ctx, pg = start(browser, base_url, WEB, [ol("x", "Сеятель", day(2), rows=[{"type": "image", "text": "", "imageId": "img1", "w": 1, "h": 1, "file": "a.png"}])],
                    images={"x": {"img1": {"img": PNG, "w": 1, "h": 1}}})
    pick(pg)
    n = "Object.keys(fakeCloud.db().sermons).length"
    pg.evaluate("() => { cloud.api._oi = cloud.api.outlineImage; cloud.api.outlineImage = async () => { throw Object.assign(new Error('Нет связи'), { code:'unavailable' }); }; }")
    pg.locator("button.olp-row").click()
    pg.wait_for_selector(".toast")
    assert pg.evaluate(n) == 0 and pg.locator("button.olp-row:enabled").count() == 1
    pg.evaluate("() => { cloud.api.outlineImage = cloud.api._oi; cloud.api._o = cloud.api.outline; cloud.api.outline = async () => null; toastClear(); }")
    pg.locator("button.olp-row").click()
    pg.wait_for_selector(".toast:has-text('конспект снова в работе или удалён')")
    assert pg.evaluate(n) == 0
    # презентация создана, а картинка не записалась: сказать и держать в списке
    pg.evaluate("() => { cloud.api.outline = cloud.api._o; toastClear(); cloud.api.putSlideImage = async () => { throw new Error('x'); }; }")
    take(pg, "Сеятель")
    assert pg.locator(".toast", has_text="Одна картинка не скопировалась").count() == 1
    assert pg.locator(".olt-row").all_inner_texts()[0].split("\n")[-2:] == ["Картинка", "картинка не загрузилась"]
    done(ctx, pg)


def test_rows_edge_cases(browser, base_url):
    """Незаполненное и странное: стихи без текста, место без стихов, исчезнувший перевод, нет заставки."""
    ctx, pg = start(browser, base_url, WEB, [])
    r = pg.evaluate("""async () => {
      const b = outlineBlocks([{ type:'note', text:'Сначала' }, { type:'text', text:'Текст' }, { type:'scripture', lang:'ru', book:41, chapter:4, sel:[3], verses:[] },
        { type:'scripture', lang:'zz', book:41, chapter:4, sel:[3], verses:[{ num:'3', text:'Слушайте' }] }, { type:'scripture', lang:'ru', book:0, chapter:0, sel:[], verses:[] },
        { type:'thesis', text:'' }, null, { type:'note', text:' ' }], new Map());
      await outlineBible(b);
      state = normalize(Object.assign(blank(), { blocks:b }));
      return state.blocks; }""")
    assert [x["type"] for x in r] == ["note", "splash", "scripture", "scripture", "scripture", "thesis"] and r[1]["speech"] == "Текст"
    assert "сеятель" in r[2]["items"][0]["verses"][0]["text"]
    assert r[3]["items"][0]["manual"] and r[3]["items"][0]["verses"][0]["text"] == "Слушайте" and "Марка 4:3" in r[3]["items"][0]["ref"]
    assert [pg.evaluate("i => slideProblem(state.blocks[i])", i) for i in (4, 5)] == ["Не указано место Писания", "Слайд пустой"]
    done(ctx, pg)
