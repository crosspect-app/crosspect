'use strict';

/* ========= «Текст»: строки листа ↔ блоки (этап 11.6) =========
   Документ один — state.blocks. Лист («Конспекты», outlines/ol-editor.js) работает со строками; здесь они собираются из блоков (txDerive)
   и записываются обратно (txApply). Правила — docs/arch/text.md. Главное: блок узнаётся по id, пишется только то, что поменяли в строке,
   поэтому открытый и не тронутый конспект не меняется, а оформление, картинки и деление отрывка правку текста переживают.
   Строки с cx — слайды, которых текстом не выразить: видны целиком, правятся в «Слайдах». */

/* ----- Текст ----- */
const txCache = new Map();
/* текст под слайдом → абзацы { text, m }. Абзацы разделяет пустая строка (<br><br>), одиночный <br> — перенос внутри абзаца */
function txParas(html){
  if (!html) return [];
  let a = txCache.get(html);
  if (!a){
    const x = richParse(html); a = [];
    for (let p = 0;;){ const n = x.text.indexOf('\n\n', p); a.push(richPart(x, p, n < 0 ? undefined : n)); if (n < 0) break; p = n + 2; }
    while (a.length && !a[a.length - 1].text.trim()) a.pop();
    if (txCache.size > 3000) txCache.clear();
    txCache.set(html, a);
  }
  return a;
}
const txTail = x => { const t = x.text.replace(/\n+$/, ''); return t.length === x.text.length ? { text:x.text, m:x.m || '' } : richPart(x, 0, t.length); };   // без пустых строк в конце: их нет и после перезагрузки (sanitize)
const txHTML = x => { const t = txTail(x); return t.text.trim() ? richHTML(t.text, t.m) : ''; };
function txSpeech(list){
  let n = list.length; while (n && !list[n - 1].text.trim()) n--;
  return n ? txHTML(richGlue(...list.slice(0, n).flatMap((x, i) => i ? [{ text:'\n\n' }, x] : [x]))) : '';
}
const txEq = (a, b) => { a = txTail(a); b = txTail(b); return a.text === b.text && a.m === b.m; };

/* ----- Блок → строка ----- */
/* Место Писания, которое правится на листе: одно на слайде, из Библии. Иначе null */
function txScr(b){
  const it = b && b.type === 'scripture' && Array.isArray(b.items) && b.items.length === 1 ? b.items[0] : null;
  return it && it.kind === 'scripture' && !it.manual && OL_TR[it.lang] ? it : null;
}
const txThesis = b => { const a = b.parts || []; return a.length === 1 && a[0].kind === 'text' ? a[0] : null; };
/* Поля слайда из нескольких частей подряд: части тезиса; свой текст и стихи Писания. o[k] — где лежит HTML; tx — текст, а не стих;
   blank — пустая строка внутри места (TX_ROWS.blank): она есть только на листе, частью слайда станет с первой буквой */
