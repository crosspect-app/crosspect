'use strict';

/* ========= Ширина колонок (этапы 7.2 и 11.9) =========
   Три колонки: лента слайдов, лист, выбранный слайд. Границы между ними тянут мышью; двойной щелчок по границе или
   «⋯ → Сбросить настройки экрана» — как было. Раскладка — у человека: в облаке (people/{почта}/prefs/screen, одинаково на всех
   компьютерах), без входа — в этом браузере. Хранятся доли ширины экрана, а не пиксели: на любом мониторе пропорции те же.
   v:4 — { film, paper, nav:'thumb' | 'list' | 'hide', last }. В записях до 11.9 были ширины прежних панелей и их порядок — они не действуют. */
const LAYOUT_DEFAULT = { film:0.142, paper:0.4 };
const LAY_MIN = { film:176, paper:380, slide:380 };       // px
const LAY_MAX = { film:0.25, paper:0.62 };                // доля
const LAY_CAP = { film:268, paper:820 };                  // px — пока ширину не меняли: на большом экране лишнее достаётся слайду
const LAY_PAD = 48, LAY_HID = 52;                         // поля вокруг листа; лента скрыта — остаётся кнопка
const LAY_OPTS = 510, LAY_OPTS_FULL = 558, LAY_EDGE = 22;   // ряд вариантов на листе («Заставка … Оператору»): плотный (.tight) и обычный, с запасом 6–7 px — на разных системах буквы разной ширины; его отступы от поля слева и края листа справа (#opts, css/sheet.css)
/* Уже этого лист не сузить: ряд вариантов помещается целиком. Поле листа (--px) зависит от экрана; 10 — полоса прокрутки */
const paperFor = row => { const c = mainEl.querySelector('.cols.tri'); return row + LAY_EDGE + 10 + (c && parseFloat(getComputedStyle(c).getPropertyValue('--px')) || 40); };
const paperMin = () => paperFor(LAY_OPTS);
const layMin = k => k === 'paper' ? paperMin() : LAY_MIN[k];
const LAYOUT_SAVE_MS = 1500, NAVS = ['thumb', 'list', 'hide'];
function normLayout(o){
  o = o && typeof o === 'object' && o.v === 4 ? o : {};
  const w = k => { const v = +o[k]; return isFinite(v) && v > 0 && v <= 1 ? Math.round(Math.min(LAY_MAX[k], Math.max(0.04, v)) * 10000) / 10000 : LAYOUT_DEFAULT[k]; };
  const nav = NAVS.includes(o.nav) ? o.nav : 'thumb';
  return { v:4, film:w('film'), paper:w('paper'), nav, last:o.last === 'list' || nav === 'list' ? 'list' : 'thumb' };
}
/* Ширины в пикселях: доли → px, нижние пределы; слайду — не меньше LAY_MIN.slide. Не хватает места — сужается лист до ряда вариантов (paperMin), потом лента,
   и только в совсем узком окне лист уже ряда: тогда ряд прокручивается */
function layoutPx(total){
  const px = k => { const w = Math.max(layMin(k), Math.round(layout[k] * total)); return layout[k] === LAYOUT_DEFAULT[k] ? Math.min(LAY_CAP[k], w) : w; };
  const out = { film:layout.nav === 'hide' ? LAY_HID : px('film'), paper:px('paper') + LAY_PAD };
  let over = out.film + out.paper - (total - LAY_MIN.slide);
  const cut = (k, min) => { const d = Math.max(0, Math.min(over, out[k] - min)); out[k] -= d; over -= d; };
  cut('paper', paperMin() + LAY_PAD);
  if (layout.nav !== 'hide') cut('film', LAY_MIN.film);
  cut('paper', LAY_MIN.paper);
  return out;
}
let layout = (() => { try { return normLayout(JSON.parse(LS.get('swp-layout') || 'null')); } catch(e){ return normLayout(null); } })();
let layoutTimer = null;
const isDefaultLayout = l => JSON.stringify(l) === JSON.stringify(normLayout(null));
/* Что лежит в облаке рядом с раскладкой: «Настройки текста» (LOOK, ol-theme.js) — text и textPhone. Пишутся вместе, поэтому раскладка их не теряет */
let lookPrefs = {};
const cloudLayout = () => Object.assign(isDefaultLayout(layout) ? {} : Object.assign({}, layout), lookPrefs);
function saveLook(key, v){
  lookPrefs = Object.assign({}, lookPrefs, { [key]:v });
  if (cloudOn() && cloud.api.setPrefs) cloud.api.setPrefs(cloud.user, cloudLayout()).catch(() => toast('Настройки текста сохранены только в этом браузере: нет связи с облаком'));
}

