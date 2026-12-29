'use strict';

/* Проповедник: из списка («Фамилия Имя») или вручную — имя и фамилия отдельно (на заставке «Имя ФАМИЛИЯ») */
/* Автор (этап 7.8). Список авторов пространства — люди из таблицы «Пространство» → «Люди» (этап 10, space.js):
   • список есть: «Выберите автора» → имена → линия → «Без автора» (meta.noAuthor, этап 10.9.6.8) и «Ввести вручную»; «Имя» и «Фамилия» видны только при «Ввести вручную»;
   • списка нет: поле «Ввести вручную» не раскрывается, под ним сразу «Имя» и «Фамилия».
   Данные из аккаунта Google не берём: только список или ручной ввод */
function preacherField(){
  const m = state.meta, key = preacherKey(m), list = PREACHERS.slice();
  const upd = () => { change(); refreshSplash(); };
  const recheck = () => { const f = trig && trig.closest('.author-field'); if (f && f._recheck) f._recheck(); };   // окно «О проповеди» обновляет ошибку (этап 10.1.3)
  let trig = null;
  const manualNow = !list.length || (!!key && !list.includes(key));
  const first = h('input', { class:'input', placeholder:'Имя', 'aria-label':'Имя', autocomplete:'off', value:manualNow ? m.firstName || '' : '', oninput:e => { m.firstName = e.target.value; delete m.noAuthor; upd(); } });
  const last = h('input', { class:'input', placeholder:'Фамилия', 'aria-label':'Фамилия', autocomplete:'off', value:manualNow ? m.lastName || '' : '', oninput:e => { m.lastName = e.target.value; delete m.noAuthor; upd(); } });
  const names = h('div', { class:'grid-eq author-names', style:manualNow ? '' : 'display:none' }, first, last);
  const label = k => preacherName(splitPreacher(k));
  if (!list.length){
    return h('div', { class:'field author-field' }, h('span', { class:'lbl', text:'Автор' }),
      h('div', { class:'dfield fixed', 'aria-disabled':'true', title:'Списка авторов в пространстве пока нет: имя вводится вручную' }, 'Ввести вручную'), names);
  }
  const text = h('span', { class:'dtext' });
  const show = mode => {
    const k = preacherKey(m);
    if (mode === 'manual'){ text.textContent = 'Ввести вручную'; text.classList.remove('ph'); names.style.display = ''; }
    else if (k && list.includes(k)){ text.textContent = label(k); text.classList.remove('ph'); names.style.display = 'none'; }
    else if (m.noAuthor && !k){ text.textContent = 'Без автора'; text.classList.remove('ph'); names.style.display = 'none'; }
    else { text.textContent = 'Выберите автора'; text.classList.add('ph'); names.style.display = 'none'; }
  };
  trig = h('button', { type:'button', class:'dfield', 'aria-haspopup':'listbox', 'aria-label':'Автор', onclick:() => dropdown(trig, [
      ...list.map(k => ({ label:label(k), on:k === preacherKey(m) && names.style.display === 'none', pick:() => { Object.assign(m, splitPreacher(k)); delete m.noAuthor; upd(); show(); recheck(); } })),
      { sep:true },
      { label:'Без автора', on:!!m.noAuthor && !preacherKey(m), pick:() => { Object.assign(m, { firstName:'', lastName:'', noAuthor:true }); upd(); show(); recheck(); } },
      { label:'Ввести вручную', cls:'man', on:names.style.display !== 'none', pick:() => { m.firstName = ''; m.lastName = ''; delete m.noAuthor; first.value = ''; last.value = ''; upd(); show('manual'); recheck(); first.focus(); } }]) },
    text, ic('down'));
  show(manualNow ? 'manual' : '');
  return h('div', { class:'field author-field' }, h('span', { class:'lbl', text:'Автор' }), trig, names);
}
/* Выпадающий список в стиле формы (линия-разделитель — { sep:true }). Esc и щелчок мимо — закрыть.
   opts.fit (этап А, 24 ноября): ширина по самому длинному пункту, без переносов; не влезает справа — список сдвигается влево, к краю окна */
