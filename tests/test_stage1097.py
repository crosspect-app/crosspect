"""Этап 10.9.7: зерно слайдов как в фоторедакторах — без повторов, с нормальным распределением, одинаковое в форме и в JPEG."""
import pytest

from conftest import cloud_page

ED = {"email": "ed@x.pl", "name": "Редактор"}
MEMBERS = {"ed@x.pl": {"name": "Редактор", "role": "editor"}}
FLAT = {"stripesV": 100, "stripesH": 0, "spots": 0, "shades": 1, "color": "#4a5a9e", "spread": 0, "blur": 0,
        "grain": 100, "grainKind": "coarse", "base": 10, "vignette": 0, "seed": 3}

# яркость текстуры и связь её с самой собой при сдвиге (1 — полный повтор, 0 — ничего общего)
STATS = """async kind => {
  const img = new Image(); img.src = grainTile(kind).data.slice(4, -1); await img.decode();
  const w = img.width, hh = img.height, c = document.createElement('canvas'); c.width = w; c.height = hh;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, w, hh).data, f = new Float32Array(w * hh);
  let m = 0; for (let i = 0; i < f.length; i++){ f[i] = d[i * 4 + 1]; m += f[i]; } m /= f.length;
  let v = 0, near = 0; for (let i = 0; i < f.length; i++){ f[i] -= m; v += f[i] * f[i]; if (Math.abs(f[i]) < 1) near++; }
  const corr = (dx, dy) => { let s = 0, n = 0; for (let y = 0; y < hh - dy; y++) for (let i = 0; i < w - dx; i++){ s += f[y * w + i] * f[(y + dy) * w + i + dx]; n++; } return s / n / (v / f.length); };
  let rep = 0; for (const s of [32, 64, 96, 128, 192, 256, 384, 512, 640, 960]) rep = Math.max(rep, Math.abs(corr(s, 0)), s < hh ? Math.abs(corr(0, s)) : 0, s < hh ? Math.abs(corr(s, s)) : 0);
  return { w, h:hh, mean:m, sd:Math.sqrt(v / f.length), next:corr(1, 0), down:corr(0, 1), rep };
}"""


@pytest.fixture()
def page(browser, base_url):
    ctx, page = cloud_page(browser, base_url, user=ED, members=MEMBERS)
    page.wait_for_selector(".home-top")
    yield page
    assert not page.errors, page.errors
    ctx.close()


@pytest.mark.parametrize("kind", ["fine", "coarse", "color"])
def test_grain_has_no_repeats(page, kind):
    s = page.evaluate(STATS, kind)
    assert (s["w"], s["h"]) == (1920, 1080)      # текстура на весь кадр
    assert s["rep"] < 0.02, s                    # раньше плитка 128 или 192 px повторялась точь-в-точь
    assert abs(s["mean"] - 128) < 2, s           # середина — серый: overlay не сдвигает цвета фона
    assert 35 < s["sd"] < 65, s
    assert 0.1 < s["next"] < 0.95 and abs(s["next"] - s["down"]) < 0.05, s   # у зёрен есть размер, одинаковый по обеим осям


def test_coarse_grain_is_bigger(page):
    assert page.evaluate(STATS, "coarse")["next"] > page.evaluate(STATS, "fine")["next"] + 0.1


def test_grain_is_not_drawn_before_first_slide(page):
    """Корень страницы — без текстуры; без зерна (ползунок 0) она слайду не нужна"""
    assert page.evaluate("document.documentElement.style.getPropertyValue('--sl-grain').trim()") == "none"
    assert page.evaluate("b => bgVars(normBg(b))['--sl-grain']", {**FLAT, "grain": 0}) == "none"


def test_grain_gets_into_jpeg(page):
    """На странице зерно — ссылка blob:, в JPEG попадает сама картинка: разброс яркости есть, без зерна его нет"""
    sd = page.evaluate("""async bg => {
      const keep = SLIDES_BASE, out = [];
      try {
        for (const grain of [100, 0]){
          SLIDES_BASE = mergeSlides(SLIDES_DEFAULT, { bg:Object.assign({}, bg, { grain }) });
          const bm = await createImageBitmap(await renderJPEG({ id:'x', type:'image' })), c = document.createElement('canvas'); c.width = 400; c.height = 400;
          const x = c.getContext('2d'); x.drawImage(bm, -700, -300);
          const d = x.getImageData(0, 0, 400, 400).data; let s = 0, q = 0; const n = d.length / 4;
          for (let i = 0; i < d.length; i += 4){ s += d[i + 1]; q += d[i + 1] * d[i + 1]; }
          out.push(Math.sqrt(q / n - s * s / n / n));
        }
      } finally { SLIDES_BASE = keep; }
      return out;
    }""", FLAT)
    assert sd[0] > 12 and sd[1] < 3, sd
