'use strict';

/* ========= Библия: «Хронология» (этап 20.7.9) =========
   Четвёртый вид бокового окна (KINDS.chron) и страница на телефоне (BV.kpage = 'chron', адрес …&k=2, кнопка «Время» у полосы книги).
   Режимы: «Время» — шкала всей Библии от 4004 до н. э. до 100 г. линейно: эпохи, события, жизнь патриархов, судьи, цари, империи,
   Иудея при Риме, первосвященники, пророки, когда написаны книги; масштаб (−/+, Ctrl+колесо, «Вся Библия / Эпоха / Век / Годы»),
   «вы здесь» по выделенному (или по главе) и список того, что было в это время. Подписи раскладываются по рядам так,
   чтобы не налезать друг на друга (раскладка пересчитывается после смены масштаба); события одного года — вразбивку внутри года.
   «Люди» — кто упомянут в выделенном или в главе, поиск по имени, карточка: кто это, годы, родство, справка, события, все места.
   Данные — data/chron/ (tools/chron_data.py), места в нумерации Синодального: место основного окна пересчитывается synOf.
   Устройство — docs/arch/bible.md, раздел «Хронология» */
const CHRON_MODES = [['time', 'Время'], ['people', 'Люди']];
const CX0 = -4004, CX1 = 101, CSPAN = CX1 - CX0;   // шкала: астрономические годы (0 = 1 до н. э.)
const CH_ROW = 22, CH_TOP = 22, CH_MAXZ = CSPAN / 8;
const CH_LEVELS = [['all', 'Вся Библия'], ['era', 'Эпоха'], ['cent', 'Век'], ['years', 'Годы']];
const CH_SHOW = 24;   // мест в книге до «Ещё»
const ERA_RU = ['', 'До потопа', 'Патриархи', 'Египет и пустыня', 'Завоевание Ханаана', 'Время судей', 'Единое царство', 'Разделённое царство',
  'Плен и возвращение', 'Новый Завет'];
const CH = { cache:{}, zoom:0, left:0, packL:0, st:0, here:'', w:0, mode:'time', pid:null, back:[], from:'', q:'', open:{}, rt:0 };

/* ----- данные ----- */
const chronFile = p => fetch(BV_DATA + 'chron/' + p + '?v=' + BV_BUILD).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
/* Файл data/chron/<name>.json: значение; undefined — грузится; null — не загрузился */
function chronNow(name){
  const key = 'chron-' + name, d = ready(CH.cache, key, () => chronFile(name + '.json'));
  return FAILED[key] ? null : d || undefined;
}
const chronMsg = d => d === null
  ? h('p', { class:'cmp-msg' }, 'Не удалось загрузить. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить'))
  : h('p', { class:'cmp-msg', text:'Загружаю…' });
const humanYear = y => y <= 0 ? y - 1 : y;                       // астрономический год → как пишут люди (−1 = 1 до н. э.)
const astroYear = H => H < 0 ? H + 1 : H;
const yearText = y => { const H = humanYear(Math.floor(y)); return H < 0 ? -H + ' до н. э.' : H + ' г.'; };
const normQ = s => String(s || '').toLowerCase().replace(/ё/g, 'е').trim();

/* Дорожки: элементы с годами (события подставлены), события одного года разнесены внутри года */
let CT = null;
function chronTime(){
  const raw = chronNow('time');
  if (!raw) return raw;
  if (CT && CT.raw === raw) return CT;
  const ev = raw.events;
  const lanes = raw.lanes.map(L => {
    const items = L.items.map((it, j) => {
      const e = it.e != null ? ev[it.e] : null;
      const o = e ? { l:it.l || e.l, f:e.f, t:e.t, d:e.d, n:e.n, a:e.a, r:e.r, e:it.e, y:e.y } : { l:it.l, f:it.f, t:it.t, d:it.d, n:it.n, a:it.a, r:it.r, b:it.b };
      if (it.p != null) o.p = it.p;
      if (it.dim) o.dim = 1;
      o.lane = L.id; o.j = j;
      return o;
    });
    const same = {};
    items.forEach(o => { if (o.y && o.t - o.f < 1.01){ const k = Math.floor(o.f); (same[k] = same[k] || []).push(o); } });
    Object.values(same).forEach(g => { if (g.length > 1) g.forEach((o, k) => { const len = o.t - o.f; o.f = Math.floor(o.f) + k / g.length; o.t = o.f + Math.min(len, 1 / g.length); }); });
    items.sort((x, y) => x.f - y.f || y.t - x.t);
    return { id:L.id, name:L.name, items };
  });
  CT = { raw, ev, lanes, note:raw.note };
  return CT;
}

/* Стихи выделенного (или всей главы) в нумерации Синодального: { state, vs:[[гл, ст]], sel } */
function chronVerses(){
  if (!BV.idx || !BV.chap) return { state:'wait' };
  const sel = BV.v.length > 0, v = sel ? BV.v.slice() : BV.chap.map(x => x[0]);
  if (!v.length) return { state:'wait' };
  const so = synOf({ t:BV.t, b:BV.b, c:BV.c, v });
  if (so.state !== 'ok') return { state:so.state };
  return { state:'ok', sel, vs:so.syn.map(s => s.split(':').map(Number)) };
}
const chronWhere = sel => sel ? shortRef(BV.t, BV.b, BV.c, BV.v) : shortRef(BV.t, BV.b, BV.c);

