'use strict';

/* ========= Библия: «О книге» (этап 20.7.8) =========
   Третий вид бокового окна (KINDS.book) и страница «О книге» на телефоне (BV.kpage, адрес …&k=1).
   Режимы: «Структура» — таймлайн книги: дорожки (главы, части, разделы, истории, знамения, «Я есмь», праздники, места, герои,
   ключевое слово, свои темы), масштаб (−/+, Ctrl+колесо, «Книга / Часть / Раздел / История / Глава»), «вы здесь» и список
   того, что в этом месте; на телефоне — столбец историй, высота строки — объём. «Введение» — факты и введения к книге
   из толкований (bible-comm.js, глава 0). «Заметки» — свои заметки к книге.
   Данные — data/book/b<книга>.json (tools/book_data.py), нумерация Синодальная: место основного окна пересчитывается synOf.
   Заметки и свои темы — в аккаунте, people/{почта}/books/{книга} (getBookNote / setBookNote), копия в браузере —
   swp-bible-note-<книга>. Устройство — docs/arch/bible.md, раздел «О книге» */
const BOOK_MODES = [['struct', 'Структура'], ['intro', 'Введение'], ['notes', 'Заметки']];
const TL_ROW = 24, TL_FLAG = 18;
const NOTE_MAX = 20000, THEMES_MAX = 20, THEME_NAME = 60, THEME_PLACES = 500;
const BK = { cache:{}, zoom:{}, left:{}, here:{}, word:{}, src:{}, notes:{}, unsent:{}, loaded:{}, timer:{}, status:{}, form:null, mode:'struct', moved:false, kscroll:false };

