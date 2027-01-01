"""Этап 11.9: три колонки — лента слайдов, лист, выбранный слайд и меню под ним; архив прежней версии читает новые конспекты."""
import json
import pathlib
import re

import pytest

from conftest import cloud_page, open_sermon, only_chromium
from sheet_kit import *  # noqa: F401,F403

ARCHIVE = pathlib.Path(__file__).resolve().parent / "fixtures" / "archive"
ME = {"email": "admin@x.pl", "name": "Админ"}


def verse(n, text):
    return {"num": str(n), "text": text, "orig": text}


JN = [verse(3, "слушайте: вот, вышел сеятель сеять;"), verse(4, "и, когда сеял, случилось, что иное упало при дороге, и налетели птицы и поклевали то."),
      verse(5, "Иное упало на каменистое место, где немного было земли, и скоро взошло, потому что земля была неглубока;"),
      verse(6, "когда же взошло солнце, увяло и, как не имело корня, засохло.")]
KJV = [verse(3, "Hearken; Behold, there went out a sower to sow:")]


def place(sel, lang="ru", vs=JN):
    return {"kind": "scripture", "lang": lang, "book": 41, "chapter": 4, "sel": sel, "verses": [v for v in vs if int(v["num"]) in sel]}


def own(name="перевод Десницкого"):
    return {"kind": "scripture", "manual": True, "mBook": "Иакова", "mChapter": "1", "mVerses": "2-3", "translation": name,
            "verses": [{"num": "2", "text": "Радуйтесь, <b>братья</b>"}, {"num": "3", "text": "зная, что испытание"}]}


def text(html, **k):
    return dict({"kind": "text", "html": html, "align": "center", "scale": 100}, **k)


LINE = {"kind": "line"}
LONG = [verse(n, "Иное упало на каменистое место, где немного было земли, и скоро взошло, потому что земля была неглубока, и не имело корня.") for n in range(1, 21)]


def every_scripture():
    """Все виды слайдов Писания: одно место, два перевода, свой текст и линия, свой перевод, «По стихам», «Вручную», длинный текст."""
    items = {
        "one": [place([3])], "few": [place([3, 4, 6])], "two": [place([3]), place([3], "enk", KJV)],
        "mix": [place([3, 4]), LINE, text("Слушайте — <b>שמע</b>, ἀκούετε", scale=80, align="left")], "top": [LINE, text("Сначала <mark>мысль</mark><br>и ещё"), place([5])],
        "own": [own()], "edit": [dict(place([3, 4]), verses=[{"num": "3", "text": "слушайте: <u>вот</u>, <span class=\"up\">вышел</span> сеятель", "orig": JN[0]["text"]}, JN[1]])],
        "long": [dict(place([3]), sel=list(range(1, 21)), verses=LONG)], "empty": [dict(place([]), book=0, chapter=0)],
    }
    out = [{"id": k, "type": "scripture", "items": v, "speech": ""} for k, v in items.items()]
    out.append({"id": "per", "type": "scripture", "items": [place([3, 4, 5, 6])], "split": {"mode": "verses", "per": 2}, "speech": ""})
    out.append({"id": "hand", "type": "scripture", "items": [place([3, 4, 5, 6])], "split": {"mode": "manual", "per": 2, "breaks": [6]}, "speech": ""})
    return out


OTHERS = [{"id": "sp", "type": "splash", "speech": "Доброе утро"},
          {"id": "th", "type": "thesis", "parts": [dict(text("Бог сеет щедро"), frame=True), LINE, dict(text("• раз<br>• два", scale=80, align="left"), frame=False)], "speech": "", "valign": "top"},
          {"id": "qu", "type": "quote", "text": "Быть незваным и всё же принятым — это и есть благодать.", "first": "Корри", "last": "тен Бум", "caption": "Убежище", "half": "left", "halfW": 60, "frame": True, "speech": ""},
          {"id": "im", "type": "image", "mode": "ask", "name": "Поле", "desc": "Поле перед жатвой", "speech": ""},
          {"id": "no", "type": "note", "text": "Включить музыку"}]


def doc(blocks, **k):
    return dict({"id": "s119", "v": 2, "app": "swp-sermon", "meta": {"title": "Сеятель и почва", "date": "2026-12-27", "firstName": "Иван", "lastName": "Петров"}, "settings": {"lang": "ru"}, "blocks": blocks}, **k)


