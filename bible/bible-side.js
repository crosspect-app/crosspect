'use strict';

/* ========= Библия: боковые окна (этапы 20.7.2, 20.7.4) =========
   Боковых окон два вида, каждое открывается не больше одного раза: «Переводы» (режимы «Стих» — выделенное в основном
   во всех переводах списком, и «Глава» — та же глава в своём переводе, строки выровнены по стихам основного)
   «Анализ» (режимы «Язык оригинала» — bible-orig.js, 20.7.5, «Предложение» — bible-sent.js, 20.7.11, и «Толкования» — bible-comm.js, 20.7.7; позже «Параллельные места», «Проповеди»)
   «О книге» (bible-book.js, 20.7.8), «Хронология» (bible-chron.js, 20.7.9) и «Синопсис» (bible-syn.js, 20.7.10; на компьютере открыто не больше двух боковых окон). Ширина — ручками между окнами, боковые меняются местами перетаскиванием
   за шапку. В шапке окна — действия (bible-tray.js: «Под рукой», «Копировать», размер). Окна, ширина, порядок переводов,
   «Под рукой», размер текста и переключатели — SIDE, хранятся в аккаунте (bible-tools.js: savePrefs).
   Нумерацию переводов сводит bible-versif.js. */
const MAX_SIDES = 2;
const CMP_DEFAULT = ['ru', 'nrt', 'bti', 'enk'];
const KINDS = { tr:'Переводы', comm:'Анализ', book:'О книге', chron:'Хронология', syn:'Синопсис' };
const COMM_MODES = [['orig', 'Язык оригинала'], ['sent', 'Предложение'], ['comm', 'Толкования']];   // «Предложение» — bible-sent.js (20.7.11); позже: «Параллельные места», «Проповеди»
const MIN_W = 280;   // уже окно не сжимается ручкой
const narrow = () => window.matchMedia('(max-width:760px)').matches;
const SIDE = { wins:[], cmp:[], diff:false, sync:false, w:null, recent:[], tray:[], trayFull:false, trayOpen:true, size:{} };
const IDXR = {}, BOOKR = {}, FAILED = {};   // то, что уже загружено: рисуем без мигания

/* ----- состояние окон: проверка того, что пришло из браузера или из аккаунта ----- */
const okPlace = p => p && p.t && TR.byId[p.t] && p.b >= 1 && p.b <= 66 && p.c > 0 && Array.isArray(p.v) && p.v.length
  ? { t:p.t, b:+p.b, c:+p.c, v:p.v.map(Number).filter(n => n > 0).slice(0, 200) } : null;
function normSide(x){
  x = x && typeof x === 'object' ? x : {};
  const seen = new Set(), wins = [];
  (Array.isArray(x.wins) ? x.wins : []).forEach(w => {
    const kind = w && KINDS[w.kind] ? w.kind : w && !w.kind ? 'tr' : null;   // до 20.7.4 окно было одно — «Стих»
    if (!kind || seen.has(kind) || wins.length >= MAX_SIDES) return;
    seen.add(kind);
    const one = { kind, pin:okPlace(w.pin) };
    if (kind === 'tr'){ one.mode = w.mode === 'chap' ? 'chap' : 'verse'; one.tr = TR.byId[w.tr] ? w.tr : ''; }
    else if (kind === 'book') one.mode = BOOK_MODES.some(m => m[0] === w.mode) ? w.mode : BOOK_MODES[0][0];
    else if (kind === 'chron') one.mode = CHRON_MODES.some(m => m[0] === w.mode) ? w.mode : CHRON_MODES[0][0];
    else if (kind === 'syn'){ one.mode = SYN_MODES.some(m => m[0] === w.mode) ? w.mode : 'read'; one.diff = w.diff === true; }
    else one.mode = COMM_MODES.some(m => m[0] === w.mode) ? w.mode : COMM_MODES[0][0];
    wins.push(one);
  });
  const cmp = (Array.isArray(x.cmp) ? x.cmp : CMP_DEFAULT).filter((id, i, a) => TR.byId[id] && a.indexOf(id) === i).slice(0, 40);
  const w = Array.isArray(x.w) && x.w.length === wins.length + 1 && x.w.every(n => typeof n === 'number' && n > 0.05 && n < 20) ? x.w.slice() : null;
  const recent = (Array.isArray(x.recent) ? x.recent : []).filter(r => r && r.b >= 1 && r.b <= 66 && r.c > 0)
    .map(r => ({ b:+r.b, c:+r.c, v:Array.isArray(r.v) ? r.v.map(Number).slice(0, 50) : [] })).slice(0, 8);
  const tray = [];
  (Array.isArray(x.tray) ? x.tray : []).forEach(p => { const q = okTrayItem(p); if (q && !tray.some(y => samePlace(y, q)) && tray.length < TRAY_MAX) tray.push(q); });
  const size = {};
  if (x.size && typeof x.size === 'object') ['main', 'tr', 'comm', 'book', 'chron', 'syn'].forEach(k => { const n = x.size[k]; if (Number.isInteger(n) && n >= 0 && n < SIZE_LV.length) size[k] = n; });
  return { wins, cmp, diff:x.diff === true, sync:x.sync === true, w, recent, tray, trayFull:x.trayFull === true, trayOpen:x.trayOpen !== false, size };
}
const sideData = () => JSON.parse(JSON.stringify({ wins:SIDE.wins, cmp:SIDE.cmp, diff:SIDE.diff, sync:SIDE.sync, w:SIDE.w, recent:SIDE.recent,
  tray:SIDE.tray, trayFull:SIDE.trayFull, trayOpen:SIDE.trayOpen, size:SIDE.size }));
