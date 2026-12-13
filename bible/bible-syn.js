'use strict';

/* ========= Библия: «Синопсис» (этап 20.7.10) =========
   Пятый вид бокового окна (KINDS.syn) и страница на телефоне (BV.kpage = 'syn', адрес …&k=3, кнопка «Синопсис» у полосы книги в Евангелиях).
   Режимы: «Оглавление» — периоды служения → события (или темы: чудеса, притчи, учение, споры, встречи, «у всех четырёх», «только у…»);
   «Чтение» — события подряд, тексты Мф, Мк, Лк, Ин колонками (порядок колонок всегда тот же; у кого события нет — узкая пустая колонка),
   строки выровнены по смыслу (data/syn — tools/syn_data.py), «≠ Различия» — слова, которых нет у других в той же строке.
   Сверху — полоса служения: периоды и события; жёлтым — что читаете, бледно-жёлтым — «вы здесь» (место основного окна).
   Прокрутка листает события подряд, у конца периода подгружается следующий (SY.p0…SY.p1). Окно следует за основным:
   сменилось место — показывает его событие, если оно не на экране. Текст — в переводе основного окна (места пересчитывает mapVerses).
   Устройство — docs/arch/bible.md, раздел «Синопсис» */
const SYN_MODES = [['toc', 'Оглавление'], ['read', 'Чтение']];
const SY_G = [40, 41, 42, 43], SY_AB = ['Мф', 'Мк', 'Лк', 'Ин'], SY_GEN = ['Матфея', 'Марка', 'Луки', 'Иоанна'];
const SY = { cache:{}, tm:{}, toc:'order', theme:'m', p0:-1, p1:-1, cur:-1, hereKey:'', go:null, tocGo:false, mode:'read', diff:false };

/* ----- данные ----- */
function synData(){
  const d = ready(SY.cache, 'syn', () => fetch(BV_DATA + 'syn/syn.json?v=' + BV_BUILD).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
  if (FAILED.syn) return null;
  if (!d) return undefined;
  if (!d.at){   // стих (гл·1000 + ст) → событие; период → события
    d.at = SY_G.map(() => new Map());
    d.byP = d.periods.map(() => []);
    d.events.forEach((e, i) => {
      e.gs = [0, 1, 2, 3].filter(g => e.r[g].length);
      e.rows.forEach(row => row.forEach((cell, g) => cell.forEach(code => d.at[g].set(code, i))));
      d.byP[e.p].push(i);
    });
  }
  return d;
}
/* Перевод текста: основной, если в нём есть Евангелия, иначе Синодальный */
function synTr(){
  const ix = idxNow(BV.t);
  return ix && ix.books && !ix.books[40] && TR.byId[SYN] ? SYN : BV.t;
}
/* Стих Синодального (гл·1000 + ст) в переводе t: строка; null — в переводе нет; undefined — грузится */
function synText(t, g, code){
  const b = SY_G[g], c = Math.floor(code / 1000), v = code % 1000, key = t + '/' + b;
  let m = SY.tm[key];
  if (!m){
    const book = bookNow(t, b);
    if (!book) return FAILED[key] ? null : undefined;
    m = SY.tm[key] = { ch:{}, map:new Map() };
    Object.keys(book).forEach(k => { if (/^\d+$/.test(k)) m.ch[k] = new Map(book[k]); });
  }
  if (t === SYN || !TR.byId[SYN]){ const x = m.ch[c] && m.ch[c].get(v); return x == null ? null : x; }
  if (m.map.has(code)) return m.map.get(code);
  const iS = idxNow(SYN), iT = idxNow(t);
  if (!iS || !iT) return FAILED[SYN] || FAILED[t] ? null : undefined;
  const refs = mapVerses(iS, iT, b, c, [v]).refs;
  const parts = refs.map(([rc, rv]) => m.ch[rc] && m.ch[rc].get(rv)).filter(x => x != null);
  const out = parts.length ? parts.join(' ') : null;
  m.map.set(code, out);
  return out;
}
/* Загружены ли тексты всех четырёх Евангелий: true / undefined (грузится) / null (ошибка) */
function synTextsReady(t){
  let state = true;
  for (let g = 0; g < 4; g++){
    const x = synText(t, g, 1001);
    if (x === undefined) state = undefined;
    else if (x === null && FAILED[t + '/' + SY_G[g]]) return null;
  }
  return state;
}
const synMsg = d => d === null
  ? h('p', { class:'cmp-msg' }, 'Не удалось загрузить. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить'))
  : h('p', { class:'cmp-msg', text:'Загружаю…' });