const txBlankAt = b => TX_ROWS.blank && TX_ROWS.blank.id === b.id ? Math.min(TX_ROWS.blank.i, b.items.length) : -1;
const txVs = it => it.manual ? it.verses : txVerses({ items:[it] });
function txFields(b){
  if (b.type === 'thesis') return b.parts.filter(p => p.kind === 'text').map(o => ({ o, k:'html', tx:1 }));
  const out = [], bl = txBlankAt(b), blank = () => out.push({ blank:bl, tx:1 });
  b.items.forEach((it, i) => {
    if (i === bl) blank();
    if (it.kind === 'text') out.push({ o:it, k:'html', tx:1 });
    else if (it.kind === 'scripture') txVs(it).forEach((o, j, a) => out.push({ o, k:'text', i:j, a, it, own:it.manual ? 1 : 0 }));
  });
  if (bl === b.items.length) blank();
  return out;
}
/* Части слайда Писания по порядку: line — линия, tx — свой текст (поле n), bl — пустая строка, иначе место: k — номер в items, a…b — его поля */
function txPs(b){
  const out = [], bl = txBlankAt(b); let n = 0; const blank = () => out.push({ bl:1, tx:1, n:n++ });
  b.items.forEach((it, k) => {
    if (k === bl) blank();
    if (it.kind === 'line') out.push({ k, line:1 });
    else if (it.kind === 'text') out.push({ k, tx:1, n:n++ });
    else {
      const p = it.manual ? { k, man:1, book:it.mBook || '', chapter:it.mChapter || '', vs:it.mVerses || '', tr:it.translation || '' } : { k, lang:it.lang, book:it.book, chapter:it.chapter, sel:it.sel.slice() };
      p.a = n; n += txVs(it).length; p.b = n; out.push(p);
    }
  });
  if (bl === b.items.length) blank();
  return out;
}
const txField = f => f.blank !== undefined ? { tx:1, text:'', m:'' } : f.tx ? Object.assign({ tx:1 }, richParse(f.o.html)) : Object.assign(txVerse(f.o, f.i, f.a), f.own ? { own:1 } : {});
/* Стих на листе: { num, text, m }; mg — в этом переводе он объединён с соседним. Правится прямо там (этап 11.7) */
const txVerse = (v, i, a) => { const x = Object.assign({ num:String(v.num || '') }, richParse(v.text)); if (v.orig === '' && a.some(z => z.orig)) x.mg = 1; return x; };
const txItems = b => b.items.filter(it => it.kind === 'scripture'), txVerses = b => txItems(b).flatMap(it => (it.verses || []).filter(v => v.num || plain(v.text).trim()));   // стихи слайда подряд
/* Стих правили: текст или оформление не те, что в переводе. Своему переводу и стихам без исходного текста возвращать нечего */
const txFix = (it, v) => v.text !== esc(v.orig || '') && (v.orig ? (x => !!x.m || x.text !== v.orig.replace(/\u00a0/g, ' '))(richParse(v.text)) : !!plain(v.text).trim() && it.verses.some(z => z.orig));
const txFixed = b => !!b && b.type === 'scripture' && b.items.some(it => it.kind === 'scripture' && !it.manual && (it.verses || []).some(v => txFix(it, v)));
function txReset(b){ txItems(b).forEach(it => { if (it.manual) return; it.verses.forEach(v => { if (txFix(it, v)) v.text = esc(v.orig || ''); }); syncVerses(it); }); }
function txRow(b, u){
  const r = { id:u.id, type:b.type }, S = v => String(v == null ? '' : v), extra = a => { a = a.map(S).map(x => x.trim()).filter(Boolean); if (a.length) r.extra = a; return r; };
  switch (b.type){
    case 'splash': return r;
    case 'note': return Object.assign(r, { text:S(b.text) });
    case 'scripture': {
      const it = txScr(b);
      if (!it || txBlankAt(b) >= 0) return Object.assign(r, { cx:'', ps:txPs(b), verses:txFields(b).map(txField) });   // несколько частей, своё место или рядом с местом открыта пустая строка
      const has = it.verses.some(v => v.orig || plain(v.text).trim());
      Object.assign(r, { lang:it.lang, book:it.book, chapter:it.chapter, sel:it.sel.slice(), verses:has ? it.verses.map(txVerse) : [] });
      if (u._part){ const st = partStarts(b), k = u._part.k; Object.assign(r, { of:b.id, k, vs:[st[k], k + 1 < st.length ? st[k + 1] : it.verses.length], nm:olRef(Object.assign({}, r, { sel:u.items[0].sel })) }); }
      return r;
    }
    case 'thesis': {
      const p = txThesis(b);
      if (p) return Object.assign(r, richParse(p.html));
      let n = 0;
      return Object.assign(r, { cx:b.parts.map((q, k) => q.kind === 'line' ? '\u0002' + k + '\u0002' : '\u0001' + n++ + '\u0001').join(''), verses:txFields(b).map(txField) });
    }
    case 'quote': return Object.assign(r, richParse(b.text), { first:S(b.first), last:S(b.last), caption:S(b.caption) });
    case 'image': {   // название и комментарий (desc); описание, которое повторяет название, комментарием не считаем
      const pics = picLayers(b).filter(l => l.kind === 'pic'), d = S(b.desc);
      extra(picLayers(b).filter(l => l.kind === 'text').map(l => l.text));
      return Object.assign(r, { text:S(b.name), note:d.trim() === S(b.name).trim() ? '' : d }, pics.length ? { imageId:pics[0].imageId } : {}, pics.length > 1 ? { many:true } : {});
    }
    case 'video': return Object.assign(r, { text:S(b.desc) });
    default: return Object.assign(r, { text:S(b.desc) });
  }
}