function loadSides(){
  const read = (k, d) => { try { const x = JSON.parse(LS.get(k) || 'null'); return x == null ? d : x; } catch(e){ return d; } };
  let x = read('swp-bible-side', null);
  if (!x){   // до 20.7.4 — три ключа
    const wins = read('swp-bible-win', []);
    x = { wins:(Array.isArray(wins) ? wins : []).slice(0, 1).map(w => ({ kind:'tr', pin:w && w.pin })), cmp:read('swp-bible-cmp', null), diff:LS.get('swp-bible-diff') === '1' };
    if (LS.get('swp-bible-win') || LS.get('swp-bible-cmp')) LS.set('swp-bible-side-unsent', '1');   // перенести в аккаунт
  }
  Object.assign(SIDE, normSide(x));
  /* до 20.7.6 размер был один, в пикселях (14–26) — ближайшая ступень основного окна */
  const old = parseInt(LS.get('swp-bible-size') || '', 10);
  if (old && SIDE.size.main == null){
    let best = SIZE_MID;
    SIZE_LV.forEach((k, i) => { if (Math.abs(BASE_PX * k - old) < Math.abs(BASE_PX * SIZE_LV[best] - old)) best = i; });
    if (best !== SIZE_MID) SIDE.size.main = best;
    LS.set('swp-bible-size', '');
  }
}
function saveSides(){ savePrefs(); }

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
const trAbbr = id => (TR.byId[id] || {}).abbr || trLabel(id);
const titleOf = (book, c) => (book && book.titles && book.titles[c]) || '';

/* Один перевод для места: { state, parts:[{ c, n, text }], ref, shaky, title, note } */
function entryFor(id, place){
  const from = idxNow(place.t), to = idxNow(id);
  if (FAILED[place.t] || FAILED[id]) return { state:'error' };
  if (!from || !to) return { state:'wait' };
  if (!to[place.b]) return { state:'nobook' };
  const book = bookNow(id, place.b);
  if (FAILED[id + '/' + place.b]) return { state:'error' };
  if (!book) return { state:'wait' };
  /* надписание псалма: у основного это стихи, у этого перевода — без номера */
  let title = null;
  const vs = id === place.t || place.b !== 19 ? place.v : place.v.filter(v => {
    const g = titleGap(from, to, place.c, v);
    if (g && !title) title = { c:g.c, text:titleOf(book, g.c) };
    return !g;
  });
  const { refs, shaky } = vs.length ? mapVerses(from, to, place.b, place.c, vs) : { refs:[], shaky:false };
  const parts = [];
  refs.forEach(([c, n]) => { const row = (book[c] || []).find(x => x[0] === n); if (row) parts.push({ c, n, text:row[1] }); });
  if (!parts.length && !title) return { state:'noverse', shaky };
  /* номера отличаются от основного — подписываем свои */
  const same = !title && parts.length === place.v.length && parts.every((p, i) => p.c === place.c && p.n === place.v[i]);
  let ref = '';
  if (!same && parts.length){
    const byChap = new Map();
    parts.forEach(p => byChap.set(p.c, (byChap.get(p.c) || []).concat(p.n)));
    ref = Array.from(byChap, ([c, ns]) => placeRef(id, place.b, c, ns)).join('; ');
  }
  let note = '';
  if (place.b === 19 && refs.length > vs.length && titleVerses(to, refs[0][0]) && !titleVerses(from, place.c)) note = 'У ' + trAbbr(id) + ' надписание псалма считается стихами — показаны все.';
  else if (parts.length && parts.length < vs.length && !shaky) note = 'У ' + trAbbr(id) + ' эти стихи объединены.';
  return { state:'ok', parts, ref, shaky, title, note, differs:!same };
}

