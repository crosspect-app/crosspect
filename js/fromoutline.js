'use strict';

/* ========= Презентация из конспекта (этап 11.4) =========
   «Новая презентация» → «Пустая» / «Из конспекта». Конспекты («Конспекты», outlines/) — spaces/{s}/outlines, список — по сводкам
   (cloud-api.mjs, watchOutlines): редактор и админ видят все, автор — только свои; открыть чужой можно, если он «Готово» (так решает и база).
   Презентация — отдельная копия: связи с конспектом у неё нет, картинки копируются в slideImages. Из какого конспекта она собрана,
   видно по номеру: «<номер>-ol-<номер конспекта>» — поэтому ни сводка, ни правила базы для пометки «Есть презентация» не нужны.
   «Что доделать» (outlineTodo) каждый раз считается по слайдам: сделали — пункт пропал; открыть снова — «⋯ → Что доделать». */
const OUTLINE_SEP = '-ol-';
const outlineIdOf = id => { const s = String(id || ''), i = s.lastIndexOf(OUTLINE_SEP); return i < 0 ? '' : s.slice(i + OUTLINE_SEP.length); };
const BLOCKS_MAX = 500;   // столько блоков примет база (firestore.rules, validSermon)

/* ----- «Пустая» / «Из конспекта» ----- */
function newMenu(anchor){
  const later = fn => () => setTimeout(fn, 0);   // после dropdown: он возвращает фокус кнопке
  dropdown(anchor, [{ label:'Пустая', pick:later(() => newSermon()) }, { label:'Из конспекта', pick:later(() => openOutlinePick()) }]);
}
const newButton = cls => { const b = h('button', { type:'button', class:'btn primary' + (cls || ''), 'aria-haspopup':'listbox', onclick:() => newMenu(b) }, ic('plus'), 'Новая презентация'); return b; };

/* ----- Выбор конспекта ----- */
let OLP = null;   // открытое окно: { list, error, q, busy — id конспекта, из которого собираем, unsub, box }
function openOutlinePick(){
  if (!cloudOn()) return;
  outlinePickStop();
  const W = OLP = { list:null, error:'', q:'', busy:'', unsub:null, box:h('div', { class:'olp-list' }) };
  const q = h('input', { type:'search', placeholder:'Имя или название', 'aria-label':'Поиск', oninput:e => { W.q = e.target.value; renderOutlinePick(); } });
  settingsOverlay.innerHTML = '';
  settingsOverlay.append(h('div', { class:'sheet olp-sheet', role:'dialog', 'aria-label':'Из конспекта' },
    h('div', { class:'sheet-head' }, h('div', { class:'sheet-title', text:'Из конспекта' }), iconBtn('close', 'Закрыть', closeSettings)),
    h('label', { class:'search' }, ic('search'), q), W.box));
  renderOutlinePick();
  settingsOverlay.classList.add('open');
  if (window.matchMedia('(pointer:fine)').matches) q.focus();
  W.unsub = cloud.api.watchOutlines(cloud.space, cloud.role === 'preacher' ? myEmail() : null,
    list => { W.list = list.filter(o => !o.deletedAt); W.error = ''; renderOutlinePick(); },
    e => { W.error = cloudExplain(e) || 'Не удалось загрузить конспекты.'; renderOutlinePick(); });
}
function outlinePickStop(){
  if (OLP && OLP.unsub){ try { OLP.unsub(); } catch(e){} }
  OLP = null;
}
/* Порядок: «Готово» на ближайшую дату, остальные «Готово», «В работе». Внутри — сначала будущие, от ближних к дальним, потом прошедшие, от новых к старым */
function outlineGroups(list, query, today){
  const low = s => String(s || '').toLowerCase().replace(/ё/g, 'е'), words = low(query).split(/\s+/).filter(Boolean);
  const order = (a, b) => {
    const x = a.date >= today, y = b.date >= today;
    return x !== y ? (x ? -1 : 1) : (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) * (x ? 1 : -1) || b.updatedAt - a.updatedAt;
  };
  const all = list.slice().sort(order), ready = all.filter(o => o.status === 'ready');
  const near = ready.length && ready[0].date >= today ? ready[0].date : '';
  const hit = o => { const t = low([o.title, preacherName(o)].join(' ')); return words.every(w => t.includes(w)); };
  return [
    { title:near ? rowDate(near) : '', items:near ? ready.filter(o => o.date === near) : [] },
    { title:near ? 'Другие даты' : 'Готово', items:ready.filter(o => o.date !== near) },
    { title:'В работе', off:true, items:all.filter(o => o.status !== 'ready') }
  ].map(g => Object.assign(g, { items:g.items.filter(hit) })).filter(g => g.items.length);
}
function outlinesTaken(){
  const s = new Set();
  if (cloud.list) cloud.list.forEach((r, id) => { const o = outlineIdOf(id); if (o && !inTrash(r)) s.add(o); });
  return s;
}
function renderOutlinePick(){
  const W = OLP; if (!W) return;
  const note = t => { W.box.replaceChildren(h('p', { class:'hint olp-note', role:'status', text:t })); };
  if (W.error && !W.list) return note(W.error);
  if (!W.list) return note('Загружаю…');
  if (!W.list.length) return note('Конспектов пока нет');
  const groups = outlineGroups(W.list, W.q, isoToday()), taken = outlinesTaken(), top = W.box.scrollTop;
  if (!groups.length) return note('Ничего не нашлось');
  const row = (o, off) => {
    const kids = [h('span', { class:'olp-date', text:rowDate(o.date) }), h('span', { class:'olp-title', text:o.title || 'Без названия' }), h('span', { class:'olp-name', text:preacherName(o) }),
      h('span', { class:'olp-mark' }, W.busy === o.id ? h('span', { class:'olp-busy', role:'status', text:'Собираю…' }) : taken.has(o.id) ? h('span', { class:'olp-has', text:'Есть презентация' }) : null)];
    return off ? h('div', { class:'olp-row off', 'data-id':o.id }, kids)
      : h('button', { type:'button', class:'olp-row', 'data-id':o.id, disabled:W.busy ? true : null, onclick:() => takeOutline(o) }, kids);
  };
  W.box.replaceChildren(...groups.map(g => h('section', { class:'olp-group' }, h('h2', { class:'olp-h', text:g.title }), g.items.map(o => row(o, g.off)))));
  W.box.scrollTop = top;
}