/* ----- Блоки → лист ----- */
const TX_ROWS = { rows:[], fresh:new Set(), blank:null };   // rows — строки, которые сейчас на листе; fresh — места Писания, вставленные только что: передумали — исчезают; auto — пустая строка, которую лист поставил сам
/* Место, которое ещё не выбрали: на листе — полоса, в документе — уже пустой слайд (этап 11.12), в облаке его ещё нет (txStored); передумали — слайд снова станет пустой строкой */
const txPending = r => r.type === 'scripture' && !r.book && r.cx === undefined && (TX_ROWS.fresh.has(r.id) || !blockById(r.id));
/* Конспект для записи — в облако, черновик, оператору: место Писания, которое как раз выбирают, туда не идёт (закрыли вкладку с открытой
   полосой — пустого слайда не останется), его текст — у слайда перед ним. Сам документ не меняется */
const txWaits = b => b.type === 'scripture' && TX_ROWS.fresh.has(b.id) && b.items.length === 1 && b.items[0].kind === 'scripture' && !b.items[0].manual && !b.items[0].book;
function txStored(s){
  if (s !== state || !s.blocks.some(txWaits)) return s;
  const out = Object.assign({}, s, { settings:Object.assign({}, s.settings), blocks:[] });
  s.blocks.forEach(b => {
    if (!txWaits(b)){ out.blocks.push(b); return; }
    if (!plain(b.speech || '').trim()) return;
    let i = out.blocks.length - 1; while (i >= 0 && !TYPES[out.blocks[i].type].slide) i--;
    if (i < 0){ out.settings.lead = joinSpeech(leadText(out), b.speech); return; }
    tailSpeech(out.blocks[i] = JSON.parse(JSON.stringify(out.blocks[i])), b.speech);
  });
  return out;
}
/* Не слайд, а метка между абзацами: заметка оператору, видео */
const txIsMark = r => r.type === 'note' || r.type === 'video';
const txIsText = r => r.type === 'text';
const txKey = r => { const x = Object.assign({}, r); delete x.was; if (x.text !== undefined) Object.assign(x, txTail(x)); if (x.cx !== undefined && x.verses) x.verses = x.verses.map(v => v.tx ? Object.assign({}, v, txTail(v)) : v); if (r.type === 'image') x.text = cleanName(x.text); return canon(x); };
/* old — строки, что на листе: у тех же абзацев остаются те же id (и курсор), а пустые строки, которых в документе нет, — на месте */
function txDerive(old){
  old = old || [];
  const was = new Map(old.map(r => [r.id, r])), prev = new Map();
  { let k = '', note = null; old.forEach(r => { if (txIsText(r)){ if (!prev.has(k)) prev.set(k, []); prev.get(k).push({ r, note }); } else if (txIsMark(r)) note = r.id; else { k = r.id; note = null; } }); }
  const keep = r => { const q = was.get(r.id); return q && q.type === r.type && txKey(q) === txKey(r) ? q : r; }, out = [];
  /* Текст одного слайда (или части отрывка) и заметки, которые стоят внутри него */
  const unit = (id, html, notes, end) => {
    const P = txParas(html), all = prev.get(id) || [];
    let n = all.length; while (n && !all[n - 1].r.text.trim()) n--;
    const B = all.slice(0, n).map(x => x.r), res = []; let tail = all.slice(n), a = 0, p = P.length - 1, q = B.length - 1;
    while (a <= p && a <= q && txEq(P[a], B[a])) res[a] = B[a++];
    while (p >= a && q >= a && txEq(P[p], B[q])) res[p--] = B[q--];
    for (let i = a; i <= p; i++) res[i] = i <= q ? olRow('text', Object.assign({ id:B[i].id }, P[i])) : olRow('text', P[i]);
    let i = 0;
    const flushTail = nid => { tail = tail.filter(x => x.note === nid || (nid === null && !notes.some(z => z.b.id === x.note)) ? (out.push(x.r), false) : true); };
    const mid = notes.filter(z => z.n < res.length || !end);
    mid.forEach(z => { while (i < z.n && i < res.length) out.push(res[i++]); const last = i >= res.length; if (last) flushTail(null); out.push(keep(txRow(z.b, z.b))); if (last) flushTail(z.b.id); });   // пустые строки — по ту же сторону заметки
    while (i < res.length) out.push(res[i++]);
    flushTail(null);
    notes.filter(z => !mid.includes(z)).forEach(z => { out.push(keep(txRow(z.b, z.b))); flushTail(z.b.id); });
    tail.forEach(x => out.push(x.r));
  };
  const bs = state.blocks;
  const L = leadText(state), Ln = txParas(L).length, lead = [];
  if (!bs.length && !L) return old.length && old.every(r => txIsText(r) && !r.text.trim()) ? old : [olRow('text')];   // пустой конспект: одна строка, она только на листе
  while (bs[lead.length] && !TYPES[bs[lead.length].type].slide){ const b = bs[lead.length], at = b.at; lead.push({ b, n:at && at.s === '' ? Math.min(+at.n || 0, Ln) : Ln }); }   // заметки до первого слайда
  if (lead.length || L || prev.has('')) unit('', L, lead, false);
  for (let i = lead.length; i < bs.length; i++){
    const b = bs[i];
    if (!TYPES[b.type].slide){ out.push(keep(txRow(b, b))); continue; }
    const us = unitsOf(b), ids = us.map(u => u.id), notes = us.map(() => []); let at = 0, n = 0;
    while (bs[i + 1] && !TYPES[bs[i + 1].type].slide){
      const z = bs[++i], x = z.at && typeof z.at === 'object' ? ids.indexOf(z.at.s) : -1, len = k => txParas(us[k].speech).length;
      const k = x < 0 ? us.length - 1 : x, m = x < 0 ? len(k) : Math.min(+z.at.n || 0, len(k));
      if (k > at){ at = k; n = m; } else if (k === at) n = Math.max(n, m);
      notes[at].push({ b:z, n });
    }
    us.forEach((u, k) => { out.push(keep(txRow(b, u))); unit(u.id, u.speech, notes[k], k === us.length - 1); });
  }
  if (out.length === 1 && out[0].type === 'splash'){ const t = olRow('text'); TX_ROWS.auto = t.id; out.push(t); }   // одна заставка: писать есть где всегда
  return out;
}

