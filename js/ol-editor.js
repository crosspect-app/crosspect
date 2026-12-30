'use strict';

/* ========= Лист: редактор вкладки «Текст» (этапы 11.3 и 11.6) =========
   Вид и поведение — из согласованного прототипа docs/mockups/11. Точка входа — OL_EDITOR, зовёт её js/texttab.js:
     OL_EDITOR.open(host, o, ctx)  открыть конспект в пустом элементе host. ctx: { mine, onChange(o) };
                                   чужой конспект (mine: false) только читают
     OL_EDITOR.update(o)           пришла другая версия (с другого устройства или выбранная в окне двух версий)
     OL_EDITOR.close(), undo(), redo()
   Лист правит блоки конспекта. Для этого в ctx есть ещё:
     rich: true                    Ж, К, Ч, маркер и заглавные: у строк рядом с text — m (ol-rich.js)
     onChange(o)                   может вернуть строки, если документ сам что-то достроил; onCur(id) — курсор перешёл в строку
     step(ключ), undo(), redo()    история — общая с формой: step зовётся до правки, ключ одинаковый — тот же шаг
     cut(строка, i, on), reset(строка), fixed(строка)   Писание: деление перед стихом i (по порядку), «Сбросить правки», есть ли правки (этап 11.7); plain(строка) — текст острова
     line(строка, часть, куски, k, off), unline(строка, k)   линия в тезисе: разделить часть, убрать линию и соединить соседние
     bible { load, fill, lastTr, setTr }, keep(id), file(id, файл), pack / unpack, who(), wide()
   У строк оттуда бывают: cx — готовый HTML, строку целиком показать текстом нельзя (остров); of, k, vs — часть отрывка; extra — мелкие подписи.
   Стих там — отдельное поле внутри острова (.y, data-y — номер по порядку): номера и соседние стихи правка задеть не может.
   Лист — одно поле ввода (.rows, contenteditable): выделение, удаление и копирование идут через любые строки, на телефоне клавиатура не
   прячется при переходе между строками, Backspace в начале строки срабатывает и на Android. Название — отдельное поле. Заставка и Писание —
   острова (contenteditable=false) с кнопкой; у цитаты островок с полями имени и фамилии. Буквы внутри строки ставит браузер (автозамена и
   составной ввод работают как везде), а всё, что меняет строки, — beforeinput: событие отменяется, меняется модель, лист перерисовывается.
   Отменить событие нельзя (Android во время составного ввода) — reconcile читает лист обратно в модель.
   Строки не меняются на месте: up(id, поля) ставит новую — на этом держатся отмена (снимки) и сравнение версий. */