@pytest.fixture
def wide(browser, base_url):
    ctx, pg = cloud_page(browser, base_url, user=ME, members={"admin@x.pl": {"role": "editor"}}, viewport={"width": 1366, "height": 768})
    pg.wait_for_selector(".home-top")
    yield pg
    assert not pg.errors
    ctx.close()


def old_slides(pg):
    """Функции предпросмотра архивной версии — рядом с нынешними."""
    src = (ARCHIVE / "preview.js").read_text(encoding="utf-8")
    pg.evaluate("src => { window.OLD = new Function(src.replace(\"'use strict';\", '').replace(/const previewRO[\\s\\S]*$/, '') + '; return { slideEl, fitSlide };')(); }", src)


LAY = """(list) => {
  // один и тот же слайд — прежним и нынешним кодом, в полном размере: совпасть должны положение каждого куска текста, оформление и рамки
  const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:1920px;z-index:-1'; document.body.append(host);
  const look = (make, fit, u) => {
    const sl = make(u); host.replaceChildren(sl); const r = fit(sl, u), q = sl.getBoundingClientRect(), out = [r == null ? null : +r.toFixed(4)];
    const w = document.createTreeWalker(sl, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())){ const g = document.createRange(); g.selectNodeContents(n); const s = getComputedStyle(n.parentNode);
      out.push([n.data, [...g.getClientRects()].map(x => [x.left - q.left, x.top - q.top, x.width, x.height].map(v => +v.toFixed(2)).join()).join(' '), s.fontSize, s.fontWeight, s.lineHeight, s.color, s.textTransform, s.fontStyle].join('|')); }
    sl.querySelectorAll('.framed,.sl-hr,.sl-tr,.sl-author').forEach(x => { const b = x.getBoundingClientRect(); out.push([x.className, b.left - q.left, b.top - q.top, b.width, b.height].join()); });
    return out;
  };
  const res = {};
  units().filter(u => PREVIEW[u.type]).forEach(u => { res[u.id] = [look(OLD.slideEl, OLD.fitSlide, u), look(slideEl, fitSlide, u)]; });
  host.remove(); return res;
}"""


@pytest.mark.parametrize("verses", [{}, {"flow": "lines", "align": "left", "frame": True}, {"flow": "lines", "align": "center", "caps": False, "showTr": False, "valign": "center"}])
def test_same_slides_as_before(wide, verses):
    """Прежний конспект — те же слайды: каждая строка на том же месте, что рисовала архивная версия."""
    open_sermon(wide, doc(OTHERS + every_scripture()), edit=False)
    wide.evaluate("v => { setSlidesBase({ verses:v }); }", verses)
    old_slides(wide)
    res = wide.evaluate(LAY, [])
    assert len(res) >= 14
    for k, (a, b) in res.items():
        assert a == b, k


def test_archive_reads_new_sermon(wide):
    """Конспект новой версии открывается архивной без потери содержания: новые поля — только вид."""
    blocks = OTHERS + every_scripture()
    open_sermon(wide, doc(blocks))
    wide.evaluate("""() => { const b = id => blockById(id);
      b('few').look = { scale:120, lead:90, frame:true, tr:false }; b('two').items[1].look = { scale:80, align:'left' }; b('th').lead = 120; b('qu').lead = 80; change(); }""")
    src = (ARCHIVE / "model.js").read_text(encoding="utf-8")
    old = wide.evaluate("""src => { const N = new Function(src.replace("'use strict';", '') + '; return normalize;')();
      return N(JSON.parse(JSON.stringify(state))).blocks; }""", src)
    now = wide.evaluate("state.blocks")
    assert [b["id"] for b in old] == [b["id"] for b in now]
    keep = lambda b: json.dumps([b["type"], b.get("speech"), b.get("text"), b.get("first"), b.get("last"), b.get("caption"), b.get("name"), b.get("desc"), b.get("url"),
                                 [[i.get("kind"), i.get("html"), i.get("ref"), i.get("sel"), i.get("translation"), i.get("verses")] for i in b.get("items") or b.get("parts") or []]], ensure_ascii=False)
    for a, b in zip(old, now):
        assert keep(a) == keep(b)


