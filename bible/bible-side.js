'use strict';

/* ========= Библия: боковые окна, режим «Стих», страница стиха на телефоне (этап 20.7.2) =========
   Боковое окно показывает то, что выделено в основном; ⚲ закрепляет его на своём месте. Список переводов
   и «≠ Различия» — общие для всех окон и страницы стиха. Нумерацию переводов сводит bible-versif.js. */
const MAX_SIDES = 2;
const CMP_DEFAULT = ['ru', 'nrt', 'bti', 'enk'];
const narrow = () => window.matchMedia('(max-width:760px)').matches;
const SIDE = { wins:[], cmp:null, diff:false };
const IDXR = {}, BOOKR = {}, FAILED = {};   // то, что уже загружено: рисуем без мигания

function loadSides(){
  const read = (k, d) => { try { const x = JSON.parse(LS.get(k) || 'null'); return x == null ? d : x; } catch(e){ return d; } };
  const wins = read('swp-bible-win', []);
  SIDE.wins = (Array.isArray(wins) ? wins : []).slice(0, MAX_SIDES).map(w => ({ pin:w && w.pin && w.pin.b ? w.pin : null }));
  const cmp = read('swp-bible-cmp', null);
  SIDE.cmp = (Array.isArray(cmp) ? cmp : CMP_DEFAULT).filter(id => TR.byId[id]);
  SIDE.diff = LS.get('swp-bible-diff') === '1';
}
function saveSides(){
  LS.set('swp-bible-win', JSON.stringify(SIDE.wins));
  LS.set('swp-bible-cmp', JSON.stringify(SIDE.cmp));
  LS.set('swp-bible-diff', SIDE.diff ? '1' : '0');
}

/* index.json или книга: готовое значение, иначе null (загрузка начата, по окончании окна перерисуются) */
/* Загрузка начинается один раз на файл: без PENDING каждая перерисовка добавляла новый обработчик,
   и с несколькими переводами перерисовки множились лавиной (окно «Загружаю…» висело, вкладка зависала) */
const PENDING = {};
function ready(cache, key, load){
  if (cache[key]) return cache[key];
  if (!FAILED[key] && !PENDING[key]){
    PENDING[key] = true;
    load().then(d => { cache[key] = d; }, () => { FAILED[key] = true; })
      .then(() => { delete PENDING[key]; repaintSoon(); });
  }
  return null;
}
/* Несколько файлов пришли почти одновременно — одна перерисовка */
let repaintQueued = false;
function repaintSoon(){
  if (repaintQueued) return;
  repaintQueued = true;
  requestAnimationFrame(() => { repaintQueued = false; repaintSides(); });
}
const idxNow = t => ready(IDXR, t, () => trIndex(t));
const bookNow = (t, b) => ready(BOOKR, t + '/' + b, () => bookText(t, b));
function retryLoad(){ Object.keys(FAILED).forEach(k => delete FAILED[k]); repaintSides(); }

/* Что показывает окно: закреплённое место или выделенное в основном */
const mainPlace = () => BV.v.length ? { t:BV.t, b:BV.b, c:BV.c, v:BV.v.slice() } : null;
const placeOf = w => w.pin || mainPlace();

/* Один перевод для места: { state, parts:[{ c, n, text }], ref, shaky } */
function entryFor(id, place){
  const from = idxNow(place.t), to = idxNow(id);
  if (FAILED[place.t] || FAILED[id]) return { state:'error' };
  if (!from || !to) return { state:'wait' };
  if (!to[place.b]) return { state:'nobook' };
  const { refs, shaky } = mapVerses(from, to, place.b, place.c, place.v);
  const book = bookNow(id, place.b);
  if (FAILED[id + '/' + place.b]) return { state:'error' };
  if (!book) return { state:'wait' };
  const parts = [];
  refs.forEach(([c, n]) => { const row = (book[c] || []).find(x => x[0] === n); if (row) parts.push({ c, n, text:row[1] }); });
  if (!parts.length) return { state:'noverse', shaky };
  /* номера отличаются от основного — подписываем свои */
  const same = parts.length === place.v.length && parts.every((p, i) => p.c === place.c && p.n === place.v[i]);
  let ref = '';
  if (!same){
    const byChap = new Map();
    parts.forEach(p => byChap.set(p.c, (byChap.get(p.c) || []).concat(p.n)));
    ref = Array.from(byChap, ([c, ns]) => placeRef(id, place.b, c, ns)).join('; ');
  }
  return { state:'ok', parts, ref, shaky };
}