let ddEl = null;
function closeDropdown(){ if (ddEl){ ddEl.remove(); ddEl = null; } }
function dropdown(anchor, items, opts){
  if (ddEl){ closeDropdown(); return; }
  const fit = !!(opts && opts.fit);
  ddEl = h('div', { class:'dd-list' + (fit ? ' dd-fit' : ''), role:'listbox' }, items.map(it => it.sep ? h('hr') : it.head ? h('div', { class:'dd-head', role:'presentation', text:it.head }) :
    h('button', { type:'button', role:'option', class:(it.cls || '') + (it.on ? ' on' : ''), 'aria-selected':String(!!it.on), disabled:it.off ? true : null, title:it.tip || null, onclick:() => { closeDropdown(); it.pick(); anchor.focus(); } }, it.label)));
  document.body.append(ddEl);
  const r = anchor.getBoundingClientRect();
  if (fit){
    ddEl.style.minWidth = r.width + 'px';
    ddEl.style.left = Math.max(8, Math.min(r.left, innerWidth - 8 - ddEl.offsetWidth)) + 'px';
  } else { ddEl.style.left = r.left + 'px'; ddEl.style.width = r.width + 'px'; }
  const below = r.bottom + 6, hgt = ddEl.offsetHeight;
  ddEl.style.top = (below + hgt > innerHeight - 8 ? Math.max(8, r.top - hgt - 6) : below) + 'px';
  ddEl.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const bs = [...ddEl.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
    bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus();
  });
  setTimeout(() => {
    const away = e => { if (!ddEl){ document.removeEventListener('pointerdown', away, true); return; } if (!ddEl.contains(e.target) && !anchor.contains(e.target)){ closeDropdown(); document.removeEventListener('pointerdown', away, true); } };
    document.addEventListener('pointerdown', away, true);
  }, 0);
  (ddEl.querySelector('button.on') || ddEl.querySelector('button')).focus({ preventScroll:true });
}
/* Шапка поменялась — заставки перерисовываются */
function refreshSplash(){ state.blocks.forEach(b => { if (b.type === 'splash') schedulePreview(b); }); }
/* Заставки целиком (этап 10.9.3): сменился фон заставки серии или серия конспекта — сцена, лента, кнопка «JPEG» и панель справа */
function refreshSplashAll(){
  if (!state || screen !== 'sermon') return;
  refreshSplash(); state.blocks.forEach(x => { if (x.type === 'splash') refreshThumb(x); });
  const cur = typeof curBlock === 'function' ? curBlock() : null;
  if (cur && cur.type === 'splash'){
    const bar = stageEl && stageEl.querySelector('.stage-bar'); if (bar) bar.replaceWith(stageBar(cur, slideNums()[cur.id]));
    if (typeof splashPanelRefresh === 'function') splashPanelRefresh();
  }
}

/* Отметка «доработать» (toggleTodo) — в editor.js */

/* поля */
function field(label, control){ return h('label', { class:'field' }, h('span', { class:'lbl', text:label }), control); }
function grow(t){ t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }
function growAll(root){ requestAnimationFrame(() => root.querySelectorAll('textarea.input').forEach(grow)); }
function area(obj, key, ph, rows){
  const t = h('textarea', { class:'input', placeholder:ph, rows:String(rows || 3), oninput:e => { obj[key] = e.target.value; grow(e.target); change(); } });
  t.value = obj[key] || '';
  return t;
}
function input(obj, key, ph, extra){
  return h('input', Object.assign({ class:'input', placeholder:ph, value:obj[key] || '', oninput:e => { obj[key] = e.target.value; change(); } }, extra || {}));
}
function sw(label, checked, fn){
  return h('label', { class:'switch' }, h('input', { type:'checkbox', checked:!!checked, onchange:e => fn(e.target.checked) }), h('span', { class:'sw' }), label);
}
function toggle(opts, cur, fn){
  return h('div', { class:'toggle' }, opts.map(o => h('button', { type:'button', class:o[0] === cur ? 'on' : '', onclick:() => { if (o[0] !== cur) fn(o[0]); } }, o[1])));
}