/* ----- Сборка ----- */
/* Сначала всё читается (конспект, картинки, тексты Писания), потом создаётся презентация: нет связи — нет и половины презентации */
async function takeOutline(o){
  const W = OLP; if (!W || W.busy) return;
  const api = cloud.api, space = cloud.space, gone = () => OLP !== W || !cloudOn() || cloud.space !== space;
  W.busy = o.id; renderOutlinePick();
  try {
    const src = await api.outline(space, o.id);
    if (!src || src.deletedAt || src.status !== 'ready') throw new Error('Презентация не создана: конспект снова в работе или удалён');
    const pics = new Map();   // картинка конспекта → { bytes, w, h, id } или null, если её нет в облаке
    for (const r of src.rows || []) if (r && r.type === 'image' && r.imageId && !pics.has(r.imageId)){
      const p = await api.outlineImage(space, o.id, r.imageId);
      pics.set(r.imageId, p ? await outlinePicFit(p) : null);
    }
    const s = blank();
    s.id = uid() + OUTLINE_SEP + o.id;
    s.cloudSpace = space;
    s.meta = { title:src.title || '', date:src.date || s.meta.date, firstName:src.firstName || '', lastName:src.lastName || '' };
    s.blocks = outlineBlocks(src.rows, pics);
    if (s.blocks.length > BLOCKS_MAX) throw new Error('Презентация не создана: в конспекте больше ' + BLOCKS_MAX + ' слайдов и заметок');
    await outlineBible(s.blocks);
    await slideAssetsReady();
    s.blocks.forEach(outlineSplit);
    if (gone()) return;   // окно закрыли раньше — ничего не создаём
    const doc = normalize(s);
    await api.save(space, doc, cloud.user, { status:'draft' });
    let lost = 0;
    for (const p of pics.values()) if (p && !(await outlinePicPut(space, doc.id, p))) lost++;
    if (lost) toast(lost === 1 ? 'Одна картинка не скопировалась. Она отмечена в списке «Что доделать»' : 'Картинки не скопировались: ' + lost + '. Они отмечены в списке «Что доделать»');
    if (gone()) return;   // презентация уже в списке, но открывать её поверх другого экрана не нужно
    OLP.busy = '';
    closeSettings(true);
    outlineFresh = doc.id;
    ed.autoEdit = doc.id;   // сразу правка (lock.js, beginCloud)
    navigate(sermonHash(doc.id));
  } catch(e){
    if (OLP !== W) return;
    W.busy = ''; renderOutlinePick();
    toast(e && e.code ? cloudExplain(e) || 'Презентация не создана' : (e && e.message) || 'Презентация не создана');
  }
}
/* Строки конспекта (описание — outlines/ol-model.js) → блоки. Строка — блок того же вида; обычный текст — «Текст к слайду» слайда выше;
   заметка — note. Пустой абзац и пустая заметка — единственное, что не переносится */