/* «Вы здесь»: { f, t, list:[{f, t, i}], sel, key }; none — у места нет времени; undefined — грузится; null — ошибка */
function chronHere(){
  const runs = chronNow('h' + BV.b), at = chronVerses();
  if (runs === null || at.state === 'error') return null;
  if (!runs || at.state !== 'ok') return undefined;
  const hit = [];
  at.vs.forEach(([c, v]) => {
    const r = runs.find(x => (c > x[0] || c === x[0] && v >= x[1]) && (c < x[2] || c === x[2] && v <= x[3]));
    if (r && !hit.includes(r)) hit.push(r);
  });
  if (!hit.length) return { none:true, sel:at.sel };
  const list = [];
  hit.forEach(r => { if (!list.some(x => x.i === r[6] && (r[6] !== -1 || x.f === r[4]))) list.push({ f:r[4], t:r[5], i:r[6] }); });
  const rank = x => x.i >= 0 ? 0 : x.i === -1 ? 1 : 2;   // сначала события, потом годы стихов, потом когда написана книга
  list.sort((a, b) => rank(a) - rank(b) || a.f - b.f);
  const core = list.filter(x => x.i > -2).length ? list.filter(x => x.i > -2) : list;   // время написания — только если другого нет
  const f = Math.min.apply(null, core.map(x => x.f)), t = Math.max.apply(null, core.map(x => x.t));
  return { f, t, list, sel:at.sel, key:BV.b + ':' + BV.c + ':' + BV.v.join(',') };
}
/* Какие элементы дорожек — «здесь»: события и книги — точно, остальное — по пересечению времени */
function hereMarks(T, here){
  const ev = new Set(), books = new Set();
  here.list.forEach(x => {
    if (x.i >= 0){ ev.add(x.i); const e = T.ev[x.i]; if (e && e.up != null) ev.add(e.up); }
    else if (x.i <= -2) books.add(-2 - x.i);
  });
  return o => o.lane === 'ev' ? o.e != null && ev.has(o.e) : o.lane === 'book' ? books.has(o.j) : o.f < here.t && o.t > here.f;
}

/* ----- раскладка подписей ----- */
const LBLW = {};
let lblCtx = null;
function lblW(s, k){
  const key = k + '|' + s;
  if (LBLW[key]) return LBLW[key];
  if (!lblCtx) lblCtx = document.createElement('canvas').getContext('2d');
  lblCtx.font = (11 * k) + 'px Inter, "Segoe UI", Arial, sans-serif';
  return (LBLW[key] = Math.ceil(lblCtx.measureText(s).width));
}
/* Ряды дорожки при текущем масштабе: точка с подписью справа или отрезок с подписью внутри.
   Сначала — то, что «здесь», потом остальное слева направо. Точка с подписью — не ниже maxR-го ряда, отрезок — не ниже 12-го;
   не влезло — в нижний ряд без подписей (точки там могут стоять тесно). У эпох всегда один ряд */
function chPack(items, ppy, k, maxR, first){
  const rows = [], out = items.map(o => {
    const x1 = (o.f - CX0) * ppy, x2 = (o.t - CX0) * ppy, pt = o.lane !== 'era' && x2 - x1 < 10;
    const ob = !pt && o.lane !== 'era' && x2 - x1 < lblW(o.l, k) + 14;   // узкий отрезок — подпись справа от него
    return { o, pt, ob, x1, x2, end:pt ? x1 + 10 + lblW(o.l, k) + 10 : ob ? x2 + 5 + lblW(o.l, k) + 10 : Math.max(x2, x1 + 6), lab:true, r:0 };
  });
  const free = (r, p) => !rows[r].some(([s, e]) => s < p.end - 0.5 && p.x1 - 0.5 < e);
  const order = out.filter(p => first(p.o)).concat(out.filter(p => !first(p.o)));
  const spill = [];
  order.forEach(p => {
    if (p.o.lane === 'era'){ p.r = 0; rows[0] = rows[0] || []; return; }
    const lim = p.pt ? maxR : 12;
    let r = 0;
    while (r < rows.length && r < lim && !free(r, p)) r++;
    if (r >= lim){ p.lab = false; p.ob = false; spill.push(p); return; }
    if (r === rows.length) rows.push([]);
    rows[r].push([p.x1, p.end]);
    p.r = r;
  });
  spill.forEach(p => { p.r = rows.length; });
  return out;
}
const laneRows = id => id === 'ev' ? 5 : 3;   // рядов с подписями у точек
const chZ = () => Math.max(1, Math.min(CH_MAXZ, CH.zoom || 1));
const pctX = y => ((y - CX0) / CSPAN * 100).toFixed(5) + '%';
const innerW = sc => sc.firstChild.offsetWidth || sc.clientWidth;