const OL_EDITOR = (() => {
  const TOUCH = matchMedia('(pointer:coarse)').matches;
  const CLS = { splash:'sp', scripture:'sc', thesis:'th', quote:'qu', image:'im', video:'vi', note:'nt' };
  const PH = { text:'', thesis:'Тезис', quote:'Цитата', image:'Название', video:'Опишите видео и/или вставьте ссылку', note:'Заметка оператору' };
  const ADD = ['splash', 'scripture', 'thesis', 'quote', 'image', 'video', 'note'], SOFT = ['scripture', 'thesis', 'quote', 'note'];
  const ICO = { splash:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 12h8"/>', scripture:'<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>',
    thesis:'<path d="M9 17.5h6M10 21h4"/><path d="M9 17.5c0-2.3-3.2-3.6-3.2-7.5a6.2 6.2 0 0 1 12.4 0c0 3.9-3.2 5.2-3.2 7.5"/>', quote:'<path d="M10 7c-3 1-5 3-5 7v3h5v-5H7M20 7c-3 1-5 3-5 7v3h5v-5h-3"/>',
    image:'<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 15.5-4.5-4.5-8.5 8.5"/>', video:'<rect x="3.5" y="5.5" width="17" height="13" rx="3"/><path d="m10.5 9.5 4 2.5-4 2.5z"/>',
    note:'<path d="M12 3.8 21 19.5H3z"/><path d="M12 10v4.5"/><path d="M12 17.3v.2"/>' };
  const NOTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v10H10l-5 4z"/></svg>';
  const CLIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="p" d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/><circle class="r" cx="12" cy="12" r="8"/></svg>';
  const N = ' contenteditable="false"';
  const isTxt = r => !!r && r.type in PH && r.cx === undefined, isle = r => !isTxt(r), more = r => !!(r.imageId || r.file || r.note || r.first || r.last || r.caption);

  const TIC = { thesis:1, image:1, video:1 };   // вид слайда — значком перед текстом; у остальных он понятен и так
  const CAN_FMT = { text:1, thesis:1, quote:1 }, LIST = /^\s*(•|\d{1,2}[.)])\s+/;
  const FMT = [['b', 'Жирный', '<b>Ж</b>'], ['i', 'Курсив', '<i>К</i>'], ['u', 'Подчеркнуть', '<u>Ч</u>'], ['mark', 'Выделить цветом', '<span class="mk"></span>'], ['up', 'Все прописные', 'АА'],
    ['•', 'Список с точками', '•'], ['1', 'Нумерованный список', '1.'], ['clear', 'Убрать оформление', 'Т<sub>×</sub>']];
  let W, D, T, R, O, F, FILE, ctx = null, mine = false, o = null, cur = null, saved = null, car = null, off = null, armed = null, pend = null, shift = false, comp = false, later = null, inUndo = false;
  let hot = null, over = null, marked = null;
  let hist = [], redoS = [], grp = null, hi = -1, down = null;
  const busyPic = new Set(), badPic = new Set(), noteOn = new Set();   // noteOn — у каких картинок открыт «Комментарий»

  /* ----- Модель ----- */
  const rows = () => o.rows, at = id => o.rows.findIndex(r => r.id === id);
  /* Место на слайде из нескольких частей: id — «строка#номер части». Для полосы выбора оно — такая же строка, как одно место на слайде */
  const subOf = id => { const m = /^(.*)#(\d+)$/.exec(id || ''); return m ? { id:m[1], k:+m[2] } : null; }, baseOf = id => (subOf(id) || { id }).id;
  const row = id => {
    const s = subOf(id), r = o.rows.find(r => r.id === (s ? s.id : id)); if (!s) return r;
    const p = r && r.ps && r.ps.find(x => x.k === s.k && !x.line && !x.tx); if (!p) return undefined;
    const v = r.verses.slice(p.a, p.b), has = v.some(x => x.text.trim() || x.mg);
    return p.man ? { id, type:'scripture', man:1, lang:bar.lastTr(), book:findBook(p.book), chapter:0, sel:[], verses:[] } : { id, type:'scripture', lang:p.lang, book:p.book, chapter:p.chapter, sel:p.sel, verses:has ? v : [] };
  };
  /* Края листа — пустые строки нулевой высоты: без них «Выделить всё» в Chrome не выделяет ничего, если первой или последней стоит заставка или Писание */
  let C0, C1;
  const kids = () => [...R.childNodes].filter(n => n !== C0 && n !== C1);
  const ln = id => R && R.querySelector('.ln[data-id="' + CSS.escape(id) + '"]'), el = id => { const s = subOf(id), n = ln(s ? s.id : id); return s ? n && n.querySelector('.plc[data-s="' + s.k + '"]') : n; }, xOf = id => { const n = id === 't' ? T : el(id); return n && (id === 't' ? n : n.querySelector('.x')); };
  function up(id, patch){
    const s = subOf(id); if (s){ const r = row(s.id); if (!r) return null; up(s.id, { ps:r.ps.map(p => p.k === s.k ? Object.assign({}, p, { lang:patch.lang || p.lang, book:patch.book, chapter:patch.chapter, sel:patch.sel || [] }) : p) }); return row(id); }
    const i = at(id); if (i < 0) return null; const a = o.rows.slice(); a[i] = Object.assign({}, a[i], patch); o = Object.assign({}, o, { rows:a }); return a[i]; }
  const setRows = a => { o = Object.assign({}, o, { rows:a }); };
  const splice = function(i, n){ const a = o.rows.slice(); a.splice.apply(a, arguments); setRows(a); };
  const textAfter = i => { const n = rows()[i + 1]; if (n && n.type === 'text') return n; const m = olRow('text'); splice(i + 1, 0, m); return m; };   // строка текста под слайдом: есть — она, нет — новая
  /* Стих, в котором курсор: { f — поле, id — строка, i — номер по порядку } */
  const yAt = n => { const f = n && n.nodeType === 1 && n.closest('.y[data-y]'); return f && R && R.contains(f) ? { f, id:f.closest('.ln').dataset.id, i:+f.dataset.y } : null; };
  const yEl = (id, i) => { const n = el(id); return n && n.querySelector('.y[data-y="' + i + '"]'); };
  const kin = id => { const g = grpOf(row(id)); return rows().filter(r => r.verses && grpOf(r) === g); };   // все части отрывка: стихи у них общие
  function setY(id, i, x){
    const all = kin(id), vs = all[0].verses.slice(); vs[i] = Object.assign({}, vs[i], vs[i].tx || x.text.trim() ? x : { text:'', m:'' });
    setRows(rows().map(r => all.includes(r) ? Object.assign({}, r, { verses:vs }) : r)); all.forEach(r => sync(r.id));
  }
  const paintFix = (r, n) => { const b = !r.k && !(r.ps && r.ps[0].man) && (n || el(r.id)).querySelector('.rs'); if (b) b.hidden = !ctx.fixed(r); };
  const yDone = id => { changed(); if (row(id)) kin(id).forEach(r => paintFix(r)); };
  /* Стих поменяли не с клавиатуры: само поле остаётся, иначе на телефоне закроется клавиатура */
  function putY(y, x, a, b){
    snap(); grp = null; setY(y.id, y.i, x);
    y.f.innerHTML = rtxt(x); y.f.classList.toggle('e', !x.text);
    const p = pointAt(y.f, a), q = pointAt(y.f, b === undefined ? a : b); getSelection().setBaseAndExtent(p[0], p[1], q[0], q[1]);
    car = { id:y.id, g:grpOf(row(y.id)), y:y.i, off:a }; yDone(y.id); place();
  }
  function readY(y){
    const v = row(y.id).verses[y.i], z = readR(y.f); if (z.text === v.text && z.m === (v.m || '')) return;
    group(z.text.length < v.text.length ? 'del' : 'ins', y.id + ':' + y.i);
    if (!y.f.firstChild) y.f.append(document.createElement('br'));
    y.f.classList.toggle('e', !z.text);
    setY(y.id, y.i, z); yDone(y.id);
  }
  const selY = y => { const s = getSelection(); if (!s.rangeCount) return null; const g = s.getRangeAt(0); return y.f.contains(g.startContainer) && y.f.contains(g.endContainer) ? [offIn(y.f, g.startContainer, g.startOffset), offIn(y.f, g.endContainer, g.endOffset)] : null; };
  function insertY(y, s){
    const v = row(y.id).verses[y.i], q = selY(y); if (!q || !s) return;
    putY(y, glue(part(v, 0, q[0]), { text:s }, part(v, q[1])), q[0] + s.length);
  }
  /* Вставка: стих — одной строкой; часть тезиса — строками, «---» отдельной строкой — линия */
  function pasteY(y, s){
    const r = row(y.id), v = r.verses[y.i], p = clean(s), q = selY(y); if (!v.tx){ insertY(y, p.join(' ')); return; }
    if (!q || !p.length) return;
    const t = p.join('\n'), x = glue(part(v, 0, q[0]), { text:t }, part(v, q[1]));
    if (!((r.type === 'thesis' || r.ps) && lines(r, y.i, x, p, q[0] + t.length))) putY(y, x, q[0] + t.length);
  }
  /* Enter в части тезиса — новая строка, пункт списка продолжается; второй Enter подряд в конце — к следующей части или из тезиса */
  function enterP(y){
    const v = row(y.id).verses[y.i], q = selY(y); if (!q) return;
    const [a, b] = q, s = a ? v.text.lastIndexOf('\n', a - 1) + 1 : 0, m = LIST.exec(v.text.slice(s, a));
    if (m && m[0].length === a - s && a === b){ putY(y, glue(part(v, 0, s), part(v, a)), s); return; }
    if (a === b && a && a === v.text.length && v.text[a - 1] === '\n'){ putY(y, part(v, 0, a - 1), a - 1); if (olHasVerse(row(y.id), y.i + 1)) goY(y, 1); else after(y.id); return; }
    if (!v.text && row(y.id).ps){ after(y.id); return; }   // пустая строка внутри места: выход в текст проповеди
    const t = '\n' + (m ? m[1] === '•' ? '• ' : parseInt(m[1], 10) + 1 + '. ' : '');
    putY(y, glue(part(v, 0, a), { text:t }, part(v, b)), a + t.length);
  }
  /* ----- Линия в тезисе: три дефиса отдельной строкой (и во что их превращает автозамена) ----- */
  const DASH = /^(?:-{3}|[—–]-|[—–]{3})$/;
  /* x — текст части i вместе с дефисами. only — вставленные строки: линией становятся только они. Куски между линиями и место курсора — форме */
  function lines(r, i, x, only, off){
    const cut = [], n = x.text.length;
    for (let s = 0; s <= n;){ const e = x.text.indexOf('\n', s) < 0 ? n : x.text.indexOf('\n', s), t = x.text.slice(s, e).trim(); if (DASH.test(t) && (only ? only.includes(t) : off >= s && off <= e)) cut.push([s, e]); s = e + 1; }
    if (!cut.length) return false;
    const out = []; let p = 0, k = 0, at = 0;
    cut.forEach(([s, e]) => { out.push(part(x, p, Math.max(p, s - 1))); p = Math.min(n, e + 1); if (off >= s){ k = out.length; at = Math.max(0, off - p); } });
    out.push(part(x, p));
    ctx.line(r, i, out, k, at);
    return true;
  }
  function dashes(){
    const y = yAt(document.activeElement), r = row(y ? y.id : cur); if (!r || !(r.type === 'thesis' || (r.ps && y && r.verses[y.i].tx))) return;
    if (y){ const p = selY(y); if (p && p[0] === p[1]) lines(r, y.i, r.verses[y.i], null, p[0]); return; }
    const q = r.cx === undefined && sel(); if (q && q.col && rows()[q.a.i] === r) lines(r, 0, part(r, 0), null, q.a.off);
  }
  /* Из стиха — в соседний, а с края — в соседнюю строку листа. x — где стоял курсор по горизонтали */
  function goY(y, d, x){
    const j = y.i + d, r = row(y.id);
    if (!olHasVerse(r, j)){ if (d < 0 && !r.k && r.type === 'scripture') focus(y.id, 0); else step(y.id, d); }
    else focus(y.id, { y:j, off:d < 0 ? 'end' : 0 });
    const n = x !== undefined && yAt(document.activeElement); if (!n) return;
    const g = n.f.getBoundingClientRect(), cy = d < 0 ? g.bottom - 12 : g.top + 12, p = document.caretPositionFromPoint ? document.caretPositionFromPoint(x, cy) : document.caretRangeFromPoint ? document.caretRangeFromPoint(x, cy) : null, m = p && (p.offsetNode || p.startContainer);
    if (m && n.f.contains(m)) focus(n.id, { y:n.i, off:offIn(n.f, m, p.offset === undefined ? p.startOffset : p.offset) });
  }
  /* Курсор { id, y, g, off }: после деления тот же стих бывает уже в другой строке */
  const live = c => { if (!c || c.id === 't') return c; const r = c.y !== undefined && rows().find(r => r.verses && grpOf(r) === c.g && olHasVerse(r, c.y)); return r ? Object.assign({}, c, { id:r.id }) : row(c.id) ? c : null; };
  const posOf = c => c.f || c.y !== undefined ? c : c.off;
  function changed(){ const n = ctx && ctx.onChange(o); if (n && n !== o.rows){ setRows(n); draw(); } }
  /* Куски текста с оформлением: у «Конспектов» оформления нет, и поля m у строк не появляется */
  const plainX = x => ctx.rich ? x : { text:x.text }, part = (r, a, b) => plainX(richPart(r, a, b)), glue = (...a) => plainX(richGlue(...a)), trimX = (x, a, b) => plainX(richTrim(x, a, b));
  const fits = (k, x) => ctx.rich && CAN_FMT[k] ? x : { text:x.text };   // во что превращается текст: в заметке, картинке, видео и «Другом» оформления нет

  /* ----- Отмена и повтор: снимок до правки. Набор подряд в одной строке — один шаг, пока нет паузы в секунду ----- */
  const shot = () => ({ title:o.title, date:o.date, rows:o.rows, car, off });
  function snap(){ if (ctx.step){ ctx.step(''); return; } const s = shot(), l = hist[hist.length - 1]; if (!l || l.rows !== s.rows || l.title !== s.title || l.date !== s.date) hist.push(s); if (hist.length > 300) hist.shift(); redoS = []; tellHist(); }
  function group(kind, id){ if (ctx.step){ ctx.step(kind + '|' + id); return; } const k = kind + '|' + id, now = Date.now(); if (!grp || grp.k !== k || (kind !== 'ref' && now - grp.t > 1000)) snap(); grp = { k, t:now }; }
  const tellHist = () => ctx && ctx.onHist && ctx.onHist(hist.length > 0, redoS.length > 0);
  function travel(from, to){
    let s; const a = document.activeElement, typing = D.contains(a);
    do s = from.pop(); while (s && s.rows === o.rows && s.title === o.title && s.date === o.date);
    if (!s){ tellHist(); return; }
    to.push(shot());
    o = Object.assign({}, o, { title:s.title, date:s.date, rows:olRows(s.rows) });
    grp = null; saved = null; bar.stop(); cur = null; inUndo = true;
    draw(); bar.fillAll(); changed(); tellHist();
    const c = s.car; off = s.off;
    if (typing || !TOUCH){ if (c && (c.id === 't' || row(c.id))) focus(c.id, c.f ? c : c.off); else focus(rows()[rows().length - 1].id, 'end'); }
    inUndo = false; place();
  }
  const undo = () => { if (o && mine) ctx.undo ? ctx.undo() : travel(hist, redoS); }, redo = () => { if (o && mine) ctx.redo ? ctx.redo() : travel(redoS, hist); };
  const act = (f, foc, pos) => { snap(); grp = null; f(); draw(); changed(); if (foc) focus(foc(), pos); else place(); };

  /* ----- Отрисовка: меняются только те строки, которые изменились ----- */
  const txt = s => esc(s) + (!s || s.endsWith('\n') ? '<br>' : '');
  const rtxt = r => r.m ? richHTML(r.text, r.m, '\n') + (r.text.endsWith('\n') ? '<br>' : '') : r.type === 'video' ? linkHTML(r.text) + (!r.text || r.text.endsWith('\n') ? '<br>' : '') : txt(r.text);
  const X = r => '<div class="x' + (r.text ? '' : ' e') + '" data-ph="' + PH[r.type] + '">' + rtxt(r) + '</div>';
  /* Автор цитаты: ширину поля держит невидимая копия текста (data-v → ::after), поэтому вид в цитате и вне её совпадает до пикселя */
  const nmCls = (f, v) => 'nm ' + (f === 'first' ? 'f' : f === 'last' ? 'l' : 'c') + (v ? '' : ' e');
  const inp = (r, f, label) => '<span class="' + nmCls(f, r[f]) + '" data-v="' + esc(r[f] || label) + '"><input data-f="' + f + '" aria-label="' + (f === 'caption' ? 'Подпись под именем' : label + ' автора') + '" placeholder="' + label + '" autocomplete="off" autocapitalize="words" enterkeyhint="next" maxlength="100" value="' + esc(r[f]) + '"></span>';
  /* Стих: номер, поле, между стихами — «Разделить здесь» */
  const RS = '<button type="button" class="mini rs" data-reset hidden aria-label="Сбросить правки"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg><span>Сбросить правки</span></button>';
  const GAP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M12 8V3M9.500 5.500 12 3l2.500 2.500M12 16v5M9.500 18.500 12 21l2.500-2.500"/></svg>';
  const Y = (r, i, gap) => { const v = r.verses[i];
    return '<p class="vy"><i class="n">' + esc(v.num) + '</i><span class="y' + (v.text ? '' : ' e') + '"' + (v.mg ? ' data-ph="Стих объединён с\u00a0соседним"' : '') + (mine ? ' contenteditable="true" role="textbox" data-y="' + i + '" aria-label="Стих ' + esc(v.num) + '"' : '') + '>' + rtxt(v) + '</span>'
      + (gap ? '<button type="button" class="gap" data-gap="' + (i + 1) + '" aria-label="Разделить здесь">' + GAP + '</button>' : '') + '</p>'; };
  function VY(r){
    if (!ctx.cut || !r.verses.length || !r.sel.length) return bar.VT(r);
    const a = r.vs ? r.vs[0] : 0, b = r.vs ? r.vs[1] : r.verses.length; let s = '';
    for (let i = a; i < b; i++) s += Y(r, i, mine && i + 1 < b);
    return s;
  }
  /* Слайд из нескольких частей (cx): \u0001n\u0001 — поле n (стих или текст), \u0002k\u0002 — линия, k — её место среди частей тезиса */
  const P = (r, i) => { const v = r.verses[i];
    return '<div class="pt"><span class="y' + (v.text ? '' : ' e') + '" data-ph="Текст"' + (mine ? ' contenteditable="true" role="textbox" aria-multiline="true" data-y="' + i + '" aria-label="Часть ' + (i + 1) + '"' : '') + '>' + rtxt(v) + '</span></div>'; };
  const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
  const LA = l => ctx.lang && l ? ' lang="' + ctx.lang(l) + '"' : '';   // проверка правописания — на языке перевода
  /* Слайд Писания из нескольких частей (ps, textrows.js): место — такая же шапка и стихи, как у одного места; свой текст и линии — между ними */
  function PS(r){
    let first = true;
    return r.ps.map(p => {
      if (p.line) return L(p.k);
      if (p.tx) return P(r, p.n).replace('</div>', mine ? '<button type="button" class="opl" data-place="' + p.n + '" tabindex="-1">Место Писания</button></div>' : '</div>');
      const id = r.id + '#' + p.k, top = first; first = false; let v = ''; for (let i = p.a; i < p.b; i++) v += p.man ? MY(r, i) : Y(r, i);
      if (bar.ed === id) return '<div class="plc op" data-s="' + p.k + '"><div class="bar" tabindex="0" role="group" aria-label="Место Писания"></div><div class="v"></div></div>';
      if (!p.man && !(p.sel.length && row(id).verses.length)) v = bar.VT(row(id));
      const q = p.man ? null : { type:'scripture', lang:p.lang, book:p.book, chapter:p.chapter, sel:p.sel }, x = top || !mine ? '' : '<button type="button" class="px" data-px="' + p.k + '" tabindex="-1" aria-label="Убрать место">' + CROSS + '</button>';
      return '<div class="plc" data-s="' + p.k + '"><div class="row">' + (p.man ? MAN(p) : header(q, top && ctx.cut ? RS : '')) + x + '</div>' + (p.man ? '<div class="row mtr">' + (!mine ? '<span class="mtn">' + esc(p.tr) + '</span>' : '<input data-mf="tr" aria-label="Название перевода" placeholder="Название перевода" autocomplete="off" maxlength="120" value="' + esc(p.tr) + '">') + '</div>' : '') + (v ? '<div class="v"' + LA(p.lang) + '>' + v + '</div>' : '') + '</div>';
    }).join('');
  }
  /* Место, введённое вручную: книга, глава, стихи и номер каждого стиха — поля */
  const mf = (f, label, ph, v, w) => '<input data-mf="' + f + '" aria-label="' + label + '" placeholder="' + ph + '" autocomplete="off"' + (w ? ' class="' + w + '"' : '') + ' maxlength="80" value="' + esc(v) + '">';
  const MAN = p => mine ? mf('book', 'Книга', 'Книга', p.book) + mf('chapter', 'Глава', 'Глава', p.chapter, 'n') + mf('vs', 'Стихи', 'Стихи', p.vs, 'n vs') + '<button type="button" class="mini tr" data-tr aria-label="Перевод: Свой">Свой</button>'
    : '<span class="rt">' + esc(manualRef({ mBook:p.book, mChapter:p.chapter, mVerses:p.vs }) || 'Место не\u00a0указано') + '</span>';
  const MY = (r, i) => { const v = r.verses[i]; return '<p class="vy my">' + (mine ? '<input class="vn" data-vn="' + i + '" aria-label="Номер стиха" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="№" value="' + esc(v.num) + '">' : '<i class="n">' + esc(v.num) + '</i>')
    + '<span class="y' + (v.text ? '' : ' e') + '" data-ph="Текст стиха"' + (mine ? ' contenteditable="true" role="textbox" data-y="' + i + '" aria-label="Стих ' + esc(v.num) + '"' : '') + '>' + rtxt(v) + '</span></p>'; };
  /* Шапка места: название и перевод */
  function header(r, rs){
    const t = '<span class="l">' + esc(olTrName(r.lang)) + '</span><span class="s">' + esc(olTrShort(r.lang)) + '</span>', nm = esc(r.chapter ? olRef(r) : olRef(r) ? olRef(r) + '\u00a0— глава не\u00a0выбрана' : 'Место не\u00a0выбрано');
    return mine ? '<button type="button" class="rt" data-ed aria-label="Изменить место: ' + nm + '">' + nm + '</button>' + rs + '<button type="button" class="mini tr" data-tr aria-label="Перевод: ' + esc((LANGS[r.lang] || {}).label || r.lang) + '">' + t + '</button>'
      : '<span class="rt">' + nm + '</span><span class="mini tr">' + t + '</span>';
  }
  const L = k => '<div class="hl"><i></i>' + (mine ? '<button type="button" class="lx" data-line="' + k + '" tabindex="-1" aria-label="Убрать линию"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>' : '') + '</div>';
  const CX = r => r.cx.replace(/\u0001(\d+)\u0001/g, (m, i) => r.verses[i].tx ? P(r, +i) : Y(r, +i)).replace(/\u0002(\d+)\u0002/g, (m, k) => L(+k));
  function inner(r){
    if (r.type === 'text') return X(r);
    const name = OL_KINDS[r.type] || 'Строка';
    let a, b = '';
    if (r.ps) return '<div class="box ps">' + PS(r) + (mine ? '<button type="button" class="rm" data-rm tabindex="-1" aria-label="Удалить: писание">' + CROSS + '</button>' : '') + '</div>';
    if (r.type === 'splash') a = mine ? '<button type="button" class="fix">Заставка</button>' : '<span class="fix">Заставка</span>';
    else if (r.cx !== undefined && r.type === 'thesis') a = '<div class="pts"' + N + '>' + CX(r) + '</div>';
    else if (r.type === 'scripture' && r.k) return '<div class="box"><div class="cut">' + (mine ? '<button type="button" data-cut aria-label="Убрать деление">×</button>' : '') + '</div><div class="v"' + LA(r.lang) + '>' + VY(r) + '</div></div>';
    else if (r.type === 'scripture'){
      if (bar.ed === r.id) return '<div class="box op"><div class="bar" tabindex="0" role="group" aria-label="Место Писания"></div><div class="v"></div></div>';
      a = header(r, ctx.cut ? RS : '');
      b = '<div class="v"' + LA(r.lang) + '>' + VY(r) + '</div>';
    }
    else if (isTxt(r)) a = X(r);
    else a = '<span class="fix">' + esc(r.text || name) + '</span>';   // вид строки из новой версии: показать, что есть, и не трогать
    if (TIC[r.type]) a = '<svg class="tic" viewBox="0 0 24 24" role="img" aria-label="' + name + '"' + N + '>' + ICO[r.type] + '</svg>' + a;
    if (r.cx !== undefined){}
    else if (r.type === 'quote') b = mine ? '<div class="auth"' + N + '><div class="aus"><div class="au">' + inp(r, 'first', 'Имя') + inp(r, 'last', 'Фамилия') + '</div><div class="au cp">' + inp(r, 'caption', 'Подпись') + '</div></div></div>'
      : r.first || r.last || r.caption ? '<div class="auth"><p class="sig">' + esc(r.first) + ' <b class="up">' + esc(r.last) + '</b></p>' + (r.caption ? '<p class="sig cp">' + esc(r.caption) + '</p>' : '') + '</div>' : '';
    if (r.type === 'image' && (mine || (r.note || '').trim())){   // комментарий: значок справа, поле открывается и сворачивается
      const on = noteOn.has(r.id), has = !!(r.note || '').trim();
      a += '<button type="button" class="mini cmb' + (has ? ' has' : '') + '" data-note' + N + ' aria-label="Комментарий" aria-expanded="' + on + '">' + NOTE + '</button>';
      if (on) b = mine ? '<div class="cm"' + N + '><textarea data-f="note" rows="1" aria-label="Комментарий" placeholder="Комментарий" maxlength="4000">' + esc(r.note || '') + '</textarea></div>' : '<p class="cm">' + esc(r.note) + '</p>';
    }
    if (r.type === 'image'){
      const busy = busyPic.has(r.id), has = !!(r.imageId || r.file), on = !busy && !!r.imageId && !badPic.has(r.imageId);
      if (r.many || !ctx.clip()){}   // рядом стоит сам слайд — картинку ставят на нём; картинок несколько — какую менять, видно только там
      else if (mine) a += '<button type="button" class="mini clip' + (on ? ' on' : '') + (busy ? ' busy' : '') + '" data-file' + N + (busy ? ' disabled' : '') + ' aria-label="' + (busy ? 'Загружаю…' : has ? 'Заменить файл' : 'Прикрепить файл') + '">' + CLIP + '</button>';
      else if (on && ctx.clip()) a += '<span class="mini clip on" role="img" aria-label="Файл прикреплён">' + CLIP + '</span>';
      if (r.imageId && !ctx.pics){}
      else if (r.imageId) b = '<div' + N + '>' + (badPic.has(r.imageId) ? '<p class="fnm">' + esc(r.file || 'Картинка') + '</p>' : '<img class="pic" data-pic="' + esc(r.imageId) + '" alt="' + esc(r.text || 'Картинка') + '" style="aspect-ratio:' + (r.w || 16) + '/' + (r.h || 9) + ';width:min(100%,' + (r.w || 640) + 'px)">') + '</div>';
      else if (r.file) b = '<p class="fnm"' + N + '>' + esc(r.file) + '</p>';
    }
    (r.extra || []).forEach(t => { b += '<p class="fnm"' + N + '>' + esc(t) + '</p>'; });
    a = (r.type === 'note' ? '<div class="ntag" data-l="Оператору"' + N + '><svg viewBox="0 0 24 24" aria-hidden="true">' + ICO.note + '</svg></div>' : '') + '<div class="row">' + a + '</div>';
    return '<div class="box">' + a + b + (!mine ? ''   // справа — только крестик, и только в правке
      : '<button type="button" class="rm" data-rm tabindex="-1"' + N + ' aria-label="Удалить: ' + (r.type === 'note' ? 'заметка оператору' : name.toLowerCase()) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>') + '</div>';
  }
  const cls = (r, n) => 'ln ' + (r.type === 'text' ? 't' : CLS[r.type] || 'un') + (r.k ? ' cont' : '') + (r.of && n && n.k && n.of === r.of ? ' join' : '') + (r.type === 'scripture' && mine && grpOf(r) === hot ? ' hot' : '') + (r.id === marked ? ' sel' : '') + (r.id === cur ? ' cur' : '');
  /* «Горячее» место Писания — под мышью, а если её нет — с курсором: все его части сразу */
  const grpOf = r => r.of || r.id;
  function heat(){
    const c = over || (cur && row(cur) && row(cur).type === 'scripture' ? grpOf(row(cur)) : null); if (!R || c === hot) return;
    hot = c; for (const r of rows()) if (r.type === 'scripture'){ const n = el(r.id); if (n) n.classList.toggle('hot', mine && grpOf(r) === hot); }
  }
  function select(id){ if (marked === id || !R) return; const a = marked && el(marked), b = id && el(id); marked = id; if (a) a.classList.remove('sel'); if (b) b.classList.add('sel'); }
  /* hold — строка (true — текущая), которая должна остаться на экране на своём месте, что бы ни выросло над ней */
  function draw(hold){
    if (ctx.lang) R.lang = ctx.lang();
    if (!R) return;
    const hn = hold && el(hold === true ? cur || '' : hold), hy = hn && hn.getBoundingClientRect().top, top = W.scrollTop;
    const have = new Map(kids().map(n => [n.dataset ? n.dataset.id : '', n])), used = new Set();
    let p = C0;
    if (R.firstChild !== C0) R.prepend(C0);
    if (R.lastChild !== C1) R.append(C1);
    for (let j = 0; j < rows().length; j++){
      const r = rows()[j], html = inner(r); let n = have.get(r.id);
      if (!n){ n = document.createElement('div'); n.dataset.id = r.id; }
      used.add(n);
      if (n._h !== html){ n.innerHTML = html; n._h = html; n._x = null; }
      const c = cls(r, rows()[j + 1]); if (n.className !== c) n.className = c;
      const lock = mine && isle(r) ? 'false' : null;
      if (n.getAttribute('contenteditable') !== lock) lock ? n.setAttribute('contenteditable', lock) : n.removeAttribute('contenteditable');
      const want = p.nextSibling;
      if (want !== n) R.insertBefore(n, want);
      if (mine && ctx.fixed && r.type === 'scripture') paintFix(r, n);
      p = n;
    }
    kids().forEach(n => { if (!used.has(n)) n.remove(); });
    if (T && readX(T) !== o.title) T.innerHTML = txt(o.title);
    if (T) T.classList.toggle('e', !o.title);
    paintDate();
    if (bar.ed) bar.paint();
    if (W.scrollTop !== top) W.scrollTop = top;
    if (hn && hn.isConnected){ const d = hn.getBoundingClientRect().top - hy; if (d) W.scrollTop += d; }
    pics();
  }
  /* Лист уже такой, каким станет после правки: перерисовывать нечего */
  const sync = id => { id = baseOf(id); const n = el(id), r = row(id); if (n && r) n._h = inner(r); };
  const paintWho = () => { const l = D.querySelector('.by'); if (!l) return; l.textContent = olName(o) || (ctx.who && mine ? 'Автор' : ''); l.previousSibling.textContent = l.textContent ? ' · ' : ''; };
  function paintDate(){
    const l = D.querySelector('.dt'), s = olDay(o.date) || 'Дата'; if (!l || l.textContent === s) return;
    l.textContent = s; l.setAttribute('aria-label', 'Дата проповеди: ' + s);
  }
  function setDate(d){ if (!o || d === o.date) return; snap(); grp = null; o = Object.assign({}, o, { date:d }); paintDate(); changed(); }
  /* Картинки: на телефоне видна только скрепка — не качаем */
  const urls = new Map();
  function pics(){
    R.querySelectorAll('img[data-pic]:not([src])').forEach(im => {
      const id = im.dataset.pic; if (getComputedStyle(im).display === 'none') return;
      if (!urls.has(id)) urls.set(id, ctx.pics(id).then(p => p ? URL.createObjectURL(new Blob([p.bytes], { type:imgMime(p.bytes) })) : ''));
      urls.get(id).then(u => { if (u) im.src = u; else if (R && o){ badPic.add(id); draw(true); } }, () => { urls.delete(id); });
    });
  }

  /* ----- Курсор и выделение ----- */
  const readX = x => { let s = ''; (function w(p){ p.childNodes.forEach(n => { if (n.nodeType === 3) s += n.data; else if (n.nodeName === 'BR') s += '\n'; else w(n); }); })(x); if (x.lastChild && s.endsWith('\n') && lastBr(x)) s = s.slice(0, -1); return s.replace(/\u00a0/g, ' ').replace(/\u200b/g, ''); };
  const lastBr = x => { let n = x.lastChild; while (n && n.nodeName !== 'BR' && n.lastChild) n = n.lastChild; return !!n && n.nodeName === 'BR'; };
  const readR = x => { const t = readX(x); return { text:t, m:richNorm(richRead(x).m.slice(0, t.length)) }; };
  function offIn(x, node, k){   // сколько знаков от начала поля x до точки (node, k)
    let n = 0, done = false;
    (function w(p){
      if (done) return;
      if (p === node){ if (p.nodeType === 3) n += k; else for (let i = 0; i < k && i < p.childNodes.length; i++) w(p.childNodes[i]); done = true; return; }
      if (p.nodeType === 3) n += p.data.length; else if (p.nodeName === 'BR') n++; else p.childNodes.forEach(w);
    })(x);
    return n;
  }
  function pointAt(x, k){
    let last = null, res = null;
    (function w(p){ for (const n of p.childNodes){ if (res) return; if (n.nodeType === 3){ if (k <= n.data.length){ res = [n, k]; return; } k -= n.data.length; last = [n, n.data.length]; } else if (n.nodeName === 'BR'){ const i = [...p.childNodes].indexOf(n); if (k <= 0){ res = [p, i]; return; } k--; last = [p, i + 1]; } else w(n); } })(x);
    return res || (last && last[0].nodeType === 3 ? last : [x, x.lastChild && x.lastChild.nodeName === 'BR' ? x.childNodes.length - 1 : x.childNodes.length]);
  }
  function setCaret(x, k){ const p = pointAt(x, k), s = getSelection(); s.collapse(p[0], p[1]); }
  /* Точка выделения → { i: строка, off, x: внутри текста }. У островов off — 0 (перед) или 1 (после) */
  function point(node, k, end){
    if (!R.contains(node)) return null;
    const n = rows().length - 1, tail = { i:n, off:isTxt(rows()[n]) ? rows()[n].text.length : 1, x:false };
    if (C0.contains(node)) return { i:0, off:0, x:false };
    if (C1.contains(node)) return tail;
    if (node === R){
      k -= 1;   // C0
      if (end && k > 0){ const r = rows()[k - 1]; return r ? { i:k - 1, off:isTxt(r) ? r.text.length : 1, x:false } : tail; }
      return k <= n ? { i:Math.max(0, k), off:0, x:false } : tail;
    }
    const ln = (node.nodeType === 1 ? node : node.parentElement).closest('.ln'), i = ln ? at(ln.dataset.id) : -1;
    if (i < 0) return null;
    const r = rows()[i], x = ln.querySelector('.x');
    if (!isTxt(r) || !x) return { i, off:end ? 1 : 0, x:false };
    if (x.contains(node)) return { i, off:Math.min(offIn(x, node, k), r.text.length), x:true };
    const before = node.contains(x) ? k <= [...node.childNodes].findIndex(c => c.contains(x)) : !!(node.compareDocumentPosition(x) & 4);
    return { i, off:before ? 0 : r.text.length, x:false };
  }
  function sel(rg){
    const s = getSelection(); if (!rg){ if (!s.rangeCount) return null; rg = s.getRangeAt(0); }
    const a = point(rg.startContainer, rg.startOffset, false), col = rg.startContainer === rg.endContainer && rg.startOffset === rg.endOffset, b = col ? a : point(rg.endContainer, rg.endOffset, true);
    return a && b ? { a, b, col, x:a.x && b.x } : null;
  }
  /* Конспект начинается с заставки или Писания: там браузер не даёт ни удалять, ни печатать. Концы выделения переходят в текст, а wide помнит,
     что выделено на самом деле */
  let wide = null, drag = false;
  const same = (p, q) => p.i === q.i && p.off === q.off;
  function whole(){ const q = sel(); return q && wide && !q.col && same(q.a, wide.n.a) && same(q.b, wide.n.b) ? { a:wide.q.a, b:wide.q.b, col:false, x:true } : q; }
  function widen(q){
    if (drag || q.x || q.a.i || !isle(rows()[0])) return q;
    const a = rows().findIndex((r, i) => i >= q.a.i && i <= q.b.i && isTxt(r)); let b = q.b.i; while (b > a && !isTxt(rows()[b])) b--;
    if (a < 0) return q;
    const A = pointAt(xOf(rows()[a].id), 0), B = pointAt(xOf(rows()[b].id), b === q.b.i ? q.b.off : rows()[b].text.length);
    getSelection().setBaseAndExtent(A[0], A[1], B[0], B[1]);
    const n = sel(); wide = n && { q, n };
    return n || q;
  }
  /* Тройной щелчок выделяет строку вместе с началом следующей: следующая тут ни при чём */
  const trim = q => { if (q.b.i > q.a.i && q.b.off === 0){ const i = q.b.i - 1, r = rows()[i]; return { a:q.a, b:{ i, off:isTxt(r) ? r.text.length : 1, x:q.b.x } }; } return q; };

  function setCur(id){
    armed = null; id = id && baseOf(id);
    if (cur === id) return;
    const was = cur && row(cur);
    cur = id; grp = null;
    heat();
    if (ctx.onCur) ctx.onCur(id);
    D.querySelectorAll('.ln').forEach(n => n.classList.toggle('cur', n.dataset.id === id));
  }
  /* pos: число, 'end' или { f:'first' | 'last', off } — поле автора */
  /* Поле строки по имени; комментарий свёрнут — открыть */
  function fEl(id, f){ if (f === 'note' && !noteOn.has(id)){ noteOn.add(id); draw(); } const x = el(id).querySelector('[data-f="' + f + '"]'); if (x && f === 'note') growNote(x); return x; }
  function growNote(t){ t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
  function focus(id, pos, still){
    id = id && baseOf(id);
    if (id === 't'){ setCur(null); T.focus({ preventScroll:true }); setCaret(T, pos === 'end' ? o.title.length : pos || 0); car = { id:'t', off:pos === 'end' ? o.title.length : pos || 0 }; place(); return; }
    const r = row(id), n = el(id); if (!r || !n) return;
    setCur(id);
    const ys = mine && r.verses && pos !== null && typeof pos === 'object' && pos.y !== undefined ? [yEl(id, pos.y)] : r.verses && (pos === 'end' || r.k || r.type === 'thesis') ? [...n.querySelectorAll('.y[data-y]')] : [], yf = ys[pos === 'end' ? ys.length - 1 : 0];
    if (yf){
      const k = pos === 'end' || (pos && pos.off === 'end') ? readX(yf).length : (pos && pos.off) || 0;
      yf.focus({ preventScroll:true }); setCaret(yf, k); car = { id, g:grpOf(r), y:+yf.dataset.y, off:k };
    }
    else if (pos && pos.f){ const i = fEl(id, pos.f); if (i){ i.focus({ preventScroll:true }); const k = pos.off === 'end' ? i.value.length : pos.off || 0; i.setSelectionRange(k, k); car = { id, f:pos.f, off:k }; } }
    else if (isTxt(r)){
      const k = pos === 'end' ? r.text.length : Math.min(pos || 0, r.text.length);
      if (document.activeElement !== R) R.focus({ preventScroll:true });
      setCaret(n.querySelector('.x'), k); car = { id, off:k };
    }
    else { const b = n.querySelector('button.fix,button.rt,.bar') || n.querySelector('[data-mf],.y[data-y]'); if (b) b.focus({ preventScroll:true }); car = { id, off:0 }; }
    if (!still) see(id); place();
  }
  const caretRect = x => { const s = getSelection(); if (!s.rangeCount || !x || !x.contains(s.focusNode)) return null; const g = document.createRange(); g.setStart(s.focusNode, s.focusOffset); return g.getClientRects()[0] || nearRect(s.focusNode, s.focusOffset); };
  /* Safari места пустого диапазона порой не сообщает: берём букву рядом с курсором. Весь абзац вместо курсора не годится — длинный уедет к своему концу */
  function nearRect(n, k){
    if (n.nodeType !== 3) return null;
    const g = document.createRange(), at = (a, b) => { g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.height); };
    if (k < n.length && n.data[k] !== '\n'){ const r = at(k, k + 1)[0]; if (r) return r; }
    return k > 0 && n.data[k - 1] !== '\n' ? at(k - 1, k).pop() || null : null;
  }
  /* Где курсор на экране; null — неизвестно (длинный абзац, а движок места курсора не сообщил) */
  function spot(id){
    const n = id === 't' ? T : el(id); if (!n) return null;
    const f = document.activeElement, y = yAt(f), x = y ? y.f : xOf(id), r = (f !== R && !y && n.contains(f) && f.getBoundingClientRect()) || caretRect(x);
    if (r) return r;
    const b = (x || n).getBoundingClientRect();
    return b.height < 80 ? b : null;
  }
  /* Прокрутить ровно настолько, чтобы был виден курсор; если он виден — не трогать */
  function see(id){
    const r = spot(id), q = W.getBoundingClientRect(), w = row(id); if (!r) return;
    const low = q.bottom - (q.width >= 761 ? 8 : w && w.type === 'text' && !w.text ? 52 : 14);
    if (r.bottom > low) W.scrollTop += r.bottom - low; else if (r.top < q.top + 8) W.scrollTop -= q.top + 8 - r.top;
  }

  /* ----- Ряд вариантов в пустой строке и над выделением: лежит поверх листа, места не занимает ----- */
  const mark = n => {
    const b = [...O.children]; hi = n < 0 ? -1 : (n + b.length) % b.length; b.forEach((q, i) => q.classList.toggle('on', i === hi));
    const q = b[hi]; if (q){ if (q.offsetLeft < O.scrollLeft) O.scrollLeft = q.offsetLeft; else if (q.offsetLeft + q.offsetWidth > O.scrollLeft + O.clientWidth - 44) O.scrollLeft = q.offsetLeft + q.offsetWidth - O.clientWidth + 44; }
  };
  const edge = () => O.classList.toggle('end', O.scrollLeft + O.clientWidth >= O.scrollWidth - 2);
  function place(){   // пока ведут мышью, ряд над выделением не показываем: он вставал под курсор, и выделение на нём застревало
    if (!O || !mine) return;
    bars();
    const on = document.activeElement === R, r = cur && row(cur), pick = on && saved && !drag, empty = on && !pick && !armed && r && r.type === 'text' && !r.text && !comp && off !== cur && getSelection().isCollapsed;
    if (r && (r.text || r.type !== 'text')) off = null;
    if (pick || empty){
      const m = pick ? 'pick' : '', list = pick ? SOFT.filter(k => k !== 'scripture' || olRefIn(saved.text)) : ADD, key = m + list.length;
      if (O.dataset.m !== key){ hi = -1; O.dataset.m = key; O.className = m; O.scrollLeft = 0; O.innerHTML = list.map(k => '<button type="button" tabindex="-1" data-add="' + k + '">' + OL_KINDS[k] + '</button>').join(''); }
    }
    const was = O.hidden, id = pick ? 'pick' : cur;
    O.hidden = !(pick || empty);
    if (O.hidden || was || O.dataset.l !== id) mark(-1);
    if (O.hidden) return;
    if (was || O.dataset.l !== id) O.scrollLeft = 0;
    O.dataset.l = id || '';
    let y;
    if (pick){
      const g = getSelection().getRangeAt(0).getBoundingClientRect(), d = D.getBoundingClientRect(), q = W.getBoundingClientRect(), gap = (TOUCH ? 30 : 6) + (TOUCH && ctx.rich ? 48 : 0);   // на телефоне под выделением — ручки
      y = g.bottom - d.top + gap;
      if (g.bottom + gap + O.offsetHeight > q.bottom && g.top - q.top > O.offsetHeight + 60) y = g.top - d.top - O.offsetHeight - (TOUCH ? 56 : 8) - (ctx.rich && !TOUCH ? 50 : 0);
    } else y = el(cur).offsetTop;
    O.style.top = y + 'px';
    edge();
  }
  /* ----- Оформление: панель над выделенным ----- */
  function picked(){
    if (!ctx.rich || !R) return [];
    const y = yAt(document.activeElement);
    if (y){ const v = row(y.id).verses[y.i], p = selY(y); return v && p && p[1] > p[0] && v.text.slice(p[0], p[1]).trim() ? [{ r:Object.assign({ type:'verse' }, v), a:p[0], b:p[1], y }] : []; }
    let q = sel(); if (!q || q.col) return []; q = trim(q);
    return rows().slice(q.a.i, q.b.i + 1).map((r, k, a) => ({ r, a:k ? 0 : q.a.off, b:k === a.length - 1 ? q.b.off : isTxt(r) ? r.text.length : 0 })).filter(z => isTxt(z.r) && CAN_FMT[z.r.type] && z.b > z.a && z.r.text.slice(z.a, z.b).trim());
  }
  const all = (z, k) => z.every(({ r, a, b }) => { for (let i = a; i < b; i++) if (!/\s/.test(r.text[i]) && !(richBits((r.m || '')[i]) & RICH[k])) return false; return true; });
  function bars(){
    if (!F) return;
    const z = (document.activeElement === R || yAt(document.activeElement)) && !comp && !drag ? picked() : [];
    F.hidden = !z.length; if (F.hidden) return;
    const li = z.length === 1 && z[0].r.type === 'thesis';
    [...F.children].forEach(b => { const k = b.dataset.f; if (k === '•' || k === '1') b.hidden = !li; else if (RICH[k]) b.setAttribute('aria-pressed', String(all(z, k))); });
    const g = getSelection().getRangeAt(0).getBoundingClientRect(), d = D.getBoundingClientRect(), w = W.getBoundingClientRect(), up = !TOUCH && g.top - w.top > F.offsetHeight + 12;
    F.style.top = (up ? g.top - d.top - F.offsetHeight - 8 : g.bottom - d.top + (TOUCH ? 30 : saved ? 56 : 8)) + 'px';
    F.style.left = Math.max(w.left - d.left + 8, Math.min(w.right - d.left - F.offsetWidth - 8, g.left + g.width / 2 - d.left - F.offsetWidth / 2)) + 'px';
  }
  function format(k){
    const z = picked(); if (!z.length) return;
    const q = sel();
    if (!z[0].y){ snap(); grp = null; }
    let e = null;
    if (k === '•' || k === '1') e = list(z[0], k);
    else {
      const bit = RICH[k] || 0, off = k !== 'clear' && all(z, k);
      z.forEach(({ r, a, b }) => {
        const m = [...(r.m || '').padEnd(r.text.length, '0')];
        for (let i = a; i < b; i++) if (r.text[i] !== '\n') m[i] = (k === 'clear' ? 0 : off ? richBits(m[i]) & ~bit : richBits(m[i]) | bit).toString(32);
        const nm = richNorm(m.join(''));
        if (z[0].y) putY(z[0].y, { text:r.text, m:nm }, a, b); else up(r.id, { m:nm });
      });
      if (z[0].y) return;
    }
    const A = rows()[q.a.i].id, B = rows()[q.b.i].id;
    draw(); changed();
    const xa = xOf(A), xb = xOf(B); if (!xa || !xb) return;
    const p = pointAt(xa, e ? e[0] : q.a.off), t = pointAt(xb, e ? e[1] : q.b.off); getSelection().setBaseAndExtent(p[0], p[1], t[0], t[1]);
    place();
  }
  /* Список в тезисе: метка в начале каждой выделенной строки; у всех уже есть — убрать. Возвращает новое выделение */
  function list(z, k){
    const r = z.r, s = z.a ? r.text.lastIndexOf('\n', z.a - 1) + 1 : 0, n = r.text.indexOf('\n', Math.max(z.a, z.b - 1)), e = n < 0 ? r.text.length : n, out = [];
    const lines = r.text.slice(s, e).split('\n'), has = lines.filter(l => l.trim()).every(l => { const m = LIST.exec(l); return m && (m[1] === '•') === (k === '•'); });
    let p = s, num = 0;
    lines.forEach((l, i) => { const m = LIST.exec(l), t = part(r, p + (m ? m[0].length : 0), p + l.length); if (i) out.push({ text:'\n' }); if (!has && l.trim()) out.push({ text:k === '•' ? '• ' : ++num + '. ' }); out.push(t); p += l.length + 1; });
    const mid = glue(...out);
    up(r.id, glue(part(r, 0, s), mid, part(r, e)));
    return [s, s + mid.text.length];
  }

  /* Выделенное, из которого можно сделать слайд: только обычный текст */
  function pickable(q){
    if (!q || q.col) return null;
    q = trim(q);
    const pt = rows().slice(q.a.i, q.b.i + 1);
    if (!pt.length || pt.some(r => r.type !== 'text')) return null;
    const x = trimX(glue(...pt.flatMap((r, k) => (k ? [{ text:'\n' }] : []).concat(part(r, k ? 0 : q.a.off, k === pt.length - 1 ? q.b.off : undefined)))), true, true);
    return x.text ? { a:q.a, b:q.b, text:x.text, x } : null;
  }

  /* ----- Правка строк ----- */
  function add(k){
    if (saved){
      const q = saved, i = q.a.i, A = rows()[i], B = rows()[q.b.i]; saved = null; let n, land;
      const foc = () => (off = land.text ? null : land.id, land.id);   // слайд готов: курсор — в текст под ним
      if (k === 'scripture'){
        const p = olRefIn(q.text); if (!p) return;
        act(() => { splice(q.b.i + 1, 0, n = olRow(k, { lang:bar.lastTr() })); land = textAfter(q.b.i + 1); }, foc);
        bar.fromText(n.id, p);
        return;
      }
      act(() => {
        const head = trimX(part(A, 0, q.a.off), true, true), tail = trimX(part(B, q.b.off), true, true);
        n = olRow(k, fits(k, q.x));
        splice.apply(null, [i, q.b.i - i + 1].concat([head.text && Object.assign({}, A, head), n, tail.text && olRow('text', tail)].filter(Boolean)));
        land = textAfter(at(n.id));
      }, foc);
      return;
    }
    const id = cur, i = at(id); if (i < 0) return;
    if (k === 'scripture'){ if (ctx.step) group('ref', id); else snap(); grp = null; setRows(rows().map(r => r.id === id ? olRow(k, { id, lang:bar.lastTr() }) : r)); changed(); grp = { k:'ref|' + id, t:0 }; bar.open(id); grp = { k:'ref|' + id, t:0 }; return; }
    let foc = id;
    act(() => {
      splice(i, 1, olRow(k, { id }));
      if (k === 'splash'){ const n = textAfter(i); foc = n.id; off = n.text ? null : n.id; }
      if (k === 'thesis' && (rows()[i + 1] || {}).type !== 'text') textAfter(i);   // Enter в тезисе — новая строка, поэтому строка под ним нужна сразу
    }, () => foc);
  }
  /* Слайд закончен: курсор — в начало текста под ним, текста нет — новая строка. Ряд вариантов в пустой строке сам не открывается (off):
     его открывают Enter или касание этой строки. После названия (id === 't') ряд виден: это начало конспекта, а не конец слайда */
  function after(id){
    const i = id !== 't' ? at(id) : rows()[0].type === 'splash' ? 0 : -1, n = rows()[i + 1],   // после названия — первая строка; конспект открывает заставка — строка под ней
      hide = m => { off = id === 't' || m.text ? null : m.id; return m.id; }; let m;
    if (n && n.type === 'text') focus(hide(n)); else act(() => { m = textAfter(i); }, () => hide(m));
  }
  function enter(p){
    const r = rows()[p.i], i = p.i, k = p.off;
    if (!isTxt(r)){ after(r.id); return; }
    if (r.type === 'thesis'){ newline(p); return; }
    if (r.type === 'text'){
      if (!r.text){ off = null; place(); return; }
      let n = olRow('text');
      if (!k){ act(() => splice(i, 0, n), () => n.id); return; }
      act(() => { n = Object.assign(n, trimX(part(r, k), true, false)); splice(i, 1, Object.assign({}, r, trimX(part(r, 0, k), false, true)), n); }, () => n.id);
      return;
    }
    if (r.type === 'quote'){ focus(r.id, { f:'first', off:'end' }); return; }
    after(r.id);
  }
  function newline(p){
    const r = rows()[p.i], s = p.off ? r.text.lastIndexOf('\n', p.off - 1) + 1 : 0, m = ctx.rich && r.type === 'thesis' ? LIST.exec(r.text.slice(s, p.off)) : null;
    if (m && m[0].length === p.off - s){ act(() => up(r.id, glue(part(r, 0, s), part(r, p.off))), () => r.id, s); return; }   // пустой пункт: список закончен
    if (ctx.step && r.type === 'thesis' && p.off && p.off === r.text.length && r.text[p.off - 1] === '\n'){ act(() => up(r.id, part(r, 0, p.off - 1))); after(r.id); return; }   // второй Enter подряд: тезис закончен
    const t = '\n' + (m ? m[1] === '•' ? '• ' : parseInt(m[1], 10) + 1 + '. ' : '');
    act(() => up(r.id, glue(part(r, 0, p.off), { text:t }, part(r, p.off))), () => r.id, p.off + t.length);
  }
  function toText(id){
    const u = subOf(id); if (u){ bar.stop(); ctx.dropPlace(u.id, u.k, true); return; }   // место внутри блока: вместо него — снова пустая строка
    const r = row(id), n = olRow('text', ctx.step ? {} : { id }); if (r.k) return;   // часть отрывка: убирают деление, а не строку
    if (baseOf(bar.ed) === id) bar.stop();
    act(() => { splice(at(id), 1, n); rest(r); }, () => n.id);
  }
  const rest = r => { if (r.of) setRows(rows().filter(x => x.of !== r.of)); };   // место удалили — и все его части
  function drop(id){
    const i = at(id), here = D.contains(document.activeElement) && document.activeElement !== T;
    const r = row(id);
    act(() => { if (baseOf(bar.ed) === id) bar.stop(); splice(i, 1); rest(r); if (cur === id) cur = null; if (rows().length < 2) splice(1, 0, olRow('text')); });
    if (here && !cur){ const n = rows()[i] || rows()[i - 1]; if (isTxt(n)) focus(n.id, rows()[i] ? 0 : 'end'); }
  }
  /* Backspace в начале строки */
  function back(i){
    const r = rows()[i], p = rows()[i - 1];
    if (!p) return;
    if (r.type !== 'text'){ if (!r.text && !more(r)) toText(r.id); return; }
    if (p.type === 'text'){ const n = p.text.length; act(() => splice(i - 1, 2, Object.assign({}, p, glue(p, r))), () => p.id, n); return; }
    if (TOUCH && isle(p)){   // заставка и Писание поля не имеют: фокус ушёл бы, и клавиатура закрылась. Первое нажатие выделяет, второе удаляет
      if (p.k) return;
      if (armed === p.id){ armed = null; act(() => { splice(i - 1, 1); rest(p); }, () => r.id); }
      else { armed = p.id; el(p.id).classList.add('cur'); O.hidden = true; }
      return;
    }
    if (!r.text && i < rows().length - 1) act(() => splice(i, 1), () => p.id, 'end'); else focus(p.id, 'end');
  }
  /* Delete в конце строки */
  function forward(i){
    const r = rows()[i], n = rows()[i + 1];
    if (!n) return;
    if (r.type === 'text' && n.type === 'text'){ const k = r.text.length; act(() => splice(i, 2, Object.assign({}, r, glue(r, n))), () => r.id, k); }
    else if (r.type === 'text' && !r.text) act(() => splice(i, 1), () => n.id);
    else if (n.type === 'text' && !n.text && i + 2 < rows().length) act(() => splice(i + 1, 1), () => r.id, 'end');
    else if (!TOUCH) focus(n.id);
  }
  /* Удалить от точки до точки, через любые строки */
  function cut(q){
    q = trim(q);
    let a = q.a, b = q.b; const ra = rows()[a.i], rb = rows()[b.i], out = [];
    let m;
    if (a.i === b.i && isTxt(ra)) m = Object.assign({}, ra, glue(part(ra, 0, a.off), part(ra, b.off)));
    else {
      const ta = isTxt(ra) ? part(ra, 0, a.off) : { text:'' }, tb = isTxt(rb) ? part(rb, b.off) : { text:'' };
      if (isle(ra) && a.off) out.push(ra);
      m = ta.text ? Object.assign({}, ra, fits(ra.type, glue(ta, tb))) : tb.text ? Object.assign({}, rb, tb) : olRow('text', ctx.step ? {} : { id:isTxt(ra) ? ra.id : isTxt(rb) ? rb.id : uid() });   // в «Тексте» id слайда — это его блок: строке текста он не достаётся
    }
    out.push(m);
    if (b.i > a.i && isle(rb) && !b.off) out.push(rb);
    const k = isTxt(ra) && m.id === ra.id ? a.off : 0;
    saved = null;
    act(() => splice.apply(null, [a.i, b.i - a.i + 1].concat(out)), () => m.id, k);
    return { i:at(m.id), off:Math.min(k, m.text.length), x:true };
  }
  /* typed — набрано с клавиатуры: оформление — как у буквы слева */
  function insert(p, s, typed){
    s = s.replace(/\u00a0/g, ' ');
    const r = rows()[p.i];
    if (isTxt(r)) act(() => up(r.id, glue(part(r, 0, p.off), { text:s, m:typed && p.off && r.m ? r.m[p.off - 1].repeat(s.length) : '' }, part(r, p.off))), () => r.id, p.off + s.length);
    else { const n = olRow('text', { text:s }); act(() => splice(p.i + 1, 0, n), () => n.id, 'end'); }
  }
  /* Вставка: из Word, Telegram и Google Docs — чистый текст, абзац — строка */
  const clean = s => String(s || '').replace(/\r\n?|[\u2028\u2029\u0085\v\f]/g, '\n').replace(/[\u00a0\t\u202f]/g, ' ').replace(/[\u200b\u00ad\ufeff\u0000-\u0009\u000e-\u001f]/g, '').split('\n').map(x => x.trim()).filter(Boolean);
  function paste(s){
    const p = clean(s); if (!p.length) return;
    const q = whole(); if (!q) return;
    const at0 = q.col ? q.a : cut(q), r = rows()[at0.i];
    if (r.type === 'thesis' && isTxt(r)){ const t = p.join('\n'); if (lines(r, 0, glue(part(r, 0, at0.off), { text:t }, part(r, at0.off)), p, at0.off + t.length)) return; }
    if (!isTxt(r) || (r.type !== 'text' && p.length > 1) || p.length === 1){ insert(at0, p.join(r.type === 'thesis' || !isTxt(r) ? '\n' : ' ')); return; }
    const o2 = p.slice(1).map(t => olRow('text', { text:t })), l = o2[o2.length - 1], n = l.text.length;
    Object.assign(l, glue(l, part(r, at0.off)));
    act(() => splice.apply(null, [at0.i, 1, Object.assign({}, r, glue(part(r, 0, at0.off), { text:p[0] }))].concat(o2)), () => l.id, n);
  }
  /* Своё, скопированное из листа: слайды остаются слайдами */
  function pasteRows(json){
    let a; try { a = JSON.parse(json); } catch(e){ return false; }
    if (!a || !Array.isArray(a.rows) || !a.rows.length) return false;
    const q = whole(); if (!q) return false;
    const p = q.col ? q.a : cut(q), r = rows()[p.i], list = (ctx.unpack ? ctx.unpack(a.rows, a.id === ctx.id) : a.rows).map(x => { const n = normRow(Object.assign({}, x, { id:uid() })); if (n.imageId && a.id !== ctx.id && !ctx.unpack) n.imageId = ''; return n; }), l = list[list.length - 1];
    if (!l) return false;
    act(() => {
      if (r.type !== 'text'){ splice.apply(null, [p.i + 1, 0].concat(list)); return; }
      const head = part(r, 0, p.off), tail = part(r, p.off);
      splice.apply(null, [p.i, 1].concat([head.text && Object.assign({}, r, head)].concat(list, [tail.text && olRow('text', tail)]).filter(Boolean)));
    }, () => l.id, 'end');
    return true;
  }
  /* Выделенное через несколько строк — текстом; кнопки листа в него не попадают */
  function copyOut(e, q){
    q = trim(q);
    const pt = rows().slice(q.a.i, q.b.i + 1).map((r, k, a) => isTxt(r) ? Object.assign({}, r, part(r, k ? 0 : q.a.off, k === a.length - 1 ? q.b.off : undefined)) : r);
    if (pt.length < 2) return false;
    e.clipboardData.setData('text/plain', pt.map(r => r.type === 'splash' ? '' : r.cx !== undefined ? ctx.plain(r) : r.type === 'scripture' ? (r.k ? [] : [olRef(r)]).concat((r.vs ? r.verses.slice(r.vs[0], r.vs[1]) : r.verses).map(v => v.text)).join('\n') : [r.text, [r.first, r.last].filter(Boolean).join(' '), r.caption, r.note].filter(Boolean).join('\n')).filter((s, i) => s || pt[i].type === 'text').join('\n'));
    e.clipboardData.setData('application/x-crosspect-rows', JSON.stringify({ id:ctx.id, rows:ctx.pack ? ctx.pack(pt) : pt }));
    e.preventDefault();
    return true;
  }
  /* ----- Имена из фотобанка, пока печатают автора цитаты. Выбрали — имя, фамилия и подпись из банка ----- */
  let SG = null;
  function suggest(id, input){
    const close = () => { if (SG){ SG.box.remove(); SG = null; } };
    if (!ctx.authors) return;
    ctx.authors(id, input.value).then(list => {
      close(); if (!R || document.activeElement !== input || !list.length) return;
      let hi = -1; const pick = p => { close(); ctx.author(id, p); if (row(id)) focus(id, { f:'caption', off:'end' }); };
      const box = h('div', { class:'sg', role:'listbox', 'aria-label':'Авторы из фотобанка', contenteditable:'false' }, list.map(p => h('button', { type:'button', role:'option', tabindex:'-1', onmousedown:e => e.preventDefault(), onclick:e => { e.stopPropagation(); pick(p); } },
        h('b', { text:[p.first, p.last].filter(Boolean).join(' ') }), p.caption ? h('span', { text:p.caption }) : null)));
      D.append(box); const a = input.closest('.auth').getBoundingClientRect(), d = D.getBoundingClientRect(); box.style.left = a.left - d.left + 'px'; box.style.top = input.closest('.au').getBoundingClientRect().bottom - d.top + 4 + 'px';
      const mark = n => { hi = (n + list.length) % list.length; [...box.children].forEach((x, i) => x.classList.toggle('on', i === hi)); };
      SG = { box, close, key(e){
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); mark(hi + (e.key === 'ArrowDown' ? 1 : hi < 0 ? 0 : -1)); return true; }
        if (e.key === 'Enter' && hi >= 0){ e.preventDefault(); pick(list[hi]); return true; }
        if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); close(); return true; }
        return false;
      } };
      input.addEventListener('blur', () => setTimeout(close), { once:true });
    });
  }

  /* ----- Картинка: сжимает и хранит форма (ctx.file) ----- */
  async function picture(f, id){
    if (!f || !row(id)) return;
    const c = ctx;
    if (row(id).type !== 'image'){ const n = olRow('image'); act(() => splice(at(id), 1, n), () => n.id); id = n.id; }
    busyPic.add(id); draw(true);
    try { await c.file(id, f); } finally { if (ctx === c){ busyPic.delete(id); draw(true); } }
  }

  /* Ссылки в описании видео: пока печатают, узлы обновляются, только если сама ссылка появилась, изменилась или кончилась */
  function relink(x, t){
    if (comp) return;
    const d = document.createElement('div'), sig = n => [...n.querySelectorAll('a')].map(a => a.textContent + '\n' + a.getAttribute('href')).join('\n'); d.innerHTML = linkHTML(t);
    if (sig(d) === sig(x)) return;
    const s = getSelection(), k = s.rangeCount && x.contains(s.anchorNode) ? offIn(x, s.anchorNode, s.anchorOffset) : -1;
    x.innerHTML = d.innerHTML + (!t || t.endsWith('\n') ? '<br>' : '');
    if (k >= 0) setCaret(x, k);
  }
  /* ----- Чтение листа обратно в модель: после ввода браузером ----- */
  function reconcile(){
    const list = kids(), a = rows();
    let ok = list.length === a.length;
    for (let i = 0; ok && i < a.length; i++) ok = list[i].dataset && list[i].dataset.id === a[i].id && (!isTxt(a[i]) || !!list[i].querySelector('.x'));
    if (ok){
      let hit = null;
      for (let i = 0; i < a.length; i++){
        if (!isTxt(a[i])) continue;
        const x = list[i].querySelector('.x'), fm = ctx.rich && CAN_FMT[a[i].type];
        if (fm){ const raw = x.innerHTML; if (list[i]._x === raw) continue; list[i]._x = raw; }
        const z = fm ? readR(x) : { text:readX(x) }, t = z.text;
        if (t === a[i].text && (!fm || z.m === (a[i].m || ''))) continue;
        if (!hit) group(t.length < a[i].text.length ? 'del' : 'ins', a[i].id);
        hit = a[i].id;
        up(hit, z);
        if (!x.firstChild) x.append(document.createElement('br'));
        x.classList.toggle('e', !t);
        if (a[i].type === 'video') relink(x, t);
        sync(hit);
      }
      if (hit){ changed(); if (cur !== hit) setCur(hit); }
      return;
    }
    /* Браузер сам склеил или удалил строки (событие было не отменить): собираем заново по тому, что осталось на листе */
    const q = getSelection(), n0 = q.rangeCount ? q.anchorNode : null, out = [], known = new Set(); let foc = null;
    snap(); grp = null;
    for (const n of list){
      const r = n.dataset && a.find(z => z.id === n.dataset.id);
      if (r && isle(r)){ out.push(r); known.add(r.id); continue; }
      const x = n.nodeType === 1 && (n.querySelector('.x') || n), z = x ? (ctx.rich && (!r || CAN_FMT[r.type]) ? readR(x) : { text:readX(x) }) : { text:n.data || '' }, t = z.text;
      if (r && !known.has(r.id)){ out.push(Object.assign({}, r, z)); known.add(r.id); } else if (t.trim()) out.push(olRow('text', z)); else continue;
      if (n0 && n.contains(n0)) foc = { id:out[out.length - 1].id, off:x && x.contains(n0) ? offIn(x, n0, q.anchorOffset) : 'end' };
    }
    if (!out.length || (out.length === 1 && !isTxt(out[0]))) out.push(olRow('text'));
    setRows(out); [...R.childNodes].forEach(n => { n._h = null; });
    C0.replaceChildren(document.createElement('br')); C1.replaceChildren(document.createElement('br'));
    draw(); changed();
    foc = foc || { id:out[Math.min(1, out.length - 1)].id, off:'end' }; if (row(foc.id)) focus(foc.id, foc.off);
  }

  /* ----- События ----- */
  function onBefore(e){
    const y = yAt(e.target); if (y){ beforeY(e, y); return; }
    if (e.target === T){
      const t = e.inputType;
      if (t === 'insertParagraph' || t === 'insertLineBreak' || (e.data && /^\n$/.test(e.data))){ e.preventDefault(); after('t'); }
      else if (/^format|^history|Drop$|Drag$/.test(t)){ e.preventDefault(); if (t === 'historyUndo') undo(); else if (t === 'historyRedo') redo(); }
      else if (/^insert/.test(t) && !e.isComposing && o.title.length >= 300 && getSelection().isCollapsed) e.preventDefault();
      return;
    }
    if (e.target !== R) return;
    const t = e.inputType, no = () => e.preventDefault(), fk = { formatBold:'b', formatItalic:'i', formatUnderline:'u' }[t];
    if (fk && ctx.rich){ no(); format(fk); return; }
    if (/^format/.test(t) || t === 'insertFromDrop' || t === 'deleteByDrag'){ no(); return; }
    if (t === 'historyUndo'){ no(); undo(); return; }
    if (t === 'historyRedo'){ no(); redo(); return; }
    const data = e.data != null ? e.data : e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
    if (/^insertFrom(Paste|Yank)/.test(t)){ no(); paste(data); return; }
    if (!e.cancelable) return;   // составной ввод Android: разберётся reconcile
    const q = whole(); if (!q) return;
    const many = q.a.i !== q.b.i;
    { const r = rows()[q.a.i];   // название картинки — имя файла: без запрещённых знаков и не длиннее, чем в «Настройках слайдов»
      if (!many && r.type === 'image' && /^insert(Text|Composition)/.test(t) && data && data !== '\n' && (data.replace(BAD_CHARS, '') !== data || (q.col && r.text.length >= slidesCfg().names.maxLength))){ no(); return; } }
    { const r = rows()[q.a.i], k = Math.min(q.a.off, (r.text || '').length); if (t === 'insertText' && data && !/\n/.test(data) && !e.isComposing && q.col && ctx.rich && isTxt(r) && capNext(r, k)){ no(); act(() => up(r.id, glue(part(r, 0, k), UPS(data), part(r, k))), () => r.id, k + data.length); return; } }
    if (t === 'insertParagraph' || t === 'insertLineBreak' || (t === 'insertText' && /^\r?\n$/.test(data))){
      no();
      const p = q.col ? q.a : cut(q);
      /* На iPhone после точки «заглавная» включена сама, и Enter приходит как Shift+Enter: на касании это всегда новая строка листа */
      if (!TOUCH && isTxt(rows()[p.i]) && (shift || t === 'insertLineBreak')) newline(p); else enter(p);
      return;
    }
    if (/^delete/.test(t)){
      if (!q.col){ if (many || !q.x){ no(); cut(q); } return; }
      const r = rows()[q.a.i], fwd = /Forward/.test(t);
      if (!isTxt(r)){ no(); if (q.a.i) toText(r.id); return; }
      if (!fwd && !q.a.off){ no(); back(q.a.i); return; }
      if (fwd && q.a.off >= r.text.length){ no(); forward(q.a.i); return; }
      const g = e.getTargetRanges && e.getTargetRanges()[0];
      if (g){ const z = sel({ startContainer:g.startContainer, startOffset:g.startOffset, endContainer:g.endContainer, endOffset:g.endOffset }); if (z && z.a.i !== z.b.i){ no(); cut(fwd ? { a:q.a, b:{ i:q.a.i, off:r.text.length } } : { a:{ i:q.a.i, off:0 }, b:q.a }); } }
      return;
    }
    if (!q.col && many){ no(); insert(cut(q), data || '', true); return; }
    if (/\n/.test(data)){ no(); paste(data); return; }
    if (!q.x && data){ no(); insert(q.a, data, true); return; }
    if (data === ' ' && q.col && ctx.rich && rows()[q.a.i].type === 'thesis'){   // «- » в начале строки — пункт списка
      const r = rows()[q.a.i], s = q.a.off ? r.text.lastIndexOf('\n', q.a.off - 1) + 1 : 0;
      if (/^[-*]$/.test(r.text.slice(s, q.a.off))){ no(); act(() => up(r.id, glue(part(r, 0, s), { text:'• ' }, part(r, q.a.off))), () => r.id, s + 2); }
    }
  }
  /* Enter в стихе — к следующему, в конце места — пустая строка внутри блока; у места, разделённого по стихам, — сразу в текст проповеди */
  function enterY(y){
    const r = row(y.id), v = r.verses[y.i]; if (v.tx){ enterP(y); return; }
    const p = r.ps && r.ps.find(p => !p.line && !p.tx && y.i >= p.a && y.i < p.b);
    if (p && p.man){ const q = selY(y); if (!v.text && y.i > p.a && y.i === p.b - 1) ctx.manual(r.id, p.k, 'drop', y.i - p.a); else if (q && q[0] === v.text.length && y.i + 1 < p.b && !r.verses[y.i + 1].text) goY(y, 1); else if (q) ctx.manual(r.id, p.k, 'split', y.i - p.a, part(v, 0, q[0]), part(v, q[1])); return; }
    if (y.i + 1 < (p ? p.b : r.vs ? r.vs[1] : r.verses.length)) goY(y, 1); else if (r.of || !ctx.more) after(y.id); else ctx.more(r.id, p ? p.k : 0);
  }
  /* Backspace в начале поля: перед ним линия — убрать её, поле пустое — убрать его; стих, введённый вручную, соединить с прежним */
  function backP(y, r){
    const j = r.ps.findIndex(p => p.tx && p.n === y.i), prev = r.ps[j - 1];
    if (j < 0){ const p = r.ps.find(p => p.man && y.i > p.a && y.i < p.b); if (p) ctx.manual(r.id, p.k, 'join', y.i - p.a); return; }
    if (prev && prev.line){ ctx.unline(r, prev.k); return; }
    if (!r.verses[y.i].text && y.i){ goY(y, -1); return; }   // пустая строка исчезнет сама, как только из неё ушли
    if (!r.verses[y.i].text) focus(r.id, 0);
  }
  /* Ушли из пустой строки внутри места — её больше нет. Пока нажата кнопка мыши — ждём: иначе строки поехали бы под указателем */
  let held = false;
  document.addEventListener('pointerdown', () => { held = true; }, true);
  ['pointerup', 'pointercancel'].forEach(n => document.addEventListener(n, () => setTimeout(() => { held = false; }, 30), true));
  function leave(id, f){
    const r = row(id); if (!r || !r.ps || !ctx.tidy || !f.dataset || f.dataset.y === undefined) return;
    const v = r.verses[+f.dataset.y]; if (!v || !v.tx || v.text.trim()) return;
    const go = () => { if (!R || !row(id)) return; if (held){ setTimeout(go, 30); return; } const a = document.activeElement; if (a === f || (a && a.closest && a.closest('.ln') === ln(id) && yAt(a) && !row(id).verses[yAt(a).i].text.trim() && row(id).verses[yAt(a).i].tx)) return; if (bar.ed && baseOf(bar.ed) === id) return; ctx.tidy(id); };
    setTimeout(go);
  }
  /* Строка кончалась заглавными («АА»), Enter — первая буква новой тоже заглавная: дальше отметку продолжает сам браузер */
  const capNext = (x, a) => a > 1 && x.text[a - 1] === '\n' && (a === x.text.length || x.text[a] === '\n') && !!(richBits((x.m || '')[a - 2]) & RICH.up), UPS = s => ({ text:s, m:RICH.up.toString(32).repeat(s.length) });
  function beforeY(e, y){
    const t = e.inputType, no = () => e.preventDefault(), fk = { formatBold:'b', formatItalic:'i', formatUnderline:'u' }[t], data = e.data != null ? e.data : e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
    if (fk){ no(); format(fk); return; }
    if (t === 'historyUndo'){ no(); undo(); return; }
    if (t === 'historyRedo'){ no(); redo(); return; }
    if (/^format/.test(t) || t === 'insertFromDrop' || t === 'deleteByDrag'){ no(); return; }
    if (/^insertFrom(Paste|Yank)/.test(t)){ no(); pasteY(y, data); return; }
    if (!e.cancelable) return;
    if (t === 'insertParagraph' || t === 'insertLineBreak' || (t === 'insertText' && /^\r?\n$/.test(data))){ no(); enterY(y); return; }
    const q = selY(y); if (!q){ no(); return; }
    if (/^delete/.test(t)){   // край стиха или части: соседнюю не трогаем; перед частью тезиса линия — убирается она
      if (q[0] === q[1] && (/Forward/.test(t) ? q[0] >= row(y.id).verses[y.i].text.length : !q[0])){ no(); const r = row(y.id), k = !/Forward/.test(t) && r.type === 'thesis' && new RegExp('\u0002(\\d+)\u0002\u0001' + y.i + '\u0001').exec(r.cx); if (k) ctx.unline(r, +k[1]); else if (r.ps && !/Forward/.test(t)) backP(y, r); }
      return;
    }
    if (/\n/.test(data)){ no(); pasteY(y, data); return; }
    if (t === 'insertText' && data && !e.isComposing && q[0] === q[1] && row(y.id).verses[y.i].tx && capNext(row(y.id).verses[y.i], q[0])){ no(); const v = row(y.id).verses[y.i]; putY(y, glue(part(v, 0, q[0]), UPS(data), part(v, q[0])), q[0] + data.length); return; }
    const v = row(y.id).verses[y.i], s = q[0] ? v.text.lastIndexOf('\n', q[0] - 1) + 1 : 0;
    if (v.tx && data === ' ' && q[0] === q[1] && /^[-*]$/.test(v.text.slice(s, q[0]))){ no(); putY(y, glue(part(v, 0, s), { text:'• ' }, part(v, q[0])), s + 2); }   // «- » в начале строки — пункт списка
  }
  function onInput(e){
    const typed = /^insert/.test(e.inputType || '') && !comp && !e.isComposing;
    const y = yAt(e.target); if (y){ readY(y); caretSync(); if (cur) see(cur); if (typed) dashes(); return; }
    if (e.target === T){
      const t = readX(T).replace(/\s*\n\s*/g, ' ').slice(0, 300);
      if (t !== o.title){ group('title', 't'); o = Object.assign({}, o, { title:t }); changed(); }
      T.classList.toggle('e', !readX(T)); if (!T.firstChild) T.append(document.createElement('br'));
      return;
    }
    const f = e.target.dataset && e.target.dataset.f, n = e.target.closest('.ln');
    if (f && n){
      group('who' + f, n.dataset.id); up(n.dataset.id, { [f]:e.target.value });
      if (f === 'note'){ growNote(e.target); n.querySelector('.cmb').classList.toggle('has', !!e.target.value.trim()); }
      else { const m = e.target.parentElement; m.dataset.v = e.target.value || e.target.placeholder; m.className = nmCls(f, e.target.value); if (f !== 'caption') suggest(n.dataset.id, e.target); }
      sync(n.dataset.id); car = { id:n.dataset.id, f, off:e.target.selectionStart }; changed(); return; }
    if (e.target.dataset && (e.target.dataset.mf || e.target.dataset.vn !== undefined)){ onMan(e.target); return; }
    if (e.target !== R) return;
    reconcile(); caretSync();
    if (cur) see(cur);
    if (typed) dashes();
  }
  /* Поля места, введённого вручную */
  function onMan(t){
    const id = t.closest('.ln').dataset.id, r = row(id), f = t.dataset.mf; group('man' + (f || t.dataset.vn), id);
    if (f){ const k = +t.closest('.plc').dataset.s; up(id, { ps:r.ps.map(p => p.k === k ? Object.assign({}, p, { [f]:t.value }) : p) }); }
    else { const vs = r.verses.slice(), i = +t.dataset.vn; vs[i] = Object.assign({}, vs[i], { num:t.value }); up(id, { verses:vs }); }
    sync(id); changed();
  }
  /* Где курсор сейчас: текущая строка, выделение, ряд вариантов */
  function caretSync(){
    if (!R || inUndo) return;
    const a = document.activeElement;
    if (a === T){ const s = getSelection(); if (s.rangeCount && T.contains(s.anchorNode)) car = { id:'t', off:offIn(T, s.anchorNode, s.anchorOffset) }; if (cur) setCur(null); if (saved) saved = null; place(); return; }
    const y = yAt(a);
    if (y){ const p = selY(y); if (p) car = { id:y.id, g:grpOf(row(y.id)), y:y.i, off:p[0] }; saved = null; if (cur !== y.id) setCur(y.id); place(); return; }
    if (a !== R){ if (saved){ saved = null; place(); } return; }
    let q = sel(); if (!q) return;
    if (!q.col && !comp) q = widen(q);
    saved = mine && !comp ? pickable(q) : null;
    if (q.col){
      const r = rows()[q.a.i];
      if (!q.x && !comp){   // курсор между строками: в ближайший текст
        const s = getSelection(), n = s.anchorNode, inside = n !== R && isle(r);
        const near = isTxt(r) ? q.a.i : inside ? -1 : [q.a.i + 1, q.a.i - 1].find(i => isTxt(rows()[i]));
        if (near >= 0 && near !== undefined){ focus(rows()[near].id, near === q.a.i ? q.a.off : near > q.a.i ? 0 : 'end'); return; }
      }
      const was = armed;
      if (cur !== r.id) setCur(r.id); else if (car && (car.id !== r.id || car.off !== q.a.off) && was){ armed = null; el(was) && el(was).classList.remove('cur'); }
      car = { id:r.id, off:q.a.off };
    }
    place();
  }
  /* Шаг стрелкой в соседнюю строку */
  function step(id, d){
    const i = at(id) + d;
    if (i < 0){ focus('t', 'end'); return; }
    const n = rows()[i]; if (!n){ if (row(id).type !== 'text') after(id); return; }
    if (d < 0 && n.type === 'quote') focus(n.id, { f:'first', off:0 }); else focus(n.id, d < 0 ? 'end' : 0);
  }
  function onKey(e){
    shift = e.shiftKey;
    if (e.isComposing || e.keyCode === 229) return;
    const t = e.target, k = e.key, stop = () => e.preventDefault(), plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    if (t.classList && t.classList.contains('bar')){ bar.key(e); return; }
    if (t.dataset && (t.dataset.mf || t.dataset.vn !== undefined)){   // место вручную: Enter — в следующее поле
      if (k !== 'Enter') return; stop();
      const n = t.closest('.plc'), a = [...n.querySelectorAll('[data-mf]')], q = a[a.indexOf(t) + 1];
      if (t.dataset.vn !== undefined) focus(t.closest('.ln').dataset.id, { y:+t.dataset.vn, off:0 }); else if (q) q.focus(); else { const y = n.querySelector('.y[data-y]'); if (y) focus(t.closest('.ln').dataset.id, { y:+y.dataset.y, off:'end' }); }
      return;
    }
    if (t.dataset && t.dataset.f){
      const id = t.closest('.ln').dataset.id, f = t.dataset.f, p = t.selectionStart === t.selectionEnd ? t.selectionStart : -1;
      if (SG && SG.key(e)) return;
      if (f === 'note'){   // комментарий — несколько строк: Enter — новая строка
        if (k === 'Escape' || (k === 'Backspace' && !t.value)){ stop(); noteOn.delete(id); focus(id, 'end'); draw(); }
        else if (k === 'ArrowUp' && plain && !p){ stop(); focus(id, 'end'); }
        else if (k === 'ArrowDown' && plain && p === t.value.length){ stop(); step(id, 1); }
        return;
      }
      if (f === 'caption'){
        if (k === 'Enter' || (k === 'ArrowDown' && plain)){ stop(); if (k === 'Enter') after(id); else step(id, 1); }
        else if ((k === 'Backspace' && !t.value) || (plain && !e.shiftKey && (k === 'ArrowUp' || (k === 'ArrowLeft' && !p)))){ stop(); focus(id, { f:'last', off:'end' }); }
        return;
      }
      if (k === 'Enter'){ stop(); if (f === 'first') focus(id, { f:'last', off:'end' }); else after(id); }
      else if (k === 'Backspace' && !t.value){ stop(); if (f === 'last') focus(id, { f:'first', off:'end' }); else focus(id, 'end'); }
      else if (!e.shiftKey && plain){
        if (k === 'ArrowUp' || (k === 'ArrowLeft' && !p && f === 'first')){ stop(); focus(id, 'end'); }
        else if (k === 'ArrowLeft' && !p){ stop(); focus(id, { f:'first', off:'end' }); }
        else if (k === 'ArrowRight' && p === t.value.length){ stop(); if (f === 'first') focus(id, { f:'last', off:0 }); else focus(id, { f:'caption', off:0 }); }
        else if (k === 'ArrowDown'){ stop(); focus(id, { f:'caption', off:0 }); }
      }
      return;
    }
    const y = yAt(t), fk = ctx.rich && (t === R || y) && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && { KeyB:'b', KeyI:'i', KeyU:'u' }[e.code];
    if (fk){ stop(); format(fk); return; }   // сами: Firefox на Ctrl+B beforeinput присылает не всегда
    if (y && k === 'ArrowRight' && plain && !readX(y.f)){ const p = y.f.parentElement.querySelector('.opl'); if (p){ stop(); p.focus(); return; } }
    if (t.classList && t.classList.contains('opl')){ if (k === 'ArrowLeft' || k === 'Escape'){ stop(); focus(t.closest('.ln').dataset.id, { y:+t.dataset.place, off:0 }); } return; }
    if (y){
      if (!/^Arrow/.test(k) || e.shiftKey || !plain || !getSelection().isCollapsed) return;
      const p = selY(y), len = readX(y.f).length; if (!p) return;
      if (k === 'ArrowLeft' || k === 'ArrowRight'){ if (k === 'ArrowLeft' ? !p[0] : p[0] >= len){ stop(); goY(y, k === 'ArrowLeft' ? -1 : 1); } return; }
      const c = caretRect(y.f), g = y.f.getBoundingClientRect(), up = k === 'ArrowUp';
      if (c && len && (up ? c.top - g.top >= 20 : g.bottom - c.bottom >= 20)) return;
      stop(); goY(y, up ? -1 : 1, c ? c.left : undefined); return;
    }
    if (!O.hidden && !saved && !e.shiftKey && plain){
      if (k === 'ArrowRight' || k === 'ArrowLeft'){ stop(); const n = O.children.length; mark(k === 'ArrowRight' ? hi + 1 : hi < 0 ? n - 1 : hi - 1 + n); return; }
      if (k === 'Enter' && hi >= 0){ stop(); add(O.children[hi].dataset.add); return; }
    }
    if (k === 'Escape' && !O.hidden){ off = cur; if (saved) O.hidden = true; else place(); return; }
    if (t === T){ if ((k === 'ArrowDown' || (k === 'ArrowRight' && car && car.off >= o.title.length)) && !e.shiftKey && plain){ const r = caretRect(T); if (k === 'ArrowRight' || !r || T.getBoundingClientRect().bottom - r.bottom < 24){ stop(); focus(rows()[0].id); } } return; }
    const b = t.closest && t.closest('.fix,.rt'), isl = b ? row(b.closest('.ln').dataset.id) : t === R && cur && isle(row(cur)) && getSelection().isCollapsed ? row(cur) : null;
    if (isl){
      const pl = b && b.closest('.plc'), sid = pl ? isl.id + '#' + pl.dataset.s : isl.id, ps = pl && isl.ps.find(p => p.k === +pl.dataset.s);
      if (k === 'Enter' && plain){ stop(); if (isl.type === 'scripture' && b) bar.open(sid); else after(isl.id); }
      else if ((k === 'Backspace' || k === 'Delete') && plain && ps && isl.ps.find(p => !p.line && !p.tx) !== ps){ stop(); ctx.dropPlace(isl.id, ps.k); }
      else if ((k === 'Backspace' || k === 'Delete') && plain){ stop(); toText(isl.id); }
      else if (/^Arrow/.test(k) && !e.shiftKey && plain){ stop(); const d = k === 'ArrowUp' || k === 'ArrowLeft' ? -1 : 1; if (ps && (d > 0 ? yEl(isl.id, ps.a) : ps.a)) focus(isl.id, { y:d > 0 ? ps.a : ps.a - 1, off:d > 0 ? 0 : 'end' }); else if (d > 0 && b && !ps && yEl(isl.id, 0)) focus(isl.id, { y:0, off:0 }); else step(isl.id, d); }
      else if (k === ' ' && b && isl.type !== 'scripture') stop();
      return;
    }
    if (t !== R || !plain) return;
    const w = whole();
    if (w && !w.col && !w.x && (k === 'Backspace' || k === 'Delete' || k === 'Enter' || k.length === 1)){   // конец выделения — в заставке или Писании: браузер сам не удалит
      stop(); const p = cut(w); if (k.length === 1) insert(p, k, true); return;
    }
    if (e.shiftKey || !/^Arrow/.test(k)) return;
    const q = sel(); if (!q || !q.col || !q.x) return;
    const r = rows()[q.a.i], d = k === 'ArrowUp' || k === 'ArrowLeft' ? -1 : 1, n = rows()[q.a.i + d];
    if (n && n.type === 'text' && r.type === 'text') return;   // между обычными строками ходит сам браузер
    if (k === 'ArrowLeft' ? q.a.off : k === 'ArrowRight' ? q.a.off < r.text.length : false) return;
    if (k === 'ArrowUp' || k === 'ArrowDown'){
      if ((d < 0 ? r.text.slice(0, q.a.off) : r.text.slice(q.a.off)).includes('\n')) return;
      const x = xOf(r.id), c = caretRect(x), g = x.getBoundingClientRect();
      if (c && r.text && (d < 0 ? c.top - g.top >= 20 : g.bottom - c.bottom >= 20)) return;
    }
    stop();
    if (d > 0 && r.type === 'quote') focus(r.id, { f:'first', off:0 }); else step(r.id, d);
  }
  function onClick(e){
    const t = e.target.closest('button'), ln = e.target.closest('.ln'), id = ln && ln.dataset.id, link = mine && e.target.closest('a.vl');
    if (link && getSelection().isCollapsed){ e.preventDefault(); window.open(link.href, '_blank', 'noopener'); return; }   // в правке браузер ссылку сам не открывает
    if (!t && mine && id && id === off && getSelection().isCollapsed){ off = null; place(); return; }
    if (!t && mine && e.target.classList.contains('auth')){ focus(id, { f:'last', off:'end' }); return; }   // пустое место рядом с автором
    if (!t && mine && ctx.step && between(e)) return;
    if (!t){ if (mine && ((e.target === W && !(ctx.wide && ctx.wide())) || e.target === D || e.target === R)) miss(e); return; }
    const d = t.dataset, plc = t.closest('.plc'), sid = plc ? id + '#' + plc.dataset.s : id;
    if (d.f && t.closest('#fmt')){ format(d.f); return; }
    if (d.z){ bar.tap(d.z, e.shiftKey); return; }
    if (d.add) add(d.add);
    else if (d.rm !== undefined) drop(id);
    else if (d.cut !== undefined || d.gap !== undefined){
      const i = d.gap !== undefined ? +d.gap : row(id).vs[0], g = grpOf(row(id)); ctx.cut(row(id), i, d.gap !== undefined);
      if (!e.detail){   // с клавиатуры: фокус — на обратном действии
        const r = rows().find(r => r.type === 'scripture' && grpOf(r) === g && olHasVerse(r, i)), n = r && el(r.id).querySelector(d.gap !== undefined ? '[data-cut]' : '[data-gap="' + i + '"]'); if (n) n.focus({ preventScroll:true });
      }
    }
    else if (d.line !== undefined) ctx.unline(row(id), +d.line);
    else if (d.reset !== undefined) ctx.reset(row(id));
    else if (d.tr !== undefined) bar.open(sid, true);
    else if (d.ed !== undefined) bar.open(sid);
    else if (d.px !== undefined) ctx.dropPlace(id, +d.px);
    else if (d.place !== undefined) ctx.addPlace(id, +d.place);
    else if (d.file !== undefined){ pend = id; FILE.value = ''; FILE.click(); }
    else if (d.note !== undefined){ const on = noteOn.has(id); on ? noteOn.delete(id) : noteOn.add(id); draw(); if (!mine) return; if (on) focus(id, 'end'); else focus(id, { f:'note', off:'end' }); }
    else if (t.classList.contains('fix')) focus(id);
  }
  /* «Текст»: щелчок в промежуток между двумя слайдами — строка для текста между ними */
  function between(e){
    if (down !== e.target || (e.target !== R && !e.target.classList.contains('ln'))) return false;
    const y = e.clientY, edge = (r, k) => { const n = el(r.id); return (n.querySelector('.box') || n).getBoundingClientRect()[k]; };
    const i = rows().findIndex((r, i) => { const n = rows()[i + 1]; return n && r.type !== 'text' && n.type !== 'text' && !n.k && edge(r, 'bottom') <= y && edge(n, 'top') >= y; });
    if (i < 0) return false;
    const m = olRow('text'); act(() => splice(i + 1, 0, m), () => m.id);
    return true;
  }
  /* Щелчок мимо строк: ниже текста — в конец, сбоку — в ближайшую; полоса прокрутки и выделение мышью не считаются */
  function miss(e){
    if (down !== e.target || !getSelection().isCollapsed || e.clientX >= W.getBoundingClientRect().left + W.clientWidth) return;
    const l = rows()[rows().length - 1], y = e.clientY;
    if (y > el(l.id).getBoundingClientRect().bottom){ if (l.type === 'text'){ off = null; focus(l.id, 'end'); } else after(l.id); return; }
    if (e.target === R) return;
    let b = null, best = 1e9;
    R.querySelectorAll('.ln').forEach(n => { const r = n.getBoundingClientRect(), k = Math.max(r.top - y, y - r.bottom, 0); if (k < best){ best = k; b = n; } });
    const r = b && row(b.dataset.id); if (!isTxt(r)) return;
    const x = b.querySelector('.x'), g = x.getBoundingClientRect(), cx = Math.min(Math.max(e.clientX, g.left + 1), g.right - 2), cy = Math.min(Math.max(y, g.top + 8), g.bottom - 8);
    const p = document.caretPositionFromPoint ? document.caretPositionFromPoint(cx, cy) : document.caretRangeFromPoint ? document.caretRangeFromPoint(cx, cy) : null, n = p && (p.offsetNode || p.startContainer);
    focus(r.id, n && x.contains(n) ? offIn(x, n, p.offset === undefined ? p.startOffset : p.offset) : y < g.top ? 0 : 'end');
  }
  function onPaste(e){
    const cd = e.clipboardData, f = [...(cd && cd.files) || []].find(x => /^image\//.test(x.type));
    if (e.target.closest('input, textarea')) return;
    e.preventDefault();
    if (document.activeElement === T){ const p = clean(cd.getData('text/plain')).join(' '); if (p) typeTitle(p); return; }
    const y = yAt(document.activeElement); if (y){ pasteY(y, cd.getData('text/plain') || html(cd.getData('text/html'))); numY(y); return; }
    if (document.activeElement !== R) return;
    const plainText = cd.getData('text/plain'), own = cd.getData('application/x-crosspect-rows'), r = row(cur);
    if (own && pasteRows(own)) return;
    if (f && !plainText){ if (r && (r.type === 'image' || (r.type === 'text' && !r.text))) picture(f, r.id); return; }
    paste(plainText || html(cd.getData('text/html')));
  }
  /* Вставили стих с номером в место, введённое вручную, а номера у него ещё нет — номер уходит в своё поле */
  function numY(y){
    const r = row(y.id), p = r.ps && r.ps.find(p => p.man && y.i >= p.a && y.i < p.b); if (p && !r.verses[y.i].num && /^\s*\d{1,3}[\s.:)]/.test(r.verses[y.i].text)) ctx.manual(r.id, p.k, 'num', y.i - p.a);
  }
  const html = s => { if (!s) return ''; const d = new DOMParser().parseFromString(s, 'text/html'); d.querySelectorAll('script,style').forEach(x => x.remove()); d.querySelectorAll('br,p,div,li,h1,h2,h3,h4,h5,h6,tr').forEach(x => x.after('\n')); return d.body ? d.body.textContent : ''; };
  function typeTitle(s){
    const g = getSelection().getRangeAt(0), a = offIn(T, g.startContainer, g.startOffset), b = offIn(T, g.endContainer, g.endOffset);
    snap(); grp = null;
    o = Object.assign({}, o, { title:(o.title.slice(0, a) + s + o.title.slice(b)).slice(0, 300) });
    draw(); changed(); focus('t', Math.min(a + s.length, o.title.length));
  }
  function onDrop(e){
    e.preventDefault();
    const f = [...e.dataTransfer.files].find(x => /^image\//.test(x.type)); if (!f) return;
    let n = e.target.closest('.ln'), r = n ? row(n.dataset.id) : rows()[rows().length - 1];
    if (r.type !== 'image' && !(r.type === 'text' && !r.text)){ const m = olRow('image'); act(() => splice(at(r.id) + 1, 0, m)); r = m; }
    picture(f, r.id);
  }

  const E = { rows, row, el, up, group, changed, sync, draw, focus, after:id => after(baseOf(id)), step:(id, d) => step(baseOf(id), d), toText, setCur, place, get W(){ return W; }, get src(){ return ctx && ctx.bible; }, keep:id => !!(ctx && ctx.keep && ctx.keep(id)), put:a => { setRows(a); draw(true); }, on:() => !!o && !!R && mine, blank:id => { const u = subOf(id); if (u) ctx.dropPlace(u.id, u.k); else splice(at(id), 1, olRow('text', { id })); },
    /* Место выбрано, Enter — пустая строка внутри блока; разделено по стихам или главы ещё нет — дальше по проповеди */
    next:id => { const u = subOf(id), r = row(baseOf(id)), p = row(id); if (!ctx.more || !r || r.of || !p || !p.sel.length) after(baseOf(id)); else { ctx.more(r.id, u ? u.k : 0, true); bar.fillAll(true); } },
    own:id => { const u = subOf(id) || { id, k:0 }; ctx.manual(u.id, u.k, 'on'); }, unown:(id, t) => { const u = subOf(id); if (u){ ctx.manual(u.id, u.k, 'off', t); bar.fillAll(true); } } };
  const bar = olBar(E);

  /* ----- Лист ----- */
  function build(host){
    W = host.closest('.scr'); W.classList.toggle('ro', !mine);
    const ed = mine ? { contenteditable:'true', spellcheck:'true', autocapitalize:'sentences', autocorrect:'on', 'data-gramm':'false' } : {};
    T = h('div', Object.assign({ class:'x doc-t', 'data-ph':'Название проповеди', role:mine ? 'textbox' : 'heading', 'aria-label':'Название проповеди', enterkeyhint:'next' }, ed));
    R = h('div', Object.assign({ class:'rows' }, mine ? { role:'textbox', 'aria-multiline':'true', 'aria-label':'Текст проповеди' } : {}, ed));
    C0 = h('div', { class:'lip' }, h('br')); C1 = h('div', { class:'lip' }, h('br'));
    F = ctx.rich ? h('div', { id:'fmt', role:'toolbar', 'aria-label':'Оформление', hidden:true }, FMT.map(([k, l, t]) => h('button', { type:'button', tabindex:'-1', 'data-f':k, 'aria-label':l, html:t }))) : null;
    O = h('div', { id:'opts', role:'group', 'aria-label':'Что вставить', hidden:true });
    FILE = h('input', { type:'file', accept:'image/jpeg,image/png,image/webp', hidden:true, onchange:e => picture(e.target.files[0], pend) });
    const day = mine ? h('button', { type:'button', class:'dt', 'aria-haspopup':'dialog', onclick:() => datePop(day, o.date, setDate) }) : olDay(o.date);
    D = h('div', { class:'doc' }, h('div', { class:'ti' }, T, h('div', { class:'sub doc-sub' }, day, h('span'), ctx.who && mine ? h('button', { type:'button', class:'by', onclick:() => ctx.who() }) : h('span', { class:'by' }))), R, O, F, FILE);
    host.replaceChildren(D);
    T.innerHTML = txt(o.title);
    paintDate(); paintWho();
    if (!mine) return;
    D.addEventListener('beforeinput', onBefore); D.addEventListener('input', onInput); D.addEventListener('keydown', onKey); D.addEventListener('keyup', e => { shift = e.shiftKey; });
    D.addEventListener('compositionstart', e => { comp = true; O.hidden = true; if (e.target === R){ const q = whole(); if (q && !q.col && q.a.i !== q.b.i) cut(q); } });
    D.addEventListener('compositionend', () => { comp = false; setTimeout(() => { if (!R || comp) return; const y = yAt(document.activeElement); if (y) readY(y); else reconcile(); caretSync(); if (!later) dashes(); if (later){ const x = later; later = null; update(x); } }); });
    D.addEventListener('paste', onPaste);
    D.addEventListener('change', e => { if (e.target.dataset.mf === 'vs') ctx.manual(e.target.closest('.ln').dataset.id, +e.target.closest('.plc').dataset.s, 'sync'); });
    D.addEventListener('copy', e => { if (document.activeElement === R){ const q = whole(); if (q && !q.col) copyOut(e, q); } });
    D.addEventListener('cut', e => { if (document.activeElement === R){ const q = whole(); if (q && !q.col && copyOut(e, q)) cut(q); } });
    D.addEventListener('dragstart', e => e.preventDefault());
    D.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    D.addEventListener('drop', onDrop);
    D.addEventListener('focusin', e => { const n = e.target.closest('.ln'); if (n){ setCur(n.dataset.id); if (e.target.dataset.f) car = { id:n.dataset.id, f:e.target.dataset.f, off:e.target.selectionStart }; } place(); });
    D.addEventListener('focusout', e => { const n = e.target.closest('.ln'), id = n ? n.dataset.id : null; setTimeout(() => {
      if (!R) return;
      const v = document.activeElement;
      if (id && baseOf(bar.ed) === id && !(el(bar.ed) && el(bar.ed).contains(v)) && document.hasFocus()) bar.fold(cur !== id ? cur : null);
      if (id) leave(id, e.target);
      place();
    }); });
    W.addEventListener('mousedown', e => { down = e.target; drag = !e.target.closest('#fmt,#opts'); if (e.target.closest('#opts,#fmt,.bar,.rm,.rt,.tr,.mini,.gap,.cut,.px,.opl')) e.preventDefault(); });
    W.addEventListener('click', onClick);
    if (matchMedia('(hover:hover)').matches){
      R.addEventListener('pointerover', e => { const n = e.target.closest('.ln'), r = n && row(n.dataset.id); over = r && r.type === 'scripture' ? grpOf(r) : null; heat(); });
      R.addEventListener('pointerleave', () => { over = null; heat(); });
    }
    /* Ряд вариантов листается пальцем, колесом и мышью */
    let x0 = null, s0 = 0, mv = false;
    O.addEventListener('scroll', edge, { passive:true });
    O.addEventListener('wheel', e => { if (O.scrollWidth > O.clientWidth){ e.preventDefault(); O.scrollLeft += e.deltaY || e.deltaX; } }, { passive:false });
    O.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse'){ x0 = e.clientX; s0 = O.scrollLeft; mv = false; } });
    O.addEventListener('pointermove', e => { if (x0 === null || !e.buttons){ x0 = null; return; } if (Math.abs(e.clientX - x0) > 4) mv = true; if (mv) O.scrollLeft = s0 + x0 - e.clientX; });
    O.addEventListener('click', e => { if (mv){ e.stopPropagation(); mv = false; } }, true);
  }
  document.addEventListener('mouseup', () => { if (drag){ drag = false; if (R && mine) setTimeout(caretSync); } });
  document.addEventListener('selectionchange', () => { if (R && mine) caretSync(); });

  /* ----- Высота страницы — видимая часть над клавиатурой; курсор остаётся на экране ----- */
  function fit(){
    const v = window.visualViewport; if (!R || (v && Math.abs(v.scale - 1) > 0.01)) return;
    const s = document.documentElement.style, id = document.activeElement === T ? 't' : cur;
    /* Курсор держим на виду, только если его и было видно: человек мог отлистнуть лист, а высота меняется и от полоски подсказок над клавиатурой */
    const c = id && spot(id), q = W.getBoundingClientRect(), near = !c || (c.bottom > q.top && c.top < q.bottom);
    s.setProperty('--vh', (v ? v.height : innerHeight) + 'px'); s.setProperty('--vt', (v ? Math.max(0, v.offsetTop) : 0) + 'px');
    if (window.scrollY) window.scrollTo(0, 0);
    if (D.contains(document.activeElement)){ if (bar.ed) bar.see(); else if (id && near) see(id); place(); }
  }
  if (window.visualViewport){ visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', () => { if (R) document.documentElement.style.setProperty('--vt', Math.max(0, visualViewport.offsetTop) + 'px'); }); }
  window.addEventListener('resize', () => { fit(); if (R && o) pics(); });

  function open(host, doc, c){
    ctx = c; mine = !!c.mine; o = doc; cur = saved = car = off = armed = pend = grp = later = hot = over = marked = SG = null; noteOn.clear(); hist = []; redoS = []; comp = false; busyPic.clear(); badPic.clear(); bar.stop();
    if (mine && !ctx.step && o.rows.length < 2) splice(1, 0, olRow('text'));   // писать есть где всегда
    build(host); draw(); fit(); tellHist();
    if (!mine) return;
    if (!ctx.bible) bar.load(bar.lastTr());
    bar.fillAll();   // стихи отмечены, а текста нет: сеть пропала, пока место выбирали
    const last = rows()[rows().length - 1];
    if (!TOUCH) if (!o.title) focus('t'); else if (rows().every(r => r.type === 'splash' || (r.type === 'text' && !r.text)) && last.type === 'text') focus(last.id);
  }
  /* c — куда поставить курсор: отмена во вкладке «Текст» возвращает его на место правки */
  function update(doc, c){
    if (!R) return;
    if (comp){ later = doc; return; }
    const a = document.activeElement, here = !!c || D.contains(a), inR = !c && (a === R || !!yAt(a)), wide = inR && !getSelection().isCollapsed; if (wide || (inR && a === R)) caretSync(); c = c || car;   // выделено несколько букв — выделение не трогаем
    const wip = bar.ed && row(bar.ed), p = c && spot(c.id), q = W.getBoundingClientRect(), near = !p || (p.bottom > q.top && p.top < q.bottom);   // отлистнули — лист остаётся где был
    o = doc; hist = []; redoS = []; c = live(c);
    if (wip && olNoPlace(wip)) setRows(rows().map(r => r.id === wip.id && r.type === 'text' && !r.text ? wip : r));   // здесь как раз выбирают место: в облаке это пока пустая строка
    grp = null; saved = null;
    if (bar.ed && !(row(bar.ed) && row(bar.ed).type === 'scripture')) bar.stop();
    draw(true); if (mine && !ctx.bible) bar.fillAll(); tellHist(); paintWho();
    if (wide && document.activeElement === a && !getSelection().isCollapsed){ caretSync(); return; }
    if (mine && here && c && !bar.ed && (c.id === 't' || row(c.id))) focus(c.id, posOf(c), !near);
  }
  function close(){
    closeCalendar();
    if (mine && o){
      const id = bar.ed; bar.stop();
      if (id && row(id) && olNoPlace(row(id)) && !E.keep(id)){ E.blank(id); changed(); }
    }
    urls.forEach(p => p.then(u => { if (u) URL.revokeObjectURL(u); }, () => {})); urls.clear();
    W = D = T = R = O = F = C0 = C1 = FILE = ctx = o = null; mine = false;
    ['--vh', '--vt'].forEach(k => document.documentElement.style.removeProperty(k));
  }
  return { ICO, open, update, close, undo, redo, drop(id){ bar.stop(); E.blank(id); draw(true); changed(); }, focus, select, edit(id){ const r = row(id); if (!mine || !r) return; if (r.type === 'scripture' && !/#/.test(id) && r.ps){ focus(id, 0); return; } if (r.type === 'scripture') bar.open(id); else focus(id, 0); }, bar:id => bar.open(id), doc:() => o, car:() => car, cur:() => cur, node:el, on:() => !!R };
})();
