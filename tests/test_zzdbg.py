from sheet_kit import *
def test_x(browser, base_url):
    for k in (100, 90):
        ctx, pg = sheet(browser, base_url, WEB, "Первая строка", {"type": "thesis", "text": "Тезис"}, "Вторая строка")
        if k != 100: pg.evaluate("SIZE.set(%d)" % k); pg.wait_for_timeout(200)
        a, b = (pg.locator(".rows .x").nth(i).bounding_box() for i in (0, 2))
        print("BOX", k, a, b)
        pg.evaluate("window.MN=0; document.addEventListener('mousemove', e => { MX=e.clientX; MY=e.clientY; MN++; }, true)")
        L = lambda t: print("DBG", t, pg.evaluate("""() => { const s=getSelection(), d=n=>n? (n.nodeType===3?'#'+n.data.slice(0,8):n.nodeName+'.'+n.className):'-'; return [d(s.anchorNode),s.anchorOffset,d(s.focusNode),s.focusOffset,s.toString().replace(/\\n/g,'~'),(document.elementFromPoint(window.MX||0,window.MY||0)||{}).outerHTML.slice(0,60).replace(/\\n/g,'~'),'M'+[window.MX,window.MY,window.MN],[...document.querySelectorAll('#fmt,#opts')].map(x=>x.id+x.hidden+Math.round(x.getBoundingClientRect().top)).join(),document.querySelector('.scr').scrollTop,document.activeElement.className,[...document.querySelectorAll('.rows .x')].map(x=>Math.round(x.getBoundingClientRect().top)).join()].join(' | ')}"""))
        pg.mouse.move(a["x"] + 2, a["y"] + 18); pg.mouse.down(); L("down")
        for i in range(1, 9):
            pg.mouse.move(a["x"] + 2 + 38 * i / 8, a["y"] + 18 + (b["y"] - a["y"]) * i / 8); L(i)
        pg.wait_for_timeout(300); L("wait"); pg.mouse.move(b["x"] + 42, b["y"] + 18, steps=2); L("again")
        pg.mouse.up(); L("up"); pg.wait_for_timeout(300); L("end")
        ctx.close()
    assert 0

