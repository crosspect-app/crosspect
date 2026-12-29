"""Этап 10.9.6.8 (7 декабря 2026): картинка в виде «Текст», кадр без мелькания, подпись ссылки, «Без автора»."""
import json

from conftest import open_sermon, only_chromium, start_blank
from test_stage1091 import img_sermon, put_image
from test_stage9 import RICH, make, operator_page, press_link, to_text_view


def pic(id, image, **extra):
    b = {"id": id, "type": "image", "name": "Слайд " + id, "mode": "upload", "desc": "", "speech": "",
         "layers": [{"kind": "pic", "id": "a", "imageId": image, "imgW": 800, "imgH": 600, "place": {"cover": True}}]}
    b.update(extra)
    return b


# ---------- 1. Картинка в виде «Текст» ----------

def test_text_view_says_what_is_on_picture_slide(page, sermon):
    put_image(page, "fixture-0001", "p1", 800, 600)
    txt = {"kind": "text", "id": "t", "text": "Надпись на слайде", "x": 0.5, "y": 0.5, "w": 0.5, "size": 72, "color": "#ffffff", "align": "center"}
    s = img_sermon(sermon)
    two = pic("i3", "p1")
    two["layers"] = two["layers"] + [dict(two["layers"][0], id="b")]
    s["blocks"] = [pic("i1", "p1"), pic("i2", "p1", layers=[txt]), two, pic("i4", "p1", layers=[])]
    page.set_viewport_size({"width": 940, "height": 800})   # в трёх колонках надписи и картинка видны на самом слайде
    id = open_sermon(page, s, edit=False)
    to_text_view(page, id)
    line = lambda i: page.locator(".paper .ln[data-id='%s']" % i)
    assert [line(i).locator(".x").inner_text() for i in ("i1", "i2", "i3", "i4")] == ["Слайд i1", "Слайд i2", "Слайд i3", "Слайд i4"]
    assert "Надпись на слайде" in line("i2").inner_text()
    assert line("i1").locator(".clip.on").count() == 1 and line("i4").locator(".clip.on").count() == 0   # картинка есть и картинки ещё нет
    assert not page.errors, page.errors


# ---------- 2. Мелькание ----------

def test_previous_frame_stays_until_picture_is_ready(page, sermon):
    put_image(page, "fixture-0001", "p1", 800, 600, "#dc1e1e")
    put_image(page, "fixture-0001", "p2", 800, 600, "#1e1edc")
    s = img_sermon(sermon)
    s["blocks"] = [pic("i1", "p1"), pic("i2", "p2"), {"id": "t1", "type": "thesis", "name": "Т", "text": "Т", "parts": [{"kind": "text", "html": "Т"}]}]
    open_sermon(page, s)
    page.evaluate("selectBlock('i1')")
    ok = "(() => { const im = document.querySelector('.stage .sl[data-id] .sl-pic img'); return !!im && im.complete && im.naturalWidth > 0 && im.style.display === 'block'; })()"
    page.wait_for_function(ok + " && !document.querySelector('.stage-hold')")
    frames = page.evaluate("""async () => { const out = [];
      for (const id of ['i2', 'i1', 'i2']){
        selectBlock(id);
        for (let k = 0; k < 12; k++){ out.push(!!document.querySelector('.stage .stage-hold') || %s); await new Promise(requestAnimationFrame); }
      } return out; }""" % ok)
    assert all(frames), frames
    page.wait_for_selector(".stage-hold", state="detached")
    assert page.locator(".stage .sl").count() == 1
    # обычный слайд прежний кадр не держит
    page.evaluate("selectBlock('t1')")
    assert page.locator(".stage-hold").count() == 0
    assert not page.errors, page.errors


def test_frame_is_not_held_forever(page, sermon):
    put_image(page, "fixture-0001", "p1", 800, 600)
    s = img_sermon(sermon)
    s["blocks"] = [pic("i1", "p1"), pic("i2", "p1")]
    open_sermon(page, s)
    page.evaluate("selectBlock('i1')")
    page.wait_for_function("!!document.querySelector('.stage .sl-pic img[src]') && !document.querySelector('.stage-hold')")
    page.evaluate("picReady = () => new Promise(() => {}); selectBlock('i2')")
    assert page.locator(".stage-hold").count() == 1
    page.wait_for_selector(".stage-hold", state="detached", timeout=3000)


# ---------- 3. Ссылка ----------

READ = """async () => { const it = (await navigator.clipboard.read())[0], get = async t => (await it.getType(t)).text();
  return [await get('text/plain'), new DOMParser().parseFromString(await get('text/html'), 'text/html').querySelector('a')].map(x => x.href ? [x.href, x.textContent] : x); }"""


