'use strict';

/* ========= «Конспекты»: лист (этап 11.3) =========
   Вид и поведение — из согласованного прототипа docs/mockups/11. Точка входа — OL_EDITOR, зовёт её ol-app.js (шапка — там же):
     OL_EDITOR.open(host, o, ctx)  открыть конспект в пустом элементе host. ctx: { mine, session, pics, onChange(o), onHist(назад, вперёд) };
                                   чужой конспект (mine: false) только читают
     OL_EDITOR.update(o)           пришла другая версия (с другого устройства или выбранная в окне двух версий)
     OL_EDITOR.close(), setStatus(k), undo(), redo()
   Лист — одно поле ввода (.rows, contenteditable): выделение, удаление и копирование идут через любые строки, на телефоне клавиатура не
   прячется при переходе между строками, Backspace в начале строки срабатывает и на Android. Название — отдельное поле. Заставка и Писание —
   острова (contenteditable=false) с кнопкой; у цитаты островок с полями имени и фамилии. Буквы внутри строки ставит браузер (автозамена и
   составной ввод работают как везде), а всё, что меняет строки, — beforeinput: событие отменяется, меняется модель, лист перерисовывается.
   Отменить событие нельзя (Android во время составного ввода) — reconcile читает лист обратно в модель.
   Строки не меняются на месте: up(id, поля) ставит новую — на этом держатся отмена (снимки) и сравнение версий. */