/* «≠ Различия»: в переводе подсвечены слова, которых нет в первом по списку переводе того же языка */
const normWord = w => w.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '');
function diffBases(list){
  const base = {};
  list.forEach(({ id, e }) => {
    const lang = TR.byId[id].books;
    if (e.state !== 'ok' || !e.parts.length) return;
    if (!base[lang]) base[lang] = { id, words:new Set(e.parts.map(p => p.text).join(' ').split(/[\s—–]+/).map(normWord)), others:0 };
    else base[lang].others++;
  });
  return base;
}
function verseText_(text, words){
  if (!words) return [text];
  return text.split(/([\s—–]+)/).map(w => { const n = normWord(w); return n && !words.has(n) ? h('mark', { class:'df', text:w }) : w; });
}
/* Надписание без номера: текст из файла перевода или честное «его нет» */
const titleBox = (id, t) => t.text
  ? h('p', { class:'ps-title' }, h('span', { class:'tlab', text:'надписание · без номера' }), ' ', h('span', { class:'ttxt', text:t.text }))
  : h('p', { class:'cmp-msg', text:'У ' + trAbbr(id) + ' надписание без номера, в файле перевода его текста нет.' });

/* Список переводов для места — тело режима «Стих» */
function verseList(place){
  const list = cmpShown().map(id => ({ id, e:entryFor(id, place) }));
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
    else body = [e.title ? titleBox(id, e.title) : null, e.parts.length ? h('p', { class:'cmp-text', lang:TR.byId[id].books },
      e.parts.map(p => [many || e.parts.length > 1 || e.differs ? h('sup', { class:'vn', text:String(p.n) }) : null,
        p.text ? verseText_(p.text, words) : h('span', { class:'cmp-msg', text:'Стих объединён с соседним.' }), ' ']).flat(2)) : null];
    return h('article', { class:'cmp-row' + (e.differs && e.state === 'ok' ? ' diffn' : ''), 'data-t':id },
      h('div', { class:'cmp-h' },
        h('button', { type:'button', class:'cmp-drag', title:'Перетащите, чтобы поменять порядок', 'aria-label':'Порядок: ' + trLabel(id) + ' (стрелки вверх и вниз)',
          onpointerdown:e2 => startDrag(e2, id), onkeydown:e2 => dragKey(e2, id) }, '⠿'),
        h('span', { class:'cmp-name', text:trLabel(id) }),
        e.ref ? h('span', { class:'cmp-ref', title:'В этом переводе другая нумерация', text:e.ref }) : null,
        h('button', { type:'button', class:'cmp-x', title:'Убрать из списка', 'aria-label':'Убрать перевод ' + trLabel(id), onclick:() => removeTr(id) }, '✕')),
      body,
      e.note ? h('p', { class:'cmp-warn', text:e.note }) : null,
      e.shaky ? h('p', { class:'cmp-warn', text:'Нумерация стихов в этой главе отличается — проверьте соседние стихи.' }) : null);
  });
  const noPair = SIDE.diff && !Object.values(bases).some(b => b.others);
  return h('div', { class:'cmp' },
    h('div', { class:'cmp-tools' },
      h('button', { type:'button', class:'cmp-diff' + (SIDE.diff ? ' on' : ''), 'aria-pressed':String(SIDE.diff),
        title:'Подсветить слова, которых нет в первом по списку переводе того же языка', onclick:() => { SIDE.diff = !SIDE.diff; saveSides(); repaintSides(); } }, '≠ Различия')),
    noPair ? h('p', { class:'cmp-msg', text:'Чтобы увидеть различия, добавьте два перевода на одном языке.' }) : null,
    h('div', { class:'cmp-rows' }, rows),
    h('button', { type:'button', class:'cmp-add', 'aria-haspopup':'dialog', onclick:() => narrow() ? openSheet('add') : openPop('addtr') }, '＋ Добавить перевод'));
}