/* ----- данные ----- */
const bookFile = p => fetch(BV_DATA + 'book/' + p + '?v=' + BV_BUILD).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
/* Сведения о книге: объект; {} — для книги сведений нет; undefined — грузятся; null — не загрузились */
function bookInfoNow(b){
  const idx = ready(BK.cache, 'book-index', () => bookFile('index.json'));
  if (FAILED['book-index']) return null;
  if (!idx) return undefined;
  if (!(idx.books || []).includes(b)) return {};
  const d = ready(BK.cache, 'book-' + b, () => bookFile('b' + b + '.json'));
  return FAILED['book-' + b] ? null : d || undefined;
}
/* Ось книги — стихи подряд (Синодальный, пока он грузится — основной перевод) */
function bookAxis(b){
  const idx = (TR.byId[SYN] && idxNow(SYN)) || BV.idx, chs = idx && idx[b];
  if (!chs || !chs.length) return null;
  const start = {}, cnt = {};
  let n = 0;
  chs.forEach(([c, k]) => { start[c] = n; cnt[c] = k; n += k; });
  return { chs, start, cnt, total:n };
}
const ax = (A, c, v) => A.start[c] == null ? (c < A.chs[0][0] ? 0 : A.total - 1) : A.start[c] + Math.max(1, Math.min(v, A.cnt[c])) - 1;
const spanRef = (A, c1, v1, c2, v2) => {
  v2 = Math.min(v2, A.cnt[c2] || v2);
  if (c1 !== c2) return c1 + ':' + v1 + '–' + c2 + ':' + v2;
  if (v1 === 1 && v2 === A.cnt[c1]) return 'гл. ' + c1;
  return c1 + ':' + (v1 === v2 ? v1 : v1 + '–' + v2);
};
const bookOf = w => w && w.pin ? w.pin.b : BV.b;
/* Типографика длинных текстов: неразрывный пробел после коротких слов и перед тире, диапазон «13–17» не рвётся */
function typo(s){
  const short = /(^|[\s(«\u00a0])([А-Яа-яЁёA-Za-z]{1,2}|гл\.|ст\.|[А-ЯЁ]\.|[IVX]{1,4})\s/g;
  return s.replace(short, '$1$2\u00a0').replace(short, '$1$2\u00a0').replace(/\s—/g, '\u00a0—').replace(/(\d)–(\d)/g, '$1\u2060–\u2060$2');
}

/* «Вы здесь»: выделенное в основном окне (в нумерации Синодального) или вся текущая глава */
function bookHere(b){
  if (b !== BV.b || !BV.idx) return null;
  const p = mainPlace();
  if (p){
    const so = synOf(p);
    if (so.state === 'ok' && so.syn.length){
      const r = so.syn.map(x => x.split(':').map(Number)), z = r[r.length - 1];
      return { c1:r[0][0], v1:r[0][1], c2:z[0], v2:z[1], sel:true };
    }
  }
  return { c1:BV.c, v1:1, c2:BV.c, v2:999, sel:false };
}
const hereSpan = (A, here) => here ? [ax(A, here.c1, here.v1), ax(A, here.c2, here.v2) + 1] : [-1, -1];

/* ----- свои темы: «3:16; 5:24–29, 31; 6» → места ----- */
function parseThemePlaces(s, A){
  const items = [], bad = [];
  String(s || '').split(';').forEach(part => {
    let c = 0;
    part.split(',').forEach(tok => {
      const t = tok.trim().replace(/[–—]/g, '-').replace(/\s+/g, '');
      if (!t) return;
      let m, it = null;
      if ((m = /^(\d+):(\d+)(?:-(?:(\d+):)?(\d+))?$/.exec(t))){
        c = +m[1];
        it = [c, +m[2], m[3] ? +m[3] : c, m[4] ? +m[4] : +m[2]];
        if (m[3]) c = +m[3];
      } else if ((m = /^(\d+)(?:-(\d+))?$/.exec(t))) it = c ? [c, +m[1], c, m[2] ? +m[2] : +m[1]] : [+m[1], 1, m[2] ? +m[2] : +m[1], 999];
      const ok = it && A.cnt[it[0]] && A.cnt[it[2]] && it[1] <= A.cnt[it[0]] && (it[3] === 999 || it[3] <= A.cnt[it[2]]) && ax(A, it[0], it[1]) <= ax(A, it[2], it[3]);
      if (ok) items.push(it); else bad.push(tok.trim());
    });
  });
  return { items, bad };
}
function ownLanes(b, A){
  const d = noteNow(b);
  return d ? d.themes.map((t, i) => ({ id:'own', name:t.n, own:true, i,
    items:parseThemePlaces(t.p, A).items.map(it => [it[0], it[1], it[2], it[3], t.n]) })) : [];
}

/* ----- дорожки ----- */
function bookLanes(b, info, A){
  const lanes = [{ id:'ch', name:'Главы', cover:1, items:A.chs.map(([c, n]) => [c, 1, c, n, String(c)]) }].concat(info.lanes || []);
  const words = info.words || [];
  if (words.length){ const wd = words[Math.min(BK.word[b] || 0, words.length - 1)]; lanes.push({ id:'word', name:wd.w, word:wd, items:[] }); }
  return lanes.concat(ownLanes(b, A));
}
/* Наложения в дорожке — в несколько рядов */
function packRows(items, A){
  const ends = [];
  const placed = items.map(it => ({ it, s:ax(A, it[0], it[1]), e:ax(A, it[2], it[3]) + 1 })).sort((x, y) => x.s - y.s || y.e - x.e);
  placed.forEach(p => {
    let r = ends.findIndex(end => end <= p.s);
    if (r < 0){ r = ends.length; ends.push(0); }
    ends[r] = p.e; p.r = r;
  });
  return { placed, n:Math.max(1, ends.length) };
}
const tlMaxZ = A => Math.max(1, A.total / 20);

/* ----- таймлайн (компьютер) ----- */
function timeline(b, lanes, A, here){
  const total = A.total, z = Math.min(tlMaxZ(A), BK.zoom[b] || 1);
  const pct = x => (x / total * 100).toFixed(4) + '%';
  const [hs, he] = hereSpan(A, here);
  const names = [h('div', { class:'tl-n tl-top', style:'height:' + TL_FLAG + 'px' })], tracks = [h('div', { class:'tl-top', style:'height:' + TL_FLAG + 'px' })];
  lanes.forEach(l => {
    if (l.word){
      const max = Math.max.apply(null, l.word.at.map(a => a[2]));
      names.push(h('div', { class:'tl-n word', style:'height:' + TL_ROW + 'px', title:'Ключевое слово: где оно стоит в оригинале' }, l.name, h('small', { text:' ' + l.word.n })));
      tracks.push(h('div', { class:'tl-lane word', style:'height:' + TL_ROW + 'px' }, l.word.at.map(([c, v, n]) => {
        const x = ax(A, c, v);
        return h('i', { class:'tl-tick' + (x >= hs && x < he ? ' here' : ''), style:'left:' + pct(x) + ';height:' + (7 + Math.round(11 * n / max)) + 'px',
          title:l.name + ' · ' + c + ':' + v + (n > 1 ? ' · ' + n + ' ' + plural(n, 'раз', 'раза', 'раз') : '') });
      })));
      return;
    }
    const pk = packRows(l.items, A), hgt = pk.n * TL_ROW;
    names.push(h('div', { class:'tl-n' + (l.own ? ' own' : ''), style:'height:' + hgt + 'px', title:l.own ? 'Своя тема — видна только вам' : null }, l.name));
    tracks.push(h('div', { class:'tl-lane ' + l.id, style:'height:' + hgt + 'px' }, pk.placed.map(p => {
      const [c1, v1, c2, v2, label, note, dim] = p.it, on = here && p.s < he && p.e > hs;
      return h('button', { type:'button', class:'tl-it' + (dim ? ' dim' : '') + (on ? ' here' : '') + (p.e - p.s === 1 ? ' pt' : ''),
        style:'left:' + pct(p.s) + ';width:' + pct(p.e - p.s) + ';top:' + (p.r * TL_ROW + 3) + 'px',
        title:(l.id === 'ch' ? 'Глава ' + label : label + ' · ' + spanRef(A, c1, v1, c2, v2)) + (note ? '. ' + note[0].toUpperCase() + note.slice(1) : ''),
        onclick:() => tlGo(b, A, p.it, l.id === 'ch') }, h('span', { class:'tl-l', text:label }));
    })));
  });
  const flag = here ? h('div', { class:'tl-here' + (here.sel ? '' : ' band'), style:'left:' + pct(hs) + ';width:' + pct(Math.max(he - hs, 0)) },
    h('span', { class:'tl-flag', text:'вы здесь' })) : null;
  const inner = h('div', { class:'tl-in', style:'width:' + (z * 100) + '%' }, tracks, flag);
  const sc = h('div', { class:'tl-sc', onscroll:e => { BK.left[b] = e.currentTarget.scrollLeft; }, onwheel:e => tlWheel(e, b, A), onpointerdown:tlPan }, inner);
  queueMicrotask(() => tlPlace(sc, b, A, hs, he));
  return h('div', { class:'tl' }, h('div', { class:'tl-names' }, names), sc);
}
/* После перерисовки: та же прокрутка; «вы здесь» сменилось и не видно — показать его */
function tlPlace(sc, b, A, hs, he){
  if (!sc.isConnected) return;
  let left = BK.left[b] || 0;
  const key = hs + ':' + he;
  if (hs >= 0 && BK.here[b] !== key){
    BK.here[b] = key;
    const W = sc.clientWidth, full = sc.scrollWidth, x1 = hs / A.total * full, x2 = he / A.total * full;
    if (x1 < left || x2 > left + W) left = Math.max(0, (x1 + x2) / 2 - W / 2);
  }
  sc.scrollLeft = left;
  BK.left[b] = sc.scrollLeft;
}
function tlZoom(sc, b, A, z, x){
  z = Math.max(1, Math.min(tlMaxZ(A), z));
  const frac = (sc.scrollLeft + x) / sc.scrollWidth;
  BK.zoom[b] = z;
  sc.firstChild.style.width = z * 100 + '%';
  sc.scrollLeft = frac * sc.scrollWidth - x;
  BK.left[b] = sc.scrollLeft;
  const bar = sc.closest('.bk-struct');
  if (bar){
    bar.querySelector('.tl-minus').disabled = z <= 1;
    bar.querySelector('.tl-plus').disabled = z >= tlMaxZ(A);
  }
}
function tlWheel(e, b, A){
  if (!e.ctrlKey && !e.metaKey) return;   // Ctrl+колесо и щипок на тачпаде — масштаб, остальное — прокрутка
  e.preventDefault();
  const sc = e.currentTarget;
  tlZoom(sc, b, A, (BK.zoom[b] || 1) * Math.exp(-e.deltaY * 0.0025), e.clientX - sc.getBoundingClientRect().left);
}
/* Перетаскивание мышью — прокрутка по книге; щелчок после перетаскивания не переходит */
function tlPan(e){
  if (e.button > 0 || e.pointerType !== 'mouse') return;
  const sc = e.currentTarget, x0 = e.clientX, l0 = sc.scrollLeft;
  BK.moved = false;
  const move = ev => {
    if (!BK.moved && Math.abs(ev.clientX - x0) > 4){ BK.moved = true; sc.classList.add('pan'); }
    if (BK.moved) sc.scrollLeft = l0 - (ev.clientX - x0);
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    sc.classList.remove('pan');
    setTimeout(() => { BK.moved = false; }, 0);
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
/* Масштаб по уровню: часть, раздел, история или глава, где «вы здесь» (нет — посередине видимого) */
function tlFit(btn, b, A, lane, hs){
  const sc = btn.closest('.bk-struct').querySelector('.tl-sc');
  if (!sc) return;
  if (!lane){ tlZoom(sc, b, A, 1, 0); sc.scrollLeft = 0; BK.left[b] = 0; return; }
  const at = hs >= 0 ? hs : (sc.scrollLeft + sc.clientWidth / 2) / sc.scrollWidth * A.total;
  const p = packRows(lane.items, A).placed.find(x => x.s <= at && at < x.e);
  if (!p) return;
  tlZoom(sc, b, A, A.total / (p.e - p.s) * 0.94, 0);
  sc.scrollLeft = p.s / A.total * sc.scrollWidth - sc.clientWidth * 0.03;
  BK.left[b] = sc.scrollLeft;
}
/* Нажали на отрезок — основное окно переходит туда (отрывок в пределах главы выделяется) */
function tlGo(b, A, it, chapter){
  if (BK.moved) return;
  const [c1, v1, c2, v2] = it, last = A.cnt[c1] || v1, to = c2 === c1 ? Math.min(v2, last) : last, v = [];
  if (!chapter) for (let x = v1; x <= to && v.length < 200; x++) v.push(x);
  if (BV.kpage) closeKPage(true);
  goPlace({ t:TR.byId[SYN] ? SYN : BV.t, b, c:c1, v }, true);
}

/* ----- «Вы здесь»: что в этом месте по каждой дорожке ----- */
function hereList(b, lanes, A, here){
  if (!here) return null;
  const [hs, he] = hereSpan(A, here);
  const rows = lanes.filter(l => !l.word && l.id !== 'ch').map(l => {
    const hit = l.items.filter(it => ax(A, it[0], it[1]) < he && ax(A, it[2], it[3]) + 1 > hs);
    return hit.length ? h('div', { class:'bk-hr' + (l.own ? ' own' : '') }, h('dt', { text:l.name }),
      h('dd', null, hit.map(it => h('button', { type:'button', class:'bk-hit' + (it[6] ? ' dim' : ''), title:it[5] || null, onclick:() => tlGo(b, A, it) },
        it[4], h('small', { text:' ' + spanRef(A, it[0], it[1], it[2], it[3]) }))))) : null;
  }).filter(Boolean);
  const where = here.sel ? shortRef(BV.t, BV.b, BV.c, BV.v) : 'глава ' + BV.c;
  return h('div', { class:'bk-here' }, h('div', { class:'bk-sub' }, 'Вы здесь · ', h('b', { text:where })),
    rows.length ? h('dl', { class:'bk-hl' }, rows) : h('p', { class:'cmp-msg', text:'Здесь отмеченного нет.' }));
}

/* ----- режим «Структура» ----- */
const bookMsg = (b, info) => info === null
  ? h('p', { class:'cmp-msg' }, 'Не удалось загрузить. ', h('button', { type:'button', class:'link', onclick:retryLoad }, 'Повторить'))
  : h('p', { class:'cmp-msg', text:'Загружаю…' });
function bookStruct(b){
  const info = bookInfoNow(b), A = bookAxis(b);
  if (!info || !A) return bookMsg(b, info);
  const here = bookHere(b), lanes = bookLanes(b, info, A), [hs] = hereSpan(A, here), z = BK.zoom[b] || 1;
  const levels = [['Книга', null]].concat((info.lanes || []).filter(l => l.cover).map(l => [{ parts:'Часть', sections:'Раздел', stories:'История' }[l.id] || l.name, l]),
    [['Глава', lanes[0]]]);
  const bar = h('div', { class:'tl-bar' },
    h('div', { class:'tl-lv', role:'group', 'aria-label':'Масштаб' }, levels.map(([name, lane]) =>
      h('button', { type:'button', class:'tl-lb', title:lane ? 'Показать ' + name.toLowerCase() + ', где вы сейчас' : 'Вся книга', onclick:e => tlFit(e.currentTarget, b, A, lane, hs) }, name))),
    h('div', { class:'sp' }),
    h('button', { type:'button', class:'tl-pm tl-minus', 'aria-label':'Мельче', title:'Мельче (Ctrl + колесо)', disabled:z <= 1,
      onclick:e => { const sc = e.currentTarget.closest('.bk-struct').querySelector('.tl-sc'); tlZoom(sc, b, A, (BK.zoom[b] || 1) / 1.6, sc.clientWidth / 2); } }, '−'),
    h('button', { type:'button', class:'tl-pm tl-plus', 'aria-label':'Крупнее', title:'Крупнее (Ctrl + колесо)', disabled:z >= tlMaxZ(A),
      onclick:e => { const sc = e.currentTarget.closest('.bk-struct').querySelector('.tl-sc'); tlZoom(sc, b, A, (BK.zoom[b] || 1) * 1.6, sc.clientWidth / 2); } }, '+'));
  const words = info.words || [];
  return h('div', { class:'bk-struct' },
    bar, timeline(b, lanes, A, here),
    info.lanes ? null : h('p', { class:'cmp-msg bk-none', text:'Подробной структуры этой книги пока нет: только главы.' }),
    hereList(b, lanes, A, here),
    words.length ? h('div', { class:'bk-words' }, h('div', { class:'bk-sub', text:'Ключевое слово' }),
      h('div', { class:'cm-chips' }, words.map((wd, i) => h('button', { type:'button', class:'cm-chip' + ((BK.word[b] || 0) === i ? ' on' : ''),
        'aria-pressed':String((BK.word[b] || 0) === i), title:'В оригинале: ' + wd.g.join(', '), onclick:() => { BK.word[b] = i; repaintSides(); } },
        wd.w, h('small', { text:' ' + wd.n }))))) : null,
    themesBlock(b, A));
}

/* ----- режим «Введение»: факты и введения из толкований ----- */
function bookIntro(b){
  const info = bookInfoNow(b), A = bookAxis(b);
  const count = A ? A.chs.length + ' ' + plural(A.chs.length, 'глава', 'главы', 'глав') + ', ' + A.total + ' ' + plural(A.total, 'стих', 'стиха', 'стихов') : '';
  const facts = info && info.facts && info.facts.length
    ? h('dl', { class:'bk-facts' }, info.facts.map(([k, t]) => [h('dt', { text:k }), h('dd', { text:typo(t) })]))
    : info === undefined ? h('p', { class:'cmp-msg', text:'Загружаю…' }) : info === null ? bookMsg(b, null) : h('p', { class:'cmp-msg', text:'Сведений об этой книге пока нет.' });
  return h('div', { class:'bk-intro' },
    h('div', { class:'bk-title' }, h('div', { class:'bk-name', text:headBook(BV.t, b) }), count ? h('div', { class:'bk-count', text:count }) : null),
    facts, introBlock(b));
}
function introBlock(b){
  const srcs = commSources();
  if (!srcs) return h('p', { class:'cmp-msg', text:FAILED.index ? 'Введения не загрузились.' : 'Загружаю введения…' });
  let loading = false;
  const have = [];
  srcs.forEach(s => {
    const book = commBookNow(s, b);
    if (!book){ if (!commFailed(s, b)) loading = true; return; }
    const list = (book[0] || []).filter(e => e[2].length);
    if (list.length) have.push({ s, list });
  });
  if (!have.length) return h('div', { class:'bk-intros' }, h('div', { class:'bk-sub', text:'Введения из толкований' }),
    h('p', { class:'cmp-msg', text:loading ? 'Загружаю…' : 'В толкованиях введения к этой книге нет.' }));
  const pick = have.find(x => x.s.id === BK.src[b]) || have[0];
  const place = { t:BV.t, b, c:1, v:[] };
  return h('div', { class:'bk-intros' }, h('div', { class:'bk-sub', text:'Введения из толкований' }),
    have.length > 1 ? h('div', { class:'cm-chips', role:'group', 'aria-label':'Источник' }, have.map(x =>
      h('button', { type:'button', class:'cm-chip' + (x === pick ? ' on' : '') + (x.s.own ? ' own' : ''), 'aria-pressed':String(x === pick),
        onclick:() => { BK.src[b] = x.s.id; repaintSides(); } }, x.s.short || x.s.name))) : null,
    h('div', { class:'cm-list' }, pick.list.map(e => commCard(pick.s, place, 0, e))));
}

/* ----- заметки и свои темы: аккаунт + копия в браузере ----- */
const noteKey = b => 'swp-bible-note-' + b;
function normNote(d){
  d = d && typeof d === 'object' ? d : {};
  return { note:String(d.note || '').slice(0, NOTE_MAX),
    themes:(Array.isArray(d.themes) ? d.themes : []).filter(t => t && typeof t.n === 'string' && typeof t.p === 'string')
      .slice(0, THEMES_MAX).map(t => ({ n:t.n.slice(0, THEME_NAME), p:t.p.slice(0, THEME_PLACES) })) };
}
function noteNow(b){
  if (BK.notes[b]) return BK.notes[b];
  let local = null;
  try { local = JSON.parse(LS.get(noteKey(b)) || 'null'); } catch(e){}
  BK.notes[b] = normNote(local);
  BK.unsent[b] = !!(local && local.unsent);
  noteLoad(b);
  return BK.notes[b];
}
const noteCache = b => LS.set(noteKey(b), JSON.stringify(Object.assign({}, BK.notes[b], BK.unsent[b] ? { unsent:1 } : {})));
async function noteLoad(b){
  if (!AUTH.api || !AUTH.api.getBookNote || !AUTH.user) return;
  let got;
  try { got = await AUTH.api.getBookNote(AUTH.user, b); } catch(e){ return; }
  BK.loaded[b] = true;
  if (BK.unsent[b]){ notePush(b); return; }   // правки этого браузера ещё не ушли — они главнее
  if (got){ BK.notes[b] = normNote(got); noteCache(b); repaintSides(); }
}
function noteEdit(b, patch){
  Object.assign(BK.notes[b], patch);
  BK.unsent[b] = true;
  noteCache(b);
  noteStatus(b, 'Сохраняю…');
  clearTimeout(BK.timer[b]);
  BK.timer[b] = setTimeout(() => notePush(b), 1000);
}
async function notePush(b){
  clearTimeout(BK.timer[b]);
  if (!BK.unsent[b] || !AUTH.api || !AUTH.api.setBookNote || !AUTH.user) return;
  if (!BK.loaded[b]){ noteLoad(b); return; }   // до чтения из аккаунта его не затираем
  const snap = JSON.stringify(BK.notes[b]);
  try {
    await AUTH.api.setBookNote(AUTH.user, b, BK.notes[b]);
    if (JSON.stringify(BK.notes[b]) === snap){ BK.unsent[b] = false; noteCache(b); noteStatus(b, 'Сохранено'); }
  } catch(e){ noteStatus(b, 'Нет связи: сохранено только в этом браузере'); }
}
function noteStatus(b, text){
  BK.status[b] = text;
  document.querySelectorAll('.bk-saved[data-b="' + b + '"]').forEach(el => { el.textContent = text; });
}
window.addEventListener('pagehide', () => { Object.keys(BK.unsent).forEach(b => { if (BK.unsent[b]) notePush(+b); }); });

/* ----- режим «Заметки» ----- */
function bookNotes(b){
  const d = noteNow(b);
  return h('div', { class:'bk-notes' },
    h('div', { class:'bk-sub' }, 'Мои заметки к книге', h('span', { class:'bk-only', text:' · видны только вам' })),
    h('textarea', { class:'bk-note', 'aria-label':'Мои заметки к книге', placeholder:'План, мысли, вопросы', maxlength:String(NOTE_MAX), value:d.note,
      oninput:e => noteEdit(b, { note:e.target.value }), onblur:() => notePush(b) }),
    h('div', { class:'bk-saved', 'data-b':String(b), 'aria-live':'polite', text:BK.status[b] || (BK.unsent[b] ? 'Ещё не отправлено в аккаунт' : '') }));
}

/* ----- свои темы (дорожки в «Структуре») ----- */
function themesBlock(b, A){
  const d = noteNow(b), f = BK.form && BK.form.b === b ? BK.form : null;
  const list = d.themes.map((t, i) => f && f.i === i ? themeForm(b, A) : h('div', { class:'bk-th' },
    h('span', { class:'bk-th-n', text:t.n }), h('span', { class:'bk-th-p', text:t.p }), h('div', { class:'sp' }),
    h('button', { type:'button', class:'bk-th-b', 'aria-label':'Изменить тему «' + t.n + '»', title:'Изменить', onclick:() => { BK.form = { b, i, n:t.n, p:t.p, err:'' }; repaintSides(); } }, '✎'),
    h('button', { type:'button', class:'bk-th-b', 'aria-label':'Удалить тему «' + t.n + '»', title:'Удалить', onclick:() => {
      const themes = d.themes.slice(); themes.splice(i, 1); BK.form = null; noteEdit(b, { themes }); repaintSides(); } }, '✕')));
  const add = f && f.i < 0 ? themeForm(b, A) : d.themes.length < THEMES_MAX
    ? h('button', { type:'button', class:'bk-add', onclick:() => { BK.form = { b, i:-1, n:'', p:'', err:'' }; repaintSides(); } }, '＋ Своя тема') : null;
  return h('div', { class:'bk-themes' }, h('div', { class:'bk-sub' }, 'Свои темы', h('span', { class:'bk-only', text:' · видны только вам' })), list, add);
}
function themeForm(b, A){
  const f = BK.form;
  const save = () => {
    const n = f.n.trim(), parsed = parseThemePlaces(f.p, A);
    f.err = !n ? 'Назовите тему.' : parsed.bad.length ? 'Нет такого места: ' + parsed.bad.join(', ') + '.' : !parsed.items.length ? 'Укажите места, например: 3:16; 5:24–29.' : '';
    if (f.err){ repaintSides(); return; }
    const themes = noteNow(b).themes.slice(), one = { n:n.slice(0, THEME_NAME), p:f.p.trim().slice(0, THEME_PLACES) };
    if (f.i < 0) themes.push(one); else themes[f.i] = one;
    BK.form = null; noteEdit(b, { themes }); repaintSides();
  };
  const name = h('input', { class:'bk-in', type:'text', 'aria-label':'Название темы', placeholder:'Название', maxlength:String(THEME_NAME), value:f.n,
    oninput:e => { f.n = e.target.value; }, onkeydown:e => { if (e.key === 'Enter') save(); } });
  if (f.i < 0 && !f.n) queueMicrotask(() => { if (name.isConnected) name.focus(); });
  return h('div', { class:'bk-form' }, name,
    h('input', { class:'bk-in', type:'text', 'aria-label':'Места', placeholder:'Места: 3:16; 5:24–29; 6', maxlength:String(THEME_PLACES), value:f.p,
      oninput:e => { f.p = e.target.value; }, onkeydown:e => { if (e.key === 'Enter') save(); } }),
    f.err ? h('p', { class:'bk-err', role:'alert', text:f.err }) : null,
    h('div', { class:'chips' }, h('button', { type:'button', class:'btn primary', onclick:save }, 'Сохранить'),
      h('button', { type:'button', class:'btn', onclick:() => { BK.form = null; repaintSides(); } }, 'Отмена')));
}

/* ----- копирование из окна ----- */
function bookOutline(b, info, A){
  const all = [];
  (info.lanes || []).filter(l => l.cover).forEach((l, lv) => l.items.forEach(it => all.push({ lv, s:ax(A, it[0], it[1]), it })));
  all.sort((x, y) => x.s - y.s || x.lv - y.lv);
  return all.map(x => '  '.repeat(x.lv) + x.it[4] + ' (' + spanRef(A, x.it[0], x.it[1], x.it[2], x.it[3]) + ')').join('\n');
}
function copyBook(b, mode){
  const info = bookInfoNow(b) || {}, A = bookAxis(b), name = headBook(BV.t, b);
  let text = '';
  if (mode === 'notes') text = noteNow(b).note.trim();
  else if (mode === 'intro') text = (info.facts || []).map(([k, t]) => k + ': ' + t).join('\n');
  else if (A) text = bookOutline(b, info, A) || A.chs.map(([c, n]) => 'Глава ' + c + ' (' + n + ' ' + plural(n, 'стих', 'стиха', 'стихов') + ')').join('\n');
  if (!text){ toast('Копировать нечего'); return; }
  copyText(name + '\n\n' + text, name + (mode === 'notes' ? ', заметки' : mode === 'intro' ? ', сведения' : ', структура'));
}

/* ----- боковое окно ----- */
function bookTogglePin(i){
  const w = SIDE.wins[i];
  w.pin = w.pin ? null : { t:BV.t, b:BV.b, c:BV.c, v:[1] };
  saveSides(); repaintSides();
}
function bookWindow(w, i){
  const b = bookOf(w), mode = BOOK_MODES.some(m => m[0] === w.mode) ? w.mode : 'struct';
  const head = h('div', { class:'wh', title:SIDE.wins.length > 1 ? 'Перетащите за шапку, чтобы поменять окна местами' : null, onpointerdown:e => startSwap(e, i) },
    h('span', { class:'wh-kind', text:KINDS.book }),
    h('div', { class:'seg wh-modes', role:'group', 'aria-label':'Режим' }, BOOK_MODES.map(([m, name]) =>
      h('button', { type:'button', class:'seg-b' + (mode === m ? ' on' : ''), 'aria-pressed':String(mode === m), onclick:() => setMode(i, m) }, name))),
    h('span', { class:'wh-ref static' }, h('b', { text:bookName(BV.t, b) })),
    h('div', { class:'sp' }), winActs('book', {}, () => copyBook(b, mode)),
    sideBtn('wh-pin' + (w.pin ? ' on' : ''), w.pin ? 'Открепить' : 'Закрепить', '⚲', () => bookTogglePin(i),
      { 'aria-pressed':String(!!w.pin), title:w.pin ? 'Открепить: показывать книгу основного окна' : 'Закрепить эту книгу' }),
    sideBtn('wh-x', 'Закрыть окно', '✕', () => closeSide(i)));
  return h('section', { class:'win side bk', 'aria-label':KINDS.book, 'data-i':String(i), 'data-kind':'book', style:winStyle(i + 1, 'book') },
    head, h('div', { class:'wb' }, bookBody(b, mode)));
}
const bookBody = (b, mode) => mode === 'intro' ? bookIntro(b) : mode === 'notes' ? bookNotes(b) : bookStruct(b);

/* ----- телефон: страница «О книге» (кнопка у полосы книги) ----- */
let kpagePushed = false;
function openKPage(kind){
  BV.kpage = kind || 'book'; BV.vpage = false; BV.sheet = null; BV.pop = null; BK.kscroll = true; CH.here = ''; SY.hereKey = ''; kpagePushed = true;
  setHash(false);
  render();
}
function closeKPage(silent){
  if (kpagePushed && !silent){ kpagePushed = false; history.back(); return; }
  BV.kpage = false; kpagePushed = false;
  if (!silent){ setHash(true); render(); }
}
function bookPage(){
  if (BV.kpage !== 'book' || !narrow()) return null;
  const b = BV.b, mode = BK.mode;
  return h('div', { class:'vpage kpage', role:'dialog', 'aria-label':'О книге' },
    h('div', { class:'vp-top' },
      h('div', { class:'vp-bar' },
        h('button', { type:'button', class:'nav-btn vp-back', 'aria-label':'Назад к тексту', onclick:() => closeKPage() }, '‹'),
        h('span', { class:'kp-name', text:headBook(BV.t, b) }), h('div', { class:'sp' })),
      h('div', { class:'seg vp-tabs', role:'group', 'aria-label':'Что показать' }, BOOK_MODES.map(([m, name]) =>
        h('button', { type:'button', class:'seg-b' + (mode === m ? ' on' : ''), 'aria-pressed':String(mode === m), onclick:() => { BK.mode = m; BK.kscroll = m === 'struct'; render(); } }, name)))),
    h('div', { class:'vp-body' }, mode === 'struct' ? bookColumn(b) : bookBody(b, mode)));
}
/* Столбец: строка — самая мелкая часть деления (история; нет данных — глава), высота — объём; слева полосы крупных частей */
function bookColumn(b){
  const info = bookInfoNow(b), A = bookAxis(b);
  if (!info || !A) return bookMsg(b, info);
  const here = bookHere(b), [hs, he] = hereSpan(A, here), lanes = bookLanes(b, info, A);
  const cover = lanes.filter(l => l.cover && l.id !== 'ch'), fine = cover.length ? cover[cover.length - 1] : lanes[0], bands = cover.slice(0, -1);
  const rows = packRows(fine.items, A).placed;
  let y = 0;
  const marks = lanes.filter(l => ['signs', 'iam', 'feasts'].includes(l.id) || l.own);
  /* метки строки: знамения, «Я есмь», праздники, свои темы, которые начинаются в ней (не повторяя название строки) */
  rows.forEach(r => {
    r.tags = [];
    marks.forEach(l => l.items.forEach(it => {
      const s = ax(A, it[0], it[1]);
      if (s >= r.s && s < r.e && !it[6] && it[4] !== r.it[4]) r.tags.push(h('span', { class:'kc-tag ' + (l.own ? 'own' : l.id), text:it[4] }));
    }));
  });
  rows.forEach(r => { const tagW = r.tags.reduce((sum, t) => sum + t.textContent.length * 7.4 + 26, 0), tagLines = Math.ceil(tagW / 260);
    r.h = Math.max(46 + tagLines * 30 + (r.it[4].length > 26 ? 18 : 0), Math.round((r.e - r.s) * 1.3)); r.y = y; y += r.h; });
  const yOf = x => { const r = rows.find(q => q.s <= x && x < q.e) || rows[rows.length - 1]; return r.y + (Math.min(x, r.e) - r.s) / (r.e - r.s) * r.h; };
  const bandW = 26;
  const bandCols = bands.map((l, k) => h('div', { class:'kc-band ' + l.id, style:'left:' + (k * (bandW + 3)) + 'px;width:' + bandW + 'px;height:' + y + 'px' },
    packRows(l.items, A).placed.map(p => h('button', { type:'button', class:'kc-b' + (here && p.s < he && p.e > hs ? ' here' : ''), style:'top:' + yOf(p.s) + 'px;height:' + (rowEnd(rows, p.e - 1) - yOf(p.s)) + 'px',
      title:p.it[4] + ' · ' + spanRef(A, p.it[0], p.it[1], p.it[2], p.it[3]), onclick:() => tlGo(b, A, p.it) }, h('span', { text:p.it[4] })))));
  const left = bands.length * (bandW + 3);
  const rowEls = rows.map(r => {
    const [c1, v1, c2, v2, label] = r.it, on = here && r.s < he && r.e > hs, tags = r.tags;
    return h('button', { type:'button', class:'kc-row' + (on ? ' here' : ''), style:'top:' + r.y + 'px;height:' + r.h + 'px;left:' + left + 'px', onclick:() => tlGo(b, A, r.it, fine.id === 'ch') },
      h('span', { class:'kc-l' }, fine.id === 'ch' ? 'Глава ' + label : label, h('small', { text:' ' + spanRef(A, c1, v1, c2, v2) })),
      tags.length ? h('span', { class:'kc-tags' }, tags) : null);
  });
  const flag = here ? h('div', { class:'kc-here', style:'top:' + yOf(hs) + 'px;left:' + left + 'px' }, h('span', { text:'вы здесь' })) : null;
  const col = h('div', { class:'kcol', style:'height:' + y + 'px' }, bandCols, rowEls, flag);
  if (BK.kscroll && flag){ BK.kscroll = false; queueMicrotask(() => { if (flag.isConnected) flag.scrollIntoView({ block:'center' }); }); }
  return h('div', { class:'bk-struct phone' },
    hereList(b, lanes, A, here),
    info.lanes ? null : h('p', { class:'cmp-msg bk-none', text:'Подробной структуры этой книги пока нет: только главы.' }),
    col);
}
/* Нижний край строки, где стоит стих x: полоса части доходит до конца своей последней строки */
function rowEnd(rows, x){
  const r = rows.find(q => q.s <= x && x < q.e) || rows[rows.length - 1];
  return r.y + r.h;
}