const OL_EDITOR = (() => {
  const TOUCH = matchMedia('(pointer:coarse)').matches;
  const CLS = { splash:'sp', scripture:'sc', thesis:'th', quote:'qu', image:'im', video:'vi', free:'fr', note:'nt' };
  const PH = { text:'', thesis:'Тезис', quote:'Цитата', image:'Описание картинки', video:'Ссылка или описание видео', free:'Что показать на экране', note:'Заметка оператору' };
  const ADD = ['splash', 'scripture', 'thesis', 'quote', 'image', 'video', 'free', 'note'], SOFT = ['scripture', 'thesis', 'quote', 'free', 'note'];
  const ICO = { splash:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 12h8"/>', scripture:'<path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14"/>',
    thesis:'<path d="M5 6h14M5 12h14M5 18h8"/>', quote:'<path d="M10 7c-3 1-5 3-5 7v3h5v-5H7M20 7c-3 1-5 3-5 7v3h5v-5h-3"/>',
    image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5-4 3 2 4-4 5 5"/>', video:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    free:'<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>', note:'<path d="M6 21V4h11l-2 4 2 4H6"/>' };
  const PLAY = '<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="21" fill="none" stroke="#ffde59" stroke-width="2"/><path d="m18 14 13 8-13 8z" fill="#ffde59"/></svg>';
  const CLIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="p" d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/><circle class="r" cx="12" cy="12" r="8"/></svg>';
  const N = ' contenteditable="false"', isUrl = s => /^\s*https?:\/\/\S+\s*$/.test(s);
  const isTxt = r => !!r && r.type in PH, isle = r => !isTxt(r), more = r => !!(r.imageId || r.file || r.url || r.first || r.last);

  let W, D, T, R, O, FILE, ctx = null, mine = false, o = null, cur = null, saved = null, car = null, off = null, armed = null, pend = null, shift = false, comp = false, later = null, inUndo = false;
  let hist = [], redoS = [], grp = null, hi = -1, down = null;
  const busyPic = new Set(), badPic = new Set();

  /* ----- Модель ----- */
  const rows = () => o.rows, at = id => o.rows.findIndex(r => r.id === id), row = id => o.rows.find(r => r.id === id);
  /* Края листа — пустые строки нулевой высоты: без них «Выделить всё» в Chrome не выделяет ничего, если первой или последней стоит заставка или Писание */
  let C0, C1;
  const kids = () => [...R.childNodes].filter(n => n !== C0 && n !== C1);
  const el = id => R && R.querySelector('.ln[data-id="' + CSS.escape(id) + '"]'), xOf = id => { const n = id === 't' ? T : el(id); return n && (id === 't' ? n : n.querySelector('.x')); };
  function up(id, patch){ const i = at(id); if (i < 0) return null; const a = o.rows.slice(); a[i] = Object.assign({}, a[i], patch); o = Object.assign({}, o, { rows:a }); return a[i]; }
  const setRows = a => { o = Object.assign({}, o, { rows:a }); };
  const splice = function(i, n){ const a = o.rows.slice(); a.splice.apply(a, arguments); setRows(a); };
  const textAfter = i => { const n = rows()[i + 1]; if (n && n.type === 'text') return n; const m = olRow('text'); splice(i + 1, 0, m); return m; };   // строка текста под слайдом: есть — она, нет — новая
  function changed(){ if (ctx) ctx.onChange(o); }

  /* ----- Отмена и повтор: снимок до правки. Набор подряд в одной строке — один шаг, пока нет паузы в секунду ----- */
  const shot = () => ({ title:o.title, date:o.date, rows:o.rows, car, off });
  function snap(){ const s = shot(), l = hist[hist.length - 1]; if (!l || l.rows !== s.rows || l.title !== s.title || l.date !== s.date) hist.push(s); if (hist.length > 300) hist.shift(); redoS = []; tellHist(); }
  function group(kind, id){ const k = kind + '|' + id, now = Date.now(); if (!grp || grp.k !== k || (kind !== 'ref' && now - grp.t > 1000)) snap(); grp = { k, t:now }; }
  const tellHist = () => ctx && ctx.onHist(hist.length > 0, redoS.length > 0);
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
  const undo = () => { if (o && mine) travel(hist, redoS); }, redo = () => { if (o && mine) travel(redoS, hist); };
  const act = (f, foc, pos) => { snap(); grp = null; f(); draw(); changed(); if (foc) focus(foc(), pos); else place(); };

  /* ----- Отрисовка: меняются только те строки, которые изменились ----- */
  const txt = s => esc(s) + (!s || s.endsWith('\n') ? '<br>' : '');
  const X = r => '<div class="x' + (r.text ? '' : ' e') + '" data-ph="' + (r.type !== 'text' && (r.imageId || r.file || r.url) ? 'Название' : PH[r.type]) + '">' + txt(r.text) + '</div>';
  /* Автор цитаты: ширину поля держит невидимая копия текста (data-v → ::after), поэтому вид в цитате и вне её совпадает до пикселя */
  const nmCls = (f, v) => 'nm ' + (f === 'first' ? 'f' : 'l') + (v ? '' : ' e');
  const inp = (r, f, label) => '<span class="' + nmCls(f, r[f]) + '" data-v="' + esc(r[f] || label) + '"><input data-f="' + f + '" aria-label="' + label + ' автора" placeholder="' + label + '" autocomplete="off" autocapitalize="words" enterkeyhint="next" maxlength="100" value="' + esc(r[f]) + '"></span>';
  function inner(r){
    if (r.type === 'text') return X(r);
    const name = OL_KINDS[r.type] || 'Строка', first = r.type === 'splash' && rows()[0] === r;
    let a, b = '';
    if (r.type === 'splash') a = mine ? '<button type="button" class="fix">Заставка</button>' : '<span class="fix">Заставка</span>';
    else if (r.type === 'scripture'){
      if (bar.ed === r.id) return '<div class="box op"><div class="bar" tabindex="0" role="group" aria-label="Место Писания"></div><div class="v"></div></div>';
      const t = '<span class="l">' + esc(olTrName(r.lang)) + '</span><span class="s">' + esc(olTrShort(r.lang)) + '</span>', place = esc(r.chapter ? olRef(r) : olRef(r) ? olRef(r) + '\u00a0— глава не\u00a0выбрана' : 'Место не\u00a0выбрано');
      a = mine ? '<button type="button" class="rt" data-ed aria-label="Изменить место: ' + place + '">' + place + '</button><button type="button" class="mini tr" data-tr aria-label="Перевод: ' + esc((LANGS[r.lang] || {}).label || r.lang) + '">' + t + '</button>'
        : '<span class="rt">' + place + '</span><span class="mini tr">' + t + '</span>';
      b = '<div class="v">' + bar.VT(r) + '</div>';
    }
    else if (isTxt(r)) a = X(r);
    else a = '<span class="fix">' + esc(r.text || name) + '</span>';   // вид строки из новой версии: показать, что есть, и не трогать
    if (r.type === 'quote') b = mine ? '<div class="who"' + N + '><div class="au">' + inp(r, 'first', 'Имя') + inp(r, 'last', 'Фамилия') + '</div></div>' : r.first || r.last ? '<div class="who"><p class="sig">' + esc(r.first) + ' <b class="up">' + esc(r.last) + '</b></p></div>' : '';
    if (r.type === 'image'){
      /* На компьютере — слова, на телефоне — скрепка (outlines.css): место под описание одно и то же, есть файл или нет */
      const busy = busyPic.has(r.id), has = !!(r.imageId || r.file), on = !busy && !!r.imageId && !badPic.has(r.imageId);
      if (mine) a += '<button type="button" class="mini clip' + (on ? ' on' : '') + (busy ? ' busy' : '') + '" data-file' + N + (busy ? ' disabled' : '') + ' aria-label="' + (busy ? 'Загружаю…' : has ? 'Заменить файл' : 'Прикрепить файл') + '"><span>' + (busy ? 'Загружаю…' : has ? 'Заменить' : 'Прикрепить файл') + '</span>' + CLIP + '</button>';
      else if (on) a += '<span class="mini clip on" role="img" aria-label="Файл прикреплён">' + CLIP + '</span>';
      if (r.imageId) b = '<div' + N + '>' + (badPic.has(r.imageId) ? '<p class="fl">' + esc(r.file || 'Картинка') + '</p>' : '<img class="pic" data-pic="' + esc(r.imageId) + '" alt="' + esc(r.text || 'Картинка') + '" style="aspect-ratio:' + (r.w || 16) + '/' + (r.h || 9) + ';width:min(100%,' + (r.w || 640) + 'px)">') + '</div>';
      else if (r.file) b = '<p class="fl"' + N + '>' + esc(r.file) + '</p>';
    }
    if (r.type === 'video' && r.url) b = mine ? '<button type="button" class="tile" data-url' + N + ' aria-label="Изменить ссылку">' + PLAY + '<span>' + esc(r.url) + '</span></button>'
      : '<a class="tile" target="_blank" rel="noopener" href="' + esc(isUrl(r.url) ? r.url : '#') + '">' + PLAY + '<span>' + esc(r.url) + '</span></a>';
    const k = '<svg class="k" viewBox="0 0 24 24" aria-hidden="true">' + (ICO[r.type] || '') + '</svg>';
    return '<div class="box"><div class="row">' + a + '</div>' + b + (first || !mine ? '<span class="rm fxd" aria-hidden="true"' + N + '>' + k + '</span>'
      : '<button type="button" class="rm" data-rm tabindex="-1"' + N + ' aria-label="Удалить: ' + (r.type === 'note' ? 'заметка оператору' : name.toLowerCase()) + '">' + k + '<svg class="d" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>') + '</div>';
  }
  const cls = r => 'ln ' + (r.type === 'text' ? 't' : CLS[r.type] || 'un') + (r.id === cur ? ' cur' : '');
  /* hold — строка (true — текущая), которая должна остаться на экране на своём месте, что бы ни выросло над ней */
  function draw(hold){
    if (!R) return;
    const hn = hold && el(hold === true ? cur || '' : hold), hy = hn && hn.getBoundingClientRect().top, top = W.scrollTop;
    const have = new Map(kids().map(n => [n.dataset ? n.dataset.id : '', n])), used = new Set();
    let p = C0;
    if (R.firstChild !== C0) R.prepend(C0);
    if (R.lastChild !== C1) R.append(C1);
    for (const r of rows()){
      const html = inner(r); let n = have.get(r.id);
      if (!n){ n = document.createElement('div'); n.dataset.id = r.id; }
      used.add(n);
      if (n._h !== html){ n.innerHTML = html; n._h = html; }
      const c = cls(r); if (n.className !== c) n.className = c;
      const lock = mine && isle(r) ? 'false' : null;
      if (n.getAttribute('contenteditable') !== lock) lock ? n.setAttribute('contenteditable', lock) : n.removeAttribute('contenteditable');
      const want = p.nextSibling;
      if (want !== n) R.insertBefore(n, want);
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
  const sync = id => { const n = el(id), r = row(id); if (n && r) n._h = inner(r); };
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
  /* «Выделить всё» начинается в первой заставке: там браузер не даёт ни удалять, ни печатать. Концы выделения переходят в текст, а wide помнит,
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
    armed = null;
    if (cur === id) return;
    const was = cur && row(cur);
    cur = id; grp = null;
    if (was && was.type === 'video') link(was.id);
    D.querySelectorAll('.ln').forEach(n => n.classList.toggle('cur', n.dataset.id === id));
  }
  /* pos: число, 'end' или { f:'first' | 'last', off } — поле автора */
  function focus(id, pos, still){
    if (id === 't'){ setCur(null); T.focus({ preventScroll:true }); setCaret(T, pos === 'end' ? o.title.length : pos || 0); car = { id:'t', off:pos === 'end' ? o.title.length : pos || 0 }; place(); return; }
    const r = row(id), n = el(id); if (!r || !n) return;
    setCur(id);
    if (pos && pos.f){ const i = n.querySelector('input[data-f=' + pos.f + ']'); if (i){ i.focus({ preventScroll:true }); const k = pos.off === 'end' ? i.value.length : pos.off || 0; i.setSelectionRange(k, k); car = { id, f:pos.f, off:k }; } }
    else if (isTxt(r)){
      const k = pos === 'end' ? r.text.length : Math.min(pos || 0, r.text.length);
      if (document.activeElement !== R) R.focus({ preventScroll:true });
      setCaret(n.querySelector('.x'), k); car = { id, off:k };
    }
    else { const b = n.querySelector('button.fix,button.rt,.bar'); if (b) b.focus({ preventScroll:true }); car = { id, off:0 }; }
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
    const f = document.activeElement, x = xOf(id), r = (f !== R && n.contains(f) && f.getBoundingClientRect()) || caretRect(x);
    if (r) return r;
    const b = (x || n).getBoundingClientRect();
    return b.height < 80 ? b : null;
  }
  /* Прокрутить ровно настолько, чтобы был виден курсор; если он виден — не трогать */
  function see(id){
    const r = spot(id), q = W.getBoundingClientRect(), w = row(id); if (!r) return;
    const low = q.bottom - (w && w.type === 'text' && !w.text && q.width < 761 ? 52 : 14);
    if (r.bottom > low) W.scrollTop += r.bottom - low; else if (r.top < q.top + 8) W.scrollTop -= q.top + 8 - r.top;
  }

  /* ----- Ряд вариантов в пустой строке и над выделением: лежит поверх листа, места не занимает ----- */
  const mark = n => {
    const b = [...O.children]; hi = n < 0 ? -1 : (n + b.length) % b.length; b.forEach((q, i) => q.classList.toggle('on', i === hi));
    const q = b[hi]; if (q){ if (q.offsetLeft < O.scrollLeft) O.scrollLeft = q.offsetLeft; else if (q.offsetLeft + q.offsetWidth > O.scrollLeft + O.clientWidth - 44) O.scrollLeft = q.offsetLeft + q.offsetWidth - O.clientWidth + 44; }
  };
  const edge = () => O.classList.toggle('end', O.scrollLeft + O.clientWidth >= O.scrollWidth - 2);
  function place(){
    if (!O || !mine) return;
    const on = document.activeElement === R, r = cur && row(cur), pick = on && saved, empty = on && !pick && !armed && r && r.type === 'text' && !r.text && !comp && off !== cur && getSelection().isCollapsed;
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
      const g = getSelection().getRangeAt(0).getBoundingClientRect(), d = D.getBoundingClientRect(), q = W.getBoundingClientRect(), gap = TOUCH ? 30 : 6;   // на телефоне под выделением — ручки
      y = g.bottom - d.top + gap;
      if (g.bottom + gap + O.offsetHeight > q.bottom && g.top - q.top > O.offsetHeight + 60) y = g.top - d.top - O.offsetHeight - (TOUCH ? 56 : 8);
    } else y = el(cur).offsetTop;
    O.style.top = y + 'px';
    edge();
  }
  /* Выделенное, из которого можно сделать слайд: только обычный текст */
  function pickable(q){
    if (!q || q.col) return null;
    q = trim(q);
    const part = rows().slice(q.a.i, q.b.i + 1);
    if (!part.length || part.some(r => r.type !== 'text')) return null;
    const t = part.map((r, k) => r.text.slice(k ? 0 : q.a.off, k === part.length - 1 ? q.b.off : undefined)).join('\n');
    return t.trim() ? { a:q.a, b:q.b, text:t.trim() } : null;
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
        const head = A.text.slice(0, q.a.off).trim(), tail = B.text.slice(q.b.off).trim();
        n = olRow(k, { text:q.text });
        splice.apply(null, [i, q.b.i - i + 1].concat([head && Object.assign({}, A, { text:head }), n, tail && olRow('text', { text:tail })].filter(Boolean)));
        land = textAfter(at(n.id));
      }, foc);
      return;
    }
    const id = cur, i = at(id); if (i < 0) return;
    if (k === 'scripture'){ snap(); grp = null; setRows(rows().map(r => r.id === id ? olRow(k, { id, lang:bar.lastTr() }) : r)); changed(); grp = { k:'ref|' + id, t:0 }; bar.open(id); grp = { k:'ref|' + id, t:0 }; return; }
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
    const i = id === 't' ? 0 : at(id), n = rows()[i + 1], hide = m => { off = id === 't' || m.text ? null : m.id; return m.id; }; let m;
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
      act(() => { n = Object.assign(n, { text:r.text.slice(k).replace(/^\s+/, '') }); splice(i, 1, Object.assign({}, r, { text:r.text.slice(0, k).replace(/\s+$/, '') }), n); }, () => n.id);
      return;
    }
    if (r.type === 'quote'){ focus(r.id, { f:'first', off:'end' }); return; }
    after(r.id);
  }
  function newline(p){ const r = rows()[p.i]; act(() => up(r.id, { text:r.text.slice(0, p.off) + '\n' + r.text.slice(p.off) }), () => r.id, p.off + 1); }
  function toText(id){ if (bar.ed === id) bar.stop(); act(() => splice(at(id), 1, olRow('text', { id })), () => id); }
  function drop(id){
    const i = at(id), here = D.contains(document.activeElement) && document.activeElement !== T;
    act(() => { if (bar.ed === id) bar.stop(); splice(i, 1); if (cur === id) cur = null; if (rows().length < 2) splice(1, 0, olRow('text')); });
    if (here && !cur){ const n = rows()[i] || rows()[i - 1]; if (isTxt(n)) focus(n.id, rows()[i] ? 0 : 'end'); }
  }
  /* Backspace в начале строки */
  function back(i){
    const r = rows()[i], p = rows()[i - 1];
    if (!p) return;
    if (r.type !== 'text'){ if (!r.text && !more(r)) toText(r.id); return; }
    if (p.type === 'text'){ const n = p.text.length; act(() => splice(i - 1, 2, Object.assign({}, p, { text:p.text + r.text })), () => p.id, n); return; }
    if (TOUCH && isle(p)){   // заставка и Писание поля не имеют: фокус ушёл бы, и клавиатура закрылась. Первое нажатие выделяет, второе удаляет
      if (i === 1) return;
      if (armed === p.id){ armed = null; act(() => splice(i - 1, 1), () => r.id); }
      else { armed = p.id; el(p.id).classList.add('cur'); O.hidden = true; }
      return;
    }
    if (!r.text && i < rows().length - 1) act(() => splice(i, 1), () => p.id, 'end'); else focus(p.id, 'end');
  }
  /* Delete в конце строки */
  function forward(i){
    const r = rows()[i], n = rows()[i + 1];
    if (!n) return;
    if (r.type === 'text' && n.type === 'text'){ const k = r.text.length; act(() => splice(i, 2, Object.assign({}, r, { text:r.text + n.text })), () => r.id, k); }
    else if (r.type === 'text' && !r.text) act(() => splice(i, 1), () => n.id);
    else if (n.type === 'text' && !n.text && i + 2 < rows().length) act(() => splice(i + 1, 1), () => r.id, 'end');
    else if (!TOUCH) focus(n.id);
  }
  /* Удалить от точки до точки, через любые строки. Первая заставка остаётся всегда */
  function cut(q){
    q = trim(q);
    let a = q.a, b = q.b; const ra = rows()[a.i], rb = rows()[b.i], out = [];
    let m;
    if (a.i === b.i && isTxt(ra)) m = Object.assign({}, ra, { text:ra.text.slice(0, a.off) + ra.text.slice(b.off) });
    else {
      const ta = isTxt(ra) ? ra.text.slice(0, a.off) : null, tb = isTxt(rb) ? rb.text.slice(b.off) : null;
      if (isle(ra) && (a.off || a.i === 0)) out.push(ra);
      m = ta ? Object.assign({}, ra, { text:ta + (tb || '') }) : tb ? Object.assign({}, rb, { text:tb }) : olRow('text', { id:isTxt(ra) ? ra.id : isTxt(rb) ? rb.id : uid() });
    }
    out.push(m);
    if (b.i > a.i && isle(rb) && !b.off) out.push(rb);
    const k = isTxt(ra) && m.id === ra.id ? a.off : 0;
    saved = null;
    act(() => splice.apply(null, [a.i, b.i - a.i + 1].concat(out)), () => m.id, k);
    return { i:at(m.id), off:Math.min(k, m.text.length), x:true };
  }
  function insert(p, s){
    s = s.replace(/\u00a0/g, ' ');
    const r = rows()[p.i];
    if (isTxt(r)) act(() => up(r.id, { text:r.text.slice(0, p.off) + s + r.text.slice(p.off) }), () => r.id, p.off + s.length);
    else { const n = olRow('text', { text:s }); act(() => splice(p.i + 1, 0, n), () => n.id, 'end'); }
  }
  /* Вставка: из Word, Telegram и Google Docs — чистый текст, абзац — строка */
  const clean = s => String(s || '').replace(/\r\n?|[\u2028\u2029\u0085\v\f]/g, '\n').replace(/[\u00a0\t\u202f]/g, ' ').replace(/[\u200b\u00ad\ufeff\u0000-\u0009\u000e-\u001f]/g, '').split('\n').map(x => x.trim()).filter(Boolean);
  function paste(s){
    const p = clean(s); if (!p.length) return;
    const q = whole(); if (!q) return;
    const at0 = q.col ? q.a : cut(q), r = rows()[at0.i];
    if (!isTxt(r) || (r.type !== 'text' && p.length > 1) || p.length === 1){ insert(at0, p.join(r.type === 'thesis' || !isTxt(r) ? '\n' : ' ')); const n = row(cur); if (n && n.type === 'video') link(n.id); return; }
    const o2 = p.slice(1).map(t => olRow('text', { text:t })), l = o2[o2.length - 1], n = l.text.length;
    l.text += r.text.slice(at0.off);
    act(() => splice.apply(null, [at0.i, 1, Object.assign({}, r, { text:r.text.slice(0, at0.off) + p[0] })].concat(o2)), () => l.id, n);
  }
  /* Своё, скопированное из листа: слайды остаются слайдами */
  function pasteRows(json){
    let a; try { a = JSON.parse(json); } catch(e){ return false; }
    if (!a || !Array.isArray(a.rows) || !a.rows.length) return false;
    const q = whole(); if (!q) return false;
    const p = q.col ? q.a : cut(q), r = rows()[p.i], list = a.rows.map(x => { const n = normRow(Object.assign({}, x, { id:uid() })); if (n.imageId && a.id !== ctx.id) n.imageId = ''; return n; }), l = list[list.length - 1];
    act(() => {
      if (r.type !== 'text'){ splice.apply(null, [p.i + 1, 0].concat(list)); return; }
      const head = r.text.slice(0, p.off), tail = r.text.slice(p.off);
      splice.apply(null, [p.i, 1].concat([head && Object.assign({}, r, { text:head })].concat(list, [tail && olRow('text', { text:tail })]).filter(Boolean)));
    }, () => l.id, 'end');
    return true;
  }
  /* Выделенное через несколько строк — текстом; кнопки листа в него не попадают */
  function copyOut(e, q){
    q = trim(q);
    const part = rows().slice(q.a.i, q.b.i + 1).map((r, k, a) => isTxt(r) ? Object.assign({}, r, { text:r.text.slice(k ? 0 : q.a.off, k === a.length - 1 ? q.b.off : undefined) }) : r);
    if (part.length < 2) return false;
    e.clipboardData.setData('text/plain', part.map(r => r.type === 'splash' ? '' : r.type === 'scripture' ? [olRef(r)].concat(r.verses.map(v => v.text)).join('\n') : [r.text, [r.first, r.last].filter(Boolean).join(' '), r.url].filter(Boolean).join('\n')).filter((s, i) => s || part[i].type === 'text').join('\n'));
    e.clipboardData.setData('application/x-crosspect-rows', JSON.stringify({ id:ctx.id, rows:part }));
    e.preventDefault();
    return true;
  }
  /* Ссылка на видео — плитка: адрес отдельно, подпись отдельно */
  function link(id){ const r = row(id); if (!r || r.type !== 'video' || r.url || !isUrl(r.text)) return; up(id, { url:r.text.trim(), text:'' }); draw(true); changed(); }

  /* ----- Картинка: сжимаем до 900 КБ и 2560 px, как в «Презентациях» ----- */
  async function shrink(f){
    const u = URL.createObjectURL(f), im = new Image(); im.src = u;
    try { await im.decode(); } catch(e){ throw new Error('Не\u00a0получилось открыть картинку. Нужен файл PNG, WebP или JPEG.'); } finally { setTimeout(() => URL.revokeObjectURL(u), 0); }
    const mk = (w, hh) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hh)); const g = c.getContext('2d', { willReadFrequently:true }); g.imageSmoothingQuality = 'high'; return [c, g]; };
    const webp = mk(1, 1)[0].toDataURL('image/webp').startsWith('data:image/webp');
    let k = Math.min(1, 2560 / Math.max(im.naturalWidth, im.naturalHeight));
    for (let step = 0; step < 14; step++, k *= 0.85){
      const [c, g] = mk(im.naturalWidth * k, im.naturalHeight * k);
      g.drawImage(im, 0, 0, c.width, c.height);
      let alpha = false;
      if (!webp){ const d = g.getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 255){ alpha = true; break; } }
      for (const q of alpha ? [1] : [0.85, 0.75, 0.65]){
        const b = await new Promise(ok => c.toBlob(ok, webp ? 'image/webp' : alpha ? 'image/png' : 'image/jpeg', q));
        if (b && b.size <= 900 * 1024) return { bytes:new Uint8Array(await b.arrayBuffer()), w:c.width, h:c.height };
      }
    }
    throw new Error('Картинку не\u00a0получилось сжать до\u00a0900\u00a0КБ.');
  }
  async function picture(f, id){
    if (!f || !row(id)) return;
    const c = ctx;
    busyPic.add(id); draw(true);
    try {
      const p = await shrink(f), img = await c.session.add(p);
      if (ctx !== c) return;
      busyPic.delete(id);
      const r = row(id); if (!r) return;
      const patch = { imageId:img, w:p.w, h:p.h, file:f.name || '' };
      act(() => { if (r.type === 'image') up(id, patch); else splice(at(id), 1, olRow('image', Object.assign({ id }, patch))); }, () => id, 'end');
    } catch(e){ if (ctx === c){ busyPic.delete(id); draw(true); toast(e.message); } }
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
        const x = list[i].querySelector('.x'), t = readX(x);
        if (t === a[i].text){ continue; }
        if (!hit) group(t.length < a[i].text.length ? 'del' : 'ins', a[i].id);
        hit = a[i].id;
        up(hit, { text:t });
        if (!x.firstChild) x.append(document.createElement('br'));
        x.classList.toggle('e', !t);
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
      const x = n.nodeType === 1 && (n.querySelector('.x') || n), t = x ? readX(x) : n.data || '';
      if (r && !known.has(r.id)){ out.push(Object.assign({}, r, { text:t })); known.add(r.id); } else if (t.trim()) out.push(olRow('text', { text:t })); else continue;
      if (n0 && n.contains(n0)) foc = { id:out[out.length - 1].id, off:x && x.contains(n0) ? offIn(x, n0, q.anchorOffset) : 'end' };
    }
    if (!out.length || out[0].type !== 'splash') out.unshift(a[0]);
    if (out.length < 2) out.push(olRow('text'));
    setRows(out); [...R.childNodes].forEach(n => { n._h = null; });
    C0.replaceChildren(document.createElement('br')); C1.replaceChildren(document.createElement('br'));
    draw(); changed();
    foc = foc || { id:out[1].id, off:'end' }; if (row(foc.id)) focus(foc.id, foc.off);
  }

  /* ----- События ----- */
  function onBefore(e){
    if (e.target === T){
      const t = e.inputType;
      if (t === 'insertParagraph' || t === 'insertLineBreak' || (e.data && /^\n$/.test(e.data))){ e.preventDefault(); after('t'); }
      else if (/^format|^history|Drop$|Drag$/.test(t)){ e.preventDefault(); if (t === 'historyUndo') undo(); else if (t === 'historyRedo') redo(); }
      else if (/^insert/.test(t) && !e.isComposing && o.title.length >= 300 && getSelection().isCollapsed) e.preventDefault();
      return;
    }
    if (e.target !== R) return;
    const t = e.inputType, no = () => e.preventDefault();
    if (/^format/.test(t) || t === 'insertFromDrop' || t === 'deleteByDrag'){ no(); return; }
    if (t === 'historyUndo'){ no(); undo(); return; }
    if (t === 'historyRedo'){ no(); redo(); return; }
    const data = e.data != null ? e.data : e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
    if (/^insertFrom(Paste|Yank)/.test(t)){ no(); paste(data); return; }
    if (!e.cancelable) return;   // составной ввод Android: разберётся reconcile
    const q = whole(); if (!q) return;
    const many = q.a.i !== q.b.i;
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
    if (!q.col && many){ no(); insert(cut(q), data || ''); return; }
    if (/\n/.test(data)){ no(); paste(data); return; }
    if (!q.x && data){ no(); insert(q.a, data); }
  }
  function onInput(e){
    if (e.target === T){
      const t = readX(T).replace(/\s*\n\s*/g, ' ').slice(0, 300);
      if (t !== o.title){ group('title', 't'); o = Object.assign({}, o, { title:t }); changed(); }
      T.classList.toggle('e', !readX(T)); if (!T.firstChild) T.append(document.createElement('br'));
      return;
    }
    const f = e.target.dataset && e.target.dataset.f, n = e.target.closest('.ln');
    if (f && n){ group('who' + f, n.dataset.id); up(n.dataset.id, { [f]:e.target.value }); const m = e.target.parentElement; m.dataset.v = e.target.value || e.target.placeholder; m.className = nmCls(f, e.target.value); sync(n.dataset.id); car = { id:n.dataset.id, f, off:e.target.selectionStart }; changed(); return; }
    if (e.target !== R) return;
    reconcile(); caretSync();
    if (cur) see(cur);
  }
  /* Где курсор сейчас: текущая строка, выделение, ряд вариантов */
  function caretSync(){
    if (!R || inUndo) return;
    const a = document.activeElement;
    if (a === T){ const s = getSelection(); if (s.rangeCount && T.contains(s.anchorNode)) car = { id:'t', off:offIn(T, s.anchorNode, s.anchorOffset) }; if (cur) setCur(null); if (saved) saved = null; place(); return; }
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
    if (t.dataset && t.dataset.f){
      const id = t.closest('.ln').dataset.id, f = t.dataset.f, p = t.selectionStart === t.selectionEnd ? t.selectionStart : -1;
      if (k === 'Enter'){ stop(); if (f === 'first') focus(id, { f:'last', off:'end' }); else after(id); }
      else if (k === 'Backspace' && !t.value){ stop(); if (f === 'last') focus(id, { f:'first', off:'end' }); else focus(id, 'end'); }
      else if (!e.shiftKey && plain){
        if (k === 'ArrowUp' || (k === 'ArrowLeft' && !p && f === 'first')){ stop(); focus(id, 'end'); }
        else if (k === 'ArrowLeft' && !p){ stop(); focus(id, { f:'first', off:'end' }); }
        else if (k === 'ArrowRight' && p === t.value.length){ stop(); if (f === 'first') focus(id, { f:'last', off:0 }); else step(id, 1); }
        else if (k === 'ArrowDown'){ stop(); step(id, 1); }
      }
      return;
    }
    if (!O.hidden && !saved && !e.shiftKey && plain){
      if (k === 'ArrowRight' || k === 'ArrowLeft'){ stop(); const n = O.children.length; mark(k === 'ArrowRight' ? hi + 1 : hi < 0 ? n - 1 : hi - 1 + n); return; }
      if (k === 'Enter' && hi >= 0){ stop(); add(O.children[hi].dataset.add); return; }
    }
    if (k === 'Escape' && !O.hidden){ off = cur; if (saved) O.hidden = true; else place(); return; }
    if (t === T){ if ((k === 'ArrowDown' || (k === 'ArrowRight' && car && car.off >= o.title.length)) && !e.shiftKey && plain){ const r = caretRect(T); if (k === 'ArrowRight' || !r || T.getBoundingClientRect().bottom - r.bottom < 24){ stop(); focus(rows()[0].id); } } return; }
    const b = t.closest && t.closest('.fix,.rt'), isl = b ? row(b.closest('.ln').dataset.id) : t === R && cur && isle(row(cur)) && getSelection().isCollapsed ? row(cur) : null;
    if (isl){
      if (k === 'Enter' && plain){ stop(); if (isl.type === 'scripture' && b) bar.open(isl.id); else after(isl.id); }
      else if ((k === 'Backspace' || k === 'Delete') && plain){ stop(); if (rows()[0] !== isl) toText(isl.id); }
      else if (/^Arrow/.test(k) && !e.shiftKey && plain){ stop(); step(isl.id, k === 'ArrowUp' || k === 'ArrowLeft' ? -1 : 1); }
      else if (k === ' ' && b && isl.type !== 'scripture') stop();
      return;
    }
    if (t !== R || !plain) return;
    const w = whole();
    if (w && !w.col && !w.x && (k === 'Backspace' || k === 'Delete' || k === 'Enter' || k.length === 1)){   // конец выделения — в заставке или Писании: браузер сам не удалит
      stop(); const p = cut(w); if (k.length === 1) insert(p, k); return;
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
    const t = e.target.closest('button'), ln = e.target.closest('.ln'), id = ln && ln.dataset.id;
    if (!t && mine && id && id === off && getSelection().isCollapsed){ off = null; place(); return; }
    if (!t && mine && e.target.classList.contains('who')){ focus(id, { f:'last', off:'end' }); return; }   // пустое место рядом с автором
    if (!t){ if (mine && ((e.target === W && !OL_PANELS.wide()) || e.target === D || e.target === R)) miss(e); return; }
    const d = t.dataset;
    if (d.z){ bar.tap(d.z, e.shiftKey); return; }
    if (d.add) add(d.add);
    else if (d.rm !== undefined) drop(id);
    else if (d.tr !== undefined) bar.open(id, true);
    else if (d.ed !== undefined) bar.open(id);
    else if (d.file !== undefined){ pend = id; FILE.value = ''; FILE.click(); }
    else if (d.url !== undefined){ const r = row(id); act(() => up(id, { text:r.url, url:'', }), () => id, 'end'); }
    else if (t.classList.contains('fix')) focus(id);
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
    if (e.target.closest('input')) return;
    e.preventDefault();
    if (document.activeElement === T){ const p = clean(cd.getData('text/plain')).join(' '); if (p) typeTitle(p); return; }
    if (document.activeElement !== R) return;
    const plainText = cd.getData('text/plain'), own = cd.getData('application/x-crosspect-rows'), r = row(cur);
    if (own && pasteRows(own)) return;
    if (f && !plainText){ if (r && (r.type === 'image' || (r.type === 'text' && !r.text))) picture(f, r.id); return; }
    paste(plainText || html(cd.getData('text/html')));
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

  const E = { rows, row, el, up, group, changed, sync, draw, focus, after, step, toText, setCur, place, get W(){ return W; }, on:() => !!o && !!R && mine, blank:id => splice(at(id), 1, olRow('text', { id })) };
  const bar = olBar(E);

  /* ----- Лист ----- */
  function build(host){
    W = host.closest('.scr'); W.classList.toggle('ro', !mine);
    const ed = mine ? { contenteditable:'true', spellcheck:'true', autocapitalize:'sentences', autocorrect:'on', 'data-gramm':'false' } : {};
    T = h('div', Object.assign({ class:'x doc-t', 'data-ph':'Название проповеди', role:mine ? 'textbox' : 'heading', 'aria-label':'Название проповеди', enterkeyhint:'next' }, ed));
    R = h('div', Object.assign({ class:'rows' }, mine ? { role:'textbox', 'aria-multiline':'true', 'aria-label':'Текст проповеди' } : {}, ed));
    C0 = h('div', { class:'cap' }, h('br')); C1 = h('div', { class:'cap' }, h('br'));
    O = h('div', { id:'opts', role:'group', 'aria-label':'Что вставить', hidden:true });
    FILE = h('input', { type:'file', accept:'image/jpeg,image/png,image/webp', hidden:true, onchange:e => picture(e.target.files[0], pend) });
    const day = mine ? h('button', { type:'button', class:'dt', 'aria-haspopup':'dialog', onclick:() => datePop(day, o.date, setDate) }) : olDay(o.date);
    D = h('div', { class:'doc' }, h('div', { class:'ti' }, T, h('div', { class:'sub doc-sub' }, day, olName(o) ? ' · ' + olName(o) : '')), R, O, FILE);
    host.replaceChildren(D);
    T.innerHTML = txt(o.title);
    paintDate();
    if (!mine) return;
    D.addEventListener('beforeinput', onBefore); D.addEventListener('input', onInput); D.addEventListener('keydown', onKey); D.addEventListener('keyup', e => { shift = e.shiftKey; });
    D.addEventListener('compositionstart', e => { comp = true; O.hidden = true; if (e.target === R){ const q = whole(); if (q && !q.col && q.a.i !== q.b.i) cut(q); } });
    D.addEventListener('compositionend', () => { comp = false; setTimeout(() => { if (!R || comp) return; reconcile(); caretSync(); if (later){ const x = later; later = null; update(x); } }); });
    D.addEventListener('paste', onPaste);
    D.addEventListener('copy', e => { if (document.activeElement === R){ const q = whole(); if (q && !q.col) copyOut(e, q); } });
    D.addEventListener('cut', e => { if (document.activeElement === R){ const q = whole(); if (q && !q.col && copyOut(e, q)) cut(q); } });
    D.addEventListener('dragstart', e => e.preventDefault());
    D.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    D.addEventListener('drop', onDrop);
    D.addEventListener('focusin', e => { const n = e.target.closest('.ln'); if (n){ setCur(n.dataset.id); if (e.target.dataset.f) car = { id:n.dataset.id, f:e.target.dataset.f, off:e.target.selectionStart }; } place(); });
    D.addEventListener('focusout', e => { const n = e.target.closest('.ln'), id = n ? n.dataset.id : null; setTimeout(() => {
      if (!R) return;
      const v = document.activeElement;
      if (id && bar.ed === id && !(el(id) && el(id).contains(v)) && document.hasFocus()) bar.fold(cur !== id ? cur : null);
      if (!D.contains(v)){ const r = cur && row(cur); if (r && r.type === 'video') link(r.id); }
      place();
    }); });
    W.addEventListener('mousedown', e => { down = e.target; drag = true; if (e.target.closest('#opts,.bar,.rm,.rt,.tr,.mini')) e.preventDefault(); });
    W.addEventListener('click', onClick);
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
  document.addEventListener('keydown', e => {
    if (!R || !mine || !(e.ctrlKey || e.metaKey) || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.code === 'KeyZ'){ e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if (e.code === 'KeyY'){ e.preventDefault(); redo(); }
    else if (e.code === 'KeyS'){ e.preventDefault(); ctx.session.now(); }
  });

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
    ctx = c; mine = !!c.mine; o = doc; cur = saved = car = off = armed = pend = grp = later = null; hist = []; redoS = []; comp = false; busyPic.clear(); badPic.clear(); bar.stop();
    if (mine && o.rows.length < 2) splice(1, 0, olRow('text'));   // писать есть где всегда
    build(host); draw(); fit(); tellHist();
    if (!mine) return;
    bar.load(bar.lastTr()); bar.fillAll();
    const last = rows()[rows().length - 1];
    if (!TOUCH) if (!o.title) focus('t'); else if (rows().every(r => r.type === 'splash' || (r.type === 'text' && !r.text)) && last.type === 'text') focus(last.id);
  }
  function update(doc){
    if (!R) return;
    if (comp){ later = doc; return; }
    const a = document.activeElement, here = D.contains(a), c = car;
    const wip = bar.ed && row(bar.ed), p = c && spot(c.id), q = W.getBoundingClientRect(), near = !p || (p.bottom > q.top && p.top < q.bottom);   // отлистнули — лист остаётся где был
    o = doc; hist = []; redoS = [];
    if (wip && olNoPlace(wip)) setRows(rows().map(r => r.id === wip.id && r.type === 'text' && !r.text ? wip : r));   // здесь как раз выбирают место: в облаке это пока пустая строка
    grp = null; saved = null;
    if (bar.ed && !(row(bar.ed) && row(bar.ed).type === 'scripture')) bar.stop();
    draw(true); if (mine) bar.fillAll(); tellHist();
    const s = D.querySelector('.doc-sub'); if (s && s.lastChild.nodeType === 3 && s.lastChild !== s.firstChild) s.lastChild.data = olName(o) ? ' · ' + olName(o) : '';
    if (mine && here && c && !bar.ed && (c.id === 't' || row(c.id))) focus(c.id, c.f ? c : c.off, !near);
  }
  function close(){
    closeCalendar();
    if (mine && o){
      const id = bar.ed; bar.stop();
      if (id && row(id) && olNoPlace(row(id))){ E.blank(id); changed(); }
      rows().forEach(r => link(r.id));   // адрес видео набран, а из строки не вышли
    }
    urls.forEach(p => p.then(u => { if (u) URL.revokeObjectURL(u); }, () => {})); urls.clear();
    W = D = T = R = O = C0 = C1 = FILE = ctx = o = null; mine = false;
    ['--vh', '--vt'].forEach(k => document.documentElement.style.removeProperty(k));
  }
  function setStatus(k){ if (!o || !mine) return; o = Object.assign({}, o, { status:k }); changed(); }
  return { open, update, close, undo, redo, setStatus, doc:() => o };
})();
