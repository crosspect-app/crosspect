"""Заставка при открытии не дёргается: знак стоит на месте, когда под ним появляется экран, и нет лишней полосы прокрутки (25 декабря 2026)."""
import pytest
from conftest import ME, cloud_page, only_chromium

PROBE = """(() => { window.__f = []; const t = () => {
  const l = document.querySelector('.gate-logo');
  if (l) __f.push({ x:l.getBoundingClientRect().left, y:l.getBoundingClientRect().top, ghost:!!document.querySelector('.gate-ghost') });
  requestAnimationFrame(t); }; requestAnimationFrame(t); })()"""
REC = lambda i: {"id": "s%d" % i, "title": "Проповедь %d" % i, "status": "draft", "meta": {"title": "Проповедь %d" % i}, "blocks": [],
                 "owner": "admin@x.pl", "createdAt": 1000, "updatedAt": 1000 + i}


@pytest.fixture(scope="module")
def bars(_pw):
    """Браузер с обычной полосой прокрутки, занимающей место (в тестах Playwright её прячет)."""
    only_chromium("полоса прокрутки включается флагом Chromium")
    b = _pw.chromium.launch(ignore_default_args=["--hide-scrollbars"])
    yield b
    b.close()


@pytest.mark.parametrize("hash,scrolls", [("#", False), ("#list", True), ("#s=s1", False)])
def test_splash_logo_stays_and_no_extra_scroll(bars, base_url, hash, scrolls):
    ctx, page = cloud_page(bars, base_url, user=ME, members={"admin@x.pl": {"role": "editor"}}, sermons={"s%d" % i: REC(i) for i in range(1, 25)},
                           reduced_motion="no-preference", hash=hash)
    ctx.add_init_script(PROBE)
    page.reload()
    page.wait_for_function("window.__f && __f.some(f => f.ghost) && !document.querySelector('.gate-ghost')", timeout=15000)
    f = page.evaluate("__f")
    assert max(a["x"] for a in f) - min(a["x"] for a in f) < 0.5, (f[0], f[-1])
    assert max(a["y"] for a in f) - min(a["y"] for a in f) < 0.5, (f[0], f[-1])
    d = page.evaluate("(() => { const d = document.documentElement; return [d.scrollHeight - d.clientHeight, innerWidth - d.clientWidth]; })()")
    assert (d[0] > 0 and d[1] > 0) if scrolls else d == [0, 0], d
    assert not page.errors
    ctx.close()