/* ----- «Глава»: глава основного окна в своём переводе, строка на каждый стих основного (data-v — его номер) ----- */
function chapterSide(w){
  const id = w.tr, from = BV.idx, to = idxNow(id);
  if (FAILED[id]) return h('p', { class:'cmp-msg' }, 'Не удалось загрузить. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить'));
  if (!from || !to || !BV.chap) return h('p', { class:'cmp-msg', text:'Загружаю…' });
  if (!to[BV.b]) return h('p', { class:'cmp-msg', text:'В переводе «' + trLabel(id) + '» нет книги «' + bookName(BV.t, BV.b) + '».' });
  const book = bookNow(id, BV.b);
  if (FAILED[id + '/' + BV.b]) return h('p', { class:'cmp-msg' }, 'Не удалось загрузить. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить'));
  if (!book) return h('p', { class:'cmp-msg', text:'Загружаю…' });
  const same = id === BV.t, seen = new Set(), rows = [];
  let cur = null, first = null, titleShown = false, last = null;
  const gap = (n, sign, text) => h('div', { class:'v gap', 'data-v':String(n) }, h('span', { class:'vn', text:sign }), text);
  for (const [n] of BV.chap){
    if (!same && BV.b === 19){
      const g = titleGap(from, to, BV.c, n);
      if (g){
        const tt = titleOf(book, g.c);
        if (first === null) first = g.c;
        if (tt && !titleShown){ titleShown = true; rows.push(h('div', { class:'v ttl', 'data-v':String(n) }, h('span', { class:'vn nn', text:'—' }),
          h('span', { class:'tlab', text:'надписание · без номера' }), ' ', h('span', { class:'ttxt', text:tt }))); }
        else rows.push(gap(n, tt ? '↑' : '·', tt ? 'Продолжение надписания выше' : 'У ' + trAbbr(id) + ' надписание без номера, в файле перевода его текста нет'));
        continue;
      }
    }
    const refs = same ? [[BV.c, n]] : mapVerses(from, to, BV.b, BV.c, [n]).refs;
    const nw = refs.filter(r => !seen.has(r.join(':')) && (book[r[0]] || []).some(x => x[0] === r[1]));
    nw.forEach(r => seen.add(r.join(':')));
    if (!refs.length || (!nw.length && !refs.some(r => seen.has(r.join(':'))))){ rows.push(gap(n, '·', 'У ' + trAbbr(id) + ' этого стиха нет')); continue; }
    if (!nw.length){ const r = refs[0]; rows.push(gap(n, '↑', 'Входит в стих ' + (r[0] !== cur ? r[0] + ':' : '') + r[1] + ' выше')); continue; }
    if (first === null) first = nw[0][0];
    const band = cur !== null && nw[0][0] !== cur
      ? h('span', { class:'cband' }, h('b', { text:trAbbr(id) }), ' ' + bookRefName(id, BV.b) + ' ' + nw[0][0] + ' начинается здесь') : null;
    cur = nw[nw.length - 1][0]; last = nw[nw.length - 1];
    const differs = nw[0][1] !== n || nw[0][0] !== BV.c;
    const text = nw.map((r, k) => [k ? h('sup', { class:'sx', text:String(r[1]) }) : null, ((book[r[0]] || []).find(x => x[0] === r[1]) || [0, ''])[1] || '—', ' ']);
    const ctext = nw.map(r => ((book[r[0]] || []).find(x => x[0] === r[1]) || [0, ''])[1]).join(nw.length > 1 ? ' ' : '');
    const cv = nw.filter(r => r[0] === nw[0][0]).map(r => r[1]);
    rows.push(h('div', { class:'v' + (band ? ' hb' : '') + (BV.v.includes(n) ? ' sel2' : ''), 'data-v':String(n),
      'data-ct':id, 'data-ctext':ctext, 'data-cref':placeRef(id, BV.b, nw[0][0], cv), 'data-cshort':shortRef(id, BV.b, nw[0][0], cv) }, band,
      h('span', { class:'vn' + (differs ? ' d' : ''), title:differs ? 'У ' + trAbbr(id) + ' это ' + nw[0][0] + ':' + nw[0][1] + ', у ' + trAbbr(BV.t) + ' — ' + BV.c + ':' + n : null, text:String(nw[0][1]) }), text));
  }
  /* стихи этого перевода после последнего сопоставленного — у основного их нет */
  if (last && !same){
    (book[last[0]] || []).filter(x => x[0] > last[1] && !seen.has(last[0] + ':' + x[0]))
      .forEach(([n, t]) => rows.push(h('div', { class:'v extra' }, h('span', { class:'vn d', text:String(n) }), t, h('span', { class:'xnote', text:' · у ' + trAbbr(BV.t) + ' этого стиха нет' }))));
  }
  const hc = first == null ? BV.c : first;
  return [h('header', { class:'chap-h' },
    h('div', { class:'chap-book', text:headBook(id, BV.b) }),   // как в основном: книга на языке перевода
    h('div', { class:'chap-num', text:chapTitle(id, BV.b, hc) }),
    hc !== BV.c ? h('div', { class:'xband' }, h('span', { text:trAbbr(BV.t) + ' · ' + chapTitle(BV.t, BV.b, BV.c) }), h('i', { text:'⇄' }),
      h('span', { class:'d', text:trAbbr(id) + ' · ' + chapTitle(id, BV.b, hc) }), h('small', { text:'Другая нумерация глав — строки выровнены по смыслу' })) : null),
    h('div', { class:'vt al', lang:TR.byId[id].books, onclick:e => { const r = e.target.closest('.v[data-v]'); if (r && !String(window.getSelection() || '').trim()) selectVerse(+r.dataset.v); } }, rows)];
}
/* Перевод для «Главы»: свой у окна или первый из списка, не совпадающий с основным */
const chapTr = w => w.tr && TR.byId[w.tr] && w.tr !== BV.t ? w.tr
  : (cmpShown()[0] || [BV.t === 'enk' ? 'ru' : 'enk'].concat(TR.list.map(t => t.id)).find(id => TR.byId[id] && id !== BV.t));