/* ----- шкала ----- */
/* Раскладываются только элементы около видимой части (экран слева и справа): дорожки без них сжимаются в тонкую полосу */
function chTimeline(T, here, k){
  const W = CH.w || 600, z = chZ(), ppy = W * z / CSPAN, mark = here && !here.none ? hereMarks(T, here) : null;
  const viewL = Math.max(0, Math.min(CH.left || 0, W * z - W)), a = CX0 + (viewL - W / 2) / ppy, b = CX0 + (viewL + 1.5 * W) / ppy;
  CH.packL = viewL;
  const names = [h('div', { class:'tl-n tl-top', style:'height:' + CH_TOP + 'px' })], tracks = [h('div', { class:'ch-ruler', style:'height:' + CH_TOP + 'px' })];
  let hereX = here && !here.none ? [here.f, here.t] : null, exact = null;
  T.lanes.forEach(L => {
    const items = L.items.filter(o => o.t >= a && o.f <= b), pk = chPack(items, ppy, k, laneRows(L.id), o => !!(mark && mark(o)));
    const n = pk.length ? 1 + Math.max.apply(null, pk.map(p => p.r)) : 0, hgt = n ? n * CH_ROW + 4 : 16;
    names.push(h('div', { class:'tl-n' + (n ? '' : ' empty'), style:'height:' + hgt + 'px', title:n ? null : L.name + ': в этом месте шкалы ничего' }, L.name));
    tracks.push(h('div', { class:'tl-lane ch-lane ' + L.id + (n ? '' : ' empty'), style:'height:' + hgt + 'px' }, pk.map(p => {
      const o = p.o, on = mark && mark(o), act = o.p != null || (o.r && o.r.length) || o.b || L.id === 'era';
      if (on && (L.id === 'ev' || L.id === 'book') && !exact) exact = o;
      const title = o.l + ' · ' + o.d + (o.n ? '. ' + o.n : '') + (o.p != null ? ' — карточка человека' : '');
      const cls = 'ch-it' + (p.pt ? ' pt' : p.ob ? ' ob' : ' sp') + (on ? ' here' : '') + (o.dim ? ' dim' : '') + (o.a ? ' approx' : '') + (act ? '' : ' still') + (p.lab ? '' : ' nl');
      const style = 'left:' + pctX(o.f) + ';top:' + (p.r * CH_ROW + 3) + 'px' + (p.pt || p.ob ? '' : ';width:' + ((o.t - o.f) / CSPAN * 100).toFixed(5) + '%');
      /* отрезок начинается левее видимого — подпись сдвигается к краю окна */
      const shift = !p.pt && !p.ob && p.x1 < viewL && p.x2 > viewL ? Math.min(viewL - p.x1 + 2, p.x2 - p.x1 - lblW(o.l, k) - 14) : 0;
      return h('button', { type:'button', class:cls, style, title, 'aria-label':o.l + ', ' + o.d, onclick:e => chItemGo(e, o) },
        p.pt ? h('i', { class:'ch-dot' }) : p.ob ? h('i', { class:'ch-bar', style:'width:' + Math.max(4, Math.round(p.x2 - p.x1)) + 'px' }) : null,
        p.lab ? h('span', { class:p.pt || p.ob ? 'ch-pl' : 'tl-l', style:shift > 0 ? 'margin-left:' + Math.round(shift) + 'px' : null, text:o.l }) : null);
    })));
  });
  if (exact && here.list.length === 1) hereX = [exact.f, exact.t];
  const flag = hereX ? h('div', { class:'tl-here ch-here' + ((hereX[1] - hereX[0]) * ppy > 6 ? ' band' : ''), style:'left:' + pctX(hereX[0]) + ';width:' + ((hereX[1] - hereX[0]) / CSPAN * 100).toFixed(5) + '%' },
    h('span', { class:'tl-flag', text:'вы здесь' })) : null;
  const inner = h('div', { class:'tl-in', style:'width:' + (z * 100) + '%' }, tracks, flag);
  const sc = h('div', { class:'tl-sc ch-sc', onscroll:e => chScrolled(e.currentTarget), onwheel:e => chWheel(e), onpointerdown:tlPan }, inner);
  queueMicrotask(() => chPlace(sc, hereX, here && here.key));
  return h('div', { class:'tl ch-tl' }, h('div', { class:'tl-names' }, names), sc);
}
/* Прокрутка: деления — сразу, раскладка — когда прокрутка остановилась и ушла далеко от разложенного */
function chScrolled(sc){
  CH.left = sc.scrollLeft;
  chTicksSoon(sc);
  chFlag(sc);
  clearTimeout(CH.st);
  CH.st = setTimeout(function again(){
    if (!sc.isConnected) return;
    if (sc.classList.contains('pan')){ CH.st = setTimeout(again, 200); return; }
    if (Math.abs(sc.scrollLeft - CH.packL) > sc.clientWidth * 0.35) chRepaint();
  }, 220);
}
/* Подпись «вы здесь» у правого края окна — слева от черты */
function chFlag(sc){
  const fl = sc.querySelector('.ch-here');
  if (!fl) return;
  const x = fl.offsetLeft + (fl.classList.contains('band') ? fl.offsetWidth / 2 : 0);
  fl.classList.toggle('flip', !fl.classList.contains('band') && x > sc.scrollLeft + sc.clientWidth - 80);
}
/* После перерисовки: та же прокрутка; «вы здесь» сменилось и не видно — показать его; ширина окна другая — разложить заново */
function chPlace(sc, hereX, key){
  if (!sc.isConnected) return;
  if (Math.abs(sc.clientWidth - CH.w) > 8){ CH.w = sc.clientWidth; chRepaint(); return; }
  if (!CH.zoom && hereX){ CH.here = key || ''; chFitTo(sc, chEraAt((hereX[0] + hereX[1]) / 2), true); return; }   // первый раз — эпоха, где «вы здесь»
  let left = CH.left || 0;
  if (hereX && key && CH.here !== key){
    CH.here = key;
    const W = sc.clientWidth, full = innerW(sc), x1 = (hereX[0] - CX0) / CSPAN * full, x2 = (hereX[1] - CX0) / CSPAN * full;
    if (x1 < left || x2 > left + W) left = Math.max(0, (x1 + x2) / 2 - W / 2);
  }
  sc.scrollLeft = left;
  CH.left = sc.scrollLeft;
  if (Math.abs(CH.left - CH.packL) > sc.clientWidth * 0.35){ chRepaint(); return; }
  chTicks(sc);
  chFlag(sc);
}
/* Деления: шаг — такой, чтобы подписи не наезжали; рисуются только около видимой части */
const CH_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
let ticksQueued = false;
function chTicksSoon(sc){
  if (ticksQueued) return;
  ticksQueued = true;
  requestAnimationFrame(() => { ticksQueued = false; chTicks(sc); });
}
function chTicks(sc){
  const ru = sc.querySelector('.ch-ruler');
  if (!ru || !sc.isConnected) return;
  const ppy = innerW(sc) / CSPAN, step = CH_STEPS.find(s => s * ppy >= 92) || 1000;
  const a = CX0 + (sc.scrollLeft - sc.clientWidth) / ppy, b = CX0 + (sc.scrollLeft + 2 * sc.clientWidth) / ppy;
  const out = [];
  for (let H = Math.ceil(humanYear(Math.floor(a)) / step) * step; H <= humanYear(Math.ceil(b)); H += step){
    const y = astroYear(H);
    if (!H || y < CX0 || y > CX1) continue;
    out.push(h('span', { class:'ch-tk', style:'left:' + ((y - CX0) * ppy).toFixed(1) + 'px', text:H < 0 ? -H + ' до н. э.' : H + ' г.' }));
  }
  if (a < 1 && b > 1) out.push(h('span', { class:'ch-tk ad', style:'left:' + ((1 - CX0) * ppy).toFixed(1) + 'px' }));   // граница эр
  ru.replaceChildren(...out);
}