function outlineBlocks(rows, pics){
  const out = []; let cur = null;
  const S = v => String(v == null ? '' : v).trim();
  const add = (type, f) => { const b = Object.assign(newBlock(type), f); b.id += out.length.toString(36); out.push(b); if (TYPES[type].slide) cur = b; return b; };
  const named = t => autoName(textToHTML(t));
  (rows || []).forEach(r => {
    if (!r || typeof r !== 'object') return;
    const text = S(r.text), html = textToHTML(r.text);
    switch (r.type){
      case 'splash': add('splash'); return;
      case 'note': if (text) add('note', { text }); return;
      case 'scripture': add('scripture', { items:[outlineScripture(r)] }); return;
      case 'thesis': add('thesis', { parts:[Object.assign(newThesisPart(), { html })] }); return;
      case 'quote': add('quote', { text:html, first:S(r.first), last:S(r.last) }); return;
      case 'free': add('free', { name:named(text), desc:text }); return;
      case 'video': add('video', { mode:S(r.url) ? 'link' : 'ask', url:S(r.url), name:named(text) || (S(r.url) ? 'Видео' : ''), desc:text }); return;
      case 'image': {
        const p = r.imageId ? pics.get(r.imageId) : null, file = S(r.file), base = cleanName(file.replace(/\.[a-z0-9]{2,5}$/i, '')).slice(0, slidesCfg().names.maxLength);
        const f = { name:named(text) || base || (r.imageId ? 'Картинка' : ''), desc:text };
        if (p) Object.assign(f, { mode:'upload', layers:[{ kind:'pic', id:'p1', imageId:p.id, imgW:p.w, imgH:p.h }] });
        else if (r.imageId) f.desc = [text, 'Файл' + (file ? ' «' + file + '»' : '') + ' из конспекта не загрузился.'].filter(Boolean).join('\n');   // проповедник прикрепил, а до облака он не дошёл
        add('image', f); return;
      }
      default:   // text — и незнакомая строка из новой версии «Конспектов»: её текст не теряем
        if (!html) return;
        if (!cur) add('splash');
        cur.speech = joinSpeech(cur.speech, html);
    }
  });
  if (!out.some(b => b.type === 'splash')) out.unshift(newBlock('splash'));   // первая заставка есть всегда
  return out;
}
function outlineScripture(r){
  const sel = (Array.isArray(r.sel) ? r.sel : []).map(Number).filter(n => n > 0), book = +r.book || 0, chapter = +r.chapter || 0;
  const verses = (Array.isArray(r.verses) ? r.verses : []).filter(v => v && typeof v === 'object').map(v => { const t = String(v.text == null ? '' : v.text); return { num:String(v.num == null ? '' : v.num), text:esc(t), orig:t }; });
  if (!LANGS[r.lang]){   // перевода больше нет: текст остаётся, место — вручную (normItem)
    return normItem({ kind:'scripture', lang:r.lang, verses, ref:book ? refString({ lang:'ru', book, chapter, sel }) : '', translation:String(r.lang || '') });
  }
  const it = Object.assign(newScripture(r.lang), { book, chapter, sel, verses });
  it.ref = refString(it);
  return it;
}
/* Стихи отмечены, а текст в конспект не попал (сеть пропала): взять из перевода */
async function outlineBible(blocks){
  for (const b of blocks) if (b.type === 'scripture') for (const it of b.items)
    if (!it.manual && it.sel.length > it.verses.length && await loadBible(it.lang)) syncVerses(it);
}
/* Длинное Писание — «Отрывок по слайдам», по столько стихов, чтобы текст не сжимался сильнее, чем разрешают настройки слайдов.
   Текст, который стоял под местом Писания, говорят после чтения: он — у последнего слайда отрывка */