/* «≠ Различия»: в переводе подсвечены слова, которых нет в первом по списку переводе того же языка */
const normWord = w => w.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '');
function diffBases(list){
  const base = {};
  list.forEach(({ id, e }) => {
    const lang = TR.byId[id].books;
    if (e.state !== 'ok') return;
    if (!base[lang]) base[lang] = { id, words:new Set(e.parts.map(p => p.text).join(' ').split(/[\s—–]+/).map(normWord)), others:0 };
    else base[lang].others++;
  });
  return base;
}
function verseText_(text, words){
  if (!words) return [text];
  return text.split(/([\s—–]+)/).map(w => { const n = normWord(w); return n && !words.has(n) ? h('mark', { class:'df', text:w }) : w; });
}

/* Список переводов для места — тело режима «Стих» */
function verseList(place){
  const list = SIDE.cmp.map(id => ({ id, e:entryFor(id, place) }));
  const bases = SIDE.diff ? diffBases(list) : {};
  const many = place.v.length > 1;
  const rows = list.map(({ id, e }) => {
    const base = bases[TR.byId[id].books];
    const words = base && base.id !== id ? base.words : null;
    let body;
    if (e.state === 'wait') body = h('p', { class:'cmp-msg', text:'Загружаю…' });
    else if (e.state === 'error') body = h('p', { class:'cmp-msg' }, 'Не удалось загрузить. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить'));
    else if (e.state === 'nobook') body = h('p', { class:'cmp-msg', text:'В этом переводе нет книги «' + bookName(place.t, place.b) + '».' });
    else if (e.state === 'noverse') body = h('p', { class:'cmp-msg', text:'Этого стиха в переводе нет.' });
    else body = h('p', { class:'cmp-text', lang:TR.byId[id].books },
      e.parts.map(p => [many || e.parts.length > 1 ? h('sup', { class:'vn', text:String(p.n) }) : null,
        p.text ? verseText_(p.text, words) : h('span', { class:'cmp-msg', text:'Стих объединён с соседним.' }), ' ']).flat(2));
    return h('article', { class:'cmp-row', 'data-t':id },
      h('div', { class:'cmp-h' },
        h('button', { type:'button', class:'cmp-drag', title:'Перетащите, чтобы поменять порядок', 'aria-label':'Порядок: ' + trLabel(id) + ' (стрелки вверх и вниз)',
          onpointerdown:e2 => startDrag(e2, id), onkeydown:e2 => dragKey(e2, id) }, '⠿'),
        h('span', { class:'cmp-name', text:trLabel(id) }),
        e.ref ? h('span', { class:'cmp-ref', text:e.ref }) : null,
        h('button', { type:'button', class:'cmp-x', title:'Убрать из списка', 'aria-label':'Убрать перевод ' + trLabel(id), onclick:() => removeTr(id) }, '✕')),
      body,
      e.shaky ? h('p', { class:'cmp-warn', text:'Нумерация стихов в этой главе отличается — проверьте соседние стихи.' }) : null);
  });
  const noPair = SIDE.diff && !Object.values(bases).some(b => b.others);
  return h('div', { class:'cmp' },
    h('div', { class:'cmp-tools' },
      h('button', { type:'button', class:'cmp-diff' + (SIDE.diff ? ' on' : ''), 'aria-pressed':String(SIDE.diff),
        title:'Подсветить слова, которых нет в первом по списку переводе того же языка', onclick:() => { SIDE.diff = !SIDE.diff; saveSides(); repaintSides(); } }, '≠ Различия')),
    noPair ? h('p', { class:'cmp-msg', text:'Чтобы увидеть различия, добавьте два перевода на одном языке.' }) : null,
    h('div', { class:'cmp-rows' }, rows),
    h('button', { type:'button', class:'cmp-add', onclick:() => openSheet('add') }, '＋ Добавить перевод'));
}