/* ----- масштаб ----- */
function chZoom(sc, z, x){
  z = Math.max(1, Math.min(CH_MAXZ, z));
  const frac = (sc.scrollLeft + x) / innerW(sc);
  CH.zoom = z;
  sc.firstChild.style.width = z * 100 + '%';
  sc.scrollLeft = frac * innerW(sc) - x;
  CH.left = sc.scrollLeft;
  const bar = sc.closest('.ch-time');
  if (bar){ bar.querySelector('.tl-minus').disabled = z <= 1; bar.querySelector('.tl-plus').disabled = z >= CH_MAXZ; }
  chTicks(sc);
  clearTimeout(CH.rt);
  CH.rt = setTimeout(chRepaint, 180);   // подписи раскладываются заново, когда масштаб перестал меняться
}
function chWheel(e){
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  const sc = e.currentTarget;
  chZoom(sc, chZ() * Math.exp(-e.deltaY * 0.0025), e.clientX - sc.getBoundingClientRect().left);
}
function chEraAt(y){
  const T = chronTime(), era = T && T.lanes.find(l => l.id === 'era');
  if (!era) return [CX0, CX1];
  const it = era.items.find(o => o.f <= y && y < o.t) || (y < era.items[0].f ? era.items[0] : era.items[era.items.length - 1]);
  return [it.f, it.t];
}
/* Показать отрезок лет [a, b] на всю ширину */
function chFitTo(sc, ab, now){
  const a = Math.max(CX0, ab[0]), b = Math.min(CX1, ab[1]);
  chZoom(sc, CSPAN / Math.max(1, b - a) * 0.94, 0);
  sc.scrollLeft = (a - CX0) / CSPAN * innerW(sc) - sc.clientWidth * 0.03;
  CH.left = sc.scrollLeft;
  chTicks(sc);
  if (now){ clearTimeout(CH.rt); chRepaint(); }
}
function chLevel(btn, level, here){
  const sc = btn.closest('.ch-time').querySelector('.tl-sc');
  if (!sc) return;
  if (level === 'all'){ chZoom(sc, 1, 0); sc.scrollLeft = 0; CH.left = 0; clearTimeout(CH.rt); chRepaint(); return; }
  const at = here && !here.none ? (here.f + here.t) / 2 : CX0 + (sc.scrollLeft + sc.clientWidth / 2) / innerW(sc) * CSPAN;
  chFitTo(sc, level === 'era' ? chEraAt(at) : level === 'cent' ? [at - 50, at + 50] : [at - 6, at + 6], true);
}