/* Места колонки: «Мф 10:1, 5–42; 11:1» */
function colRefs(g, ranges){
  let prev = 0;
  return SY_AB[g] + ' ' + ranges.map(([c1, v1, c2, v2]) => {
    const a = (c1 === prev ? ', ' : (prev ? '; ' : '') + c1 + ':') + v1;
    prev = c2;
    return a + (c2 !== c1 ? '–' + c2 + ':' + v2 : v2 !== v1 ? '–' + v2 : '');
  }).join('');
}
const evRefs = e => e.gs.map(g => colRefs(g, e.r[g])).join(' · ');
const evCodes = (e, g) => e.rows.reduce((a, row) => a.concat(row[g]), []);

/* «Вы здесь»: события, где выделенное в основном окне (без выделения — глава); { list, codes, g, key } */
function synHere(D){
  const g = SY_G.indexOf(BV.b);
  if (g < 0 || !BV.idx || !BV.chap) return { list:[], codes:new Set(), g, key:'' };
  const sel = BV.v.length > 0, v = sel ? BV.v.slice() : BV.chap.map(x => x[0]);
  const so = synOf({ t:BV.t, b:BV.b, c:BV.c, v });
  if (so.state !== 'ok') return { list:[], codes:new Set(), g, key:'' };
  const list = [], codes = new Set();
  so.syn.forEach(s => {
    const [c, x] = s.split(':').map(Number), code = c * 1000 + x, e = D.at[g].get(code);
    if (sel) codes.add(code);
    if (e != null && !list.includes(e)) list.push(e);
  });
  list.sort((a, b) => a - b);
  return { list, codes, g, key:BV.b + ':' + BV.c + ':' + BV.v.join(',') };
}
/* Сменилось место основного окна — показать его событие (если оно не на экране) */
function synFollow(D, here){
  if (here.key === SY.hereKey) return;
  SY.hereKey = here.key;
  if (!here.list.length) return;
  synRange(D, here.list[0]);
  SY.go = { i:here.list[0], soft:true };
  SY.tocGo = true;
}
/* Чтобы событие было в загруженных периодах */
function synRange(D, i){
  const p = D.events[i].p;
  if (SY.p0 < 0 || p < SY.p0 || p > SY.p1){ SY.p0 = SY.p1 = p; return true; }
  return false;
}

