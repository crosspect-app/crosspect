"""Видео (25 декабря): «Попросить редактора» / «Указать ссылку», время — часы, минуты, секунды, «До конца»; старые записи открываются."""
import copy

from conftest import open_sermon


def video_sermon(sermon, **kw):
    s = copy.deepcopy(sermon)
    s["blocks"] = [{"id": "s", "type": "splash"}, dict({"id": "v1", "type": "video", "name": "Ролик", "desc": "", "url": "", "from": "", "to": ""}, **kw)]
    return s


def open_video(page, sermon, **kw):
    open_sermon(page, video_sermon(sermon, **kw))
    page.evaluate("selectBlock('v1')")
    page.wait_for_selector(".side .toggle")


def blk(page):
    return page.evaluate("JSON.parse(JSON.stringify(blockById('v1')))")


def test_old_video_normalized(page):
    r = page.evaluate("""() => normalize({ app:'swp-sermon', v:2, meta:{}, blocks:[
      { id:'a', type:'video', mode:'link', url:'https://x.pl', from:'1:00', to:'01:02:30' },
      { id:'b', type:'video', mode:'send', desc:'', from:'0:00', to:'до конца' },
      { id:'c', type:'video', mode:'send', desc:'со звуком', from:'5 мин 20 сек', to:'после песни' },
      { id:'d', type:'video', url:'https://x.pl' } ] }).blocks""")
    a, b, c, d = r
    assert (a["mode"], a["from"], a["to"]) == ("link", "1:00", "1:02:30")
    assert (b["mode"], b["desc"], b["from"], b["to"]) == ("ask", "Видео пришлю отдельно.", "", "")
    assert (c["from"], c["to"]) == ("", "")
    assert c["desc"] == "Видео пришлю отдельно. Показать с: 5 мин 20 сек. Показать до: после песни. со звуком"   # время не пропало
    assert d["mode"] == "link"
    assert page.evaluate("newBlock('video').mode") == "ask"
    again = page.evaluate("bs => normalize({ app:'swp-sermon', v:2, meta:{}, blocks:bs }).blocks", r)
    assert [x["desc"] for x in again] == [x["desc"] for x in r]
    assert not page.errors, page.errors


def test_parse_time(page):
    got = page.evaluate("['1:30','90:00','1:02:03','5.30','с 2:15','1ч 2м','45 сек','90','','абв'].map(parseTime)")
    assert got == [90, 5400, 3723, 330, 135, 3720, 45, None, None, None]


def test_ask_editor(page, sermon):
    open_video(page, sermon, mode="ask", url="https://old.example", **{"from": "1:30"})
    assert page.locator(".side .vt").count() == 0 and page.locator(".side .toggle").count() == 1   # только описание
    assert "1:30" not in page.locator(".stage").inner_text()
    assert page.locator(".side .toggle").first.locator("button").all_text_contents() == ["Попросить редактора", "Указать ссылку"]
    ta = page.locator(".side .bbody textarea").first
    assert ta.get_attribute("placeholder").replace("\u00a0", " ") == "Опишите видео или отправьте его редактору в Телеграм."
    assert page.locator(".side .callout").count() == 0
    assert page.locator(".film [data-box=v1] .ph-thumb").inner_text() == "Сделает редактор"
    ta.fill("Закат над морем")
    assert page.locator(".film [data-box=v1] .ph-thumb").inner_text() == "Сделает редактор"
    notes = page.evaluate("pptxNotes(blockById('v1'), 2, true)")
    assert "Описание: Закат над морем" in notes and "old.example" not in notes and "1:30" not in notes
    assert not page.evaluate("opSnapshot(state).blocks.find(b => b.t === 'video').from")
    page.locator(".side .toggle button", has_text="Указать ссылку").click()
    assert page.locator(".side input[type=url]").input_value() == "https://old.example"
    assert not page.errors, page.errors


def test_time_fields(page, sermon):
    open_video(page, sermon, mode="link", url="https://x.pl")
    f = page.locator(".side .vt-from input")
    assert f.count() == 3 and page.locator(".side .vt-to").count() == 0   # «До конца» вместо полей
    f.nth(1).fill("90"); f.nth(2).fill("5"); f.nth(2).blur()
    assert blk(page)["from"] == "1:30:05"
    assert [f.nth(i).input_value() for i in range(3)] == ["1", "30", "5"]
    f.nth(0).fill("ab"); assert f.nth(0).input_value() == ""
    page.locator(".side .toggle button", has_text="Время").click()
    t = page.locator(".side .vt-to input")
    assert t.count() == 3 and t.nth(0).evaluate("e => e === document.activeElement")
    assert blk(page)["to"] == ""   # ещё не ввели — до конца
    t.nth(0).evaluate("""e => { const d = new DataTransfer(); d.setData('text', '1:42:10');
      const ev = new Event('paste', { bubbles:true, cancelable:true });
      Object.defineProperty(ev, 'clipboardData', { value:d });   // Firefox не передаёт данные через конструктор ClipboardEvent
      e.dispatchEvent(ev); }""")
    assert blk(page)["to"] == "1:42:10"
    assert [t.nth(i).input_value() for i in range(3)] == ["1", "42", "10"]
    page.locator(".side .toggle button", has_text="До конца").click()
    assert blk(page)["to"] == "" and page.locator(".side .vt-to").count() == 0
    assert not page.errors, page.errors