def test_layout_fits_laptop(wide):
    """1366 px: лента, лист и слайд с меню — рядом, ничего не выходит за край."""
    open_sermon(wide, doc(OTHERS + every_scripture()))
    g = wide.evaluate("""() => { const r = s => { const x = document.querySelector(s).getBoundingClientRect(); return [x.left, x.right, x.width]; };
      return { film:r('.cols>.film'), scr:r('.cols>.scr'), sv:r('.cols>.sv'), over:document.documentElement.scrollWidth - innerWidth, y:document.documentElement.scrollHeight - innerHeight }; }""")
    assert g["film"][1] <= g["scr"][0] + 1 and g["scr"][1] <= g["sv"][0] + 1 and g["sv"][1] <= 1366.5
    assert g["over"] <= 0 and g["y"] <= 0
    assert g["scr"][2] > 520 and g["sv"][2] > 540
    assert wide.locator(".topbar .seg").count() == 0   # вкладок больше нет: видно и то и другое
    for id in ["sp", "th", "qu", "im", "few", "mix"]:
        wide.evaluate("id => selectBlock(id)", id)
        box = wide.evaluate("""() => { const sv = document.querySelector('.cols>.sv').getBoundingClientRect(), u = [...document.querySelectorAll('.under .ub')].map(x => x.getBoundingClientRect());
          return [u.length, Math.max(...u.map(x => x.right)) <= sv.right, Math.min(...u.map(x => x.left)) >= sv.left, u[0].bottom <= innerHeight]; }""")
        assert box[0] >= 1 and all(box[1:]), id


def test_select_from_both_sides(wide):
    """Выбрали миниатюру — лист едет, только если слайда не видно; курсор на листе выбирает слайд справа и в ленте."""
    open_sermon(wide, doc(OTHERS + every_scripture()))
    wide.locator('.film .st[data-id="th"]').click()
    assert wide.evaluate("[selId, TX.scr.scrollTop]") == ["th", 0]   # тезис и так на виду — лист стоит
    wide.locator('.film .st[data-id="long"]').click()
    wide.wait_for_function("(() => { const a = OL_EDITOR.node('long').getBoundingClientRect(), b = TX.scr.getBoundingClientRect(); return a.top >= b.top && a.top < b.bottom - 60; })()")
    assert wide.locator('.stage .sl').get_attribute("data-id") == "long"
    wide.evaluate("OL_EDITOR.focus('th', 0)")
    wide.wait_for_function("stageEl._id === 'th' && document.querySelector('.film .st.on').dataset.id === 'th'")
    y = wide.evaluate("(() => { TX.scr.scrollTop = 0; return OL_EDITOR.node('qu').getBoundingClientRect().top; })()")
    wide.locator('.film .st[data-id="qu"]').click()
    assert wide.evaluate("OL_EDITOR.node('qu').getBoundingClientRect().top") == y   # строки при выборе не сдвигаются


def test_sheet_and_slide_follow_each_other(wide):
    open_sermon(wide, doc(OTHERS))
    wide.evaluate("OL_EDITOR.focus('qu', 'end')")
    wide.keyboard.type(" Да")
    wide.wait_for_function("document.querySelector('.stage .sl-inner').textContent.includes('Да')")
    wide.wait_for_function("document.querySelector('.film .st[data-id=qu] .sl-inner').textContent.includes('Да')")
    wide.evaluate("removeBlock(blockById('im'))")
    wide.wait_for_function("!OL_EDITOR.node('im')")
    wide.keyboard.press("Control+z")
    wide.wait_for_function("!!OL_EDITOR.node('im') && !!document.querySelector('.film .st[data-id=im]')")


def test_film_modes(wide):
    """Лента: миниатюры, список, скрыта — помнится; лист от этого по ширине не меняется."""
    open_sermon(wide, doc(OTHERS))
    w = wide.evaluate("document.querySelector('.paper').clientWidth")
    wide.get_by_role("button", name="Списком").click()
    assert not wide.locator(".film .st-thumb").first.is_visible() and wide.locator(".film .st-name").first.is_visible()
    wide.get_by_role("button", name="Скрыть слайды").click()
    assert not wide.locator(".film .st").first.is_visible()
    assert wide.evaluate("document.querySelector('.paper').clientWidth") == w
    wide.reload()
    wide.wait_for_selector(".cols.tri")
    wide.get_by_role("button", name="Показать слайды").click()
    assert wide.evaluate("layout.nav") == "list"
    wide.get_by_role("button", name="Миниатюрами").click()
    wide.wait_for_function("document.querySelector('.film .st[data-id=th] .sl-part').getBoundingClientRect().width > 20")