/* ----- полоса служения: периоды и события ----- */
function synStrip(D, here){
  const n = D.events.length, cur = SY.cur >= 0 ? SY.cur : 0, hs = new Set(here.list);
  const curP = D.events[cur].p;
  return h('div', { class:'sy-strip' },
    h('div', { class:'sy-track', role:'navigation', 'aria-label':'События по порядку', onwheel:synWheel },
      D.periods.map((name, k) => h('div', { class:'sy-per' + (k === curP ? ' on' : ''), style:'flex-grow:' + D.byP[k].length },
        D.byP[k].map(i => h('button', { type:'button', class:'sy-tk' + (i === cur ? ' cur' : '') + (hs.has(i) ? ' here' : ''), 'data-e':String(i),
          title:name + ': ' + D.events[i].n, 'aria-label':D.events[i].n, onclick:() => synJump(i) }))))),
    h('div', { class:'sy-sl' },
      h('button', { type:'button', class:'sy-step', 'aria-label':'Предыдущее событие', disabled:cur <= 0, onclick:() => synJump(Math.max(0, SY.cur - 1)) }, '‹'),
      h('span', { class:'sy-sp', text:D.periods[curP] }),
      h('span', { class:'sy-sn', text:(cur + 1) + ' из ' + n }),
      h('button', { type:'button', class:'sy-step', 'aria-label':'Следующее событие', disabled:cur >= n - 1, onclick:() => synJump(Math.min(n - 1, SY.cur + 1)) }, '›')));
}
/* Отметить на полосе, что читается сейчас (без перерисовки) */
function synMark(sc, D){
  if (!D || SY.cur < 0) return;
  const root = sc.closest('.kpage') || sc;
  root.querySelectorAll('.sy-tk.cur').forEach(x => x.classList.remove('cur'));
  const tk = root.querySelector('.sy-tk[data-e="' + SY.cur + '"]');
  if (tk) tk.classList.add('cur');
  const p = D.events[SY.cur].p;
  root.querySelectorAll('.sy-per').forEach((x, k) => x.classList.toggle('on', k === p));
  const sp = root.querySelector('.sy-sp'), sn = root.querySelector('.sy-sn');
  if (sp) sp.textContent = D.periods[p];
  if (sn) sn.textContent = (SY.cur + 1) + ' из ' + D.events.length;
  const steps = root.querySelectorAll('.sy-step');
  if (steps.length === 2){ steps[0].disabled = SY.cur <= 0; steps[1].disabled = SY.cur >= D.events.length - 1; }
}
function synWheel(e){
  const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  if (!d) return;
  e.preventDefault();
  const now = Date.now();
  if (now - (synWheel.t || 0) < 140) return;   // один щелчок колеса — одно событие
  synWheel.t = now;
  const D = synData();
  if (D) synJump(Math.max(0, Math.min(D.events.length - 1, (SY.cur < 0 ? 0 : SY.cur) + Math.sign(d))));
}