function rich(value, o){
  // этап 9.6: язык поля — по языку текста слайда (перевод у Писания, иначе язык проповеди): браузер не подчёркивает украинский и польский целиком
  const own = o.key ? blockById(String(o.key).split(':')[0]) : null;
  const el = h('div', { class:'rich ' + (o.cls || ''), contenteditable:'true', 'data-ph':o.ph || '', spellcheck:'true', lang:textLang(own), role:'textbox' });
  if (o.key) el.dataset.key = o.key;
  if (o.lists) el.dataset.lists = '1';
  el.innerHTML = sanitize(value);
  el.addEventListener('input', e => {
    if (o.lists && e.inputType === 'insertText' && e.data === ' ') autoList(el);
    if (!e.isComposing) dropZW(el);
    const v = finalize(lineTags(cleanHTML(el).replace(/\u200b/g, '')));
    if (!v && el.innerHTML !== '') el.innerHTML = '';
    o.onInput(v);
  });
  el.addEventListener('paste', e => {
    e.preventDefault();
    let t = ((e.clipboardData && e.clipboardData.getData('text/plain')) || '').replace(/\u00ad/g, '');   // мягкие переносы с сайтов вроде azbyka.ru
    t = t.replace(/\r\n?/g, '\n');
    if (o.single) t = t.replace(/\s*\n\s*/g, ' ').replace(/[ \t\u00a0]+/g, ' ');
    if (o.lists){   // по строкам: переносы — это <br>, а «- » в начале строки становится «• »
      t.split('\n').forEach((ln, i) => {
        if (i) document.execCommand('insertLineBreak');
        if (ln) document.execCommand('insertText', false, ln.replace(/^\s*[-*•][ \t]+/, '• ').replace(/^\s*(\d{1,2})[.)][ \t]+/, '$1. '));
      });
    } else document.execCommand('insertText', false, t);
    if (o.onPasted) o.onPasted(el);
  });
  el.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing){
      if (o.onEnter){ e.preventDefault(); o.onEnter(el); }
      else if (o.single) e.preventDefault();
      return;
    }
    if (e.key === 'Backspace' && o.onBackStart && caretAtStart(el)) { if (o.onBackStart(el)) e.preventDefault(); }
  });
  el.addEventListener('beforeinput', e => {
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak'){
      if (o.onEnter){ e.preventDefault(); o.onEnter(el); }
      else if (o.single) e.preventDefault();
    }
  });
  return el;
}
function caretAtStart(el){
  const s = getSelection(); if (!s.rangeCount) return false;
  const r = s.getRangeAt(0);
  if (!r.collapsed || !el.contains(r.startContainer)) return false;
  const pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
  return pre.toString().length === 0;
}
function setCaret(el, off){
  const s = getSelection(), r = document.createRange();
  if (off == null || off === 'end'){
    let n = el.lastChild; while (n && n.nodeType === 1 && n.lastChild) n = n.lastChild;
    if (n && n.nodeType === 3) r.setStart(n, n.length); else r.selectNodeContents(el);   // внутри последнего куска: набор продолжает его оформление
    r.collapse(false);
  }
  else {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, rem = off, placed = false;
    while ((n = w.nextNode())){ if (rem <= n.nodeValue.length){ r.setStart(n, rem); r.collapse(true); placed = true; break; } rem -= n.nodeValue.length; }
    if (!placed){ r.selectNodeContents(el); r.collapse(off === 0); }
  }
  s.removeAllRanges(); s.addRange(r);
}
function focusRich(key, off){
  const el = document.querySelector('[data-key="' + key + '"]'); if (!el) return;
  el.focus({ preventScroll:true }); setCaret(el, off);
  const rect = el.getBoundingClientRect();
  if (rect.top < 80 || rect.bottom > window.innerHeight - 90) el.scrollIntoView({ block:'center', behavior:'smooth' });
}

/* Размер текста: цитата — от 100% (= на 10% крупнее имени автора) до 85%, тезис — от 100% до 70%, шаг 1% */
const scaleRange = t => { const z = slidesCfg().kinds[t]; return z && z.max ? { min:z.min, max:z.max } : null; };   // диапазон из общих настроек слайдов
const blkScale = b => { const R = scaleRange(b.type); return R ? Math.min(R.max, Math.max(R.min, Math.round(+b.scale || 100))) : 100; };
/* Ширина области текста у цитаты «слева / справа» (этап 9.5): ползунок 30–80 %, число рядом */
function halfWidthRow(b){
  const v0 = clampHalfW(b.halfW), val = h('span', { class:'half-w-val', text:v0 + '%' });
  const inp = h('input', { type:'range', min:String(HALF_W.min), max:String(HALF_W.max), step:String(HALF_W.step), value:String(v0), 'aria-label':'Ширина текста, % ширины слайда',
    oninput:e => { b.halfW = clampHalfW(e.target.value); val.textContent = b.halfW + '%'; change(); updateCounter(b); } });
  return h('div', { class:'half-w' }, h('div', { class:'lbl-row' }, h('span', { class:'lbl', text:'Ширина текста' }), val), inp);
}
/* Название тезиса по умолчанию: первые слова текста (до 5), сколько целиком влезет в лимит длины.
   Пока название не правили руками, оно меняется вместе с текстом */