/* Нажали на элемент: человек — карточка, событие — место в тексте, книга — её начало, эпоха — во всю ширину */
function chItemGo(e, o){
  if (BK.moved) return;
  if (o.p != null){ chOpenPerson(o.p, 'time'); return; }
  if (o.r && o.r.length){ chGoRef(o.r[0]); return; }
  if (o.b && o.b.length){ if (BV.kpage) closeKPage(true); go(BV.t, o.b[0], 1, []); return; }
  if (o.lane === 'era'){ const sc = e.currentTarget.closest('.tl-sc'); if (sc) chFitTo(sc, [o.f, o.t], true); }
}
/* Место в Синодальной нумерации [книга, гл, ст, гл, ст] → основное окно (отрывок в пределах главы выделяется) */
function chGoRef(r){
  const [b, c1, v1, c2, v2] = r, v = [];
  const to = c2 === c1 ? v2 : 199;
  for (let x = v1; x <= to && v.length < 200; x++) v.push(x);
  if (BV.kpage) closeKPage(true);
  goPlace({ t:TR.byId[SYN] ? SYN : BV.t, b, c:c1, v:c2 === c1 ? v : [] }, true);
}
const refText = r => {
  const [b, c1, v1, c2, v2] = r, name = ABBR[b - 1].replace(/\.$/, '');
  return name + ' ' + c1 + ':' + v1 + (c2 !== c1 ? '–' + c2 + ':' + v2 : v2 !== v1 ? '–' + v2 : '');
};

/* ----- режим «Время» ----- */
function chTimeBody(){
  const T = chronTime();
  if (!T) return chronMsg(T);
  const here = chronHere(), k = SIZE_LV[sizeOf('chron')], z = chZ();
  const bar = h('div', { class:'tl-bar' },
    h('div', { class:'tl-lv', role:'group', 'aria-label':'Масштаб' }, CH_LEVELS.map(([lv, name]) =>
      h('button', { type:'button', class:'tl-lb', title:lv === 'all' ? 'Вся шкала' : 'Показать ' + name.toLowerCase() + ', где вы сейчас', onclick:e => chLevel(e.currentTarget, lv, here) }, name))),
    h('div', { class:'sp' }),
    h('button', { type:'button', class:'tl-pm tl-minus', 'aria-label':'Мельче', title:'Мельче (Ctrl + колесо)', disabled:z <= 1,
      onclick:e => { const sc = e.currentTarget.closest('.ch-time').querySelector('.tl-sc'); chZoom(sc, chZ() / 1.8, sc.clientWidth / 2); } }, '−'),
    h('button', { type:'button', class:'tl-pm tl-plus', 'aria-label':'Крупнее', title:'Крупнее (Ctrl + колесо)', disabled:z >= CH_MAXZ,
      onclick:e => { const sc = e.currentTarget.closest('.ch-time').querySelector('.tl-sc'); chZoom(sc, chZ() * 1.8, sc.clientWidth / 2); } }, '+'));
  return h('div', { class:'ch-time' }, bar, chTimeline(T, here, k), chHereBlock(T, here), h('p', { class:'ch-note', text:typo(T.note) }));
}
/* «Вы здесь»: что происходит и что было в это время */
function chHereBlock(T, here){
  if (here === undefined) return h('p', { class:'cmp-msg', text:'Загружаю…' });
  if (here === null) return chronMsg(null);
  const sub = h('div', { class:'bk-sub' }, 'Вы здесь · ', h('b', { text:chronWhere(here.sel) }));
  if (here.none) return h('div', { class:'ch-hb' }, sub, h('p', { class:'cmp-msg', text:'Для этого места времени в данных нет.' }));
  const what = here.list.slice(0, 6).map(x => {
    if (x.i >= 0){
      const e = T.ev[x.i], up = e.up != null ? T.ev[e.up] : null;
      return h('div', { class:'ch-ev' }, h('span', { class:'ch-evl', text:e.l }), h('span', { class:'ch-evd', text:' · ' + e.d }),
        up ? h('div', { class:'ch-evn', text:'Часть события «' + up.l + '»' }) : null, e.n ? h('div', { class:'ch-evn', text:typo(e.n) }) : null);
    }
    if (x.i === -1) return h('div', { class:'ch-ev' }, h('span', { class:'ch-evl', text:'Год по хронологии Ашера' }), h('span', { class:'ch-evd', text:' · ' + yearText(x.f) }));
    const it = T.lanes.find(l => l.id === 'book').items.find(o => o.j === -2 - x.i);
    return it ? h('div', { class:'ch-ev' }, h('span', { class:'ch-evl', text:'Когда написана книга' }), h('span', { class:'ch-evd', text:' · ' + it.d }),
      it.n ? h('div', { class:'ch-evn', text:typo(it.n) }) : null) : null;
  });
  if (here.list.length > 6) what.push(h('div', { class:'ch-evn', text:'И ещё ' + (here.list.length - 6) + '.' }));
  const rows = T.lanes.filter(l => l.id !== 'ev' && l.id !== 'book').map(l => {
    const hit = l.items.filter(o => o.f < here.t && o.t > here.f && !o.dim);
    if (!hit.length || hit.length > 12) return null;
    return h('div', { class:'bk-hr' }, h('dt', { text:l.name }), h('dd', null, hit.map(o => o.p != null
      ? h('button', { type:'button', class:'bk-hit', title:'Карточка: ' + o.l, onclick:() => chOpenPerson(o.p, 'time') }, o.l, h('small', { text:' ' + o.d }))
      : h('span', { class:'bk-hit still', title:o.n || null }, o.l, h('small', { text:' ' + o.d })))));
  }).filter(Boolean);
  return h('div', { class:'ch-hb' }, sub, h('div', { class:'ch-what' }, what),
    rows.length ? [h('div', { class:'bk-sub', text:'В это время' }), h('dl', { class:'bk-hl' }, rows)] : null);
}