/* ----- переходы ----- */
const synScroller = () => document.querySelector('.win.side[data-kind="syn"] .wb') || document.querySelector('.kpage.spage');
const synTop = sc => { const s = sc.classList.contains('kpage') ? sc.querySelector('.vp-top') : sc.querySelector('.sy-strip'); return s ? s.offsetHeight : 0; };
/* Открыть событие в «Чтении» */
function synJump(i){
  const D = synData();
  if (!D) return;
  synRange(D, i);
  SY.go = { i };
  SY.cur = i;
  const wi = SIDE.wins.findIndex(w => w.kind === 'syn');
  if (BV.kpage === 'syn' && narrow()){
    if (SY.mode !== 'read'){ SY.mode = 'read'; render(); } else synRepaint();
  } else if (wi >= 0 && SIDE.wins[wi].mode !== 'read') setMode(wi, 'read');
  else synRepaint();
  requestAnimationFrame(synGoNow);
}
function synGoNow(){
  if (!SY.go) return;
  const sc = synScroller();
  const el = sc && sc.querySelector('.sy-ev[data-e="' + SY.go.i + '"]');
  if (!el) return;
  const g = SY.go;
  SY.go = null;
  const off = el.getBoundingClientRect().top - sc.getBoundingClientRect().top, top = synTop(sc);
  if (g.soft && off >= top - 30 && off < sc.clientHeight - 80) return;   // и так на экране
  sc.scrollTop += off - top - 2;
  SY.cur = g.i;
  synMark(sc, synData());
}
/* Стих в колонке → основное окно переходит туда */
function synGo(g, code){
  const c = Math.floor(code / 1000), v = code % 1000;
  if (BV.kpage) closeKPage(true);
  goPlace({ t:TR.byId[SYN] ? SYN : BV.t, b:SY_G[g], c, v:[v] }, true);
}
/* Прокрутка: что читается сейчас; у края — следующий или предыдущий период */
let syTick = 0;
function synScrolled(e){
  const sc = e.currentTarget;
  if (syTick) return;
  syTick = requestAnimationFrame(() => { syTick = 0; synTrack(sc); });
}
function synTrack(sc){
  const D = synData();
  if (!D || !sc.isConnected) return;
  const top = sc.getBoundingClientRect().top + synTop(sc) + 8;
  let cur = -1;
  for (const a of sc.querySelectorAll('.sy-ev')){ if (a.getBoundingClientRect().bottom > top){ cur = +a.dataset.e; break; } }
  if (cur >= 0 && cur !== SY.cur){ SY.cur = cur; synMark(sc, D); }
  if (SY.p1 >= 0 && SY.p1 < D.periods.length - 1 && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 600) synExtend(sc, 1);
  else if (SY.p0 > 0 && sc.scrollTop < 140) synExtend(sc, -1);
}
function synExtend(sc, dir){
  const first = Array.from(sc.querySelectorAll('.sy-ev')).find(a => a.getBoundingClientRect().bottom > sc.getBoundingClientRect().top + synTop(sc));
  const anchor = first ? { e:+first.dataset.e, off:first.getBoundingClientRect().top - sc.getBoundingClientRect().top } : null;
  if (dir > 0) SY.p1++; else SY.p0--;
  synRepaint(anchor);
}
/* Перерисовать только «Синопсис» (окно и страницу телефона); anchor — событие остаётся на той же высоте */
function synRepaint(anchor){
  if (AUTH.mode !== 'in') return;
  const fix = (sc, top) => {
    sc.scrollTop = top;
    if (!anchor) return;
    const el = sc.querySelector('.sy-ev[data-e="' + anchor.e + '"]');
    if (el) sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top - anchor.off;
  };
  const el = document.querySelector('.win.side[data-kind="syn"]');
  if (el){
    const i = +el.dataset.i, top = el.querySelector('.wb').scrollTop;
    if (SIDE.wins[i]){ const nu = sideWindow(SIDE.wins[i], i); el.replaceWith(nu); fix(nu.querySelector('.wb'), top); }
  }
  const kp = document.querySelector('.kpage.spage');
  if (kp){ const top = kp.scrollTop, nu = synPage(); if (nu){ kp.replaceWith(nu); fix(nu, top); } }
}

/* ----- «≠ Различия»: слова, которых нет у других евангелистов в той же строке ----- */
const SY_WORD = /[\p{L}\p{M}]+/gu;
const synStem = w => w.toLowerCase().replace(/ё/g, 'е').slice(0, 5);
const synStems = text => new Set((text.match(SY_WORD) || []).filter(w => w.length >= 4).map(synStem));
function diffNodes(text, others){
  const out = [];
  let last = 0;
  text.replace(SY_WORD, (m, off) => {
    if (m.length >= 4 && !others.has(synStem(m))){ out.push(text.slice(last, off), h('mark', { class:'df', text:m })); last = off + m.length; }
    return m;
  });
  out.push(text.slice(last));
  return out;
}