function autoName(html){
  const max = slidesCfg().names.maxLength;
  const words = plain(html || '').split('\n').map(l => l.replace(LIST_RE, '')).join(' ')
    .replace(BAD_CHARS, ' ').replace(/[«»"„“”]/g, '').split(/\s+/).filter(w => /[0-9A-Za-zА-Яа-яЁёІіЇїЄєҐґ]/.test(w));
  let out = '';
  const take = [];
  for (const w of words.slice(0, 5)){ if ((take.concat(w)).join(' ').length > max) break; take.push(w); }
  // не обрываем название на предлоге, союзе или частице: «…к Богу и» → «…к Богу»
  const weak = /^(.{1,2}|для|без|при|про|что|как|или|над|под|ибо|если|чем|это|тот|где|когда|чтобы)$/i;
  while (take.length > 1 && weak.test(take[take.length - 1].replace(/[^0-9A-Za-zА-Яа-яЁёІіЇїЄєҐґ]/g, ''))) take.pop();
  out = take.join(' ');
  out = out.replace(/[\s,.;:!?—–-]+$/, '');
  return cleanName(out ? out.charAt(0).toUpperCase() + out.slice(1) : '');
}
function syncAutoName(b){
  if (b.type !== 'thesis') return;
  b.name = autoName(b.text);   // с 9.5 поля нет: название всегда из первых слов (старые ручные названия в данных не трогаем, их не показываем)
}

/* ----- Списки в тезисе: строки, начинающиеся с «• » или «1. » -----
   Хранятся как обычный текст с переносами строк; на слайде такие строки становятся пунктами списка с висячим отступом */
const LIST_RE = /^(•|\d{1,2}[.)])[ \u00a0]/;
function richText(el){ return plain(cleanHTML(el)).replace(/\u00a0/g, ' '); }
function caretOffset(el){
  const s = getSelection(); if (!s.rangeCount || !el.contains(s.getRangeAt(0).startContainer)) return -1;
  const r = s.getRangeAt(0), pre = document.createRange(); pre.selectNodeContents(el); pre.setEnd(r.startContainer, r.startOffset);
  const tmp = document.createElement('div'); tmp.appendChild(pre.cloneContents());
  return plain(cleanHTML(tmp)).length;
}
/* Точка в DOM по номеру символа (перенос строки = 1 символ) */
function pointAt(el, off){
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); let n, pos = 0;
  while ((n = w.nextNode())){
    if (n.nodeType === 3){ const L = n.nodeValue.replace(/\u00ad/g, '').length; if (off <= pos + L) return [n, off - pos]; pos += L; }
    else if (n.tagName === 'BR'){ if (off <= pos) return [n.parentNode, Array.prototype.indexOf.call(n.parentNode.childNodes, n)]; pos += 1; }
  }
  return [el, el.childNodes.length];
}
function selectText(el, a, b){
  const r = document.createRange(), p = pointAt(el, a), q = pointAt(el, b);
  r.setStart(p[0], p[1]); r.setEnd(q[0], q[1]);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
}
function lineAt(el){
  const t = richText(el), c = caretOffset(el); if (c < 0) return null;
  const start = t.lastIndexOf('\n', c - 1) + 1, e = t.indexOf('\n', c), end = e < 0 ? t.length : e;
  const prevStart = start > 0 ? t.lastIndexOf('\n', start - 2) + 1 : -1;
  return { t, c, start, end, line:t.slice(start, end), prev:prevStart >= 0 ? t.slice(prevStart, start - 1) : '' };
}
function nextMarker(prevLine, kind){
  if (kind === '•') return '• ';
  const m = /^(\d{1,2})[.)][ \u00a0]/.exec(prevLine || '');
  return (m ? +m[1] + 1 : 1) + '. ';
}
/* Кнопки «•» и «1.»: включить или выключить список на строке с курсором */
function toggleList(kind){
  const el = activeRich(); if (!el || !el.dataset.lists) return;
  const L = lineAt(el); if (!L) return;
  const m = LIST_RE.exec(L.line), same = m && ((kind === '•') === (m[1] === '•'));
  if (m){ selectText(el, L.start, L.start + m[0].length); document.execCommand('delete'); }
  if (same) return;
  selectText(el, L.start, L.start);
  document.execCommand('insertText', false, nextMarker(L.prev, kind));
  const L2 = lineAt(el); if (L2) selectText(el, L2.end, L2.end);
}
/* Enter в списке продолжает его; Enter на пустом пункте — выход из списка */
function listEnter(el){
  const L = lineAt(el), m = L && LIST_RE.exec(L.line);
  if (m && !L.line.slice(m[0].length).trim() && L.c >= L.end){ selectText(el, L.start, L.end); document.execCommand('delete'); return; }
  document.execCommand('insertLineBreak');
  if (m) document.execCommand('insertText', false, m[1] === '•' ? '• ' : nextMarker(L.line, '1'));
}
/* «- » или «* » в начале строки становятся «• »; «1. » остаётся нумерацией, Enter ставит следующий номер */
function autoList(el){
  const L = lineAt(el); if (!L) return;
  const head = L.t.slice(L.start, L.c);
  if (/^[-*][ \u00a0]$/.test(head)){ selectText(el, L.start, L.c); document.execCommand('insertText', false, '• '); }
}

