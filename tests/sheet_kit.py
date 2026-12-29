"""Лист вкладки «Текст» глазами проповедника: общие помощники тестов (этап 11.8). Раньше лист жил на странице outlines/, теперь — в форме."""
import base64
import datetime

import pytest

from conftest import cloud_page

WEB = {"viewport": {"width": 1080, "height": 800}}
TEL = {"viewport": {"width": 390, "height": 844}, "is_mobile": True, "has_touch": True, "device_scale_factor": 2}
IPHONE = TEL
ANDROID = {"viewport": {"width": 412, "height": 915}, "is_mobile": True, "has_touch": True, "device_scale_factor": 2}
SIZES = pytest.mark.parametrize("size", [WEB, IPHONE, ANDROID], ids=["web", "iphone", "android"])
TWO = pytest.mark.parametrize("size", [WEB, IPHONE], ids=["web", "iphone"])
IVAN = {"email": "ivan@x.pl", "name": "Ivan P"}
SPEAKER = {"ivan@x.pl": {"role": "speaker", "firstName": "Иван", "lastName": "Петров"}}
YEAR = datetime.date.today().year
OPEN = "a"
JPG = {"name": "поле.png", "mimeType": "image/png"}


def outline(id, title="Сеятель и почва", owner="ivan@x.pl", status="work", date=f"{YEAR}-11-15", rows=None, **kw):
    """Конспект строками, каким он был в прежних «Конспектах»: его же переносит js/moveoutlines.js."""
    return dict({"id": id, "v": 1, "title": title, "date": date, "firstName": "Иван", "lastName": "Петров", "status": status, "owner": owner, "rev": 1,
                 "rows": rows or [{"id": "r1", "type": "splash"}], "createdAt": 1000, "updatedAt": 1000}, **kw)


def start(browser, base_url, size, user=IVAN, members=None, outlines=None, open=None, edit=True, **kw):
    """Форма под проповедником. outlines — конспекты строками: в «облако» они ложатся готовыми проповедями. open — какой открыть (и начать правку)."""
    ctx, pg = cloud_page(browser, base_url, user=user, members=SPEAKER if members is None else members, **size, **kw)
    pg.wait_for_selector(".home-top")
    seed(pg, *(outlines or []))
    if open:
        pg.evaluate("id => navigate(sermonHash(id))", open)
        ready(pg, edit)
        ls = [r for o in outlines if o["id"] == open for r in o["rows"][1:]]
        if any(r["type"] == "text" and not r["text"] for r in ls):   # пустые строки живут только на листе: поставить их туда, где они в тесте
            pg.evaluate("""ls => { const cur = OL_EDITOR.doc().rows.filter(r => r.type !== 'text' || r.text), old = [cur.shift()]; ls.forEach(x => old.push(x ? cur.shift() : olRow('text')));
              TX_ROWS.rows = txDerive(old); OL_EDITOR.update(txDoc(TX_ROWS.rows)); }""", [r["type"] != "text" or r["text"] for r in ls])
    return ctx, pg


def seed(pg, *outs):
    pg.evaluate("""outs => { const db = fakeCloud.db(); localStorage.setItem('fake-autosave', '400');
      outs.forEach((o, i) => { const s = normalize({ id:o.id, blocks:outlineBlocks(normOutline(o).rows) });
        db.sermons[o.id] = { id:o.id, v:2, meta:{ title:o.title, date:o.date, firstName:o.firstName, lastName:o.lastName }, settings:{}, blocks:JSON.parse(JSON.stringify(s.blocks)), status:MOVE_STATUS[o.status],
          owner:o.owner, createdBy:o.owner, createdAt:1000, updatedAt:1000 + i, updatedBy:o.owner, lock:null }; });
      fakeCloud.put(db); }""", list(outs))
    pg.reload()
    pg.wait_for_selector(".home-top")


def sheet(browser, base_url, size, *lines, **kw):
    return start(browser, base_url, size, outlines=[outline("a", rows=T(*(lines or [""])))], open="a", **kw)


def ready(pg, edit=True):
    """Конспект открыт; edit — в правке: если ещё нет, нажать «Редактировать»."""
    pg.wait_for_selector(".doc-t")
    pg.wait_for_function("OL_EDITOR.doc() && document.querySelectorAll('.rows .ln').length > 0 && !ed.busy")
    if edit:
        if pg.evaluate("ed.mode") != "edit":
            pg.locator(".hd-act", has_text="Редактировать").click()
        pg.wait_for_function("ed.mode === 'edit' && !ed.busy && TX.mine")


def back(pg):
    pg.locator(".hd-back").click()
    pg.wait_for_selector(".home-top")


def texts(pg, sel):
    return [t.replace("\xa0", " ") for t in pg.locator(sel).all_inner_texts()]


def clean(pg):
    """Ошибок скриптов нет. Не в счёт: Firefox жалуется на шрифты, не успевшие загрузиться до ухода со страницы."""
    bad = [e for e in pg.errors if "interactive-widget" not in e and "downloadable font" not in e]
    assert not bad, bad


def done(ctx, pg):
    clean(pg)
    ctx.close()


def T(*lines):
    """Строки конспекта: строка — текст, словарь — слайд."""
    return [{"id": "r0", "type": "splash"}] + [dict({"id": f"r{i + 1}"}, **(x if isinstance(x, dict) else {"type": "text", "text": x})) for i, x in enumerate(lines)]