/* ----- режим «Люди» ----- */
const personRow = n => (chronNow('people') || [])[n];
function chOpenPerson(n, from){
  if (document.activeElement && document.activeElement.matches('input')) document.activeElement.blur();   // иначе окно с полем ввода не перерисуется
  CH.back = []; CH.pid = n; CH.from = from || '';
  if (from === 'time') chSetMode('people'); else chRedraw();
}
function chSetMode(m){
  const i = SIDE.wins.findIndex(w => w.kind === 'chron');
  if (BV.kpage === 'chron' && narrow()){ CH.mode = m; render(); return; }
  if (i >= 0){ if (SIDE.wins[i].mode === m) repaintSides(); else setMode(i, m); return; }
  CH.mode = m; render();
}
const chRedraw = () => { if (BV.kpage === 'chron' && narrow()) render(); else repaintSides(); };
function chBack(){
  if (CH.back.length){ CH.pid = CH.back.pop(); chRedraw(); return; }
  CH.pid = null;
  if (CH.from === 'time'){ CH.from = ''; chSetMode('time'); return; }
  chRedraw();
}
function chPerson(n){
  CH.back.push(CH.pid); CH.pid = n; chRedraw();
}
/* Кто упомянут в выделенном или в главе: [{ n, k (в скольких стихах) }] по порядку появления */
function peopleHere(){
  const pv = chronNow('pv' + BV.b), at = chronVerses();
  if (pv === null || at.state === 'error') return null;
  if (!pv || at.state !== 'ok') return undefined;
  const seen = new Map();
  at.vs.forEach(([c, v]) => {
    const row = (pv[c] || []).find(x => x[0] === v);
    if (row) row[1].forEach(n => seen.set(n, (seen.get(n) || 0) + 1));
  });
  return { sel:at.sel, list:Array.from(seen, ([n, k]) => ({ n, k })) };
}
const whoText = row => row[1] || ERA_RU[+row[2].slice(1)] || '';
function personBtn(n, extra){
  const row = personRow(n);
  if (!row) return null;
  return h('button', { type:'button', class:'pp-row', onclick:() => chOpenPerson(n) },
    h('span', { class:'pp-n', text:row[0] }), h('span', { class:'pp-w', text:whoText(row) }),
    h('span', { class:'pp-k', text:extra || row[3] + ' ' + plural(row[3], 'место', 'места', 'мест') }));
}
function peopleFound(P, q){
  q = normQ(q);
  const hit = [];
  P.forEach((row, n) => { const name = normQ(row[0]); if (name.includes(q)) hit.push({ n, s:name.startsWith(q) ? 0 : 1, c:row[3] }); });
  hit.sort((a, b) => a.s - b.s || b.c - a.c);
  return hit;
}
function peopleResults(P){
  if (CH.q.trim()){
    const hit = peopleFound(P, CH.q);
    if (!hit.length) return h('p', { class:'cmp-msg', text:'Никого не нашлось.' });
    return [h('div', { class:'pp-list' }, hit.slice(0, 50).map(x => personBtn(x.n))),
      hit.length > 50 ? h('p', { class:'cmp-msg', text:'Показаны первые 50 из ' + hit.length + '. Уточните имя.' }) : null];
  }
  const ph = peopleHere();
  if (ph === undefined) return h('p', { class:'cmp-msg', text:'Загружаю…' });
  if (ph === null) return chronMsg(null);
  const sub = h('div', { class:'bk-sub' }, (ph.sel ? 'В выделенном' : 'В главе') + ' · ', h('b', { text:chronWhere(ph.sel) }));
  if (!ph.list.length) return [sub, h('p', { class:'cmp-msg', text:ph.sel ? 'Людей по имени здесь нет. Выделите другие стихи или найдите человека по имени.' : 'В этой главе людей по имени нет.' })];
  return [sub, h('div', { class:'pp-list' }, ph.list.map(x => personBtn(x.n, ph.sel ? null : x.k + ' ' + plural(x.k, 'стих', 'стиха', 'стихов'))))];
}
function chPeopleBody(){
  const P = chronNow('people');
  if (!P) return chronMsg(P);
  if (CH.pid != null && P[CH.pid]) return personCard(CH.pid);
  const res = h('div', { class:'pp-res' }, peopleResults(P));
  const input = h('input', { type:'search', class:'bk-in pp-q', placeholder:'Найти по имени', 'aria-label':'Найти человека по имени', value:CH.q, enterkeyhint:'search',
    oninput:e => { CH.q = e.target.value; res.replaceChildren(...[].concat(peopleResults(P)).filter(Boolean)); },
    onkeydown:e => { if (e.key === 'Enter' && CH.q.trim()){ const hit = peopleFound(P, CH.q); if (hit.length) chOpenPerson(hit[0].n); } } });
  return h('div', { class:'ch-people' }, input, res);
}
/* Карточка человека */
function personCard(n){
  const row = personRow(n), D = chronNow('pd' + (n % 32));
  const back = h('button', { type:'button', class:'pp-back', onclick:chBack }, '‹ ', CH.back.length ? 'Назад' : CH.from === 'time' ? 'К шкале' : 'К списку');
  if (!D) return h('div', { class:'pp-card' }, back, chronMsg(D));
  const d = D[n] || {}, sex = row[2][0], era = +row[2].slice(1), rel = d.rel || {}, T = chronTime();
  const facts = [];
  if (row[4]) facts.push(['Годы жизни', lifeText(row[4])]);
  if (era) facts.push(['Время', ERA_RU[era]]);
  facts.push(['Мест в Библии', String(row[3])]);
  const relRows = [['f', 'Отец'], ['m', 'Мать'], ['s', 'Братья и сёстры'], ['w', sex === 'f' ? ((rel.w || []).length > 1 ? 'Мужья' : 'Муж') : ((rel.w || []).length > 1 ? 'Жёны' : 'Жена')], ['c', 'Дети']]
    .filter(([key]) => (rel[key] || []).length).map(([key, name]) => h('div', { class:'bk-hr' }, h('dt', { text:name }),
      h('dd', null, rel[key].map(x => personRow(x) ? h('button', { type:'button', class:'bk-hit pp-rel', onclick:() => chPerson(x) }, personRow(x)[0]) : null))));
  const evs = (d.ev || []).map(i => T && T.ev[i]).filter(Boolean).sort((a, b) => a.f - b.f);
  return h('div', { class:'pp-card' }, back,
    h('div', { class:'pp-title' }, h('div', { class:'bk-name', text:row[0] }), row[1] ? h('div', { class:'pp-who', text:row[1] }) : null),
    h('dl', { class:'bk-facts pp-facts' }, facts.map(([k, v]) => [h('dt', { text:k }), h('dd', { text:v })])),
    relRows.length ? [h('div', { class:'bk-sub', text:'Родство' }), h('dl', { class:'bk-hl' }, relRows)] : null,
    d.note ? [h('div', { class:'bk-sub', text:'Справка' }), h('p', { class:'pp-note', text:typo(d.note) })] : null,
    evs.length ? [h('div', { class:'bk-sub', text:'События' }), h('div', { class:'pp-evs' }, evs.map(e => h('button', { type:'button', class:'bk-hit', disabled:!(e.r && e.r.length),
      title:e.r && e.r.length ? 'Открыть ' + refText(e.r[0]) : null, onclick:() => chGoRef(e.r[0]) }, e.l, h('small', { text:' ' + e.d }))))] : null,
    placesBlock(n, d.at || []),
    h('p', { class:'ch-note', text:d.en ? 'В английских переводах — ' + d.en + '.' : '' }));
}
const lifeText = ([a, b]) => { const A = humanYear(a), B = humanYear(b); return A < 0 && B < 0 ? -A + '–' + -B + ' до н. э.' : A < 0 ? -A + ' до н. э. – ' + B + ' г.' : A + '–' + B + ' гг.'; };
/* Все места — по книгам в порядке Библии; в книге больше CH_SHOW — «Ещё» */
function placesBlock(n, at){
  if (!at.length) return null;
  const by = new Map();
  at.forEach(([b, c, v]) => { if (!by.has(b)) by.set(b, []); by.get(b).push([c, v]); });
  const order = BOOK_ORDER_OT.concat(BOOK_ORDER_NT).filter(b => by.has(b));
  return [h('div', { class:'bk-sub' }, 'Все места · ', h('b', { text:String(at.length) })),
    h('div', { class:'pp-places' }, order.map(b => {
      const list = by.get(b), key = n + ':' + b, open = CH.open[key], shown = open ? list : list.slice(0, CH_SHOW);
      return h('div', { class:'pp-bk' }, h('span', { class:'pp-bn', text:ABBR[b - 1].replace(/\.$/, '') }),
        h('span', { class:'pp-refs' }, shown.map(([c, v]) => h('button', { type:'button', class:'pp-ref', onclick:() => chGoRef([b, c, v, c, v]) }, c + ':' + v)),
          list.length > shown.length ? h('button', { type:'button', class:'pp-more', onclick:() => { CH.open[key] = true; chRedraw(); } }, 'Ещё ' + (list.length - shown.length)) : null));
    }))];
}