/* ----- «Чтение»: события подряд ----- */
function synEvent(D, i, ctx){
  const e = D.events[i], cols = '--cols:' + SY_G.map((b, g) => e.r[g].length ? 'minmax(0,1fr)' : 'var(--sy-gap)').join(' ');
  const lastC = [0, 0, 0, 0];
  const rows = e.rows.map(row => {
    const texts = row.map((cell, g) => cell.map(code => synText(ctx.t, g, code)));
    let stems = null;
    if (ctx.diff && row.filter(c => c.length).length > 1) stems = texts.map(list => synStems(list.filter(Boolean).join(' ')));
    return h('div', { class:'sy-row r', style:cols }, row.map((cell, g) => {
      if (!e.r[g].length) return h('span', { class:'sy-no', 'aria-hidden':'true' });
      if (!cell.length) return h('div', { class:'sy-c' });
      let others = null;
      if (stems){ others = new Set(); stems.forEach((s, k) => { if (k !== g) s.forEach(x => others.add(x)); }); }
      return h('div', { class:'sy-c', 'data-g':String(g), 'data-l':SY_AB[g] }, cell.map((code, k) => {
        const c = Math.floor(code / 1000), v = code % 1000, text = texts[g][k];
        const num = c !== lastC[g] ? c + ':' + v : String(v);
        lastC[g] = c;
        const on = ctx.here.g === g && ctx.here.codes.has(code);
        return h('span', { class:'sy-v' + (on ? ' on' : ''), onclick:() => synGo(g, code), title:SY_AB[g] + ' ' + c + ':' + v + ' — открыть в тексте' },
          h('sup', { class:'vn', text:num }),
          text == null ? h('span', { class:'sy-miss', text:'в этом переводе стиха нет' }) : others ? diffNodes(text, others) : text, ' ');
      }));
    }));
  });
  return h('article', { class:'sy-ev' + (ctx.hs.has(i) ? ' here' : ''), 'data-e':String(i) },
    h('header', { class:'sy-eh' }, h('h3', { class:'sy-t', text:e.n }),
      e.gs.length === 1 ? h('span', { class:'sy-only', text:'только у ' + SY_GEN[e.gs[0]] }) : e.gs.length === 4 ? h('span', { class:'sy-only all', text:'у всех четырёх' }) : null),
    h('div', { class:'sy-row sy-ch', style:cols }, SY_G.map((b, g) => e.r[g].length
      ? h('button', { type:'button', class:'sy-cr', title:'Открыть в тексте', onclick:() => synGo(g, e.rows.find(r => r[g].length)[g][0]) }, colRefs(g, e.r[g]))
      : h('span', { class:'sy-no', title:'У ' + SY_GEN[g] + ' этого нет' }))),
    rows);
}
function synRead(D, here, w){
  const t = synTr(), st = synTextsReady(t);
  if (st !== true) return synMsg(st);
  if (SY.p0 < 0){ const i = here.list.length ? here.list[0] : 0; synRange(D, i); SY.cur = i; SY.go = { i }; }
  if (SY.cur < 0) SY.cur = D.byP[SY.p0][0];
  if (SY.go) requestAnimationFrame(synGoNow);
  const ctx = { t, here, hs:new Set(here.list), diff:!!(w ? w.diff : SY.diff) };
  const out = [];
  if (SY.p0 > 0) out.push(h('button', { type:'button', class:'sy-more', onclick:() => { const sc = synScroller(); if (sc) synExtend(sc, -1); } }, '↑ ' + D.periods[SY.p0 - 1]));
  for (let p = SY.p0; p <= SY.p1; p++){
    out.push(h('h2', { class:'sy-ph', text:D.periods[p] }));
    D.byP[p].forEach(i => out.push(synEvent(D, i, ctx)));
  }
  if (SY.p1 < D.periods.length - 1) out.push(h('button', { type:'button', class:'sy-more', onclick:() => { const sc = synScroller(); if (sc) synExtend(sc, 1); } }, '↓ ' + D.periods[SY.p1 + 1]));
  else out.push(h('p', { class:'sy-note', text:'Порядок событий — по гармонии Евангелий А. Т. Робертсона (1922). Строки внутри события подобраны по общим словам греческого текста, поэтому возможны неточности.' }));
  return h('div', { class:'sy-read' }, out);
}