function outlineSplit(b){
  const it = splitItem(b), min = slidesCfg().kinds.scripture.min; if (!it || !it.verses.length) return;
  const pct = x => { const p = Math.round(outlineFit(x) * 100); SQUEEZE[x.id] = p < min ? p : 0; return p; }, whole = pct(b);
  if (whole >= min || it.verses.length < 2) return;
  for (let per = suggestPer(b, whole); per >= 1; per--){
    setSplitMode(b, 'verses', per);
    if (passageParts(b).map(p => pct(unitData(b, p)) >= min).every(Boolean)) break;
  }
  const n = passageParts(b).length;
  if (b.speech){ b.split.speech = Array.from({ length:n }, (_, i) => i === n - 1 ? b.speech : ''); b.speech = ''; }
  passageTidy(b);
}
/* Во сколько раз сжался текст слайда: раскладка в полном кадре за краем экрана, как у JPEG (export.js) */
function outlineFit(b){
  const sl = slideEl(b), host = h('div', { style:'position:fixed;left:-40000px;top:0;width:1920px;height:1080px;overflow:hidden;pointer-events:none', 'aria-hidden':'true' }, sl);
  sl.style.width = '1920px';
  document.body.append(host);
  try { const r = fitSlide(sl, b); return r == null ? 1 : r; } finally { host.remove(); }
}
/* Картинка годится как есть, если проходит правила slideImages (900 КБ, стороны до 4000 px); размеры сверяем с самим файлом */
async function outlinePicFit(p){
  const blob = new Blob([p.bytes], { type:imgMime(p.bytes) }), id = 'p' + uid() + Math.random().toString(36).slice(2, 5);
  if (p.bytes.length <= 921600 && picDim(p.w) && picDim(p.h)) return { id, bytes:p.bytes, w:p.w, h:p.h, blob };
  const im = await pbLoadImage(blob), k = Math.min(1, PIC_MAX_SIDE / Math.max(im.naturalWidth, im.naturalHeight));
  const cv = pbCanvas(im.naturalWidth * k, im.naturalHeight * k); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
  const enc = await pbEncode(cv);
  return { id, bytes:new Uint8Array(await enc.blob.arrayBuffer()), w:enc.w, h:enc.h, blob:enc.blob };
}
async function outlinePicPut(space, sermon, p){
  for (let i = 0; i < 2; i++){
    try { await cloud.api.putSlideImage(cloud.user, space, sermon, p.id, p.bytes, p.w, p.h); photoIdb.put(PIC_KEY(p.id), p.blob); return true; }
    catch(e){ if (!i) await new Promise(r => setTimeout(r, 1500)); }
  }
  picErr.set(p.id, 'Картинки нет в облаке. Загрузите её заново.');
  return false;
}

/* ----- «Что доделать» ----- */
let outlineFresh = '';   // только что собранная презентация: список откроется сам (showSermon в app.js)
/* Пункты: { id — слайд ('' — «О проповеди»), n — номер, label, text } */
function outlineTodo(){
  const out = [], nums = slideNums(), name = { free:'Свободный слайд', scripture:'Писание' };
  const miss = metaMissing(state.meta);
  if (miss.length) out.push({ id:'', n:'', label:'О проповеди', text:miss.map(k => ({ title:'нет названия', author:'нет автора' })[k]).join(', ') });
  units().forEach(b => {
    const T = TYPES[b.type]; if (!T.slide || b.type === 'splash') return;
    const push = text => out.push({ id:b.id, n:nums[b.id], label:name[b.type] || T.label, text }), desc = String(b.desc || '').trim();
    if ((b.type === 'image' || b.type === 'video') && b.mode === 'ask' || b.type === 'free') return push(desc || 'нет описания');
    if (b.type === 'image' && !picOn(b)) return push('картинка не загружена');
    if (b.type === 'image' && picLayers(b).some(l => l.kind === 'pic' && picErr.has(l.imageId))) return push('картинка не загрузилась');
    const p = slideProblem(b); if (p) push(p);
  });
  return out;
}
/* Пункт меню «⋯»: у презентации из конспекта, пока её правят и она не «Готова» */
const outlineTodoOn = () => !!state && screen === 'sermon' && !!outlineIdOf(state.id) && statusKey(state.cloudStatus) !== 'ready' && canEditCloud() && outlineTodo().length > 0;
function openOutlineTodo(){
  const go = x => {
    closeSettings();
    if (!x.id){ openMeta(); return; }
    if (inSlides()) selectBlock(x.id); else { selId = x.id; navigate(sermonHash(state.id, 'slides')); }
  };
  settingsOverlay.innerHTML = '';
  settingsOverlay.append(h('div', { class:'sheet olt-sheet', role:'dialog', 'aria-label':'Что доделать' },
    h('div', { class:'sheet-head' }, h('div', { class:'sheet-title', text:'Что доделать' }), iconBtn('close', 'Закрыть', closeSettings)),
    h('div', { class:'olt-list' }, outlineTodo().map(x => h('button', { type:'button', class:'olt-row', 'data-id':x.id, onclick:() => go(x) },
      h('span', { class:'olt-n', text:String(x.n) }), h('span', { class:'olt-l', text:x.label }), h('span', { class:'olt-t', text:x.text }))))));
  settingsOverlay.classList.add('open');
}
function outlineOpened(){
  if (!outlineFresh || !state || state.id !== outlineFresh) return;
  outlineFresh = '';
  if (outlineTodo().length) openOutlineTodo();
}