/* ----- копирование ----- */
function copyChron(mode){
  const T = chronTime();
  let text = '', label = 'Хронология';
  if (mode === 'people' && CH.pid != null && personRow(CH.pid)){
    const row = personRow(CH.pid), D = chronNow('pd' + (CH.pid % 32)), d = (D && D[CH.pid]) || {};
    text = [row[0] + (row[1] ? ' — ' + row[1] : ''), row[4] ? 'Годы жизни: ' + lifeText(row[4]) : '', d.note || '',
      'Мест в Библии: ' + row[3]].filter(Boolean).join('\n');
    label = row[0];
  } else if (mode === 'people'){
    const ph = peopleHere();
    if (ph && ph.list.length) text = chronWhere(ph.sel) + '\n\n' + ph.list.map(x => { const r = personRow(x.n); return r ? r[0] + (whoText(r) ? ' — ' + whoText(r) : '') : ''; }).filter(Boolean).join('\n');
    label = 'люди, ' + chronWhere(ph && ph.sel);
  } else {
    const here = chronHere();
    if (T && here && !here.none){
      text = chronWhere(here.sel) + '\n' + here.list.map(x => x.i >= 0 ? T.ev[x.i].l + ' — ' + T.ev[x.i].d : x.i === -1 ? 'Год по хронологии Ашера — ' + yearText(x.f) : '').filter(Boolean).join('\n');
      label = 'время, ' + chronWhere(here.sel);
    }
  }
  if (!text.trim()){ toast('Копировать нечего'); return; }
  copyText(text, label);
}