/* ----- Действия с блоками ----- */
/* Окно выбора нового слайда. Заголовок — номер, который получит слайд (этап 9.8): «Слайд 5» */
function openSheet(at){
  sheetAt = at;
  const nums = slideNums(), before = state.blocks.slice(0, at).reduce((m, x) => Math.max(m, nums[x.id] || 0), 0);
  sheetTitle.textContent = !state.blocks.length ? 'Что добавить?' : 'Слайд ' + (before + 1);
  sheetOverlay.classList.add('open');
}
function closeSheet(){ sheetOverlay.classList.remove('open'); }
function addBlock(type, at){
  const nb = newBlock(type);
  state.blocks.splice(at, 0, nb);
  closeSheet(); selId = nb.id;
  motionFilm(() => { change(); renderMain(); }, { add:nb.id, done:() => flash(nb.id) });   // новая миниатюра вырастает, соседи раздвигаются (motion.js)
  if (txOn() && matchMedia('(pointer:fine)').matches) OL_EDITOR.edit(nb.id);   // рядом лист: пишут на нём
}
function continueScripture(b){
  const scr = b.items.filter(it => it.kind === 'scripture'), lp = scr[scr.length - 1];
  const nb = newBlock('scripture');
  if (lp.manual){
    const last = lp.verses[lp.verses.length - 1];
    const nx = nextNum(last.num);
    const it = Object.assign(newPart(), { mBook:lp.mBook || '', mChapter:lp.mChapter || '', mVerses:nx, translation:lp.translation, verses:[{ num:nx, text:'' }] });
    it.ref = manualRef(it);
    nb.items = [it];
  } else {
    const it = Object.assign(newScripture(lp.lang), { book:lp.book, chapter:lp.chapter, trName:lp.trName || '' });
    const cv = chapterVerses(it), next = lp.sel.length ? lp.sel[lp.sel.length - 1] + 1 : 0;
    if (cv && cv[next] != null) it.sel = [next];
    syncVerses(it);
    nb.items = [it];
  }
  state.blocks.splice(state.blocks.indexOf(b) + 1, 0, nb);
  selId = nb.id;
  motionFilm(() => { change(); renderMain(); }, { add:nb.id, done:() => flash(nb.id) });
  toast('Новый слайд с тем же местом');
}
function move(b, dir){
  const list = state.blocks.filter(x => x.type !== 'video'), i = list.indexOf(b), last = list.length - 1;
  const j = dir === -Infinity ? 0 : dir === Infinity ? last : i + dir;   // ±Infinity — в самый верх или низ
  if (j < 0 || j > last || j === i) return;
  const next = list[j > i ? j + 1 : j];
  moveTo(b, next ? state.blocks.indexOf(next) : state.blocks.length);   // соседи плавно отъезжают, слайд доезжает на место
}
/* Перетащили в ленте: поставить слайд перед блоком с номером at (at = длина — в конец) */
function moveTo(b, at, o){
  o = o || {};
  const i = state.blocks.indexOf(b); if (i < 0) return;
  const j = at > i ? at - 1 : at;
  if (j === i){ if (o.prep) motionFilm(o.prep, { lift:o.lift }); return; }
  const run = [b]; while (state.blocks[i + run.length] && state.blocks[i + run.length].type === 'video') run.push(state.blocks[i + run.length]);   // видео едет со своим слайдом
  const rest = state.blocks.filter(x => !run.includes(x)), next = state.blocks.slice(at).find(x => !run.includes(x));
  rest.splice(next ? rest.indexOf(next) : rest.length, 0, ...run); state.blocks = rest;
  selId = b.id;
  motionFilm(() => { if (o.prep) o.prep(); change(); renderMain(); }, { lift:o.lift, done:() => flash(b.id) });   // перетаскивание: слайд доезжает из-под указателя (slides.js)
}
function duplicate(b){
  const c = JSON.parse(JSON.stringify(b)); c.id = uid();
  const had = TYPES[b.type].slide && unitsOf(b).some(u => plain(u.speech).trim());
  if (TYPES[b.type].slide) c.speech = '';   // текст к слайду не копируется: иначе он окажется в проповеди дважды
  if (c.split) delete c.split.speech;   // у отрывка — и тексты к его частям
  state.blocks.splice(state.blocks.indexOf(b) + 1, 0, c);
  selId = c.id;
  motionFilm(() => { change(); renderMain(); }, { add:c.id, hl:c.id, done:() => flash(c.id, b.id) });   // копия вырастает под исходным и ~1 с светится жёлтой рамкой; видны обе
  toast(had ? 'Слайд скопирован без текста к нему' : TYPES[b.type].slide ? 'Слайд скопирован' : 'Заметка скопирована');
}
/* Удаление слайда: его «Текст к слайду» не пропадает, а переходит к слайду перед ним (или после, если это первый) */
function removeBlock(b){
  const i = state.blocks.indexOf(b);
  let heir = null, heirOld = '';
  const said = TYPES[b.type].slide ? unitsOf(b).map(u => u.speech).reduce(joinSpeech, '') : '';   // у отрывка — тексты всех его частей
  if (plain(said).trim()){
    const prev = state.blocks.slice(0, i).reverse().find(x => TYPES[x.type].slide), next = state.blocks.slice(i + 1).find(x => TYPES[x.type].slide);
    heir = prev ? unitsOf(prev).slice(-1)[0] : next ? unitsOf(next)[0] : null;   // соседний отрывок: его последняя или первая часть
    if (heir){ heirOld = heir.speech; heir.speech = prev ? joinSpeech(heir.speech, said) : joinSpeech(said, heir.speech); }
  }
  state.blocks.splice(i, 1);
  { const nb = state.blocks[Math.min(i, state.blocks.length - 1)]; selId = nb ? nb.id : null; }   // выбран следующий слайд (удалили последний — предыдущий)
  motionFilm(() => { change(); renderMain(); }, { remove:b.id, done:() => { if (inSlides()) filmReveal(selId); } });   // миниатюра гаснет и схлопывается, остальные подъезжают; выбранный (следующий) — на виду
  const msg = heir ? 'Слайд удалён, текст к нему перенесён к слайду ' + slideNums()[heir.id] : TYPES[b.type].slide ? 'Слайд удалён' : 'Заметка удалена';
  toast(msg, 'Вернуть', () => {
    if (heir) heir.speech = heirOld;
    state.blocks.splice(Math.min(i, state.blocks.length), 0, b);
    selId = b.id;
    motionFilm(() => { change(); renderMain(); }, { add:b.id, done:() => flash(b.id) });
  });
}
/* Короткая подсветка миниатюры в ленте: слайд добавлен, перенесён, скопирован. Лента докручивается так, чтобы он был виден
   целиком (with — второй слайд, который тоже стоит показать: исходный у копии) */