/* ----- порядок и состав списка ----- */
/* Перевод основного окна в «Переводах» не показывается (20.7.5), но из списка не удаляется: сменили основной — он вернётся на своё место */
const cmpShown = () => SIDE.cmp.filter(id => id !== BV.t);
function setCmp(ids){ SIDE.cmp = ids; saveSides(); repaintSides(); }
/* Новый порядок видимых — скрытый основной остаётся на своей позиции */
function setShown(shown){
  const rest = shown.slice();
  setCmp(SIDE.cmp.map(id => id === BV.t ? id : rest.shift()).filter(Boolean).concat(rest));
}
const addTr = id => { if (!SIDE.cmp.includes(id)) setCmp(SIDE.cmp.concat(id)); };
const removeTr = id => setCmp(SIDE.cmp.filter(x => x !== id));
function moveTr(id, to){
  const ids = cmpShown().filter(x => x !== id);
  ids.splice(Math.max(0, Math.min(ids.length, to)), 0, id);
  setShown(ids);
}
function dragKey(e, id){
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  e.preventDefault(); e.stopPropagation();
  const box = e.target.closest('.win, .vpage');
  moveTr(id, cmpShown().indexOf(id) + (e.key === 'ArrowUp' ? -1 : 1));
  const again = (box && box.isConnected ? box : document).querySelector('.cmp-row[data-t="' + id + '"] .cmp-drag');
  if (again) again.focus();
}
/* Перетаскивание, как мини-слайды в ленте формы: карточка приподнята и слегка увеличена, соседи плавно расступаются */
let dragging = false;
function startDrag(e, id){
  if (e.button > 0) return;
  e.preventDefault();
  const row = e.target.closest('.cmp-row'), box = row.parentNode, items = Array.from(box.children), from = items.indexOf(row);
  const rects = items.map(x => x.getBoundingClientRect()), hgt = rects[from].height, y0 = e.clientY;
  let to = from;
  dragging = true; row.classList.add('lift'); buzz(12);
  const move = ev => {
    const dy = ev.clientY - y0, mid = ev.clientY;   // куда показывает указатель
    row.style.transform = 'translateY(' + dy + 'px) scale(1.03)';
    to = from;
    items.forEach((x, i) => {
      if (i === from) return;
      const m = rects[i].top + rects[i].height / 2;
      if (i > from && mid > m) to = Math.max(to, i);
      if (i < from && mid < m) to = Math.min(to, i);
    });
    items.forEach((x, i) => {
      if (i === from) return;
      const s = from < to && i > from && i <= to ? -hgt : from > to && i < from && i >= to ? hgt : 0;
      x.style.transform = s ? 'translateY(' + s + 'px)' : '';
    });
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    const target = to > from ? rects[to].bottom - hgt : rects[to].top;
    row.style.transform = 'translateY(' + (target - rects[from].top) + 'px) scale(1)';
    const done = () => {
      dragging = false;
      items.forEach(x => { x.style.transform = ''; });
      row.classList.remove('lift');
      const ids = items.map(x => x.dataset.t).filter(x => x !== id);
      ids.splice(to, 0, id);
      if (to !== from){ buzz(8); setShown(ids); } else repaintSides();
    };
    if (to === from || matchMedia('(prefers-reduced-motion:reduce)').matches) done(); else setTimeout(done, 180);
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}

/* ----- боковые окна ----- */
const freeKinds = () => Object.keys(KINDS).filter(k => !SIDE.wins.some(w => w.kind === k));
function addSide(kind){
  BV.pop = null;
  if (SIDE.wins.length >= MAX_SIDES || !freeKinds().includes(kind)){ render(); return; }
  SIDE.wins.push(kind === 'tr' ? { kind, mode:'verse', tr:'', pin:null } : kind === 'syn' ? { kind, mode:'read', diff:false, pin:null }
    : { kind, mode:(kind === 'book' ? BOOK_MODES : kind === 'chron' ? CHRON_MODES : COMM_MODES)[0][0], pin:null });
  SIDE.w = null; saveSides(); render();
}
function closeSide(i){ SIDE.wins.splice(i, 1); SIDE.w = null; saveSides(); render(); }
function togglePin(i){
  const w = SIDE.wins[i];
  w.pin = w.pin ? null : mainPlace();
  saveSides(); repaintSides();
}
function setMode(i, mode){
  const w = SIDE.wins[i];
  if (w.mode === mode) return;
  w.mode = mode;
  if (mode === 'chap') w.tr = chapTr(w);
  saveSides(); repaintSides(); alignSoon();
}
function setChapTr(i, id){ BV.pop = null; SIDE.wins[i].tr = id; saveSides(); render(); }
/* Нажали на место в боковом окне — основное переходит туда (номера — в нумерации основного перевода) */
async function goPlace(place, top){
  let { c, v } = place;
  if (place.t !== BV.t){
    try {
      const [from, to] = await Promise.all([trIndex(place.t), trIndex(BV.t)]);
      const refs = mapVerses(from, to, place.b, c, v).refs;
      if (refs.length){ c = refs[0][0]; v = refs.filter(r => r[0] === c).map(r => r[1]); }
    } catch(e){}
  }
  go(BV.t, place.b, c, v.slice(), top ? { top:true } : null);
}
const sideBtn = (cls, label, text, onclick, extra) => h('button', Object.assign({ type:'button', class:cls, 'aria-label':label, title:label, onclick }, extra || {}), text);
function sideWindow(w, i){
  if (w.kind === 'book') return bookWindow(w, i);
  if (w.kind === 'chron') return chronWindow(w, i);
  if (w.kind === 'syn') return synWindow(w, i);
  const chap = w.kind === 'tr' && w.mode === 'chap', place = chap ? null : placeOf(w);
  const ref = chap ? null : place
    ? (w.kind === 'comm'
      ? h('span', { class:'wh-ref static' }, h('b', { text:placeRef(place.t, place.b, place.c, place.v) }))   // в «Анализе» не кнопка: переход — «Открыть в тексте»
      : h('button', { type:'button', class:'wh-ref', title:'Показать в тексте', onclick:() => goPlace(place) },
        h('b', { text:placeRef(place.t, place.b, place.c, place.v) })))
    : h('span', { class:'wh-ref none', text:'Стих не выбран' });
  const actPlace = chap ? chapPlace(chapTr(w)) : place;
  const copy = w.kind === 'comm' ? (w.mode === 'comm' ? () => copyComm(place) : () => copyOrig(place)) : chap ? () => copyPlace(actPlace) : () => copyTrList(place);
  const tools = [h('div', { class:'seg wh-modes', role:'group', 'aria-label':'Режим' }, (w.kind === 'tr' ? [['verse', 'Стих'], ['chap', 'Глава']] : COMM_MODES).map(([m, name]) =>
    h('button', { type:'button', class:'seg-b' + (w.mode === m ? ' on' : ''), 'aria-pressed':String(w.mode === m), onclick:() => setMode(i, m) }, name)))];
  if (chap){
    const pk = BV.pop && BV.pop.kind === 'ctr';
    tools.push(h('button', { type:'button', class:'wh-ctr' + (pk ? ' open' : ''), 'aria-haspopup':'dialog', title:'Перевод в этом окне', onclick:() => openPop('ctr', i) },
      h('span', { class:'wh-tr-full', text:trLabel(chapTr(w)) }), h('span', { class:'wh-tr-abbr', text:trAbbr(chapTr(w)) }), h('span', { class:'caret', text:'▾' })));
  }
  const head = h('div', { class:'wh', title:SIDE.wins.length > 1 ? 'Перетащите за шапку, чтобы поменять окна местами' : null, onpointerdown:e => startSwap(e, i) },
    w.kind === 'tr' ? null : h('span', { class:'wh-kind', text:KINDS[w.kind] }), tools, ref, h('div', { class:'sp' }), winActs(w.kind, actPlace, copy),
    chap ? null : sideBtn('wh-pin' + (w.pin ? ' on' : ''), w.pin ? 'Открепить' : 'Закрепить', '⚲', () => togglePin(i),
      { disabled:!place, 'aria-pressed':String(!!w.pin), title:w.pin ? 'Открепить: показывать выделенное в основном окне' : 'Закрепить это место' }),
    sideBtn('wh-x', 'Закрыть окно', '✕', () => closeSide(i)));
  let body;
  if (w.kind === 'comm') body = w.mode === 'comm' ? commBody(place) : w.mode === 'sent' ? sentBody(place) : origBody(place);
  else if (chap) body = chapterSide(Object.assign({}, w, { tr:chapTr(w) }));
  else body = place ? verseList(place) : h('p', { class:'cmp-msg cmp-empty', text:'Нажмите на стих в тексте или протяните по нескольким.' });
  return h('section', { class:'win side' + (chap ? ' chap' : ''), 'aria-label':KINDS[w.kind], 'data-i':String(i), 'data-kind':w.kind, style:winStyle(i + 1, w.kind) },
    head, h('div', { class:'wb' }, body));
}
/* Ширина окон — доли SIDE.w (основное, боковые слева направо); нет — основное чуть шире */
const weights = () => SIDE.w && SIDE.w.length === SIDE.wins.length + 1 ? SIDE.w : [SIDE.wins.length > 1 ? 1.3 : 1.35].concat(SIDE.wins.map(() => 1));
const winFlex = k => SIDE.wins.length ? 'flex:' + weights()[k] + ' 1 0' : null;
const winStyle = (k, kind) => [winFlex(k), winVars(kind)].filter(Boolean).join(';');
const grip = k => h('div', { class:'grip', role:'separator', 'aria-orientation':'vertical', 'aria-label':'Ширина окон',
  title:'Потяните, чтобы изменить ширину. Двойной щелчок — поровну', onpointerdown:e => startResize(e, k),
  ondblclick:() => { SIDE.w = weights().map(() => 1); saveSides(); render(); } });
const sideWindows = () => narrow() ? [] : SIDE.wins.map((w, i) => [grip(i), sideWindow(w, i)]);

/* ----- ручка: ширина двух соседних окон ----- */
function startResize(e, k){
  if (e.button > 0) return;
  e.preventDefault();
  const wins = Array.from(document.querySelectorAll('.bw > .win')), a = wins[k], b = wins[k + 1];
  if (!a || !b) return;
  const wa = a.getBoundingClientRect().width, wb = b.getBoundingClientRect().width, x0 = e.clientX, w = weights().slice(), sum = w[k] + w[k + 1];
  const g = e.currentTarget; g.classList.add('on'); document.body.classList.add('resizing');
  const lo = k === 0 ? mainMin() : MIN_W;   // основное — не уже плашки места
  const move = ev => {
    const na = Math.max(lo, Math.min(wa + wb - MIN_W, wa + ev.clientX - x0));
    w[k] = sum * na / (wa + wb); w[k + 1] = sum - w[k];
    a.style.flex = w[k] + ' 1 0'; b.style.flex = w[k + 1] + ' 1 0';
    placePlaque();   // плашка тянется без задержки
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    g.classList.remove('on'); document.body.classList.remove('resizing');
    SIDE.w = w.map(x => Math.round(x * 1000) / 1000); saveSides(); alignSoon();
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
/* ----- шапка бокового окна: перетащить — поменять два боковых местами (основное остаётся на месте) ----- */
function startSwap(e, i){
  if (e.button > 0 || SIDE.wins.length < 2 || e.target.closest('button')) return;
  const win = e.currentTarget.closest('.win'), other = document.querySelector('.win.side[data-i="' + (1 - i) + '"]');
  if (!win || !other) return;
  const x0 = e.clientX, r = win.getBoundingClientRect(), ro = other.getBoundingClientRect();
  let moved = false, swapped = false;
  const move = ev => {
    const dx = ev.clientX - x0;
    if (!moved && Math.abs(dx) < 5) return;
    if (!moved){ moved = true; win.classList.add('lift'); document.body.classList.add('swapping'); }
    win.style.transform = 'translateX(' + dx + 'px) scale(.985)';
    const c = r.left + r.width / 2 + dx, mid = ro.left + ro.width / 2, sw = i === 0 ? c > mid : c < mid;
    if (sw !== swapped){ swapped = sw; other.style.transform = sw ? 'translateX(' + (i === 0 ? r.left - ro.left : r.right - ro.right) + 'px)' : ''; }
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    document.body.classList.remove('swapping');
    if (!moved) return;
    const done = () => {
      if (swapped){
        SIDE.wins.reverse();
        const w = weights(); SIDE.w = [w[0], w[2], w[1]];
        if (BV.pop && (BV.pop.kind === 'ctr')) BV.pop = null;
        saveSides();
      }
      render();
    };
    win.style.transform = swapped ? 'translateX(' + (i === 0 ? ro.right - r.right : ro.left - r.left) + 'px)' : '';
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) done(); else setTimeout(done, 200);
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}

/* Перерисовать только боковые окна и страницу стиха, не трогая текст и прокрутку */
function repaintSides(){
  if (AUTH.mode !== 'in' || dragging) return;
  const typing = document.activeElement && document.activeElement.matches('input, textarea') ? document.activeElement : null;
  document.querySelectorAll('.win.side').forEach(el => {
    const i = +el.dataset.i, top = el.querySelector('.wb').scrollTop;
    if (!SIDE.wins[i] || (typing && el.contains(typing))) return;   // в окне печатают (заметки, своя тема) — не трогаем
    const nu = sideWindow(SIDE.wins[i], i);
    el.replaceWith(nu);
    nu.querySelector('.wb').scrollTop = top;
  });
  const page = document.querySelector('.vpage:not(.kpage)');
  if (page){ const top = page.scrollTop, nu = versePage(); if (nu){ page.replaceWith(nu); nu.scrollTop = top; } }
  const kp = document.querySelector('.kpage');
  if (kp && !(typing && kp.contains(typing))){ const top = kp.scrollTop, nu = BV.kpage === 'chron' ? chronPage() : BV.kpage === 'syn' ? synPage() : bookPage(); if (nu){ kp.replaceWith(nu); nu.scrollTop = top; } }
  repaintTray();
  const bar = document.querySelector('.vbar'), nb = verseBar();
  if (bar){ if (nb) bar.replaceWith(nb); else bar.remove(); } else if (nb) app.append(nb);
  applyAnchor();
  align();
  alignSoon();
  if (findRedraw) findRedraw();
}

/* ----- телефон (20.7.6): выделяется один стих; под ним панель «Анализ», «Толкования», «Копировать»;
   «Анализ» — отдельный экран стиха с ‹ › по стихам ----- */
let vpagePushed = false;
function openVPage(tab){
  if (!BV.v.length) return;
  BV.v = BV.v.slice(0, 1);
  BV.vtab = tab || BV.vtab || 'orig';
  BV.sheet = null; BV.vpage = true; BV.multi = false; vpagePushed = true;
  setHash(false);
  render();
}
function closeVPage(){
  if (vpagePushed){ vpagePushed = false; history.back(); return; }
  BV.vpage = false; setHash(true); render();
}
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
const VP_TABS = [['orig', 'Язык оригинала'], ['sent', 'Предложение'], ['tr', 'Переводы'], ['comm', 'Толкования']];
/* Панель выбранного стиха внизу экрана (телефон, не перекрывает текст) */
function verseBar(){
  if (!narrow() || BV.vpage || BV.kpage || !BV.v.length || !BV.chap) return null;
  const big = (cls, icon, text, onclick, off) => h('button', { type:'button', class:'vb-b ' + cls, disabled:!!off, onclick },
    h('span', { class:'vb-i', 'aria-hidden':'true' }, icon), text);
  return h('div', { class:'vbar', role:'toolbar', 'aria-label':placeRef(BV.t, BV.b, BV.c, BV.v) },
    h('div', { class:'vb-ref', text:placeRef(BV.t, BV.b, BV.c, BV.v) }),
    h('div', { class:'vb-row' },
      big('vb-an', 'αβ', 'Анализ', () => openVPage('orig')),
      big('vb-comm', '¶', 'Толкования', () => openVPage('comm')),
      big('vb-copy', h('span', { html:ICON.copy }), 'Копировать', () => copySel())));
}
function versePage(){
  if (!BV.vpage || !narrow()) return null;
  const place = mainPlace(), map = new Map(BV.chap || []), tab = VP_TABS.some(t => t[0] === BV.vtab) ? BV.vtab : 'orig';
  return h('div', { class:'vpage', role:'dialog', 'aria-label':'Стих' },
    h('div', { class:'vp-top' },
      h('div', { class:'vp-bar' },
        h('button', { type:'button', class:'nav-btn vp-back', 'aria-label':'Назад к тексту', onclick:closeVPage }, '‹'),
        h('span', { class:'vp-ref', text:place ? placeRef(BV.t, BV.b, BV.c, BV.v) : '' }),
        h('div', { class:'sp' }),
        h('button', { type:'button', class:'nav-btn', 'aria-label':'Предыдущий стих', onclick:() => stepVerse(-1) }, '‹'),
        h('button', { type:'button', class:'nav-btn', 'aria-label':'Следующий стих', onclick:() => stepVerse(1) }, '›')),
      h('div', { class:'seg vp-tabs', role:'group', 'aria-label':'Что показать' }, VP_TABS.map(([m, name]) =>
        h('button', { type:'button', class:'seg-b' + (tab === m ? ' on' : ''), 'aria-pressed':String(tab === m), onclick:() => { BV.vtab = m; repaintSides(); } }, name))),
      h('div', { class:'vp-verse' },
        h('p', { class:'vp-text', lang:TR.byId[BV.t].books, text:place && BV.chap ? BV.v.map(n => map.get(n) || '—').join(' ') : 'Загружаю…' }),
        h('div', { class:'vp-name', text:trLabel(BV.t) }))),
    place ? h('div', { class:'vp-body' }, tab === 'orig' ? origBody(place) : tab === 'sent' ? sentBody(place) : tab === 'comm' ? commBody(place) : verseList(place)) : null);
}
window.matchMedia('(max-width:760px)').addEventListener('change', () => {
  if (AUTH.mode !== 'in') return;
  if (!narrow() && BV.vpage){ BV.vpage = false; vpagePushed = false; setHash(true); }
  if (!narrow() && BV.kpage){ closeKPage(true); setHash(true); }
  render();
});