/* ----- «Оглавление»: по порядку или по темам ----- */
const SY_AUTO = [['all', 'У всех четырёх'], ['o0', 'Только у Матфея'], ['o1', 'Только у Марка'], ['o2', 'Только у Луки'], ['o3', 'Только у Иоанна']];
function synMatch(e, key){
  if (key === 'all') return e.gs.length === 4;
  if (key[0] === 'o') return e.gs.length === 1 && e.gs[0] === +key[1];
  return e.g.includes(key);
}
function synTocRow(D, i, hs, period){
  const e = D.events[i];
  return h('button', { type:'button', class:'sy-tr' + (hs.has(i) ? ' here' : ''), 'data-e':String(i), onclick:() => synJump(i) },
    h('span', { class:'sy-tn' }, e.n, period ? h('small', { class:'sy-tp', text:D.periods[e.p] }) : null),
    h('span', { class:'sy-tg', 'aria-label':e.gs.map(g => SY_AB[g]).join(', ') }, SY_AB.map((a, g) => h('i', { class:e.r[g].length ? 'on' : '', text:a }))));
}
function synToc(D, here){
  const hs = new Set(here.list);
  if (SY.tocGo){
    SY.tocGo = false;
    requestAnimationFrame(() => {
      const sc = synScroller(), el = sc && sc.querySelector('.sy-tr.here');
      if (!el) return;
      const off = el.getBoundingClientRect().top - sc.getBoundingClientRect().top;
      if (off < 40 || off > sc.clientHeight - 60) sc.scrollTop += off - sc.clientHeight / 3;
    });
  }
  const seg = h('div', { class:'seg sy-how', role:'group', 'aria-label':'Как показать' }, [['order', 'По порядку'], ['theme', 'По темам']].map(([k, name]) =>
    h('button', { type:'button', class:'seg-b' + (SY.toc === k ? ' on' : ''), 'aria-pressed':String(SY.toc === k), onclick:() => { SY.toc = k; synRepaint(); } }, name)));
  if (SY.toc === 'theme'){
    const all = D.themes.concat(SY_AUTO);
    if (!all.some(x => x[0] === SY.theme)) SY.theme = all[0][0];
    const list = D.events.map((e, i) => i).filter(i => synMatch(D.events[i], SY.theme));
    return h('div', { class:'sy-toc' }, seg,
      h('div', { class:'sy-chips' }, all.map(([k, name]) => h('button', { type:'button', class:'sy-chip' + (SY.theme === k ? ' on' : ''), 'aria-pressed':String(SY.theme === k),
        onclick:() => { SY.theme = k; synRepaint(); } }, name, h('b', { text:String(D.events.filter(e => synMatch(e, k)).length) })))),
      list.map(i => synTocRow(D, i, hs, true)));
  }
  return h('div', { class:'sy-toc' }, seg, D.periods.map((name, k) => h('section', null,
    h('h3', { class:'sy-pt' }, name, h('small', { text:String(D.byP[k].length) })),
    D.byP[k].map(i => synTocRow(D, i, hs, false)))));
}

function synBody(mode, w){
  const D = synData();
  if (!D) return synMsg(D);
  const here = synHere(D);
  synFollow(D, here);
  return mode === 'toc' ? synToc(D, here) : synRead(D, here, w);
}

/* ----- копирование: событие (все колонки) или оглавление ----- */
function copySyn(mode){
  const D = synData();
  if (!D){ toast('Копировать нечего'); return; }
  if (mode === 'toc'){
    copyText(D.periods.map((p, k) => p + '\n' + D.byP[k].map(i => '— ' + D.events[i].n + ' (' + evRefs(D.events[i]) + ')').join('\n')).join('\n\n'), 'оглавление синопсиса');
    return;
  }
  const t = synTr(), e = D.events[SY.cur >= 0 ? SY.cur : 0];
  if (synTextsReady(t) !== true){ toast('Текст ещё загружается'); return; }
  const text = e.n + '\n\n' + e.gs.map(g => colRefs(g, e.r[g]) + ' (' + trAbbr(t) + ')\n' + evCodes(e, g).map(code => {
    const x = synText(t, g, code);
    return code % 1000 + ' ' + (x == null ? '—' : x);
  }).join('\n')).join('\n\n');
  copyText(text, e.n);
}