/* Раскладка из облака (после входа) или сброс */
function setLayout(o){
  layout = normLayout(o);
  LS.set('swp-layout', JSON.stringify(layout));
  if (state && triOn() && inSlides()) filmHead();
  applyLayout();
}
function saveLayout(){
  LS.set('swp-layout', JSON.stringify(layout));
  clearTimeout(layoutTimer);
  if (!cloudOn() || !cloud.api.setPrefs) return;
  const who = cloud.user;
  layoutTimer = setTimeout(() => { cloud.api.setPrefs(who, cloudLayout()).catch(() => {}); }, LAYOUT_SAVE_MS);   // запас базы общий: пишем после паузы
}
async function loadLayoutPrefs(){
  if (!cloudOn() || !cloud.api.getPrefs) return;
  const who = cloud.user.email;
  try {
    const l = await cloud.api.getPrefs(cloud.user);
    lookPrefs = {}; ['text', 'textPhone'].forEach(k => { if (l && l[k]) lookPrefs[k] = l[k]; });
    LOOK.login(who, l);
    if (l) setLayout(l);
  } catch(e){}   // нет связи — остаётся копия из браузера
}
function resetLayout(){
  setLayout(null);
  clearTimeout(layoutTimer);
  if (cloudOn() && cloud.api.setPrefs) cloud.api.setPrefs(cloud.user, cloudLayout()).catch(() => {});
  toast('Экран — как по умолчанию');
}

/* Поставить ширину колонок */
function applyLayout(){
  const c = mainEl.querySelector('.cols.tri'); if (!c) return;
  const px = layoutPx(c.clientWidth || document.documentElement.clientWidth);
  c.style.setProperty('--grid', px.film + 'px ' + px.paper + 'px minmax(0,1fr)');
  c.classList.toggle('tight', px.paper - LAY_PAD < paperFor(LAY_OPTS_FULL));
  if (!c.querySelector('.sv-resize')) ['film', 'paper'].forEach(k => c.append(h('div', { class:'sv-resize', 'data-k':k, role:'separator', 'aria-orientation':'vertical', title:'Потяните, чтобы изменить ширину' })));
  const [a, b] = c.querySelectorAll('.sv-resize'); a.style.left = px.film + 'px'; a.hidden = layout.nav === 'hide'; b.style.left = px.film + px.paper + 'px';
}
window.addEventListener('resize', () => { if (state && triOn()) applyLayout(); });

/* ----- Тянуть границу ----- */
mainEl.addEventListener('pointerdown', e => {
  const hd = e.target.closest && e.target.closest('.sv-resize'); if (!hd || e.button > 0) return;
  e.preventDefault();
  const c = hd.closest('.cols'), k = hd.dataset.k, total = c.clientWidth, x0 = e.clientX, w0 = layoutPx(total);   // тянем в пикселях, храним доли
  hd.setPointerCapture(e.pointerId); c.classList.add('resizing');
  const move = ev => {
    const w = (k === 'film' ? w0.film : w0.paper - LAY_PAD) + ev.clientX - x0, other = k === 'film' ? w0.paper : w0.film + LAY_PAD;
    const hi = Math.min(LAY_MAX[k] * total, total - LAY_MIN.slide - other);
    layout[k] = Math.round(Math.max(layMin(k), Math.min(hi, w)) / total * 10000) / 10000;
    applyLayout();
  };
  const up = () => {
    hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up);
    c.classList.remove('resizing');
    saveLayout();
  };
  hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
});
mainEl.addEventListener('dblclick', e => { if (e.target.closest && e.target.closest('.sv-resize')) resetLayout(); });