function flash(id, withId){
  if (!inSlides()) return;
  const c = filmEl.querySelector('.st[data-id="' + id + '"]'); if (!c) return;
  c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash');
  filmReveal(id, { with:withId });
}

/* ----- Оформление текста ----- */
function activeRich(){ const a = document.activeElement; return a && a.classList && a.classList.contains('rich') ? a : null; }
function fmt(cmd){ const el = activeRich(); if (!el) return; histFormat(el, () => document.execCommand(cmd, false, null)); syncFmt(); }
/* Кнопки Ж, К, Ч подсвечиваются, если оформление уже есть: Ж + К вместе = жирный курсив */
function syncFmt(){
  const zone = fmtZone(activeRich()), bar = zone && zone.querySelector('.fmtbar'); if (!bar) return;
  [['b', 'bold'], ['i', 'italic'], ['u', 'underline']].forEach(([c, cmd]) => {
    const btn = bar.querySelector('.fbtn.' + c); if (!btn) return;
    let on = false; try { on = document.queryCommandState(cmd); } catch(e){}
    btn.classList.toggle('on', on);
  });
  const s = getSelection(), ub = bar.querySelector('.up-btn');
  if (ub && s.rangeCount) ub.classList.toggle('on', s.isCollapsed ? !!upAt(activeRich(), s.getRangeAt(0)) : isUp(activeRich(), s.getRangeAt(0)));
}
document.addEventListener('selectionchange', syncFmt);
/* «Все прописные»: выделенное показывается заглавными на слайде, в просмотре и PDF. Всё выделенное уже заглавное — снимает, иначе ставит всему.
   Без выделения — как Ж: включает или выключает заглавные для того, что наберут дальше */