/* ----- Лист → блоки -----
   Возвращает { dirty — документ изменился, re — лист надо собрать заново: строки встали не так, как их покажут блоки } */
function txApply(rows){
  const B = new Map(state.blocks.map(b => [b.id, b])), was = new Map(TX_ROWS.rows.map(r => [r.id, r])), items = [], byB = new Map(), out = { dirty:false, re:false };
  const lead = { list:[], notes:[] };   // текст и заметки до первого слайда
  let cur = lead, structure = '';
  const box = (b, k) => { let x = byB.get(b); if (!x){ x = { b, units:[] }; byB.set(b, x); items.push(x); } return x.units[k] || (x.units[k] = { k, list:[], notes:[] }); };
  rows.forEach(r => {
    if (txIsText(r)){
      cur.list.push(r);
      return;
    }
    let b = B.get(srcId(r.id)); const isNew = !b;
    if (isNew){ b = txNew(r); if (r.type === 'scripture' && !r.book && r.cx === undefined && !r.seed) TX_ROWS.fresh.add(r.id); }
    structure += '|' + r.id;
    if (txIsMark(r)){
      if (isNew || was.get(r.id) !== r) txWrite(b, r, out);
      cur.notes.push({ b, n:cur.list.length });
      return;
    }
    if (isNew ? !r.seed : was.get(r.id) !== r && !r.k) txWrite(b, r, out);   // место, перевод и стихи — у первой части отрывка
    cur = box(b, +r.k || 0);
  });
  const next = [], putNote = (q, at) => { if (canon(at) !== canon(q.b.at || null)){ if (at) q.b.at = at; else delete q.b.at; out.dirty = true; } next.push(q.b); };
  { const l = txSpeech(lead.list), len = txParas(l).length;
    if (l !== txSpeech(txParas(leadText(state)))){ if (l) state.settings.lead = l; else delete state.settings.lead; out.dirty = true; }
    lead.notes.forEach(q => putNote(q, q.n >= len ? null : { s:'', n:q.n })); }
  items.forEach(x => {
    next.push(x.b);
    const us = unitsOf(x.b);
    us.forEach((u, k) => {
      const z = x.units[k] || { list:[], notes:[] }, html = txSpeech(z.list);
      if (html !== txSpeech(txParas(u.speech))){ u.speech = html; out.dirty = true; }
      const len = txParas(html).length;
      z.notes.forEach(q => putNote(q, k === us.length - 1 && q.n >= len ? null : { s:u.id, n:Math.min(q.n, len) }));
    });
    if (x.units.length > us.length) x.units.slice(us.length).forEach(z => { if (z) z.notes.forEach(q => next.push(q.b)); });
  });
  if (next.length !== state.blocks.length || next.some((b, i) => b !== state.blocks[i])){ state.blocks = next; out.dirty = true; }
  const old = TX_ROWS.rows.filter(r => !txIsText(r)).map(r => '|' + r.id).join('');
  if (structure !== old || out.scr) out.re = true;
  TX_ROWS.rows = rows;
  return out;
}
/* Новый слайд. seed — слайд, вырезанный или скопированный с листа: со всем оформлением */
function txNew(r){
  const b = r.seed ? Object.assign(JSON.parse(JSON.stringify(r.seed)), { id:r.id }) : Object.assign(newBlock(r.type), { id:r.id });
  if (r.type === 'scripture' && !r.seed) b.items = [newScripture(r.lang)];
  return b;
}
/* Места на слайде из нескольких частей. true — хотя бы одно выбрали заново */
function txPlaces(b, r, set){
  let hit = false;
  r.ps.forEach(p => {
    const it = b.items[p.k]; if (p.line || p.tx || !it) return;
    if (p.man){ if (!it.manual) return; set(it, 'mBook', p.book); set(it, 'mChapter', p.chapter); set(it, 'mVerses', p.vs); set(it, 'translation', p.tr); set(it, 'ref', manualRef(it)); return; }
    if (it.manual || (it.lang === p.lang && it.book === p.book && it.chapter === p.chapter && formatSel(it.sel) === formatSel(p.sel))) return;
    if (it.lang === p.lang && it.book === p.book && it.chapter === p.chapter) it.sel = p.sel.slice();
    else { if (it.lang !== p.lang) state.settings.lang = p.lang; Object.assign(it, { lang:p.lang, book:p.book, chapter:p.chapter, sel:p.sel.slice(), verses:[] }); }
    syncVerses(it); hit = true;
  });
  return hit;
}
function txWrite(b, r, out){
  const set = (o, k, v) => { if (o[k] !== v){ o[k] = v; out.dirty = true; } };
  const verses = list => { if (r.verses.length === list.length) list.forEach((v, i) => { if (!txEq(richParse(v.text), r.verses[i])) set(v, 'text', txHTML(r.verses[i])); }); };   // стихов нет — текст ещё в пути
  if (r.cx !== undefined){
    if (!r.verses) return;
    const a = txFields(b); let hit = false;
    if (r.ps && txPlaces(b, r, set)){ out.dirty = out.scr = true; return; }   // сменили место: стихи придут из перевода
    if (a.length !== r.verses.length) return;
    for (let i = a.length - 1; i >= 0; i--) if (a[i].blank !== undefined && r.verses[i].text.trim()){   // в пустой строке начали писать — это уже часть слайда
      b.items.splice(a[i].blank, 0, Object.assign(newTextItem(), { html:txHTML(r.verses[i]) })); TX_ROWS.blank = null; out.dirty = out.scr = true;
    }
    a.forEach((f, i) => { if (f.blank !== undefined) return; if (f.own) set(f.o, 'num', String(r.verses[i].num || '').trim()); if (!txEq(richParse(f.o[f.k]), r.verses[i])){ set(f.o, f.k, txHTML(r.verses[i])); hit = true; } });
    if (hit && b.type === 'thesis'){ syncThesisText(b); syncAutoName(b); }
    return;
  }
  switch (r.type){
    case 'thesis': { const p = txThesis(b), h = txHTML(r); if (p && h !== txHTML(richParse(p.html))){ p.html = h; syncThesisText(b); syncAutoName(b); out.dirty = true; } return; }
    case 'quote': { const h = txHTML(r); if (h !== txHTML(richParse(b.text))) set(b, 'text', h); set(b, 'first', r.first || ''); set(b, 'last', r.last || ''); set(b, 'caption', r.caption || ''); return; }
    case 'note': set(b, 'text', r.text); return;
    case 'image': { const n = cleanName(r.text); if (n !== cleanName(b.name)) set(b, 'name', n); set(b, 'desc', r.note || ''); return; }
    case 'video': set(b, 'desc', r.text || ''); return;
    case 'scripture': {
      const it = txScr(b); if (!it) return;
      if (it.lang === r.lang && it.book === r.book && it.chapter === r.chapter){ if (formatSel(it.sel) === formatSel(r.sel)){ verses(it.verses); return; } it.sel = r.sel.slice(); }
      else { if (it.lang !== r.lang) state.settings.lang = r.lang; Object.assign(it, { lang:r.lang, book:r.book, chapter:r.chapter, sel:r.sel.slice(), verses:[] }); }
      syncVerses(it); out.dirty = out.scr = true;
    }
  }
}

