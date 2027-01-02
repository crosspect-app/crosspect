'use strict';

/* ========= «Конспекты»: место Писания (этап 11.3) =========
   Полоса постоянной высоты: место | стихи (или книги, главы, переводы) | перевод; под ней — текст выбранных стихов. Вид и поведение — из
   прототипа docs/mockups/11. Закрывается без изменения высоты: Enter, Esc, переход в другую строку.
   Данные — общие с «Библией»: названия и порядок книг — js/refs.js, книги, главы и тексты — data/bible/ (bible/bible-data.js), перевод места
   в другую нумерацию (псалмы, надписания, Рим 14, Иоиль, Малахия) — bible/bible-versif.js.
   olBar(E) — полоса редактора E (ol-editor.js). Состояние: ed — id открытой строки, ST — что в полосе: 'b' книги, 'c' главы, 'v' стихи;
   TM — вместо них переводы; TB — набранное с клавиатуры; HI — клетка под стрелками. */
/* Сокращения переводов в полосе; остальное о переводах — LANGS (refs.js) */
const OL_TR = { ru:['СИН', 'Синодальный'], nrt:['НРП', 'НРП'], bti:['BTI', 'Кулаков'], rsp:['RSP', 'Библ. лига'], srp:['РБО', 'РБО'], cas:['КАС', 'Кассиан'], des:['ДЕС', 'Десницкий'],
  uk:['ОГ', 'Огієнко'], ukt:['ТУР', 'Турконяк'], ukh:['ХОМ', 'Хоменко'], uku:['UMT', 'Сучасною мовою'], ukn:['НПУ', 'НПУ'],
  pl:['BW', 'Warszawska'], plu:['UBG', 'UBG'], plg:['BG', 'Gdańska'], pln:['NBG', 'NBG'], ple:['EIB', 'EIB'], pls:['SŻ', 'Słowo Życia'], plp:['NPD', 'NPD'],
  en:['NIV', 'NIV'], enk:['KJV', 'KJV'], enn:['NKJV', 'NKJV'], ene:['ESV', 'ESV'] };
const olTrShort = t => (OL_TR[t] || [])[0] || (LANGS[t] || {}).abbr || t, olTrName = t => (OL_TR[t] || [])[1] || (LANGS[t] || {}).label || t;
const OL_LN = { ru:'RU', uk:'UA', pl:'PL', en:'EN' };