const upAt = (el, r) => { let a = r.startContainer; if (a.nodeType === 3) a = a.parentNode; const u = a.closest && a.closest('span.up'); return u && el && el.contains(u) ? u : null; };
function isUp(el, r){
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, some = false;
  while ((n = w.nextNode())){
    if (!r.intersectsNode(n) || !n.data.slice(n === r.startContainer ? r.startOffset : 0, n === r.endContainer ? r.endOffset : undefined).replace(/\u200b/g, '').trim()) continue;
    if (!n.parentNode.closest('span.up')) return false;
    some = true;
  }
  return some;
}
/* Невидимый знак держит курсор в новом куске, пока там нет букв; в данные он не попадает */
function dropZW(el){
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) for (let i; n.length > 1 && (i = n.data.indexOf('\u200b')) >= 0;) n.deleteData(i, 1);
}
/* Оформить выделенное: bits(отметки буквы) → новые отметки (ol-rich.js) */
function fmtRange(el, r, bits){
  const at = (n, o) => { const p = document.createRange(), t = document.createElement('div'); p.selectNodeContents(el); p.setEnd(n, o); t.append(p.cloneContents()); return richParse(cleanHTML(t)).text.length; };
  const x = richParse(cleanHTML(el)), a = at(r.startContainer, r.startOffset), b = at(r.endContainer, r.endOffset);
  const m = [...(x.m || '').padEnd(x.text.length, '0')];
  for (let i = a; i < b; i++) if (x.text[i] !== '\n') m[i] = bits(richBits(m[i])).toString(32);
  el.innerHTML = richHTML(x.text, richNorm(m.join('')));
  selectText(el, a, b);
  histFormat(el, () => el.dispatchEvent(new Event('input', { bubbles:true })), true);
  syncFmt();
}
function toggleUp(){
  const el = activeRich(); if (!el) return;
  const s = getSelection(); if (!s.rangeCount) return;
  const r = s.getRangeAt(0); if (!el.contains(r.commonAncestorContainer)) return;
  if (!r.collapsed){ const off = isUp(el, r); fmtRange(el, r, k => off ? k & ~RICH.up : k | RICH.up); return; }
  const u = upAt(el, r), z = document.createTextNode('\u200b'), empty = n => !n.textContent.replace(/\u200b/g, '');
  let at = z;
  if (u){
    r.setEnd(u, u.childNodes.length); const right = r.extractContents();
    u.after(z); if (!empty(right)){ const v = u.cloneNode(false); v.append(right); z.after(v); }
    if (empty(u)) u.remove();
  } else {
    const sp = document.createElement('span'); sp.className = 'up'; sp.append(z);
    if (empty(el) && el.childNodes.length < 2) el.replaceChildren(sp); else r.insertNode(sp);
  }
  if (empty(el) && u){ el.replaceChildren(); at = null; }
  s.collapse(at || el, at ? 1 : 0);
  histTaint.add(el);   // отмена браузера этого куска не знает
  syncFmt();
}
function toggleMark(){
  const el = activeRich(); if (!el) return;
  const s = getSelection(); if (!s.rangeCount) return;
  const r = s.getRangeAt(0);
  let anc = r.commonAncestorContainer; if (anc.nodeType === 3) anc = anc.parentNode;
  const m = anc.closest ? anc.closest('mark') : null;
  if (m && el.contains(m)){
    while (m.firstChild) m.parentNode.insertBefore(m.firstChild, m);
    m.remove();
  } else {
    if (r.collapsed){ toast('Сначала выделите слово'); return; }
    const mk = document.createElement('mark');
    mk.appendChild(r.extractContents());
    mk.querySelectorAll('mark').forEach(x => { while (x.firstChild) x.parentNode.insertBefore(x.firstChild, x); x.remove(); });
    r.insertNode(mk);
    const nr = document.createRange(); nr.selectNodeContents(mk); s.removeAllRanges(); s.addRange(nr);
  }
  histFormat(el, () => el.dispatchEvent(new Event('input', { bubbles:true })), true);
}
function clearFmt(){
  const el = activeRich(); if (!el) return;
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed){ toast('Выделите текст, с которого убрать оформление'); return; }
  const r = s.getRangeAt(0); if (el.contains(r.commonAncestorContainer)) fmtRange(el, r, () => 0);
}
/* Панели оформления (fmtBar, shell.js) стоят на месте всегда и только меняют яркость (`.on`), поэтому соседи не сдвигаются.
   `.fmt-zone` — место с одной панелью и своими полями: часть тезиса, цитата, стихи отрывка, «Текст к слайду», абзац в «Тексте» */
