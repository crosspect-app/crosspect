'use strict';

/* ========= Фон слайдов (этапы 7.3 и 7.5) =========
   Фон слайда берётся из формата (этап 7.5, ниже «Форматы фона»): sermonBg(проповедь). У формата свой bg:
   bg = null — прежний фон «Ember», один в один: четыре размытых пятна (.sl-glow), зерно, затемнение краёв (css/style.css).
   bg = { … } — фон из генератора: узор (полосы по вертикали, по горизонтали, пятна — их можно смешивать), оттенки от основного
   цвета, размытие, зерно, яркость основы, затемнение краёв, номер варианта (seed).
   Генератор рисует узор один раз в картинку (960×520, JPEG) и кладёт её в CSS-переменную слайда: так лента с десятками
   миниатюр не размывает ничего заново, а JPEG получает ту же картинку, что и предпросмотр.
   Случайность — только от номера варианта: у всех и при каждом открытии фон одинаковый. Зерно тоже повторяемое. */

/* Ползунки у формата с прежним фоном (bg = null: System Template и его копия, пока её не трогали). Подобраны близко к прежнему фону */
const BG_START = { stripesV:0, stripesH:0, spots:100, shades:4, color:'#c9702a', spread:30, blur:60, grain:60, grainKind:'fine', base:8, vignette:35, seed:1 };
const BG_GRAIN_KINDS = ['fine', 'coarse', 'color'];