def test_link_is_copied_with_title_and_author(browser, base_url):
    only_chromium("буфер обмена читает только Chromium")
    s = json.loads(json.dumps(RICH))
    s["meta"]["title"] = 'Вера <и> "дела"'
    ctx, page = make(browser, base_url, sermon=s)
    to_text_view(page)
    page.wait_for_function("state && state.id === 'r1' && !ed.busy")
    url = press_link(page)
    page.get_by_role("button", name="Скопировать", exact=True).click()
    page.wait_for_selector(".toast:has-text('Ссылка скопирована')")
    assert page.evaluate(READ) == [url, [url, 'Вера <и> "дела" — Иван Петров']]
    # без автора — только название
    page.evaluate("Object.assign(state.meta, { firstName:'', lastName:'', noAuthor:true })")
    assert page.evaluate("opLinkHTML('x')").endswith('дела&quot;</a>')
    # браузер не умеет класть оформление — кладётся сама ссылка
    page.evaluate("window.ClipboardItem = undefined; navigator.clipboard.writeText('')")
    page.get_by_role("button", name="Скопировать", exact=True).click()
    page.wait_for_function("async u => await navigator.clipboard.readText() === u", arg=url)
    assert not page.errors, page.errors
    ctx.close()


def test_operator_page_shows_quote_caption(browser, base_url):
    ctx, page = make(browser, base_url)
    to_text_view(page)
    page.wait_for_function("state && state.id === 'r1' && !ed.busy")
    op = operator_page(ctx, page, press_link(page))
    op.wait_for_selector(".opv-author")
    assert op.locator(".opv-author").inner_text() == "— Иаков, Послание"
    ctx.close()


# ---------- 4. «Без автора» ----------

def test_no_author_model(page):
    r = page.evaluate("""() => [{ title:'x', firstName:'', lastName:'', noAuthor:true }, { title:'x', firstName:'Иван', lastName:'', noAuthor:true },
      { title:'x', noAuthor:'да' }, { title:'x', preacher:'Петров Иван' }].map(meta => { const m = normalize({ app:'swp-sermon', v:2, meta, blocks:[] }).meta; return [m.noAuthor === true, metaMissing(m).length]; })""")
    assert r == [[True, 0], [False, 0], [False, 1], [False, 0]]


def test_real_cloud_keeps_no_author():
    from pathlib import Path
    src = (Path(__file__).parent.parent / "js" / "cloud-api.mjs").read_text(encoding="utf8")
    assert "m.noAuthor === true ? { noAuthor: true }" in src


def test_pick_no_author(page):
    page.evaluate("PREACHERS.length = 0; PREACHERS.push('Петров Иван')")
    start_blank(page)
    page.evaluate("state.meta.title = 'Объявления'; openMeta()")
    trig = page.locator(".sheet .author-field .dfield")
    done = page.locator(".sheet .sheet-foot .btn.primary")
    done.click()
    assert page.locator(".meta-err").inner_text() == "Укажите автора проповеди."
    trig.click()
    page.locator(".dd-list button", has_text="Без автора").click()
    assert trig.inner_text().strip() == "Без автора" and not page.locator(".author-names").is_visible()
    assert page.locator(".meta-err").inner_text() == ""
    done.click()
    page.wait_for_selector(".sheet[aria-label='О проповеди']", state="hidden")
    # после записи и открытия — то же
    page.evaluate("openMeta()")
    assert trig.inner_text().strip() == "Без автора"
    # выбрали человека — пометки нет; вручную — тоже, и имя снова обязательно
    trig.click()
    page.locator(".dd-list button", has_text="Иван Петров").click()
    assert page.evaluate("[preacherName(state.meta), 'noAuthor' in state.meta]") == ["Иван Петров", False]
    trig.click()
    page.locator(".dd-list button", has_text="Без автора").click()
    trig.click()
    page.locator(".dd-list .man").click()
    assert page.evaluate("metaMissing(state.meta)") == ["author"]
    assert not page.errors, page.errors


def test_no_author_is_not_printed_anywhere(page, sermon):
    s = json.loads(json.dumps(sermon))
    s["meta"] = {"title": "Объявления", "date": "2026-12-13", "firstName": "", "lastName": "", "noAuthor": True}
    s["blocks"] = [{"id": "s1", "type": "splash", "speech": ""}]
    id = open_sermon(page, s)
    page.evaluate("selectBlock('s1')")
    page.wait_for_function("document.querySelector('.stage .sl-sp-date').textContent === '13/12'")
    assert page.locator(".stage .sl-sp-name").inner_text() == ""
    d, f = page.locator(".stage .sl-sp-date").bounding_box(), page.locator(".stage .sl-sp-foot").bounding_box()
    assert abs(d["x"] + d["width"] - f["x"] - f["width"]) < 3   # дата на своём месте, справа
    assert "·" not in page.locator(".topbar").inner_text()
    assert page.evaluate("opShareLines('u')[3]") == "Объявления"
    assert page.evaluate("opSnapshot(state).author") == ""
    page.evaluate("buildOperatorPrint()")
    assert page.evaluate("printEl.querySelector('.op-meta').textContent").count("·") == 1   # дата · слайдов
    # правка ушла в облако вместе с пометкой
    page.evaluate("state.meta.title = 'Объявления 2'; change(); saveNow()")
    page.wait_for_function("id => fakeCloud.db().sermons[id].meta.title === 'Объявления 2'", arg=id)
    assert page.evaluate("id => fakeCloud.db().sermons[id].meta.noAuthor", id) is True
    page.evaluate("navigate(LIST_HASH)")
    page.wait_for_selector(".home-top")
    cell = page.locator(".c-author:not([role='columnheader'])")
    assert all("—" not in t for t in cell.all_inner_texts())
    assert not page.errors, page.errors