/* ----- Разбор набранного: «мк 4 3-4», «Ин 3:16», «пс 118», «иуды 3» ----- */
const OL_SHORT = 'быт|исх|лев|чис,числ|втор|нав|суд|руф|1 цар|2 цар|3 цар|4 цар|1 пар|2 пар|езд|неем|есф|иов|пс,псал,псалом,псалмы|притч,прит|еккл,екк|песн|ис|иер|плач|иез|дан|ос|иоил|ам|авд|ион|мих|наум|авв|соф|агг|зах|мал|мф,матф,мат,матфей|мк,мар,марк|лк,лук,лука|ин,иоан,иоанн|деян|рим|1 кор|2 кор|гал|еф|флп,фил|кол|1 фес|2 фес|1 тим|2 тим|тит|флм|евр|иак,иаков|1 пет,1 петр|2 пет,2 петр|1 ин,1 иоан,1 иоанн|2 ин,2 иоан,2 иоанн|3 ин,3 иоан,3 иоанн|иуд,иуда|откр'.split('|');
const olNorm = s => s.toLowerCase().replace(/ё/g, 'е').replace(/[’ʼ']/g, '’').replace(/[.]/g, ' ').replace(/^\s*(\d)\s*/, '$1 ').replace(/^\s*(от|від) /, '').replace(/\s+/g, ' ').trim();
const OL_BK = {};
Object.keys(BOOKS).forEach(k => BOOKS[k].forEach((n, i) => { const x = olNorm(n); if (!OL_BK[x]) OL_BK[x] = i + 1; }));
Object.keys(PSALM_REF).forEach(k => { OL_BK[olNorm(PSALM_REF[k])] = 19; });
ABBR.forEach((n, i) => { const x = olNorm(n); if (!OL_BK[x]) OL_BK[x] = i + 1; });
OL_SHORT.forEach((s, i) => s.split(',').forEach(a => { OL_BK[a] = i + 1; }));
const olOneChapter = b => [31, 57, 63, 64, 65].includes(b);
/* Номера стихов из набранного: «3-4, 7» → [3, 4, 7]; недописанный диапазон («3-2» на пути к «3-20») — только начало */
const olNums = v => { const s = new Set(); String(v || '').split(',').forEach(q => { const m = /(\d+)(?:\s*[–—-]\s*(\d+))?/.exec(q); if (m) for (let i = +m[1], n = m[2] ? +m[2] : +m[1]; i === +m[1] || (i <= n && s.size < 200); i++) s.add(i); }); return [...s].sort((a, b) => a - b); };
/* «книга глава стихи» → { b, c, v } или null; name(q) — книга по началу названия, если точного совпадения нет */
function olSplit(t, name){
  const m = /^\s*((?:\d\s*)?[^\d]*?[^\d\s.])[.\s]*(\d+)(.*)$/.exec(t);
  if (!m) return null;
  const q = olNorm(m[1]), b = OL_BK[q] || (name && q.length > 1 ? name(q) : 0);
  if (!b) return null;
  let rest = m[3];
  if (olOneChapter(b)){   // одна глава: «иуды 3» — это стих
    if (/^\s*[–—,-]/.test(rest) || +m[2] > 1) return /^[\d\s,–—-]*$/.test(rest) ? { b, c:1, v:m[2] + rest } : null;
  }
  if (!rest) return { b, c:+m[2], v:'' };
  const r = /^\s*[:.,\s]\s*([\d\s,–—-]*)$/.exec(rest);
  return r ? { b, c:+m[2], v:r[1].trim() } : null;
}
/* Место внутри текста: «как сказано в Мк 4:3–4» → { b, c, v:'3–4' } */
function olRefIn(t){
  for (const m of t.matchAll(/((?:[1-4]\s*)?[A-Za-zА-Яа-яЁёІіЇїЄєҐґĄ-ż’']+)\.?\s+(\d+)\s*:\s*(\d+(?:\s*[–—-]\s*\d+)?(?:\s*,\s*\d+(?:\s*[–—-]\s*\d+)?)*)/g)){
    const b = OL_BK[olNorm(m[1])] || OL_BK[olNorm(m[1].replace(/^\d\s*/, ''))];
    if (b) return { b, c:+m[2], v:m[3] };
  }
  const p = olSplit(t.trim());
  return p && p.c ? p : null;
}

/* Есть ли на строке стих номер y (по порядку в отрывке): у части отрывка — только свои */
const olHasVerse = (r, y) => !!r.verses && y >= (r.vs ? r.vs[0] : 0) && y < (r.vs ? r.vs[1] : r.verses.length);

function olBar(E){
  const IDX = {}, ERR = new Set(), ORG = new Map(), SEQ = BOOK_ORDER_OT.concat(BOOK_ORDER_NT);
  let ed = null, ST = 'b', TB = '', BASE = [], HI = -1, TM = false, LC = 'ru', had = new Set();

  /* ----- Данные ----- */
  const need = t => IDX[t] ? Promise.resolve(IDX[t]) : trIndex(t).then(x => (IDX[t] = x));
  const load = t => need(t).then(() => { ERR.delete(t); if (ed) paint(); }, () => { ERR.add(t); if (ed) paint(); });
  const ntOnly = t => /Нов|Nowy/.test((LANGS[t] || {}).note || '');
  const hasBook = (t, b) => IDX[t] ? !!IDX[t][b] : !(b < 40 && ntOnly(t));
  const chs = (t, b) => (IDX[t] && IDX[t][b]) || [];                 // [[глава, стихов], …]
  const vs = (t, b, c) => (chs(t, b).find(x => x[0] === c) || [])[1] || 0;
  const seq = (a, b) => Array.from({ length:Math.max(0, b - a + 1) }, (_, i) => a + i);
  const name = (t, b, c) => olBook(t, b, c || ST !== 'b');
  const lastTr = () => { if (E.src) return E.src.lastTr(); const t = LS.get('ol-tr'); return LANGS[t] ? t : 'ru'; };
  /* Стихи выбранных номеров, если книга уже загружена; иначе null */
  function versesNow(r){
    const j = BDONE[r.lang + '/' + r.book];
    if (E.src || !r.sel.length) return [];   // во вкладке «Текст» стихи подставляет форма: в них бывают правки
    if (!j) return null;
    const m = new Map(j[r.chapter] || []);
    return r.sel.map(n => ({ num:String(n), text:m.get(n) || '' }));
  }
  /* Дотянуть текст, если его ещё нет. Правка не человека: в отмену не попадает */
  const errKey = r => r.lang + '|' + r.book + '|' + r.chapter;   // не загрузилось место, а не строка: id строки меняется, когда в блоке появляется вторая часть
  function fill(id){
    const r = E.row(id);
    if (E.src){ fillSrc(id, r); return; }
    if (!r || r.type !== 'scripture' || !r.book || !r.sel.length || r.verses.length === r.sel.length) return;
    const same = () => { const q = E.row(id); return q && q.type === 'scripture' && q.lang === r.lang && q.book === r.book && q.chapter === r.chapter ? q : null; };
    bookText(r.lang, r.book).then(() => {
      ERR.delete(errKey(r));
      const q = same(); if (!q) return;
      E.up(id, { verses:versesNow(q) }); E.changed();
      if (ed === id){ E.sync(id); paint(); } else E.draw(true);
    }, () => { if (same()){ ERR.add(errKey(r)); if (ed === id) paint(); else E.draw(true); } });
  }
  function fillSrc(id, r){
    if (!r || !r.book || !r.sel.length || r.verses.length) return;
    const mine = () => { const q = E.row(id); return E.on() && q && q.lang === r.lang && q.book === r.book && q.chapter === r.chapter; };
    E.src.load(r).then(() => { ERR.delete(errKey(r)); if (mine()) E.src.fill(); }, () => { if (mine()){ ERR.add(errKey(r)); if (ed === id) paint(); else E.draw(true); } });
  }
  const fillAll = once => { const f = (id, p) => { if (!once || !ERR.has(errKey(p))) fill(id); }; E.rows().forEach(r => { if (r.ps) r.ps.forEach(p => { if (p.lang) f(r.id + '#' + p.k, p); }); else if (r.type === 'scripture') f(r.id, r); }); };   // once — не пробовать снова то, что только что не загрузилось
  window.addEventListener('online', () => { if (E.on()){ fillAll(); if (ed) load(E.row(ed).lang); } });
  const part = r => r.vs ? r.verses.slice(r.vs[0], r.vs[1]) : r.verses;   // у части отрывка — её стихи
  const VT = r => r.sel.length && r.verses.length ? part(r).map(v => '<p><i class="n">' + esc(v.num) + '</i>' + (v.text ? richHTML(v.text, v.m) : '<span class="mrg">Стих объединён с\u00a0соседним</span>') + '</p>').join('')
    : r.sel.length && ERR.has(errKey(r)) ? '<p class="fail">Текст не\u00a0загрузился. Проверьте интернет.</p>' : '';

  /* ----- Правка места ----- */
  const cur = () => E.row(ed);
  /* o: { book, chapter, sel, lang }. Отдельных шагов отмены у набора одного места нет — один на открытие полосы */
  function set(o, keep){
    const r = cur();
    E.group('ref', r.id);
    const n = Object.assign({}, r, o);
    if (!chs(n.lang, n.book).length) n.book = 0;
    if (!n.book || !vs(n.lang, n.book, n.chapter)) n.chapter = 0;
    n.sel = n.chapter ? n.sel.filter(x => x >= 1 && x <= vs(n.lang, n.book, n.chapter)) : [];
    n.verses = [];
    n.verses = versesNow(n) || [];
    if (!keep) ORG.delete(r.id);
    E.up(r.id, { lang:n.lang, book:n.book, chapter:n.chapter, sel:n.sel, verses:n.verses });
    E.changed(); E.sync(r.id); fill(r.id);
  }
  const reset = () => { TB = ''; HI = -1; };
  function pickB(b){ const one = chs(cur().lang, b).length === 1; reset(); set({ book:b, chapter:one ? chs(cur().lang, b)[0][0] : 0, sel:[] }); ST = one ? 'v' : 'c'; paint(); }
  function pickC(c){ reset(); if (c !== cur().chapter) set({ chapter:c, sel:[] }); ST = 'v'; paint(); }
  function pickV(n, shift){
    const v = cur().sel; TB = '';
    if (shift && v.length){ const a = v.reduce((x, y) => Math.abs(y - n) < Math.abs(x - n) ? y : x); set({ sel:[...new Set(v.concat(seq(Math.min(a, n), Math.max(a, n))))].sort((x, y) => x - y) }); }
    else set({ sel:v.includes(n) ? v.filter(x => x !== n) : v.concat(n).sort((x, y) => x - y) });
    paint();
  }
  /* Другой перевод: то же место в его нумерации (Псалом 22 → Psalm 23). Считаем всегда от места, которое выбрал человек,
     поэтому «туда и обратно» возвращает те же стихи */
  async function pickT(t){
    const id = ed, r = cur();
    if (t === OWN){ TM = false; reset(); if (r.man) fold(); else { ed = null; E.own(id); } return; }   // «Свой перевод»: место и текст — вручную, прямо в блоке
    if (r.man){ TM = false; reset(); ed = null; E.unown(id, t); if (E.row(id)) open(id); return; }
    if (t === r.lang){ TM = false; reset(); paint(); return; }
    let o = ORG.get(id);
    if (!o || olCanon([o.now.lang, o.now.book, o.now.chapter, o.now.sel]) !== olCanon([r.lang, r.book, r.chapter, r.sel])) o = { lang:r.lang, book:r.book, chapter:r.chapter, sel:r.sel };
    try { await Promise.all([need(o.lang), need(t)]); }
    catch(e){ toast('Перевод не\u00a0загрузился. Проверьте интернет.'); return; }
    if (ed !== id || !E.row(id)) return;
    let c = o.chapter, sel = o.sel;
    if (o.book && c){
      const ask = sel.length ? sel : [o.book === 19 ? titleVerses(IDX[o.lang], c) + 1 : 1];   // без стихов — соответствие самой главы
      const refs = mapVerses(IDX[o.lang], IDX[t], o.book, c, ask).refs.filter(x => vs(t, o.book, x[0]));
      if (refs.length){
        const count = {}; refs.forEach(x => { count[x[0]] = (count[x[0]] || 0) + 1; });
        c = refs.reduce((a, x) => count[x[0]] > count[a] ? x[0] : a, refs[0][0]);   // место разошлось по двум главам — та, где стихов больше
        sel = sel.length ? [...new Set(refs.filter(x => x[0] === c).map(x => x[1]))].sort((a, b) => a - b) : [];
      }
    }
    E.src ? E.src.setTr(t) : LS.set('ol-tr', t); TM = false; reset(); had = new Set();
    set({ lang:t, book:o.book, chapter:c, sel }, true);
    const n = cur();
    ORG.set(id, { lang:o.lang, book:o.book, chapter:o.chapter, sel:o.sel, now:n });
    ST = n.chapter ? 'v' : n.book ? 'c' : 'b';
    paint();
  }

  /* ----- Что в полосе ----- */
  function find(t, q){
    const m = olNorm(q), o = BOOK_ORDER_NT.concat(BOOK_ORDER_OT).filter(b => hasBook(t, b));
    if (!m) return SEQ.filter(b => hasBook(t, b));
    const first = OL_BK[m] && o.includes(OL_BK[m]) ? [OL_BK[m]] : [];
    const fits = n => { n = olNorm(n); return n.startsWith(m) || n.replace(/^\d /, '').startsWith(m); };
    return [...new Set(first.concat(o.filter(b => fits(bookName(t, b)) || fits(bookRefName(t, b)) || fits(BOOKS.ru[b - 1]) || OL_SHORT[b - 1].split(',').some(fits))))];
  }
  const cellsT = r => Object.keys(LANGS).filter(t => OL_TR[t] && LANGS[t].group === LC && (!r.book || hasBook(t, r.book))).sort((a, b) => Object.keys(OL_TR).indexOf(a) - Object.keys(OL_TR).indexOf(b));
  function cells(r){   // [вид, значение, подпись, выбрано]
    if (TM) return cellsT(r).map(t => ['t', t, olTrName(t), !r.man && t === r.lang]).concat(E.src ? [['t', OWN, 'Свой перевод', !!r.man]] : []);
    if (ST === 'b') return IDX[r.lang] ? find(r.lang, TB).map(b => ['b', b, olBook(r.lang, b), b === r.book]) : [];
    return ST === 'c' ? chs(r.lang, r.book).map(x => ['c', x[0], String(x[0]), x[0] === r.chapter]) : seq(1, vs(r.lang, r.book, r.chapter)).map(n => ['n', n, String(n), r.sel.includes(n)]);
  }
  const B = (cls, z, text, label) => '<button type="button" tabindex="-1" data-z="' + z + '"' + (cls ? ' class="' + cls + '"' : '') + (label ? ' aria-label="' + esc(label) + '"' : '') + '>' + esc(text) + '</button>';
  function paint(){
    const r = cur(), N = r && E.el(ed), A = N && N.querySelector('.bar'), X = N && N.querySelector('.op .v');
    if (!A) return;
    if (!IDX[r.lang] && !ERR.has(r.lang)) load(r.lang);
    if (!TM && ST !== 'b' && !r.book) ST = 'b';
    if (!TM && ST === 'v' && !r.chapter) ST = 'c';
    const a = cells(r); HI = Math.min(HI, a.length - 1);
    const bn = r.book ? name(r.lang, r.book, r.chapter) : '';
    const left = TM ? '<span class="lgs">' + TR_GROUPS.map(g => B(g[0] === LC ? 'on' : '', 'g:' + g[0], OL_LN[g[0]] || g[0], g[1])).join('') + '</span>'
      : ST === 'b' ? TB ? '<span class="pl"><span>' + esc(TB) + '</span></span>' : bn ? '<span class="pl">' + B('cur', 'B:', bn) + '</span>' : ''
      : '<span class="pl">' + B('', 'B:', bn, 'Книга: ' + bn) + (r.chapter ? B(ST === 'c' ? 'cur' : '', 'C:', r.chapter + ':', 'Глава ' + r.chapter) : '') + '</span>';
    const wait = !TM && !IDX[r.lang], key = [TM && LC, ST, r.book, ST === 'v' && r.chapter, r.lang, ST === 'b' && TB, wait, ERR.has(r.lang), a.length].join('|'), kl = left + r.lang;
    if (A._k !== key || A._l !== kl){
      const old = A.querySelector('.stp'), y = A._k === key && old ? old.scrollLeft : null;
      A.innerHTML = left + '<div class="stp' + (TM || ST === 'b' ? ' w' : '') + '"></div>' + (TM ? '' : B('trb', 'T:', olTrShort(r.lang), 'Перевод: ' + (LANGS[r.lang] || {}).label));
      A._k = key; A._l = kl;
      const e = A.querySelector('.stp');
      e.innerHTML = a.map(x => B('', x[0] + ':' + x[1], x[2])).join('') || '<span class="no">' + (wait ? ERR.has(r.lang) ? 'Нет связи' : '' : 'Такой книги нет') + '</span>';
      slide(e);
      if (y !== null) e.scrollLeft = y;
      else {
        const k = a.findIndex(x => x[3]), m = k < 0 && ST === 'b' && !TM && !TB ? a.findIndex(x => x[1] === 40) : k, q = e.children[m];
        if (q) e.scrollLeft = k < 0 ? q.offsetLeft - e.offsetLeft - 6 : Math.max(0, q.offsetLeft - e.offsetLeft - e.clientWidth / 3);
      }
      edge(e);
    }
    const e = A.querySelector('.stp');
    a.forEach((x, i) => { const q = e.children[i]; q.classList.toggle('on', !!x[3]); q.setAttribute('aria-pressed', String(!!x[3])); q.classList.toggle('hi', i === HI); });
    const hq = a.length && e.children[HI];
    if (hq){ const p = hq.offsetLeft - e.offsetLeft; if (p < e.scrollLeft + 6) e.scrollLeft = p - 40; else if (p + hq.offsetWidth > e.scrollLeft + e.clientWidth - 34) e.scrollLeft = p + hq.offsetWidth - e.clientWidth + 60; }
    if (r.sel.length && !r.verses.length && !ERR.has(errKey(r))) return;   // текст ещё едет: прежний остаётся, без мигания
    const H = VT(r);
    if (X._h !== H){
      X.innerHTML = H; X._h = H;
      if (r.verses.length) [...X.children].forEach((q, i) => { const v = part(r)[i]; if (v && !had.has(+v.num)) q.className = 'new'; });
      had = new Set(r.sel);
    }
    A.classList.toggle('has', !!H);
  }
  const edge = e => e.classList.toggle('end', e.scrollLeft + e.clientWidth >= e.scrollWidth - 2);
  /* Полоса листается пальцем, колесом и мышью */
  function slide(e){
    let x = null, l = 0, m = false;
    e.addEventListener('scroll', () => edge(e), { passive:true });
    e.addEventListener('wheel', q => { if (e.scrollWidth > e.clientWidth && Math.abs(q.deltaY) > Math.abs(q.deltaX)){ q.preventDefault(); e.scrollLeft += q.deltaY; } }, { passive:false });
    e.addEventListener('pointerdown', q => { if (q.pointerType === 'mouse' && !q.button){ x = q.clientX; l = e.scrollLeft; m = false; } });
    e.addEventListener('pointermove', q => { if (x === null || !q.buttons){ x = null; return; } if (Math.abs(q.clientX - x) > 5) m = true; if (m) e.scrollLeft = l + x - q.clientX; });
    e.addEventListener('click', q => { if (m){ q.stopPropagation(); q.preventDefault(); m = false; } }, true);
  }

  /* ----- Нажатия и клавиши ----- */
  const bar = () => { const n = E.el(ed); return n && n.querySelector('.bar'); };
  function tap(z, shift){
    const p = z.indexOf(':'), k = z.slice(0, p), x = z.slice(p + 1), r = cur();
    if (!r) return;
    bar().focus({ preventScroll:true }); HI = -1;
    if (k === 'b') pickB(+x); else if (k === 'c') pickC(+x); else if (k === 'n') pickV(+x, shift); else if (k === 't') pickT(x);
    else {
      TB = '';
      if (k === 'g') LC = x;
      else if (k === 'T'){ TM = true; LC = (LANGS[r.lang] || {}).group || 'ru'; Object.keys(LANGS).forEach(t => need(t).then(() => { if (ed && TM) paint(); }, () => {})); }   // нет книги в переводе — нет его и в списке
      else if (k === 'B') ST = ST === 'b' ? 'c' : 'b';
      else ST = ST === 'c' ? 'v' : 'c';
      paint();
    }
  }
  /* Набор: «мк 4 3-4». Знак, с которым места не бывает, не печатается */
  function type(t){
    const r = cur(), p = olSplit(t, q => find(r.lang, q)[0]);
    if (p){
      if (!hasBook(r.lang, p.b) || !p.c || !vs(r.lang, p.b, p.c)) return;
      TB = t;
      const w = p.v.replace(/(\d+)\s*[–—-]\s*(\d+)$/, (m, a, b) => +b < +a ? a : m), n = vs(r.lang, p.b, p.c);
      const v = [...new Set(BASE.concat(olNums(w)))].filter(x => x <= n).sort((a, b) => a - b);
      if (r.book !== p.b || r.chapter !== p.c || formatSel(r.sel) !== formatSel(v)) set({ book:p.b, chapter:p.c, sel:v });
      ST = 'v'; HI = -1; paint(); return;
    }
    if (t && !find(r.lang, t).length && !/^\d\s*$/.test(t)) return;
    TB = t; ST = 'b'; HI = t ? 0 : -1; paint();
  }
  function key(e){
    const r = cur(); if (!r) return;
    const k = e.key, stop = () => e.preventDefault(), a = cells(r);
    const take = () => { const x = a[HI]; tap(x[0] + ':' + x[1], e.shiftKey); if (x[0] === 'n'){ HI = x[1] - 1; paint(); } };
    if (k === 'ArrowLeft' || k === 'ArrowRight'){
      stop(); if (!a.length) return;
      const on = a.findIndex(x => x[3]), d = k === 'ArrowRight' ? 1 : -1;
      HI = HI < 0 ? on < 0 ? (ST === 'b' && !TM && !TB ? Math.max(0, a.findIndex(x => x[1] === 40)) : 0) : Math.max(0, Math.min(a.length - 1, on + (ST === 'v' && !TM ? d : 0))) : Math.max(0, Math.min(a.length - 1, HI + d));
      paint();
    }
    else if (k === 'ArrowUp' || k === 'ArrowDown'){ stop(); E.step(ed, k === 'ArrowUp' ? -1 : 1); }
    else if (k === 'Enter'){ stop(); if (HI >= 0 && a.length && (TM || ST !== 'v')) take(); else done(); }
    else if (k === 'Escape'){ stop(); e.stopPropagation(); if (TM && !r.man){ TM = false; paint(); } else { const i = ed; fold(); E.focus(i); } }
    else if (k === ' ' && HI >= 0 && !TB && a.length){ stop(); take(); }
    else if (k === 'Backspace' || k === 'Delete'){
      stop();
      if (TM && r.man) fold();
      else if (TM){ TM = false; paint(); }
      else if (TB){ const t = TB.slice(0, -1); if (t.trim()) type(t); else { reset(); if (ST === 'v') set({ book:0, chapter:0, sel:[] }); ST = 'b'; paint(); } }
      else if (ST === 'v' && r.sel.length){ set({ sel:r.sel.slice(0, -1) }); paint(); }
      else if (ST === 'v'){ ST = chs(r.lang, r.book).length > 1 ? 'c' : 'b'; paint(); }
      else if (ST === 'c'){ ST = 'b'; paint(); }
      else E.toText(ed);
    }
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !TM){
      stop();
      if (!TB){ if (k === ' ') return; BASE = ST === 'v' ? r.sel : []; }
      type((TB || (ST === 'c' ? olBook(r.lang, r.book) + ' ' : ST === 'v' ? olBook(r.lang, r.book) + ' ' + r.chapter + ' ' : '')) + k);
    }
  }

  /* ----- Открыть и свернуть ----- */
  function open(id, tr){
    const r = E.row(id);
    ed = id; reset(); TM = !!tr; LC = (LANGS[r.lang] || {}).group || 'ru';
    ST = r.chapter ? 'v' : r.book ? 'c' : 'b'; had = new Set(r.sel);
    E.setCur(id); E.draw(); if (tr){ TM = false; tap('T:'); } paint(); fill(id);
    bar().focus({ preventScroll:true });
    E.place(); see();
  }
  function see(){
    const n = ed && E.el(ed); if (!n) return;
    const W = E.W, r = n.getBoundingClientRect(), q = W.getBoundingClientRect(), m = Math.min(r.bottom, r.top + 150) + 10 - q.bottom, can = r.top - q.top - 8;
    if (can < 0) W.scrollTop += can; else if (m > 0) W.scrollTo({ top:W.scrollTop + Math.min(m, can), behavior:matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  }
  const empty = r => !!r && !r.book && !r.man;
  /* Свернуть: ничего не выбрали — снова пустая строка */
  function fold(hold){
    const id = ed, r = E.row(id); ed = null;
    if (empty(r) && !E.keep(id)){ E.blank(id); E.changed(); }
    E.draw(hold); E.place();
  }
  function done(){
    const id = ed, n = cur() && !TM && cur().chapter && !cur().sel.length ? vs(cur().lang, cur().book, cur().chapter) : 0;
    if (n) set({ sel:seq(1, n) });   // выбрали только главу — берётся вся
    const r = cur(); ed = null; if (empty(r) && !E.keep(id)){ E.toText(id); return; } E.draw(); E.next(id);
  }

  /* Место из набранного или выделенного текста → поля строки. Стихов нет — вся глава */
  async function fromText(id, p){
    const t = E.row(id).lang;
    try { await need(t); } catch(e){}
    const r = E.row(id); if (!r) return;
    const n = vs(t, p.b, p.c), nums = olNums(p.v).filter(x => x <= n);
    E.up(id, { book:p.b, chapter:n || !IDX[t] ? p.c : 0, sel:n ? nums.length ? nums : seq(1, n) : IDX[t] ? [] : olNums(p.v), verses:[] });
    const q = E.row(id); E.up(id, { verses:versesNow(q) || [] });
    E.changed(); E.draw(true); fill(id);
  }
  return { open, fold, done, paint, tap, key, fillAll, fromText, VT, see, lastTr, load, get ed(){ return ed; }, stop(){ ed = null; }, ready:t => !!IDX[t] };
}