/* ----- порядок и состав списка ----- */
function setCmp(ids){ SIDE.cmp = ids; saveSides(); repaintSides(); }
const addTr = id => { if (!SIDE.cmp.includes(id)) setCmp(SIDE.cmp.concat(id)); };
const removeTr = id => setCmp(SIDE.cmp.filter(x => x !== id));
function moveTr(id, to){
  const ids = SIDE.cmp.filter(x => x !== id);
  ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
  setCmp(ids);
}
function dragKey(e, id){
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  e.preventDefault(); e.stopPropagation();
  const box = e.target.closest('.win, .vpage');
  moveTr(id, SIDE.cmp.indexOf(id) + (e.key === 'ArrowUp' ? -1 : 1));
  const again = (box && box.isConnected ? box : document).querySelector('.cmp-row[data-t="' + id + '"] .cmp-drag');
  if (again) again.focus();
}
/* Мышь и палец: строка переезжает вслед за указателем, порядок запоминается, когда отпустили */
let dragging = false;
function startDrag(e, id){
  if (e.button > 0) return;
  e.preventDefault();
  const row = e.target.closest('.cmp-row'), box = row.parentNode;
  dragging = true; row.classList.add('drag');
  const move = ev => {
    const next = Array.from(box.children).find(x => x !== row && ev.clientY < x.getBoundingClientRect().top + x.offsetHeight / 2);
    if (next !== row.nextElementSibling) box.insertBefore(row, next || null);
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    dragging = false;
    setCmp(Array.from(box.children).map(x => x.dataset.t));
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}

/* ----- боковые окна ----- */
function addSide(){ if (SIDE.wins.length < MAX_SIDES){ SIDE.wins.push({ pin:null }); saveSides(); render(); } }
function closeSide(i){ SIDE.wins.splice(i, 1); saveSides(); render(); }
function togglePin(i){
  const w = SIDE.wins[i];
  w.pin = w.pin ? null : mainPlace();
  saveSides(); repaintSides();
}
/* Нажали на место в боковом окне — основное переходит туда (номера — в нумерации основного перевода) */
async function goPlace(place){
  let { c, v } = place;
  if (place.t !== BV.t){
    try {
      const [from, to] = await Promise.all([trIndex(place.t), trIndex(BV.t)]);
      const refs = mapVerses(from, to, place.b, c, v).refs;
      if (refs.length){ c = refs[0][0]; v = refs.filter(r => r[0] === c).map(r => r[1]); }
    } catch(e){}
  }
  go(BV.t, place.b, c, v.slice());
}
function sideWindow(w, i){
  const place = placeOf(w);
  let label = null;
  if (place){
    const here = !w.pin && place.b === BV.b;
    label = h('button', { type:'button', class:'wh-ref', title:'Показать в тексте', onclick:() => goPlace(place) },
      here ? [place.c + ':' + formatSel(place.v), h('span', { class:'wh-from', text:' · из основного' })] : placeRef(place.t, place.b, place.c, place.v));
  }
  return h('section', { class:'win side', 'aria-label':'Стих', 'data-i':String(i) },
    h('div', { class:'wh' },
      h('span', { class:'mode-pill', text:'Стих' }),
      label,
      h('div', { class:'sp' }),
      h('button', { type:'button', class:'wh-pin' + (w.pin ? ' on' : ''), disabled:!place, 'aria-pressed':String(!!w.pin), 'aria-label':w.pin ? 'Открепить' : 'Закрепить',
        title:w.pin ? 'Открепить: показывать выделенное в основном окне' : 'Закрепить это место', onclick:() => togglePin(i) }, '⚲'),
      h('button', { type:'button', class:'wh-x', 'aria-label':'Закрыть окно', title:'Закрыть окно', onclick:() => closeSide(i) }, '✕')),
    h('div', { class:'wb' }, place ? verseList(place) : h('p', { class:'cmp-msg cmp-empty', text:'Нажмите на стих в тексте.' })));
}
const sideWindows = () => narrow() ? [] : SIDE.wins.map(sideWindow);

/* Перерисовать только боковые окна и страницу стиха, не трогая текст и прокрутку */
function repaintSides(){
  if (AUTH.mode !== 'in' || dragging) return;
  document.querySelectorAll('.win.side').forEach(el => {
    const i = +el.dataset.i, top = el.querySelector('.wb').scrollTop;
    const nu = sideWindow(SIDE.wins[i], i);
    el.replaceWith(nu);
    nu.querySelector('.wb').scrollTop = top;
  });
  const page = document.querySelector('.vpage');
  if (page){ const top = page.scrollTop, nu = versePage(); if (nu){ page.replaceWith(nu); nu.scrollTop = top; } }
}

/* ----- страница стиха (телефон): стих сверху, ‹ › — соседние, ниже переводы; прокручивается вся страница ----- */
let vpagePushed = false;
function openVPage(n){
  BV.v = [n]; BV.anchor = n; BV.vpage = true; vpagePushed = true;
  setHash(false);
  render();
}
function closeVPage(){
  if (vpagePushed){ vpagePushed = false; history.back(); return; }
  BV.vpage = false; BV.v = []; setHash(true); render();
}
/* «Выделить несколько»: назад в главу, стих остаётся выделенным, нажатия добавляют следующие */
function selectFromVPage(){ BV.vpage = false; vpagePushed = false; setHash(true); render(); }
async function stepVerse(dir){
  const nums = (BV.chap || []).map(x => x[0]);
  const i = nums.indexOf(dir < 0 ? BV.v[0] : BV.v[BV.v.length - 1]);
  if (i >= 0 && nums[i + dir] != null){
    BV.v = [nums[i + dir]]; BV.anchor = BV.v[0];
    setHash(true); paintSel(); scrollToSel();
    const page = document.querySelector('.vpage'); if (page) page.scrollTop = 0;
    return;
  }
  const n = BV.idx && stepChapter(BV.idx, BV.b, BV.c, dir);
  if (!n) return;
  let book;
  try { book = await bookText(BV.t, n.b); } catch(e){ toast('Не удалось загрузить текст. Проверьте интернет.'); return; }
  const rows = book[n.c] || [];
  if (rows.length) go(BV.t, n.b, n.c, [rows[dir > 0 ? 0 : rows.length - 1][0]], { replace:true });
}
function versePage(){
  if (!BV.vpage || !narrow()) return null;
  const place = mainPlace(), map = new Map(BV.chap || []);
  return h('div', { class:'vpage', role:'dialog', 'aria-label':'Стих' },
    h('div', { class:'vp-top' },
      h('div', { class:'vp-bar' },
        h('button', { type:'button', class:'vp-back', onclick:closeVPage }, '‹ Глава'),
        h('div', { class:'sp' }),
        h('button', { type:'button', class:'nav-btn', 'aria-label':'Предыдущий стих', onclick:() => stepVerse(-1) }, '‹'),
        h('span', { class:'vp-ref', text:place ? BV.c + ':' + formatSel(BV.v) : '' }),
        h('button', { type:'button', class:'nav-btn', 'aria-label':'Следующий стих', onclick:() => stepVerse(1) }, '›')),
      h('div', { class:'vp-verse' },
        h('div', { class:'vp-name', text:(place ? placeRef(BV.t, BV.b, BV.c, BV.v) + ' · ' : '') + trLabel(BV.t) }),
        h('p', { class:'vp-text', lang:TR.byId[BV.t].books, text:place && BV.chap ? BV.v.map(n => map.get(n) || '—').join(' ') : 'Загружаю…' }))),
    place ? h('div', { class:'vp-body' },
      h('div', { class:'chips' },
        h('button', { type:'button', class:'btn primary', onclick:copySel }, 'Копировать'),
        h('button', { type:'button', class:'btn', onclick:selectFromVPage }, 'Выделить несколько')),
      verseList(place)) : null);
}
window.matchMedia('(max-width:760px)').addEventListener('change', () => {
  if (AUTH.mode !== 'in') return;
  if (!narrow() && BV.vpage){ BV.vpage = false; vpagePushed = false; setHash(true); }
  render();
});