rows = lambda pg: pg.evaluate("OL_EDITOR.doc().rows")
kinds = lambda pg: [r["type"] for r in rows(pg)]
solid = lambda pg: [r["type"] for r in rows(pg) if r["type"] != "text" or r["text"]]   # без пустых строк: в документе их нет
lines = lambda pg: [r.get("text", "") for r in rows(pg) if r["type"] == "text"]
cloud = lambda pg, id="a": pg.evaluate("""id => { const r = fakeCloud.db().sermons[id], keep = state, was = TX_ROWS.rows, f = TX_ROWS.fresh; if (!r) return null;
  state = normalize(r); TX_ROWS.fresh = new Set(); const rows = txDerive([]); state = keep; TX_ROWS.rows = was; TX_ROWS.fresh = f;
  return { title:r.meta.title, date:r.meta.date, status:r.status, rows, deletedAt:r.deletedAt || 0 }; }""", id)   # что лежит в «облаке» — строками
bare = lambda rs: [{k: v for k, v in r.items() if k != "m" and not (k == "id" and r["type"] == "text")} for r in rs]   # без номеров абзацев (они только на листе) и отметок оформления
last = lambda pg: rows(pg)[-1]


def dom_ok(pg):
    """Лист на экране совпадает с тем, что сохраняется."""
    bad = pg.evaluate("""() => { const rs = OL_EDITOR.doc().rows, ls = [...document.querySelectorAll('.rows > :not(.lip)')], out = [];
      if (ls.length !== rs.length) out.push('строк ' + ls.length + ' вместо ' + rs.length);
      rs.forEach((r, i) => { const x = ls[i] && ls[i].querySelector('.x'); if (!ls[i] || ls[i].dataset.id !== r.id) out.push('не та строка ' + i); else if (x && x.textContent.trim() !== r.text.trim()) out.push([x.textContent, r.text].join(' ≠ ')); });
      return out; }""")
    assert not bad, bad


def caret(pg):
    """[номер строки, место курсора]"""
    return pg.evaluate("""() => { const s = getSelection(), n = s.anchorNode, l = (n.nodeType === 1 ? n : n.parentElement).closest('.ln'), x = l.querySelector('.x'), r = document.createRange();
      r.setStart(x, 0); r.setEnd(s.anchorNode, s.anchorOffset); return [[...document.querySelectorAll('.rows .ln')].indexOf(l), r.toString().length]; }""")


def put(pg, i, off):
    """Курсор в строку i на место off."""
    pg.evaluate("""([i, off]) => { const x = document.querySelectorAll('.rows .ln')[i].querySelector('.x'), t = x.firstChild; document.querySelector('.rows').focus({ preventScroll:true });
      getSelection().collapse(t && t.nodeType === 3 ? t : x, t && t.nodeType === 3 ? off : 0); }""", [i, off])
    pg.wait_for_timeout(50)


def pick(pg, i, a, j, b):
    pg.evaluate("""([i, a, j, b]) => { const x = k => document.querySelectorAll('.rows .ln')[k].querySelector('.x').firstChild; document.querySelector('.rows').focus({ preventScroll:true });
      getSelection().setBaseAndExtent(x(i), a, x(j), b); }""", [i, a, j, b])
    pg.wait_for_timeout(50)


def keys(pg, text):
    """Набор в полосе Писания: русских букв в раскладке Playwright нет, поэтому событиями."""
    for ch in text:
        pg.evaluate("k => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key:k, bubbles:true, cancelable:true }))", ch)


def add(pg, kind):
    pg.locator(f"#opts [data-add={kind}]").click()


def paste(pg, text, html=""):
    pg.evaluate("""([t, h]) => { const d = new DataTransfer(); d.setData('text/plain', t); if (h) d.setData('text/html', h);
      document.activeElement.dispatchEvent(Object.defineProperty(new Event('paste', { bubbles:true, cancelable:true }), 'clipboardData', { value:d })); }""", [text, html])


def saved(pg):
    """Набранное ушло в облако"""
    pg.wait_for_function("cloudSermon() && !isDirty() && !ed.saving")


def status(pg, label):
    pg.locator(".topbar .stdrop").click()
    pg.locator(".dd-list button").filter(has_text=label).click()


def offline(pg, on):
    pg.evaluate("on => { on ? localStorage.setItem('fake-offline', '1') : localStorage.removeItem('fake-offline'); if (!on) window.dispatchEvent(new Event('online')); }", on)


def neat(pg, tel):
    """Страница не шире экрана, подсказок нет; на телефоне кнопки от 36 px, поля от 16 px."""
    bad = pg.evaluate("""tel => { const out = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push('ширина ' + document.documentElement.scrollWidth);
      if (document.documentElement.scrollHeight > innerHeight) out.push('высота ' + document.documentElement.scrollHeight);
      document.querySelectorAll('.cols > .scr [title], .cols > .pan [title]').forEach(e => out.push('подсказка ' + e.title));
      document.querySelectorAll('button,a,input:not([type=file])').forEach(e => { const r = e.getBoundingClientRect(); if (!r.width) return;
        if (!e.textContent.trim() && !e.getAttribute('aria-label') && !e.closest('label')) out.push('без имени: ' + e.className);
        if (!e.closest('#opts,.stp') && (r.right > innerWidth + 1 || r.left < -1)) out.push(e.className + ' за краем');
        if (tel && r.height < 36 && !e.matches('.gap')) out.push(e.className + ' ' + r.height); });
      if (tel) document.querySelectorAll('input,.x').forEach(e => { if (parseFloat(getComputedStyle(e).fontSize) < 16) out.push(e.className + ' мелкий'); });
      return out; }""", tel)
    assert not bad, bad


def png(browser, w=900, h=500):
    pg = browser.new_page()
    data = pg.evaluate("([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#7a9a55'; g.fillRect(0, 0, w, h); return c.toDataURL('image/png').split(',')[1]; }", [w, h])
    pg.close()
    return dict(JPG, buffer=base64.b64decode(data))