/* ----- боковое окно ----- */
function synWindow(w, i){
  const mode = SYN_MODES.some(m => m[0] === w.mode) ? w.mode : 'read';
  const head = h('div', { class:'wh', title:SIDE.wins.length > 1 ? 'Перетащите за шапку, чтобы поменять окна местами' : null, onpointerdown:e => startSwap(e, i) },
    h('span', { class:'wh-kind', text:KINDS.syn }),
    h('div', { class:'seg wh-modes', role:'group', 'aria-label':'Режим' }, SYN_MODES.map(([m, name]) =>
      h('button', { type:'button', class:'seg-b' + (mode === m ? ' on' : ''), 'aria-pressed':String(mode === m), onclick:() => { if (m === 'read' && SY.cur >= 0) SY.go = { i:SY.cur }; setMode(i, m); } }, name))),
    mode === 'read' ? h('button', { type:'button', class:'cmp-diff' + (w.diff ? ' on' : ''), 'aria-pressed':String(!!w.diff),
      title:'Подсветить слова, которых нет у других евангелистов в той же строке', onclick:() => { w.diff = !w.diff; saveSides(); synRepaint(); } }, '≠ Различия') : null,
    h('div', { class:'sp' }), winActs('syn', {}, () => copySyn(mode)),
    sideBtn('wh-x', 'Закрыть окно', '✕', () => closeSide(i)));
  return h('section', { class:'win side syw', 'aria-label':KINDS.syn, 'data-i':String(i), 'data-kind':'syn', style:winStyle(i + 1, 'syn') },
    head, h('div', { class:'wb', onscroll:mode === 'read' ? synScrolled : null }, ...synParts(mode, w)));
}
/* Сначала тело (оно ставит SY.cur), потом полоса над ним */
function synParts(mode, w){ const body = synBody(mode, w); return [synStripIf(mode), body]; }
/* Полоса служения — над «Чтением» (в окне — прилипает к верху) */
function synStripIf(mode){
  if (mode !== 'read') return null;
  const D = synData();
  if (!D || synTextsReady(synTr()) !== true) return null;
  return synStrip(D, synHere(D));
}

/* ----- телефон: страница «Синопсис» (кнопка у полосы книги в Евангелиях) ----- */
function synPage(){
  if (BV.kpage !== 'syn' || !narrow()) return null;
  const mode = SY.mode;
  const body = synBody(mode, null);   // сначала тело: оно ставит SY.cur, по нему рисуется полоса
  return h('div', { class:'vpage kpage spage', role:'dialog', 'aria-label':'Синопсис', style:winVars('syn'), onscroll:mode === 'read' ? synScrolled : null },
    h('div', { class:'vp-top' },
      h('div', { class:'vp-bar' },
        h('button', { type:'button', class:'nav-btn vp-back', 'aria-label':'Назад к тексту', onclick:() => closeKPage() }, '‹'),
        h('span', { class:'kp-name', text:'Синопсис Евангелий' }), h('div', { class:'sp' }),
        mode === 'read' ? h('button', { type:'button', class:'cmp-diff' + (SY.diff ? ' on' : ''), 'aria-pressed':String(SY.diff),
          onclick:() => { SY.diff = !SY.diff; synRepaint(); } }, '≠') : null),
      h('div', { class:'seg vp-tabs', role:'group', 'aria-label':'Что показать' }, SYN_MODES.map(([m, name]) =>
        h('button', { type:'button', class:'seg-b' + (mode === m ? ' on' : ''), 'aria-pressed':String(mode === m),
          onclick:() => { if (m === 'read' && SY.cur >= 0) SY.go = { i:SY.cur }; SY.mode = m; render(); } }, name))),
      synStripIf(mode)),
    h('div', { class:'vp-body' }, body));
}