/* ----- Курсор: место, которое переживает пересборку строк, — { u: слайд, k: номер абзаца (−1 — сам слайд), off, f; в Писании y — номер стиха по порядку } ----- */
function txCarOf(c, rows){
  if (!c) return null;
  if (c.id === 't') return { u:'t', k:-1, off:c.off };
  if (c.y !== undefined) return { u:c.id, k:-1, y:c.y, off:c.off };
  let i = rows.findIndex(r => r.id === c.id); if (i < 0) return null;
  if (rows[i].type !== 'text') return { u:c.id, k:-1, off:c.off, f:c.f };
  let k = 0; while (--i >= 0 && (txIsText(rows[i]) || txIsMark(rows[i]))) if (!txIsMark(rows[i])) k++;
  return { u:i < 0 ? '' : rows[i].id, k, off:c.off };
}
function txCarAt(c, rows){
  if (!c) return null;
  if (c.u === 't') return { id:'t', off:c.off };
  if (c.y !== undefined){ const g = srcId(c.u), r = rows.find(r => (r.of || r.id) === g && olHasVerse(r, c.y)); if (r) return { id:r.id, g, y:c.y, off:c.off }; }
  let i = c.u ? rows.findIndex(r => r.id === c.u) : -1; if (c.u && i < 0) return null;
  if (c.k < 0) return { id:c.u, off:c.off, f:c.f };
  let k = c.k, last = null, hit = false;
  while (!hit && ++i < rows.length && (txIsText(rows[i]) || txIsMark(rows[i]))) if (rows[i].type === 'text'){ last = rows[i]; hit = !k--; }
  return hit ? { id:last.id, off:c.off } : { id:last ? last.id : c.u, off:'end', miss:true };   // той строки нет: она была пустой, а пустые живут только на листе
}