/* ----- боковое окно ----- */
const chronBody = mode => mode === 'people' ? chPeopleBody() : chTimeBody();
function chronWindow(w, i){
  const mode = CHRON_MODES.some(m => m[0] === w.mode) ? w.mode : 'time';
  const head = h('div', { class:'wh', title:SIDE.wins.length > 1 ? 'Перетащите за шапку, чтобы поменять окна местами' : null, onpointerdown:e => startSwap(e, i) },
    h('span', { class:'wh-kind', text:KINDS.chron }),
    h('div', { class:'seg wh-modes', role:'group', 'aria-label':'Режим' }, CHRON_MODES.map(([m, name]) =>
      h('button', { type:'button', class:'seg-b' + (mode === m ? ' on' : ''), 'aria-pressed':String(mode === m), onclick:() => { CH.from = ''; setMode(i, m); } }, name))),
    h('span', { class:'wh-ref static' }, h('b', { text:chronWhere(BV.v.length > 0) })),
    h('div', { class:'sp' }), winActs('chron', {}, () => copyChron(mode)),
    sideBtn('wh-x', 'Закрыть окно', '✕', () => closeSide(i)));
  return h('section', { class:'win side chw', 'aria-label':KINDS.chron, 'data-i':String(i), 'data-kind':'chron', style:winStyle(i + 1, 'chron') },
    head, h('div', { class:'wb' }, chronBody(mode)));
}
/* Перерисовать только «Хронологию» (после смены масштаба): окно и страница телефона */
function chRepaint(){
  if (AUTH.mode !== 'in') return;
  const el = document.querySelector('.win.side[data-kind="chron"]');
  if (el){
    const i = +el.dataset.i, top = el.querySelector('.wb').scrollTop;
    if (SIDE.wins[i]){ const nu = sideWindow(SIDE.wins[i], i); el.replaceWith(nu); nu.querySelector('.wb').scrollTop = top; }
  }
  const kp = document.querySelector('.kpage.cpage');
  if (kp){ const top = kp.scrollTop, nu = chronPage(); if (nu){ kp.replaceWith(nu); nu.scrollTop = top; } }
}

/* ----- телефон: страница «Хронология» (кнопка «Время» у полосы книги) ----- */
function chronPage(){
  if (BV.kpage !== 'chron' || !narrow()) return null;
  const mode = CH.mode;
  return h('div', { class:'vpage kpage cpage', role:'dialog', 'aria-label':'Хронология', style:winVars('chron') },
    h('div', { class:'vp-top' },
      h('div', { class:'vp-bar' },
        h('button', { type:'button', class:'nav-btn vp-back', 'aria-label':'Назад к тексту', onclick:() => closeKPage() }, '‹'),
        h('span', { class:'kp-name', text:'Хронология · ' + chronWhere(BV.v.length > 0) }), h('div', { class:'sp' })),
      h('div', { class:'seg vp-tabs', role:'group', 'aria-label':'Что показать' }, CHRON_MODES.map(([m, name]) =>
        h('button', { type:'button', class:'seg-b' + (mode === m ? ' on' : ''), 'aria-pressed':String(mode === m), onclick:() => { CH.mode = m; CH.from = ''; render(); } }, name)))),
    h('div', { class:'vp-body' }, chronBody(mode)));
}