const fmtZone = el => el && el.closest('.fmt-zone');
/* Кнопка работает с полем своей панели: курсора в нём нет — ставим в конец того поля, где он был последним (или в первое) */
function fmtFocus(bar){
  const zone = fmtZone(bar), a = activeRich();
  if (!zone) return false;
  if (a && zone.contains(a)) return true;
  const el = zone._rich && zone.contains(zone._rich) ? zone._rich : zone.querySelector('.rich');
  if (!el || el.closest('[inert]')) return false;
  el.focus({ preventScroll:true }); setCaret(el, 'end');
  return true;
}
function syncFmtBars(){
  const zone = fmtZone(activeRich());
  document.querySelectorAll('.fmtbar.on').forEach(bar => {
    if (fmtZone(bar) === zone) return;
    bar.classList.remove('on'); bar.querySelectorAll('.fbtn.on').forEach(x => x.classList.remove('on'));
  });
  const bar = zone && zone.querySelector('.fmtbar');
  if (bar){ zone._rich = activeRich(); bar.classList.add('on'); }
}
document.addEventListener('focusin', syncFmtBars);
document.addEventListener('focusout', () => setTimeout(syncFmtBars, 0));

function slideText(b){
  const P = p => {
    const head = (p.ref || '') + (p.translation ? ' (' + p.translation + ')' : '');
    const body = p.verses.filter(v => plain(v.text).trim()).map(v => (v.num ? v.num + ' ' : '') + plain(v.text).trim()).join(' ');
    return [head, body].filter(Boolean).join('\n');
  };
  switch (b.type){
    case 'scripture':  return b.items.filter(it => it.kind !== 'line').map(it => it.kind === 'text' ? plain(it.html).trim() : P(it)).filter(Boolean).join('\n\n');
    case 'thesis':     return plain(b.text).trim();
    case 'quote':      return '«' + plain(b.text).trim() + '»' + (quoteAuthor(b) || b.caption ? '\n— ' + [quoteAuthor(b), b.caption].filter(Boolean).join(', ') : '');
    case 'splash':     return state.meta.title || '';
    case 'video':      return [b.url, b.desc].filter(Boolean).join('\n');
    default:           return b.desc || '';
  }
}
function copyText(t, prefix){
  const done = () => toast(prefix ? prefix + t : 'Скопировано');
  const fallback = () => {
    const ta = h('textarea', { style:'position:fixed;opacity:0;top:0' }); ta.value = t; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch(e){ toast('Не удалось скопировать'); }
    ta.remove();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
}


