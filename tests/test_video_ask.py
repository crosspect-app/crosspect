"""Видео: старые записи открываются (25 декабря); с этапа 11.10 это не слайд — строка листа: описание и ссылка в одном поле (11.12)."""
import copy

from conftest import open_sermon


def video_sermon(sermon, **kw):
    s = copy.deepcopy(sermon)
    s["blocks"] = [{"id": "s", "type": "splash"}, dict({"id": "v1", "type": "video", "name": "Ролик", "desc": "", "url": "", "from": "", "to": ""}, **kw)]
    return s


def test_old_video_normalized(page):
    r = page.evaluate("""() => normalize({ app:'swp-sermon', v:2, meta:{}, blocks:[
      { id:'a', type:'video', mode:'link', url:'https://x.pl', from:'1:00', to:'01:02:30' },
      { id:'b', type:'video', mode:'send', desc:'', from:'0:00', to:'до конца' },
      { id:'c', type:'video', mode:'send', desc:'со звуком', from:'5 мин 20 сек', to:'после песни' },
      { id:'d', type:'video', url:'https://x.pl' } ] }).blocks""")
    a, b, c, d = r
    assert (a["mode"], a["url"], a["from"], a["to"], a["desc"]) == ("ask", "", "", "", "https://x.pl\nПоказать: 1:00–1:02:30")   # всё — в одном поле (этап 11.12)
    assert (b["mode"], b["desc"], b["from"], b["to"]) == ("ask", "Видео пришлю отдельно.", "", "")
    assert (c["from"], c["to"]) == ("", "")
    assert c["desc"] == "Видео пришлю отдельно. Показать с: 5 мин 20 сек. Показать до: после песни. со звуком"   # время не пропало
    assert d["desc"] == "https://x.pl"
    assert page.evaluate("newBlock('video').mode") == "ask"
    again = page.evaluate("bs => normalize({ app:'swp-sermon', v:2, meta:{}, blocks:bs }).blocks", r)
    assert [x["desc"] for x in again] == [x["desc"] for x in r]
    assert not page.errors, page.errors


def test_parse_time(page):
    got = page.evaluate("['1:30','90:00','1:02:03','5.30','с 2:15','1ч 2м','45 сек','90','','абв'].map(parseTime)")
    assert got == [90, 5400, 3723, 330, 135, 3720, 45, None, None, None]


def test_video_on_sheet(page, sermon):
    """Описание и ссылка — в одном поле строки; в поля справа ничего не выносится, в ленте видео нет."""
    open_sermon(page, video_sermon(sermon, name="Видео"))
    ln = page.locator(".paper .ln[data-id='v1']")
    assert page.locator(".side input[type=url], .side .vt, .side textarea").count() == 0 and ln.locator(".cmb").count() == 0
    ln.locator(".x").click()
    page.keyboard.type("Закат над морем https://x.pl")
    page.wait_for_function("blockById('v1').desc.endsWith('https://x.pl')")
    assert page.evaluate("opSnapshot(state).blocks.find(b => b.t === 'video')") == {"t": "video", "text": "Закат над морем https://x.pl"}
    assert page.locator(".film [data-box=v1]").count() == 0 and page.evaluate("'v1' in slideNums()") is False
    assert not page.errors, page.errors