/* ----- Буфер обмена: слайд уносит с собой весь блок ----- */
function txPack(rows){
  return rows.filter(r => !(r.k && rows.some(x => x.id === r.of))).map(r => {
    const b = r.type === 'text' || r.k ? null : blockById(r.id); if (r.k || txPending(r)) return { type:'text', text:'' };
    if (!b) return r;
    const seed = JSON.parse(JSON.stringify(b)); ['at', 'collapsed'].forEach(k => delete seed[k]);
    if (seed.speech) seed.speech = ''; if (seed.split) delete seed.split.speech;
    const x = Object.assign({}, r, { seed }); ['of', 'k', 'vs', 'nm'].forEach(k => delete x[k]);
    return x;
  }).filter((r, i, a) => r.type !== 'text' || r.text || a.length < 2);
}
/* same — вставляют в тот же конспект: картинки у неё уже есть */
function txUnpack(rows, same){
  return rows.map(r => {
    if (!r || !r.seed || !TYPES[r.type] || r.seed.type !== r.type){ const x = Object.assign({}, r); delete x.seed; return x; }
    const d = normalize({ blocks:[r.seed] }).blocks[0]; if (!d) return { type:'text', text:r.text || '' };
    if (!same && d.layers) d.layers = d.layers.filter(l => l.kind !== 'pic');
    if (TYPES[d.type].slide) d.speech = '';
    return Object.assign(txRow(d, d), { seed:d });
  });
}
/* Деление отрывка с листа — то же, что «Вручную» в «Слайдах» (passage.js); начинается с того деления, которое видно. i — номер стиха по порядку,
   с которого начинается часть, on — разделить или соединить. На листе ничего не сдвигается: текст под отрывком и заметки остаются под ним */