/* Повторяемый генератор случайных чисел (mulberry32): одно и то же зерно — одна и та же последовательность */
function seededRandom(seed){
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Проверка и пределы: всё неизвестное и неправильное заменяется начальным значением. Не объект — прежний фон (null) */
function normBg(b){
  if (!b || typeof b !== 'object') return null;
  const S = BG_START, n = (k, a, z) => clampN(b[k], a, z, S[k]);
  const color = /^#[0-9a-f]{6}$/i.test(String(b.color || '')) ? String(b.color).toLowerCase() : S.color;
  return { stripesV:n('stripesV', 0, 100), stripesH:n('stripesH', 0, 100), spots:n('spots', 0, 100), shades:n('shades', 1, 20),
    color, spread:n('spread', 0, 100), blur:n('blur', 0, 100), grain:n('grain', 0, 100), grainKind:oneOf(b.grainKind, BG_GRAIN_KINDS, S.grainKind),
    base:n('base', 0, 40), vignette:n('vignette', 0, 100), seed:n('seed', 1, 9999) };
}

/* ----- Цвета ----- */
function hexToHsl(hex){
  const v = parseInt(hex.slice(1), 16), r = (v >> 16 & 255) / 255, g = (v >> 8 & 255) / 255, b = (v & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d){
    s = d / (1 - Math.abs(2 * l - 1));
    h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
  }
  return [h, s * 100, l * 100];
}
const hslCss = (c, a) => 'hsla(' + c[0].toFixed(1) + ',' + c[1].toFixed(1) + '%,' + c[2].toFixed(1) + '%,' + (a == null ? 1 : a) + ')';
const clamp01 = (v, a, b) => Math.min(b, Math.max(a, v));
/* Оттенки узора: первый — сам основной цвет. При малом разбросе остальные — он же светлее, темнее, насыщеннее;
   чем больше разброс, тем дальше они уходят по цветовому кругу (до противоположного цвета) */
function bgPalette(bg, rnd){
  const base = hexToHsl(bg.color), k = bg.spread / 100, out = [base];
  for (let i = 1; i < bg.shades; i++){
    const dh = (rnd() * 2 - 1) * 180 * k * k + (rnd() * 2 - 1) * 12 * k;
    const dl = (rnd() * 2 - 1) * (12 + 14 * k), ds = (rnd() * 2 - 1) * (15 + 15 * k) + 8 * (1 - k);
    out.push([(base[0] + dh + 360) % 360, clamp01(base[1] + ds, 4, 100), clamp01(base[2] + dl, 5, 85)]);
  }
  return out;
}

/* ----- Картинка фона ----- */
const BG_W = 960, BG_H = 520;   // панель слайда 1832×992 — те же пропорции; узор размыт, поэтому картинке хватает половины размера
const bgCache = new Map();
function canvasOf(w, hh){ const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; }
/* Размыть слой L и положить на холст x. Где браузер не умеет фильтр холста, размытие — уменьшением и обратным увеличением */
function blurInto(x, L, px, m){
  if (px < 0.5){ x.drawImage(L, -m, -m); return; }
  if ('filter' in x){ x.filter = 'blur(' + px.toFixed(1) + 'px)'; x.drawImage(L, -m, -m); x.filter = 'none'; return; }
  const f = Math.max(1, px / 3), s = canvasOf(Math.max(2, Math.round(L.width / f)), Math.max(2, Math.round(L.height / f))), y = s.getContext('2d');
  y.imageSmoothingQuality = 'high'; y.drawImage(L, 0, 0, s.width, s.height);
  x.imageSmoothingQuality = 'high'; x.drawImage(s, -m, -m, L.width, L.height);
}
function paintBg(bg){
  const rnd = seededRandom(bg.seed * 7919 + 13), pal = bgPalette(bg, rnd);
  const order = pal.map((c, i) => i);
  for (let i = order.length - 1; i > 0; i--){ const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const cv = canvasOf(BG_W, BG_H), x = cv.getContext('2d');
  // основа — тёмная панель с лёгким оттенком основного цвета
  const h0 = hexToHsl(bg.color);
  x.fillStyle = hslCss([h0[0], 12, bg.base]); x.fillRect(0, 0, BG_W, BG_H);
  // узор — на отдельном слое с запасом по краям, чтобы размытие не темнило края
  const px = bg.blur * 0.6, m = Math.ceil(px * 2) + 4, W = BG_W + 2 * m, H = BG_H + 2 * m;
  const L = canvasOf(W, H), y = L.getContext('2d');
  const weights = () => { const w = pal.map(() => 0.55 + rnd() * 0.9), t = w.reduce((a, b) => a + b, 0); return w.map(v => v / t); };
  const stripes = (alpha, vertical) => {
    if (!alpha) return;
    const w = weights(), len = vertical ? W : H;
    let at = 0;
    y.globalAlpha = alpha / 100;
    order.forEach((ci, i) => {
      const sz = w[i] * len;
      y.fillStyle = hslCss(pal[ci]);
      if (vertical) y.fillRect(Math.floor(at), 0, Math.ceil(sz) + 1, H); else y.fillRect(0, Math.floor(at), W, Math.ceil(sz) + 1);
      at += sz;
    });
    y.globalAlpha = 1;
  };
  stripes(bg.stripesV, true);
  stripes(bg.stripesH, false);
  if (bg.spots){
    const a = bg.spots / 100;
    order.forEach(ci => {
      // пятна — ближе к краям, как в прежнем фоне: середина под текстом остаётся темнее
      const ang = rnd() * Math.PI * 2, rr = 0.55 + rnd() * 0.5;
      const cx = m + (0.5 + Math.cos(ang) * rr / 2) * BG_W, cy = m + (0.5 + Math.sin(ang) * rr / 2) * BG_H, r = (0.12 + rnd() * 0.22) * BG_W;
      const g = y.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, hslCss(pal[ci], a)); g.addColorStop(0.5, hslCss(pal[ci], a * 0.45)); g.addColorStop(1, hslCss(pal[ci], 0));
      y.fillStyle = g; y.fillRect(0, 0, W, H);
    });
  }
  blurInto(x, L, px, m);
  return cv.toDataURL('image/jpeg', 0.92);
}
function bgImage(bg){
  const key = JSON.stringify(bg);
  let u = bgCache.get(key);
  if (!u){
    try { u = 'url(' + paintBg(bg) + ')'; } catch(e){ u = 'none'; }
    if (bgCache.size > 8) bgCache.delete(bgCache.keys().next().value);
    bgCache.set(key, u);
  }
  return u;
}

/* ----- Зерно -----
   Как в фоторедакторах (слой 50% серого с гауссовым шумом в Photoshop; «Размер» и «Неровность» в Camera Raw и Lightroom):
   - шум с нормальным распределением вокруг серого: в наложении overlay серый ничего не меняет, поэтому цвета фона не сдвигаются,
     а чёрное и белое остаются почти чистыми, зерно видно в средних тонах;
   - у зёрен есть свой размер: шум чуть размыт, а не «точка в пиксель»; к нему подмешаны зёрна крупнее — сгустки;
   - сила зерна по кадру немного гуляет (неровность);
   - текстура размером с весь кадр: на панели слайда ничего не повторяется. Края сходятся: где поверхность больше, шва нет.
   Повторяемо: последовательность только от номера (seed). */
const GRAIN_W = 1920, GRAIN_H = 1080;
/* size — размытие зёрен, px кадра; clump — доля сгустков (они в 2–4 раза крупнее зерна); rough — неровность силы; sigma — контраст (0–255);
   chroma — доля своего шума у каждого канала */
const GRAIN_LOOK = {
  fine:   { seed:1729,  size:0.55, clump:0.24, rough:0.06, sigma:50, chroma:0 },
  coarse: { seed:4104,  size:1.15, clump:0.30, rough:0.08, sigma:56, chroma:0 },
  color:  { seed:13832, size:0.70, clump:0.24, rough:0.06, sigma:50, chroma:0.75 }
};
/* Нормальный шум: сумма четырёх байтов одного случайного числа (среднее 0, разброс 1) */
function gaussField(n, seed){
  const out = new Float32Array(n), k = 1 / 147.8;
  let a = seed | 0;
  for (let i = 0; i < n; i++){
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    t ^= t >>> 14;
    out[i] = ((t & 255) + (t >>> 8 & 255) + (t >>> 16 & 255) + (t >>> 24) - 510) * k;
  }
  return out;
}
/* Гауссово размытие по кругу (правый край переходит в левый) и возврат прежнего разброса */
function softField(f, w, hh, sigma){
  const r = Math.max(1, Math.ceil(sigma * 2.5)), k = [];
  let sum = 0, sq = 0;
  for (let i = -r; i <= r; i++){ const v = Math.exp(-i * i / (2 * sigma * sigma)); k.push(v); sum += v; sq += v * v; }
  const g = Math.sqrt(sq);   // разброс после прохода — корень из суммы квадратов весов; делим сразу на него
  for (let i = 0; i < k.length; i++) k[i] /= g;
  const row = new Float32Array(w + 2 * r), mid = new Float32Array(f.length), out = new Float32Array(f.length);
  for (let y = 0; y < hh; y++){
    const o = y * w;
    for (let x = 0; x < w + 2 * r; x++) row[x] = f[o + (x - r + w) % w];
    for (let x = 0; x < w; x++){ let v = 0; for (let i = 0; i < k.length; i++) v += row[x + i] * k[i]; mid[o + x] = v; }
  }
  for (let y = 0; y < hh; y++){
    const o = y * w;
    for (let i = 0; i < k.length; i++){
      const q = ((y + i - r + hh) % hh) * w, c = k[i];
      for (let x = 0; x < w; x++) out[o + x] += mid[q + x] * c;
    }
  }
  return out;
}
/* Поле в step раз мельче размером, растянутое до w × hh плавно и по кругу */
function wideField(w, hh, step, soft, seed){
  const sw = Math.round(w / step), sh = Math.round(hh / step), f = softField(gaussField(sw * sh, seed), sw, sh, soft), out = new Float32Array(w * hh);
  const x0 = new Int32Array(w), x1 = new Int32Array(w), fx = new Float32Array(w);
  for (let x = 0; x < w; x++){ const u = x * sw / w; x0[x] = u | 0; x1[x] = ((u | 0) + 1) % sw; fx[x] = u - (u | 0); }
  for (let y = 0; y < hh; y++){
    const v = y * sh / hh, a = (v | 0) * sw, b = (((v | 0) + 1) % sh) * sw, t = v - (v | 0), o = y * w;
    for (let x = 0; x < w; x++){
      const p = f[a + x0[x]] * (1 - fx[x]) + f[a + x1[x]] * fx[x], q = f[b + x0[x]] * (1 - fx[x]) + f[b + x1[x]] * fx[x];
      out[o + x] = p * (1 - t) + q * t;
    }
  }
  return out;
}
/* Текстура зерна w × hh на холсте */
function paintGrain(L, w, hh){
  const n = w * hh, fine = softField(gaussField(n, L.seed), w, hh, L.size), big = wideField(w, hh, 2, 0.8 + L.size * 0.7, L.seed + 1), rough = wideField(w, hh, 24, 1.2, L.seed + 2);
  const tone = L.chroma ? [3, 4, 5].map(i => softField(gaussField(n, L.seed + i), w, hh, L.size * 1.4)) : null;
  const c = canvasOf(w, hh), x = c.getContext('2d'), d = x.createImageData(w, hh), px = d.data;   // значения вне 0–255 массив обрежет сам
  const ka = Math.sqrt(1 - L.clump * L.clump), kc = L.chroma, kl = Math.sqrt(1 - kc * kc);
  for (let i = 0, j = 0; i < n; i++, j += 4){
    const amp = L.sigma * (1 + L.rough * rough[i]), g = fine[i] * ka + big[i] * L.clump;
    if (tone){ for (let m = 0; m < 3; m++) px[j + m] = 128 + amp * (g * kl + tone[m][i] * kc); }
    else px[j] = px[j + 1] = px[j + 2] = 128 + amp * g;
    px[j + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  return c;
}
/* Зерно слайда: одна текстура на вид зерна, рисуется при первом показе. url — короткая ссылка blob: для страницы (слайдов в ленте
   десятки, а текстура — больше мегабайта), data — сама картинка: для JPEG, где blob: не открывается (export.js) */
const grainCache = {};
function grainTile(kind){
  if (grainCache[kind]) return grainCache[kind];
  let out = { url:'none', data:'none' };
  try {
    const data = paintGrain(GRAIN_LOOK[kind], GRAIN_W, GRAIN_H).toDataURL('image/jpeg', 0.92), bin = atob(data.slice(data.indexOf(',') + 1)), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < u8.length; i++) u8[i] = bin.charCodeAt(i);
    out = { url:'url(' + URL.createObjectURL(new Blob([u8], { type:'image/jpeg' })) + ')', data:'url(' + data + ')' };
  } catch(e){}
  return (grainCache[kind] = out);
}
/* Зерно слайда для JPEG: вместо ссылки blob: — сама картинка */
const grainForExport = url => { const g = Object.values(grainCache).find(x => x.url === url.trim()); return g ? g.data : url; };
/* Небольшая плитка того же мелкого зерна — рамка слайда, экран входа, фон главной (--noise, 512 px) */
const NOISE = (() => { try { return 'url(' + paintGrain(GRAIN_LOOK.fine, 512, 512).toDataURL('image/png') + ')'; } catch(e){ return 'none'; } })();
document.documentElement.style.setProperty('--noise', NOISE);

/* CSS-переменные фона для slideVars (model.js): ставятся на сам слайд, поэтому попадают и в JPEG.
   root — переменные для корня страницы: без зерна, чтобы не рисовать текстуру, пока нет ни одного слайда */
function bgVars(bg, root){
  const grain = k => root ? 'none' : grainTile(k).url;
  if (!bg) return { '--sl-bg':'none', '--sl-glow':'block', '--sl-grain':grain('fine'), '--sl-go':'0.6', '--sl-va':'0.35' };
  return { '--sl-bg':bgImage(bg), '--sl-glow':'none', '--sl-grain':bg.grain ? grain(bg.grainKind) : 'none', '--sl-go':String(bg.grain / 100), '--sl-va':String(bg.vignette / 100) };
}

/* ========= Форматы фона (этап 7.5) =========
   Формат — именованный фон пространства, только фон (шрифты, размеры, поля и заставка — общие настройки слайдов).
   В настройках слайдов (облако, config/slides, раздел slides — map): formats = { <id>: { name, bg } }, defaultFormat = <id> | 'system'.
   System Template — встроенный формат, прежний фон «Ember» (bg = null): в облаке не хранится, не меняется и не удаляется.
   Фон этапа 7.3 (slides.bg, если он не null) при чтении становится форматом «Фон пространства» и форматом по умолчанию;
   при следующей записи настроек в облако уходят уже форматы, а bg больше не пишется. */
const SYSTEM_FORMAT = 'system', SYSTEM_FORMAT_NAME = 'System Template';
const MIGRATED_FORMAT = 'space', MIGRATED_FORMAT_NAME = 'Фон пространства';
const FORMAT_NAME_MAX = 40;
/* «Создать новый»: чёрный фон, все ползунки на нуле (оттенков — 1, вариант — 1) */
const BG_BLANK = { stripesV:0, stripesH:0, spots:0, shades:1, color:'#000000', spread:0, blur:0, grain:0, grainKind:'fine', base:0, vignette:0, seed:1 };
const cleanFormatName = n => String(n == null ? '' : n).replace(/\s+/g, ' ').trim().slice(0, FORMAT_NAME_MAX);
const formatKey = n => cleanFormatName(n).toLocaleLowerCase('ru');   // имена не повторяются без учёта регистра и пробелов по краям
const FORMAT_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
function newFormatId(taken){
  let id;
  do { id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); } while (id === SYSTEM_FORMAT || (taken && taken[id]));
  return id;
}
/* Проверка форматов: неправильный id, пустое или повторённое имя — формат отбрасывается; формат по умолчанию — из существующих,
   иначе System Template. src: { formats, defaultFormat } или { bg } (данные этапа 7.3) */
function normFormats(src){
  src = src && typeof src === 'object' ? src : {};
  let raw = src.formats && typeof src.formats === 'object' && !Array.isArray(src.formats) ? src.formats : null, def = src.defaultFormat;
  if (!raw){
    raw = {};
    const old = normBg(src.bg);
    if (old){ raw[MIGRATED_FORMAT] = { name:MIGRATED_FORMAT_NAME, bg:old }; def = MIGRATED_FORMAT; }
  }
  const formats = {}, seen = new Set([formatKey(SYSTEM_FORMAT_NAME)]);
  Object.keys(raw).sort().forEach(id => {
    const f = raw[id];
    if (!FORMAT_ID_RE.test(id) || id === SYSTEM_FORMAT || !f || typeof f !== 'object') return;
    const name = cleanFormatName(f.name), k = formatKey(name);
    if (!name || seen.has(k)) return;
    seen.add(k);
    formats[id] = { name, bg:normBg(f.bg) };
  });
  return { formats, defaultFormat:formats[def] ? def : SYSTEM_FORMAT };
}
/* Форматы для списка: System Template первым, остальные по имени */
function formatList(cfg){
  cfg = cfg || slidesCfg();
  return [{ id:SYSTEM_FORMAT, name:SYSTEM_FORMAT_NAME, bg:null }].concat(
    Object.keys(cfg.formats).map(id => ({ id, name:cfg.formats[id].name, bg:cfg.formats[id].bg })).sort((a, b) => a.name.localeCompare(b.name, 'ru')));
}
const formatName = (id, cfg) => { cfg = cfg || slidesCfg(); return id === SYSTEM_FORMAT ? SYSTEM_FORMAT_NAME : cfg.formats[id] ? cfg.formats[id].name : ''; };
function formatBg(id, cfg){
  cfg = cfg || slidesCfg();
  const f = id !== SYSTEM_FORMAT && cfg.formats[id];
  return f ? f.bg : null;
}
/* Серии проповедей пространства (этап 10, облако: config/series, space.js): { <id>: { name, active, format } }.
   format — id формата фона или '' («По умолчанию»). «Свободная тема» встроена и не хранится: у проповеди без серии */
let SERIES = {};
/* Какой формат у проповеди: формат, выбранный в самой проповеди вручную → формат её серии → формат по умолчанию пространства.
   Выбрать вручную может админ и роли из «Настроек слайдов → Фон» (pickRoles, этап 10.1.3); выбранный действует для всех.
   Формат, которого уже нет (удалили), пропускается */
const sermonOwnFormat = (sermon, cfg) => (sermon && sermon.meta && sermon.meta.format) || null;
const canPickBg = cfg => { cfg = cfg || slidesCfg(); return !!(cloud.admin || cloud.role === 'admin' || cfg.pickRoles.includes(cloud.role)); };
const validFormat = (id, cfg) => !!id && (id === SYSTEM_FORMAT || !!cfg.formats[id]);
/* Формат серии проповеди (действующий) или null */
const seriesFormatOk = (sermon, cfg) => { const f = seriesFormat(sermon, cfg); return validFormat(f, cfg) ? f : null; };
/* Откуда фон (этап 10.1.3): пометка у формата — «(указан для серии)», «(по умолчанию)» или '' (выбран вручную) */
function formatOrigin(id, sermon, cfg){
  cfg = cfg || slidesCfg();
  if (id === seriesFormatOk(sermon, cfg)) return 'указан для серии';
  if (id === cfg.defaultFormat) return 'по умолчанию';
  return '';
}
const formatLabel = (id, sermon, cfg) => { const o = formatOrigin(id, sermon, cfg); return formatName(id, cfg) + (o ? ' (' + o + ')' : ''); };
const seriesFormat = (sermon, cfg) => { const id = sermon && sermon.meta && sermon.meta.series, x = id && SERIES[id]; return (x && x.format) || null; };
function sermonFormatId(sermon, cfg){
  cfg = cfg || slidesCfg();
  for (const id of [sermonOwnFormat(sermon, cfg), seriesFormat(sermon, cfg)])
    if (id && (id === SYSTEM_FORMAT || cfg.formats[id])) return id;
  return cfg.defaultFormat;
}
/* Фон слайдов проповеди: null — прежний фон, иначе параметры генератора. Одна функция для сцены, ленты, JPEG, ZIP и пустых JPEG */
function sermonBg(sermon, cfg){ cfg = cfg || slidesCfg(); return formatBg(sermonFormatId(sermon, cfg), cfg); }
