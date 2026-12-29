from sheet_kit import OPEN
from test_stage115b import *
import pytest
@pytest.mark.parametrize("w", [1920, 1280, 1000, 999, 890, 819])
def test_p(browser, base_url, w):
    ctx, pg = desk(browser, base_url, W(w, 760))
    print(w, pg.evaluate("""() => { const r = s => { const n = document.querySelector(s); if (!n) return null; const b = n.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.width), getComputedStyle(n).visibility]; };
      return { cols:document.documentElement.dataset.cols, paper:r('.paper'), scr:r('.scr'), film:r('.film'), sv:r('.sv'), mine:r('.mine'), rows:r('.rows'), pbg:getComputedStyle(document.querySelector('.paper')).backgroundColor, desk:getComputedStyle(document.querySelector('.cols')).backgroundColor, top:getComputedStyle(document.querySelector('.topbar')).backgroundColor,
       st:[...document.querySelectorAll('.film .st')].map(s => s.dataset.id+':'+s.querySelector('.st-name').textContent+':'+s.querySelector('.st-n').textContent), tit:[...new Set([...document.querySelectorAll('.cols [title]')].map(e=>e.title))].length }; }"""))
    ctx.close()