function txCut(b, i, on){
  const it = b && splitItem(b); if (!it || !(i > 0) || !it.verses[i]) return;
  setSplitMode(b, 'manual'); passageTidy(b);
  const st = partStarts(b); if (st.includes(i) === on) return;
  const k = on ? st.filter(x => x < i).length - 1 : st.indexOf(i), text = partSpeech(b, k), above = on ? 0 : txParas(partSpeech(b, k - 1)).length;
  toggleBreak(b, +it.verses[i].num); passageTidy(b);
  if (on){ const u = unitsOf(b); u[k].speech = ''; u[k + 1].speech = text; }
  for (let j = state.blocks.indexOf(b) + 1; state.blocks[j] && !TYPES[state.blocks[j].type].slide; j++){
    const at = state.blocks[j].at, p = at && srcId(at.s) === b.id ? +String(at.s).split(PART_SEP)[1] || 0 : -1; if (p < k) continue;
    state.blocks[j].at = on ? { s:partId(b, p + 1), n:at.n } : { s:partId(b, p - 1), n:p === k ? at.n + above : at.n };
  }
}

/* ----- Линия в тезисе (просьба Виталия, 27 декабря) -----
   Часть i делится на куски a: первый — в ней самой, остальные — новые части с её размером и выравниванием, между ними линии.
   Возвращает место курсора: кусок k, буква off. Пустой первый кусок части не заводит: линия встаёт перед ней */
function txLine(b, i, a, k, off){
  const p = b.parts.filter(x => x.kind === 'text')[i]; if (!p) return null;
  const skip = !a[0].text.trim() && a.length > 1, out = []; let used = false, foc = null;
  a.forEach((x, j) => {
    if (j) out.push({ kind:'line' });
    if (!j && skip) return;
    if (j < a.length - 1 && !x.text.trim() && j) return;   // две линии подряд: между ними пусто
    const q = used ? Object.assign(newThesisPart(), JSON.parse(JSON.stringify(p))) : p; used = true;
    q.html = txHTML(x); out.push(q); if (j === k || (!foc && j > k)) foc = q;
  });
  b.parts.splice(b.parts.indexOf(p), 1, ...out);
  syncThesisText(b); syncAutoName(b);
  return { part:b.parts.filter(x => x.kind === 'text').indexOf(foc || p), off };
}
/* Убрать линию k. Соседние тексты — один, с переносом строки между ними; вид — от первого. Линия с краю — убирается только она */
function txUnline(b, k){
  const l = b.parts[k], p = b.parts[k - 1], n = b.parts[k + 1]; if (!l || l.kind !== 'line') return null;
  const T = b.parts.filter(x => x.kind === 'text'), at = x => T.indexOf(x);
  if (p && n && p.kind === 'text' && n.kind === 'text'){
    const x = txTail(richParse(p.html)), y = richParse(n.html), both = x.text.trim() && y.text.trim();
    p.html = txHTML(both ? richGlue(x, { text:'\n' }, y) : x.text.trim() ? x : y);
    b.parts.splice(k, 2); syncThesisText(b); syncAutoName(b);
    return { part:at(p), off:both ? x.text.length + 1 : x.text.trim() ? x.text.length : 0 };
  }
  b.parts.splice(k, 1); syncThesisText(b); syncAutoName(b);
  return n && n.kind === 'text' ? { part:at(n), off:0 } : p && p.kind === 'text' ? { part:at(p), off:'end' } : { part:0, off:0 };
}