def test_drag_borders(wide):
    open_sermon(wide, doc(OTHERS))
    b = wide.locator(".sv-resize[data-k=paper]").bounding_box()
    w = wide.evaluate("document.querySelector('.paper').clientWidth")
    wide.mouse.move(b["x"] + 5, 400); wide.mouse.down(); wide.mouse.move(b["x"] + 85, 400, steps=4); wide.mouse.up()
    assert abs(wide.evaluate("document.querySelector('.paper').clientWidth") - (w + 80)) <= 2
    wide.evaluate("resetLayout()")
    assert wide.evaluate("document.querySelector('.paper').clientWidth") == w


def test_every_role_sees_columns(browser, base_url):
    """Проповедник видит три колонки, как все; чужие конспекты по-прежнему не видит."""
    ctx, pg = cloud_page(browser, base_url, user={"email": "sp@x.pl", "name": "Пётр"}, members={"sp@x.pl": {"role": "speaker", "firstName": "Пётр", "lastName": "Сидоров"}}, viewport={"width": 1366, "height": 768})
    pg.wait_for_selector(".home-top")
    open_sermon(pg, doc(OTHERS))
    assert pg.locator(".cols.tri > .film").is_visible() and pg.locator(".under .ub").first.is_visible()
    assert not pg.errors
    ctx.close()


def test_narrow_window_keeps_tabs(wide):
    """Уже 1000 px — вкладки «Текст» и «Слайды», как раньше; окно расширили — снова три колонки, правка не теряется."""
    open_sermon(wide, doc(OTHERS))
    wide.set_viewport_size({"width": 940, "height": 800})
    wide.wait_for_selector(".topbar .seg")
    assert wide.evaluate("ed.mode") == "edit"
    if wide.evaluate("view") == "slides":
        assert wide.locator(".stage .sl").is_visible() and wide.locator(".paper").count() == 0
        wide.locator(".seg button", has_text="Текст").click()
    wide.wait_for_selector(".paper")
    assert wide.locator(".film").count() == 0
    wide.set_viewport_size({"width": 1366, "height": 768})
    wide.wait_for_selector(".cols.tri > .film")
    assert wide.locator(".paper").is_visible()


def ub(pg, name):
    return pg.locator(".under").get_by_role("button", name=name, exact=True)


def test_scripture_own_look(wide):
    """Размер, между строками, рамка, перевод — у этого слайда; вернули как было — слайд снова идёт за настройками."""
    open_sermon(wide, doc(OTHERS + every_scripture()))
    wide.evaluate("selectBlock('few')")
    size = lambda s: float(wide.evaluate("s => getComputedStyle(document.querySelector('.stage ' + s)).fontSize", s)[:-2])
    f0 = size(".sl-verse")
    ub(wide, "Размер: меньше").click(); ub(wide, "Размер: меньше").click()
    wide.wait_for_function("f => Math.abs(parseFloat(getComputedStyle(document.querySelector('.stage .sl-verse')).fontSize) - f * .9) < .2", arg=f0)
    assert wide.evaluate("blockById('few').look") == {"scale": 90}
    ub(wide, "Между строками: больше").click()
    ub(wide, "Рамка пунктиром").click()
    ub(wide, "Название перевода на слайде").click()
    assert wide.evaluate("blockById('few').look") == {"scale": 90, "lead": 105, "frame": True, "tr": False}
    wide.wait_for_function("!!document.querySelector('.stage .sl-verse.framed') && !document.querySelector('.stage .sl-tr.on')")
    assert not wide.evaluate("versesCfg().frame")   # общие настройки не тронуты
    for n in ["Размер: больше", "Размер: больше", "Между строками: меньше", "Рамка пунктиром", "Название перевода на слайде"]:
        ub(wide, n).click()
    assert wide.evaluate("blockById('few').look") is None