/* ----- Части слайда Писания (этап 11.11). Поле n — номер в txFields; возвращают, куда поставить курсор: { y — поле, off } ----- */
const txItemOf = (b, n) => { const f = txFields(b)[n]; return !f ? b.items.length : f.blank !== undefined ? f.blank : b.items.indexOf(f.it || f.o); };
const txFieldAt = (b, i) => txFields(b).findIndex(f => f.blank !== undefined ? f.blank === i && txBlankAt(b) === i : b.items.indexOf(f.it || f.o) === i);
/* Пустая строка перед частью i */
function txBlank(b, i){ TX_ROWS.blank = { id:b.id, i }; return { y:txFields(b).findIndex(f => f.blank !== undefined), off:0 }; }
/* Две линии подряд — одна. at — номер части, за которым следим */
function txOneLine(b, at){
  const L = i => b.items[i] && b.items[i].kind === 'line';
  for (let i = b.items.length - 1; i > 0; i--) if (L(i) && L(i - 1)){ b.items.splice(i, 1); if (i < at) at--; }
  return at;
}
/* «---» в своём тексте или пустой строке: куски a — отдельные тексты, между ними линии. После последней линии пусто — там пустая строка */
function txScrLine(b, n, a, k, off){
  const f = txFields(b)[n]; if (!f || !f.tx) return null;
  const i = txItemOf(b, n), out = [], pos = []; TX_ROWS.blank = null;
  a.forEach((x, j) => { if (j) out.push(newLineItem()); pos[j] = i + out.length; if (x.text.trim()) out.push(Object.assign(newTextItem(), f.o ? { align:f.o.align, scale:f.o.scale } : {}, { html:txHTML(x) })); });
  b.items.splice(i, f.o ? 1 : 0, ...out); const at = txOneLine(b, pos[k]);
  return a[k].text.trim() ? { y:txFieldAt(b, at), off } : txBlank(b, at);
}
/* Убрать линию k: свой текст по обе стороны от неё — один */
function txScrUnline(b, k){
  const l = b.items[k], bl = txBlankAt(b); if (!l || l.kind !== 'line') return null;
  const p = b.items[k - 1], n = b.items[k + 1];
  if (bl === k + 1){ b.items.splice(k, 1); return txBlank(b, k); }
  if (p && n && p.kind === 'text' && n.kind === 'text'){
    const x = txTail(richParse(p.html)); p.html = txHTML(richGlue(x, { text:'\n' }, richParse(n.html))); b.items.splice(k, 2);
    return { y:txFieldAt(b, k - 1), off:x.text.length + 1 };
  }
  b.items.splice(k, 1);
  const y = n ? txFieldAt(b, k) : -1; return y >= 0 ? { y, off:0 } : { y:Math.max(0, txFields(b).length - 1), off:'end' };
}
/* Из строки ушли: пустой строки и пустых своих текстов больше нет. true — документ изменился */
function txTidyScr(b){
  if (TX_ROWS.blank && TX_ROWS.blank.id === b.id) TX_ROWS.blank = null;
  const keep = b.items.filter(it => it.kind !== 'text' || plain(it.html).trim()); if (keep.length === b.items.length || !keep.length) return false;
  b.items = keep; txOneLine(b, 0); return true;
}
/* Место, введённое вручную (часть k): on — сделать таким, off — вернуть перевод j; split — стих j делится на куски x и y, join — соединить с прежним,
   drop — пустой последний стих убрать и выйти из места, num — номер из начала текста перенести в поле */
function txManual(b, k, what, j, x, y){
  const it = b.items[k]; if (!it || it.kind !== 'scripture') return null;
  const at = (v, off) => ({ y:txFields(b).findIndex(f => f.o === v), off });
  if (what === 'on'){ toManual(it); it.verses.forEach(v => { v.text = ''; }); return () => { const n = OL_EDITOR.node(b.id), i = n && n.querySelector('.plc[data-s="' + k + '"] [data-mf=' + (it.mBook ? 'tr' : 'book') + ']'); if (i) i.focus({ preventScroll:true }); }; }
  if (what === 'off'){ fromManual(it, j); state.settings.lang = j; syncVerses(it); return null; }
  if (what === 'sync'){ syncManualVerses(it); return null; }
  const v = it.verses[j]; if (!v) return null;
  if (what === 'drop'){ it.verses.splice(j, 1); return txBlank(b, k + 1); }
  if (what === 'num'){ const z = richParse(v.text), m = /^\s*(\d{1,3})[\s.:)]+/.exec(z.text); if (m){ v.num = m[1]; v.text = txHTML(richPart(z, m[0].length)); } return at(v, 'end'); }
  if (what === 'join'){ const p = it.verses[j - 1], a = txTail(richParse(p.text)), z = richParse(v.text), sp = a.text && z.text ? ' ' : ''; p.text = txHTML(richGlue(a, { text:sp }, z)); it.verses.splice(j, 1); return at(p, a.text.length + sp.length); }
  const m = /^\s*(\d{1,3})[\s.:)]+/.exec(y.text), n = { num:m ? m[1] : nextNum(v.num), text:txHTML(m ? richPart(y, m[0].length) : richTrim(y, true, false)) };   // курсор стоял перед номером стиха — это он и есть
  v.text = txHTML(richTrim(x, false, true)); it.verses.splice(j + 1, 0, n); return at(n, 0);
}