def test_pick_part_on_slide(wide):
    """Нажали на часть слайда — размер, выравнивание и рамка только у неё; второй раз — снова весь слайд."""
    open_sermon(wide, doc(OTHERS + every_scripture()))
    wide.evaluate("selectBlock('two')")
    wide.wait_for_timeout(400)   # слайд дорисован: показ прежнего поверх нового закончен
    r = wide.locator(".stage [data-i='1'].sl-verse").bounding_box()
    wide.mouse.click(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2)
    assert wide.evaluate("partPick") == 1 and wide.locator(".stage .pk").is_visible()
    ub(wide, "Размер: меньше").click()
    ub(wide, "По левому краю").click()
    ub(wide, "Рамка пунктиром").click()
    assert wide.evaluate("blockById('two').items.map(i => i.look || null)") == [None, {"scale": 95, "align": "left", "frame": True}]
    assert wide.evaluate("blockById('two').look || null") is None
    ub(wide, "Выше").click()
    assert wide.evaluate("[blockById('two').items[0].lang, partPick]") == ["enk", 0]
    r = wide.locator(".stage [data-i='0'].sl-verse").bounding_box()
    wide.mouse.click(r["x"] + 5, r["y"] + 5)
    assert wide.evaluate("partPick") == -1 and wide.locator(".stage .pk").count() == 0
    wide.evaluate("selectBlock('th')")
    wide.wait_for_timeout(400)
    r = wide.locator(".stage .sl-part").nth(1).bounding_box()
    wide.mouse.click(r["x"] + r["width"] / 2, r["y"] + r["height"] / 2)
    ub(wide, "Размер: больше").click()
    assert wide.evaluate("blockById('th').parts.map(p => p.scale)") == [100, None, 85]


def test_split_under_slide(wide):
    """Деление «По стихам» и «Целиком» — под слайдом; у места из одного стиха и у сложного слайда их нет."""
    open_sermon(wide, doc(OTHERS + every_scripture()))
    wide.evaluate("selectBlock('few')")
    ub(wide, "Разделить: по нескольку стихов на слайде").click()
    ub(wide, "Меньше стихов на слайде").click()
    assert wide.evaluate("[blockById('few').split.mode, unitsOf(blockById('few')).length]") == ["verses", 3]
    ub(wide, "Убрать деление").click()
    assert wide.evaluate("unitsOf(blockById('few')).length") == 1
    for id in ["one", "mix", "two", "own"]:
        wide.evaluate("id => selectBlock(id)", id)
        assert ub(wide, "Разделить: по нескольку стихов на слайде").count() == 0, id
        assert ub(wide, "Следующий стих — новым слайдом").count() == 1, id


@pytest.mark.parametrize("w", [1000, 1280, 1366, 1536, 1920])
def test_sheet_not_narrower_than_kinds_row(browser, base_url, w):
    """Лист сузили до упора: ряд «Заставка … Оператору» помещается целиком; в узком окне — прокручивается, но кнопки не наезжают."""
    ctx, pg = sheet(browser, base_url, {"viewport": {"width": w, "height": 700}}, "Всем привет", "")
    grip = pg.locator('.sv-resize[data-k="paper"]').bounding_box()
    pg.mouse.move(grip["x"] + grip["width"] / 2, 400)
    pg.mouse.down()
    pg.mouse.move(60, 400, steps=4)
    pg.mouse.up()
    pg.locator(".rows .ln").last.click()
    pg.wait_for_selector("#opts:not([hidden])")
    g = pg.evaluate("""() => { const O = document.querySelector('#opts'), b = [...O.children], r = x => x.getBoundingClientRect();
      return { n:b.length, cut:b.some(x => x.scrollWidth > x.clientWidth), lap:b.some((x, i) => i && r(x).left < r(b[i - 1]).right - .5), roll:O.scrollWidth - O.clientWidth,
        out:r(O).right - r(document.querySelector('.paper')).right, slide:r(document.querySelector('.cols>.sv')).width, over:document.documentElement.scrollWidth - innerWidth }; }""")
    assert g["n"] == 7 and not g["cut"] and not g["lap"] and g["out"] <= 0 and g["over"] <= 0
    assert g["slide"] >= 379
    if w >= 1280:
        assert g["roll"] <= 0
    ctx.close()
