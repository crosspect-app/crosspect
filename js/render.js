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
/* Описание картинки, видео, свободного слайда: заглушка на сцене и миниатюра меняются сразу */
function descArea(b, ph, rows){ const t = area(b, 'desc', ph, rows); t.addEventListener('input', () => updateCounter(b)); return t; }
function input(obj, key, ph, extra){
  return h('input', Object.assign({ class:'input', placeholder:ph, value:obj[key] || '', oninput:e => { obj[key] = e.target.value; change(); } }, extra || {}));
}
function sw(label, checked, fn){
  return h('label', { class:'switch' }, h('input', { type:'checkbox', checked:!!checked, onchange:e => fn(e.target.checked) }), h('span', { class:'sw' }), label);
}
function toggle(opts, cur, fn){
  return h('div', { class:'toggle' }, opts.map(o => h('button', { type:'button', class:o[0] === cur ? 'on' : '', onclick:() => { if (o[0] !== cur) fn(o[0]); } }, o[1])));
}

/* Время видео: три поля — часы, минуты, секунды (25 декабря). Вставили «1:23:45» — разложится по полям; 90 минут станут 1 ч 30 мин.
   videoTill — слайды, где в «По» выбрано «Время», но оно ещё не введено */
const videoTill = new Set();
function timeInputs(b, key, label){
  const ins = [['ч', 'часы'], ['мин', 'минуты'], ['сек', 'секунды']].map(([u, full]) => [u, h('input', { class:'input', type:'text', inputmode:'numeric', autocomplete:'off', placeholder:'0', 'aria-label':label + ', ' + full })]);
  const val = i => +ins[i][1].value || 0, total = () => val(0) * 3600 + val(1) * 60 + val(2);
  const show = sec => [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].forEach((v, i) => { ins[i][1].value = v ? String(v) : ''; });
  const save = () => { b[key] = fmtDur(total()); change(); };
  ins.forEach(([, el]) => {
    el.addEventListener('input', () => { const v = el.value.replace(/\D/g, '').slice(0, 2); if (v !== el.value) el.value = v; save(); });
    el.addEventListener('focus', () => el.select());
    el.addEventListener('change', () => show(total()));
    el.addEventListener('paste', e => { const sec = parseTime(e.clipboardData && e.clipboardData.getData('text')); if (sec == null) return; e.preventDefault(); show(sec); save(); });
  });
  show(parseTime(b[key]) || 0);
  return h('div', { class:'vt vt-' + key, role:'group', 'aria-label':label }, ins.map(([u, el]) => h('label', { class:'vt-u' }, el, h('span', { text:u }))));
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

/* ----- Писание: «Свой перевод» — всё вручную, без подсказок ----- */
function partEditor(block, part, pi){
  const wrap = h('div', { class:'half' });
  if (part.mBook == null) splitManualRef(part);
  const upd = () => { part.ref = manualRef(part); change(); updateCounter(block); };
  const picker = trPicker(part, v => { if (v === OWN) return; fromManual(part, v); loadBible(v); syncVerses(part); change(); rerender(block); });
  const book = h('input', { class:'input', placeholder:'Например: Иакова', value:part.mBook || '', autocomplete:'off', 'aria-label':'Книга', oninput:e => { part.mBook = e.target.value; upd(); } });
  const chap = h('input', { class:'input', placeholder:'№', inputmode:'numeric', autocomplete:'off', value:part.mChapter || '', 'aria-label':'Глава', oninput:e => { part.mChapter = e.target.value.trim(); upd(); } });
  const vers = h('input', { class:'input', placeholder:'2-4, 8', autocomplete:'off', value:part.mVerses || '', 'aria-label':'Стихи',
    oninput:e => { part.mVerses = e.target.value; upd(); }, onchange:() => { syncManualVerses(part); change(); rerender(block); } });
  wrap.append(h('div', { class:'field trp-field' }, h('span', { class:'lbl', text:'Перевод' }), picker),
    h('div', { class:'grid-bc' }, field('Книга', book), field('Глава', chap)));
  wrap.append(h('div', { class:'grid-2' }, field('Стихи', vers),
    field('Название перевода', input(part, 'translation', 'Например: перевод Десницкого', { autocomplete:'off', oninput:e => { part.translation = e.target.value; change(); updateCounter(block); } }))));
  const vs = h('div', { class:'verses fmt-zone' }, fmtBar());
  part.verses.forEach((v, vi) => vs.append(verseRow(block, part, pi, vi)));
  wrap.append(h('div', null, h('span', { class:'lbl', text:'Текст стихов' }), vs));
  return wrap;
}

function verseRow(block, part, pi, vi){
  const v = part.verses[vi];
  if (!part.manual) return autoVerseRow(block, part, pi, vi);
  const num = h('input', { class:'input vnum', value:v.num, placeholder:'№', inputmode:'numeric', 'aria-label':'Номер стиха',
    oninput:e => { v.num = e.target.value.trim(); if (vi === 0) part.autoFirst = false; change(); updateCounter(block); } });
  const only = part.verses.length === 1;
  const txt = rich(v.text, {
    key:block.id + ':' + pi + ':' + vi, single:true, cls:'vtext',
    ph:only ? 'Вставьте текст. Enter перед номером стиха — новая строка' : 'Текст стиха',
    onInput:val => { v.text = val; change(); updateCounter(block); },
    onEnter:el => splitVerse(block, part, pi, vi, el),
    onBackStart:() => { if (vi > 0){ mergeVerse(block, part, pi, vi); return true; } return false; },
    onPasted:el => {
      if (v.num) return;
      const html = finalize(cleanHTML(el));
      const m = /^(\d{1,3})(?:\s|&nbsp;|[.:)])+/.exec(html);
      if (!m) return;
      v.num = m[1]; v.text = html.slice(m[0].length); num.value = v.num;
      if (vi === 0) part.autoFirst = false;
      el.innerHTML = v.text; setCaret(el, 'end'); change(); updateCounter(block);
    }
  });
  const del = only ? h('span') : iconBtn('close', 'Убрать стих', () => { part.verses.splice(vi, 1); change(); rerender(block); }, 'vdel');
  return h('div', { class:'verse' }, num, txt, del);
}

function splitVerse(block, part, pi, vi, el){
  const v = part.verses[vi];
  let head = v.text, tail = '';
  const s = getSelection();
  if (s.rangeCount && el.contains(s.getRangeAt(0).startContainer)){
    const r = s.getRangeAt(0); if (!r.collapsed) r.deleteContents();
    const t = document.createRange(); t.setStart(r.startContainer, r.startOffset); t.setEnd(el, el.childNodes.length);
    const tmp = document.createElement('div'); tmp.appendChild(t.extractContents());
    tail = finalize(cleanHTML(tmp)); head = finalize(cleanHTML(el));
  }
  head = rtrimH(head); tail = ltrimH(tail);
  let num = nextNum(v.num);
  const m = /^(\d{1,3})(?:\s|&nbsp;|[.:)])+/.exec(tail);
  if (m){ num = m[1]; tail = tail.slice(m[0].length); }
  v.text = head;
  part.verses.splice(vi + 1, 0, { num:num, text:tail });
  change();
  rerender(block, block.id + ':' + pi + ':' + (vi + 1), 0);
}
function mergeVerse(block, part, pi, vi){
  const prev = part.verses[vi - 1], cur = part.verses[vi];
  const a = rtrimH(prev.text), b = ltrimH(cur.text), sep = a && b ? ' ' : '';
  const off = plain(a).length + sep.length;
  prev.text = a + sep + b;
  part.verses.splice(vi, 1);
  change();
  rerender(block, block.id + ':' + pi + ':' + (vi - 1), off);
}
function addVerse(block, part, pi){
  const last = part.verses[part.verses.length - 1];
  part.verses.push({ num:nextNum(last.num), text:'' });
  change();
  rerender(block, block.id + ':' + pi + ':' + (part.verses.length - 1), 0);
}


/* ----- Место Писания из Библии: язык → книга → глава → стихи ----- */
const anchors = {};
/* Выбор перевода: кнопка + панель с поиском и группами по языкам */
let trPanel = null;
function closeTrPanel(){ if (trPanel){ trPanel.remove(); trPanel = null; } }
function trTitle(it){
  if (it.manual) return 'Свой перевод';
  const L = LANGS[it.lang]; return L ? L.label : (it.translation || 'Перевод');
}
function trPicker(it, onPick){
  const L = !it.manual && LANGS[it.lang];
  const btn = h('button', { type:'button', class:'input trp-btn', 'aria-label':'Перевод', 'aria-haspopup':'listbox' },
    L ? h('span', { class:'trp-lang-code', text:L.group.toUpperCase() }) : null, h('span', { class:'trp-cur', text:trTitle(it) }));
  const wrap = h('div', { class:'trp' }, btn);
  btn.addEventListener('click', e => { e.stopPropagation(); openTrPanel(wrap, it, onPick); });
  return wrap;
}
function openTrPanel(wrap, it, onPick){
  if (trPanel && trPanel.parentNode === wrap){ closeTrPanel(); return; }
  closeTrPanel();
  const norm = x => String(x || '').toLowerCase().replace(/ё/g, 'е').replace(/ą/g, 'a').replace(/ć/g, 'c').replace(/ę/g, 'e').replace(/ł/g, 'l').replace(/ń/g, 'n').replace(/ó/g, 'o').replace(/ś/g, 's').replace(/[źż]/g, 'z');
  const curG = it.manual ? null : (LANGS[it.lang] || {}).group;
  const opened = new Set();   // сначала видны все языки и «Свой»; язык раскрывается по нажатию
  const shown = k => LANGS[k].file || LANGS[k].url;
  const q = h('input', { class:'input trp-q', type:'search', placeholder:'Поиск: язык или перевод (НРП, Турконяк, UBG…)', 'aria-label':'Поиск перевода' });
  const list = h('div', { class:'trp-list', role:'listbox' });
  const pick = k => { closeTrPanel(); if (k === OWN ? !it.manual : (it.manual || k !== it.lang)) onPick(k); };
  const draw = () => {
    const t = norm(q.value).trim(); list.innerHTML = '';
    let any = false;
    TR_GROUPS.forEach(([g, gl]) => {
      const all = Object.keys(LANGS).filter(k => LANGS[k].group === g && shown(k));
      if (!all.length) return;
      const byLang = t && norm(gl + ' ' + g).includes(t);
      const keys = !t || byLang ? all : all.filter(k => norm([LANGS[k].label, LANGS[k].abbr, LANGS[k].tr, LANGS[k].note, LANGS[k].alias].join(' ')).includes(t));
      if (!keys.length) return;
      any = true;
      const open = t ? true : opened.has(g);
      list.append(h('button', { type:'button', class:'trp-lang' + (open ? ' open' : '') + (g === curG ? ' cur' : ''), 'aria-expanded':String(open),
        onclick:() => { if (t) return; opened.has(g) ? opened.delete(g) : opened.add(g); draw(); } },
        h('span', { class:'trp-lname', text:gl }),
        h('span', { class:'trp-note', text:g === curG ? LANGS[it.lang].label : LANGS[all[0]].label }),
        h('span', { class:'trp-chev', html:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>' })));
      if (open) keys.forEach(k => {
        const L = LANGS[k], note = [k === all[0] ? 'по умолчанию' : '', L.note].filter(Boolean).join(' · ');
        list.append(h('button', { type:'button', class:'trp-it sub' + (!it.manual && k === it.lang ? ' on' : ''), role:'option', onclick:() => pick(k) },
          h('span', { class:'trp-name' }, L.abbr ? h('span', { class:'trp-abbr', text:L.abbr }) : null, L.label),
          note ? h('span', { class:'trp-note', text:note }) : null));
      });
    });
    if (!t || norm('свой перевод другой вручную').includes(t)){
      any = true;
      list.append(h('div', { class:'trp-sep' }), h('button', { type:'button', class:'trp-it trp-own' + (it.manual ? ' on' : ''), role:'option', onclick:() => pick(OWN) },
        h('span', { class:'trp-name', text:'Свой перевод' }), h('span', { class:'trp-note', text:'книга, глава, стихи и текст — вручную' })));
    }
    if (!any) list.append(h('div', { class:'trp-empty', text:'Ничего не нашлось. Если нужного перевода нет, выберите «Свой перевод».' }));
  };
  q.addEventListener('input', draw);
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter'){ const f = list.querySelector('.trp-it'); if (f){ e.preventDefault(); f.click(); } }
    if (e.key === 'Escape'){ e.stopPropagation(); closeTrPanel(); }
  });
  trPanel = h('div', { class:'trp-panel', onclick:e => e.stopPropagation() }, q, list);
  wrap.append(trPanel);
  draw();
  const on = list.querySelector('.trp-it.on'); if (on) on.scrollIntoView({ block:'nearest' });
  if (window.matchMedia('(pointer:fine)').matches) q.focus();
}
document.addEventListener('click', closeTrPanel);
function scriptureEditor(block, it, pi){
  const wrap = h('div', { class:'half' });
  const rec = bibles[srcKey(it.lang)], data = bibleData(it.lang);
  if (!rec) loadBible(it.lang);
  const relayout = () => { syncVerses(it); change(); rerender(block); };

  const lang = trPicker(it, v => {
    if (v === OWN){ resetToOwn(it); change(); rerender(block); return; }
    it.lang = v; state.settings.lang = v;
    const d = bibleData(v);
    if (d && it.book && !d[it.book]) { it.book = 0; it.chapter = 0; it.sel = []; }   // этой книги в переводе нет
    else if (d && it.book && !d[it.book][it.chapter]) { it.chapter = 0; it.sel = []; }
    it.verses = [];
    loadBible(v); relayout();
  });
  const book = h('select', { class:'input', 'aria-label':'Книга', onchange:e => {
    it.book = +e.target.value; it.chapter = it.book ? 1 : 0; it.sel = []; it.verses = []; relayout();
  } },
    h('option', { value:'0' }, 'Книга…'),
    // показываем только книги, которые есть в выбранном переводе
    [['Ветхий Завет', BOOK_ORDER_OT], ['Новый Завет', BOOK_ORDER_NT]].map(([gl, order]) => {
      const ns = order.filter(n => !data || data[n]);
      return ns.length ? h('optgroup', { label:gl }, ns.map(n => h('option', { value:String(n), selected:n === it.book }, bookName(it.lang, n)))) : null;
    }));
  const chs = data && it.book ? Object.keys(data[it.book] || {}).map(Number).sort((a, b) => a - b) : [];
  const chapter = h('select', { class:'input', 'aria-label':'Глава', disabled:!chs.length, onchange:e => {
    it.chapter = +e.target.value; it.sel = []; it.verses = []; relayout();
  } }, chs.length ? chs.map(c => h('option', { value:String(c), selected:c === it.chapter }, String(c))) : h('option', null, 'Глава'));
  wrap.append(h('div', { class:'field trp-field' }, h('span', { class:'lbl', text:'Перевод' }), lang),
    h('div', { class:'grid-bc' }, field('Книга', book), field('Глава', chapter)));
  if (it.lang === 'own') wrap.append(field('Название перевода', h('input', { class:'input', placeholder:'Например: перевод Десницкого', value:it.trName || '', autocomplete:'off',
    oninput:e => { it.trName = e.target.value; it.translation = trOf(it); change(); updateCounter(block); } })));

  if (!data){
    const sk = srcKey(it.lang), st = bibles[sk] ? bibles[sk].status : 'loading', nm = LANGS[sk].tr;
    wrap.append(st === 'error'
      ? h('div', { class:'loadnote err' }, 'Не удалось загрузить перевод «' + nm + '». Проверьте интернет.',
          h('button', { type:'button', class:'chip', onclick:() => { loadBible(it.lang); rerender(block); } }, 'Повторить'),
          h('button', { type:'button', class:'chip', onclick:() => { toManual(it); change(); rerender(block); } }, 'Ввести вручную'))
      : h('div', { class:'loadnote' }, it.lang === 'own' ? 'Загружаю список глав и стихов…' : 'Загружаю перевод «' + nm + '»…'));
    return wrap;
  }
  const cv = chapterVerses(it);
  if (cv){
    const nums = Object.keys(cv).map(Number).sort((a, b) => a - b), max = nums[nums.length - 1];
    let anchor = anchors[block.id + ':' + pi] != null ? anchors[block.id + ':' + pi] : null;
    const grid = h('div', { class:'vgrid' }, nums.map(n => h('button', { type:'button', class:'vchip' + (it.sel.includes(n) ? ' on' : ''), onclick:e => {
      if (e.shiftKey && anchor != null){
        const [a, b] = anchor < n ? [anchor, n] : [n, anchor];
        for (let x = a; x <= b; x++) if (cv[x] != null && !it.sel.includes(x)) it.sel.push(x);
      } else if (it.sel.includes(n)) it.sel = it.sel.filter(x => x !== n);
      else it.sel.push(n);
      it.sel.sort((a, b) => a - b); anchors[block.id + ':' + pi] = n;
      relayout();
    } }, String(n))));
    const quick = h('input', { class:'input', placeholder:'или введите: 1-3, 5', value:formatSel(it.sel), inputmode:'numeric', onchange:e => { it.sel = parseSel(e.target.value, max).filter(n => cv[n] != null); relayout(); } });
    wrap.append(h('div', { class:'vpick' },
      h('span', { class:'lbl', text:'Стихи' }), grid,
      h('div', { class:'vrow' }, quick,
        h('button', { type:'button', class:'chip', onclick:() => { it.sel = nums.slice(); relayout(); } }, 'Вся глава'),
        it.sel.length ? h('button', { type:'button', class:'chip', onclick:() => { it.sel = []; relayout(); } }, 'Сбросить') : null)));
    grid.title = it.lang === 'own' ? 'Выберите номера стихов, а текст каждого стиха вставьте ниже. Shift + щелчок — выделить диапазон'
      : 'Нажимайте на номера стихов. Shift + щелчок — выделить диапазон. Текст можно поправить ниже: выделить слово, сделать жирным';
  }
  if (block.items.findIndex(x => x.kind === 'scripture') === pi) wrap.append(splitSection(block, it));   // «Слайды отрывка» (этап 10.4) — под выбором стихов
  if (it.verses.length){
    const vs = h('div', { class:'verses fmt-zone' }, fmtBar());
    const manual = splitItem(block) === it && block.split && block.split.mode === 'manual' && it.verses.length > 1 && !readOnly();
    const st = manual ? partStarts(block) : [], nums = manual ? slideNums() : null, us = manual ? unitsOf(block) : [];
    if (manual) vs.classList.add('manual');
    it.verses.forEach((v, vi) => {
      if (manual){
        const k = st.indexOf(vi), num = us[Math.max(0, k)] ? nums[us[Math.max(0, k)].id] : '';
        if (vi === 0) vs.append(h('div', { class:'vbreak first' }, h('span', { class:'vb-cap', text:'слайд ' + num })));
        else vs.append(h('button', { type:'button', class:'vbreak' + (k > 0 ? ' on' : ''), 'aria-pressed':String(k > 0),
          title:k > 0 ? 'Убрать разрыв: стих ' + v.num + ' останется на предыдущем слайде' : 'Начать новый слайд со стиха ' + v.num,
          onclick:() => { toggleBreak(block, +v.num); change(); rerender(block); } }, k > 0 ? h('span', { class:'vb-cap', text:'слайд ' + num }) : null));
      }
      vs.append(autoVerseRow(block, it, pi, vi));
    });
    wrap.append(vs);
  }
  return wrap;
}
/* «Слайды отрывка» (этап 10.4): весь отрывок на одном слайде, по N стихов или вручную — линиями между стихами */
function splitSection(block, it){
  const ok = splitItem(block) === it && (it.verses || []).length > 1;
  const sp = block.split || {}, mode = ok ? sp.mode || 'whole' : 'whole';
  const set = (m, per) => { setSplitMode(block, m, per); change(); rerender(block); };
  const sec = h('div', { class:'split-sec' + (ok ? '' : ' off') },
    h('span', { class:'lbl', text:'Слайды отрывка' }),
    toggle([['whole', 'Целиком'], ['verses', 'По стихам'], ['manual', 'Вручную']], mode, v => set(v, v === 'verses' && !sp.per ? suggestPer(block, SQUEEZE[block.id]) : 0)));
  if (!ok){
    sec.inert = true;
    sec.title = (it.verses || []).length > 1 || block.items.length > 1 ? SPLIT_OFF_TIP : 'Выберите несколько стихов, и отрывок можно будет разбить на слайды';
    return sec;
  }
  if (mode === 'verses'){
    const per = Math.max(1, sp.per || 2), max = it.verses.length;
    const minus = h('button', { type:'button', title:'Меньше стихов на слайде', 'aria-label':'Меньше стихов на слайде', disabled:per <= 1, onclick:e => { e.preventDefault(); set('verses', per - 1); } }, '−');
    const plus = h('button', { type:'button', title:'Больше стихов на слайде', 'aria-label':'Больше стихов на слайде', disabled:per >= max, onclick:e => { e.preventDefault(); set('verses', per + 1); } }, '+');
    sec.append(h('div', { class:'opt-row' }, h('div', { class:'step', style:'margin:0' }, minus, h('span', { text:String(per) }), plus),
      h('span', { class:'hint', style:'margin:0', text:plural(per, 'стих', 'стиха', 'стихов') + ' на слайде' })));
  } else if (mode === 'manual') sec.append(h('p', { class:'hint', text:'Нажмите на линию между стихами, чтобы начать с этого стиха новый слайд. Ещё раз — убрать разрыв.' }));
  const ps = passageParts(block);
  if (ps){
    const nums = slideNums(), us = unitsOf(block);
    sec.append(h('div', { class:'parts' }, us.map(u => h('button', { type:'button', class:'part-row' + (u.id === selId ? ' on' : ''), onclick:() => selectBlock(u.id) },
      h('span', { class:'pr-n', text:String(nums[u.id]) }), ' — ' + u.items[0].ref + ' · ' + versesWord(u._part.count)))));
  }
  return sec;
}
function autoVerseRow(block, it, pi, vi){
  const v = it.verses[vi];
  const own = it.lang === 'own';
  const edited = () => !own && plain(v.text).trim() !== (v.orig || '').trim();
  const resetBtn = iconBtn('reset', 'Вернуть текст из Библии', () => { v.text = esc(v.orig || ''); change(); rerender(block); }, 'vdel');
  resetBtn.style.visibility = edited() ? 'visible' : 'hidden';
  const txt = rich(v.text, { key:block.id + ':' + pi + ':' + vi, single:true, cls:'vtext', ph:own ? 'Вставьте текст стиха ' + v.num : (v.orig ? 'Текст стиха' : 'В этом переводе стих объединён с соседним'),
    onInput:val => { v.text = val; resetBtn.style.visibility = edited() ? 'visible' : 'hidden'; change(); updateCounter(block); } });
  return h('div', { class:'verse' }, h('div', { class:'vlabel', text:v.num }), txt, resetBtn);
}
function textItemEditor(block, it, pi){
  return h('div', { class:'half fmt-zone' }, fmtBar(),
    rich(it.html, { key:block.id + ':' + pi + ':t', ph:'Комментарий, пояснение слова, мысль — тем же шрифтом, что и стихи',
      onInput:v => { it.html = v; change(); updateCounter(block); } }));
}
function itemHead(block, it, i){
  const n = block.items.length;
  const moveItem = d => { const j = i + d; if (j < 0 || j >= n) return; block.items.splice(i, 1); block.items.splice(j, 0, it); change(); rerender(block); };
  const tools = h('div', { class:'itools' });
  if (it.kind === 'text' && block.type === 'scripture') tools.append(partStepper(block, it, 'scrText'));   // размер блока «Текст» (этап 10.5.6)
  if (it.kind === 'text') [['left', 'alignl', 'По левому краю'], ['center', 'alignc', 'По центру'], ['right', 'alignr', 'По правому краю']].forEach(([a, icn, t]) =>
    tools.append(iconBtn(icn, t, () => { it.align = a; change(); rerender(block); }, it.align === a ? 'on' : '')));
  if (n > 1){
    tools.append(iconBtn('up', 'Выше на слайде', () => moveItem(-1)), iconBtn('down', 'Ниже на слайде', () => moveItem(1)),
      iconBtn('close', 'Убрать со слайда', () => { block.items.splice(i, 1); change(); rerender(block); }, 'danger'));
  }
  return h('div', { class:'item-head' }, h('span', { class:'half-tag', text:{ text:'Текст', line:'Линия' }[it.kind] || 'Место Писания' }), tools);
}

/* Размер текста: цитата — от 100% (= на 10% крупнее имени автора) до 85%, тезис — от 100% до 70%, шаг 1% */
const scaleRange = t => { const z = slidesCfg().kinds[t]; return z && z.max ? { min:z.min, max:z.max } : null; };   // диапазон из общих настроек слайдов
const blkScale = b => { const R = scaleRange(b.type); return R ? Math.min(R.max, Math.max(R.min, Math.round(+b.scale || 100))) : 100; };
function scaleStepper(b){
  const R = scaleRange(b.type);
  const val = h('span'), minus = h('button', { type:'button', title:'Мельче на 1%', 'aria-label':'Мельче на 1%' }, '−'),
    plus = h('button', { type:'button', title:'Крупнее на 1%', 'aria-label':'Крупнее на 1%' }, '+');
  const show = () => { const v = blkScale(b); val.textContent = v + '%'; minus.disabled = v <= R.min; plus.disabled = v >= R.max; };
  const step = d => { b.scale = blkScale(b) + d; show(); change(); updateCounter(b); };
  minus.addEventListener('click', e => { e.preventDefault(); step(-1); });
  plus.addEventListener('click', e => { e.preventDefault(); step(1); });
  show();
  return h('div', { class:'step', title:'Размер текста' }, minus, val, plus);
}
/* Ширина области текста у цитаты «слева / справа» (этап 9.5): ползунок 30–80 %, число рядом */
function halfWidthRow(b){
  const v0 = clampHalfW(b.halfW), val = h('span', { class:'half-w-val', text:v0 + '%' });
  const inp = h('input', { type:'range', min:String(HALF_W.min), max:String(HALF_W.max), step:String(HALF_W.step), value:String(v0), 'aria-label':'Ширина текста, % ширины слайда',
    oninput:e => { b.halfW = clampHalfW(e.target.value); val.textContent = b.halfW + '%'; change(); updateCounter(b); } });
  return h('div', { class:'half-w' }, h('div', { class:'lbl-row' }, h('span', { class:'lbl', text:'Ширина текста' }), val), inp);
}
/* «− 100 % +» у части тезиса и у блока «Текст» на слайде Писания: размер хранится в o.scale, предел — из настроек слайдов (вид kind), шаг 1% */
function partStepper(b, o, kind){
  const R = scaleRange(kind || 'thesis'), cur = () => Math.min(R.max, Math.max(R.min, Math.round(+o.scale || 100)));
  const val = h('span'), minus = h('button', { type:'button', title:'Мельче на 1%', 'aria-label':'Мельче на 1%' }, '−'),
    plus = h('button', { type:'button', title:'Крупнее на 1%', 'aria-label':'Крупнее на 1%' }, '+');
  const show = () => { const v = cur(); val.textContent = v + '%'; minus.disabled = v <= R.min; plus.disabled = v >= R.max; };
  const step = d => { o.scale = cur() + d; show(); change(); updateCounter(b); };
  minus.addEventListener('click', e => { e.preventDefault(); step(-1); });
  plus.addEventListener('click', e => { e.preventDefault(); step(1); });
  show();
  return h('div', { class:'step', style:'margin:0', title:'Размер этого текста' }, minus, val, plus);
}
/* Размер названия на заставке: один на всю проповедь — меняется на всех её заставках сразу (state.settings.splash) */
function splashStepper(){
  const R = scaleRange('splash');
  const val = h('span'), minus = h('button', { type:'button', title:'Мельче на 1%', 'aria-label':'Мельче на 1%' }, '−'),
    plus = h('button', { type:'button', title:'Крупнее на 1%', 'aria-label':'Крупнее на 1%' }, '+');
  const show = () => { const v = splashScale(); val.textContent = v + '%'; minus.disabled = v <= R.min; plus.disabled = v >= R.max; };
  const step = d => { state.settings.splash = splashScale() + d; show(); change(); refreshSplash(); state.blocks.forEach(x => { if (x.type === 'splash') refreshThumb(x); }); };
  minus.addEventListener('click', e => { e.preventDefault(); step(-1); });
  plus.addEventListener('click', e => { e.preventDefault(); step(1); });
  show();
  return h('div', { class:'step', title:'Размер названия на всех заставках этой проповеди. Длинное название форма уменьшит сама, чтобы оно поместилось' }, minus, val, plus);
}
/* 26.11: размер нижней строки заставки (имя и дата), один на всю проповедь — state.settings.splashFootSize, % от размера из настроек слайдов */
function splashFootStepper(){
  const val = h('span'), minus = h('button', { type:'button', title:'Мельче на 5%', 'aria-label':'Мельче' }, '−'),
    plus = h('button', { type:'button', title:'Крупнее на 5%', 'aria-label':'Крупнее' }, '+');
  const show = () => { const v = splashFootScale(); val.textContent = v + '%'; minus.disabled = readOnly() || v <= SPLASH_FOOT_MIN; plus.disabled = readOnly() || v >= SPLASH_FOOT_MAX; };
  const step = d => { const v = Math.min(SPLASH_FOOT_MAX, Math.max(SPLASH_FOOT_MIN, splashFootScale() + d)); if (v === 100) delete state.settings.splashFootSize; else state.settings.splashFootSize = v;
    show(); change(); refreshSplash(); state.blocks.forEach(x => { if (x.type === 'splash') refreshThumb(x); }); };
  minus.addEventListener('click', e => { e.preventDefault(); step(-5); });
  plus.addEventListener('click', e => { e.preventDefault(); step(5); });
  show();
  return h('div', { class:'step spl-foot-step', title:'Размер имени и даты на всех заставках этой проповеди' }, minus, val, plus);
}
function alignTools(b){
  const cur = b.align || 'center';
  return h('div', { class:'itools', title:'Выравнивание текста' },
    [['left', 'alignl', 'По левому краю'], ['center', 'alignc', 'По центру'], ['right', 'alignr', 'По правому краю']].map(([a, icn, t]) =>
      iconBtn(icn, t, () => { b.align = a; change(); rerender(b); }, cur === a ? 'on' : '')));
}
function valignTools(b){
  const cur = b.valign || 'center';
  return h('div', { class:'itools', title:'Выравнивание по вертикали' },
    [['top', 'vtop', 'Прижать к верху'], ['center', 'vmid', 'По центру по вертикали'], ['bottom', 'vbot', 'Прижать к низу']].map(([a, icn, t]) =>
      iconBtn(icn, t, () => { b.valign = a; change(); rerender(b); }, cur === a ? 'on' : '')));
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
  const inp = b.id === selId && sideEl ? sideEl.querySelector('.namebox input') : null;
  if (inp && document.activeElement !== inp){ inp.value = b.name; inp.dispatchEvent(new Event('sync')); }
}

/* Название слайда: номер [N] стоит слева и не стирается; недопустимые для файлов символы не вводятся */
const NAME_PH = { thesis:'Сформируется само из первых слов текста', image:'Фото Десмонд Досс', video:'История Николаса Винтона', free:'Значения слова АГАПЕ' };
function nameField(b, n){
  const cfg = slidesCfg().names;
  const cnt = h('span', { class:'count' }), err = h('div', { class:'name-err' }), box = h('div', { class:'namebox' });
  const show = () => {
    const len = (b.name || '').length;
    cnt.textContent = len + ' / ' + cfg.maxLength;
    cnt.classList.toggle('warn', len > cfg.maxLength);
    const miss = !cleanName(b.name);
    box.classList.toggle('missing', flagMissing && miss);
    if (['image', 'video', 'free'].includes(b.type)) updateCounter(b); else refreshThumb(b);   // у заглушки на сцене название крупно — меняется вместе с полем
  };
  const inp = h('input', { class:'input', value:b.name || '', maxlength:String(cfg.maxLength), autocomplete:'off', spellcheck:'true', lang:textLang(b),
    'aria-label':'Название слайда', placeholder:NAME_PH[b.type] || '',
    oninput:e => {
      const raw = e.target.value, clean = raw.replace(BAD_CHARS, '');
      if (clean !== raw){
        const p = Math.max(0, (e.target.selectionStart || clean.length) - (raw.length - clean.length));
        e.target.value = clean; e.target.setSelectionRange(p, p);
        err.textContent = 'В названии нельзя использовать символы \\ / : * ? " < > |';
      } else err.textContent = '';
      b.name = clean; if (b.type === 'thesis') b.nameAuto = !clean.trim(); show(); change();
    },
    onblur:e => {
      let c = cleanName(e.target.value);
      if (!c && b.type === 'thesis'){ b.nameAuto = true; c = autoName(b.text); }   // стёрли название — снова берём первые слова текста
      if (c !== e.target.value){ e.target.value = c; b.name = c; change(); }
      show();
    } });
  inp.addEventListener('sync', show);
  box.append(h('span', { class:'name-pre', text:'[' + n + ']', title:'Номер слайда ставится сам' }), inp);
  requestAnimationFrame(show);
  return h('div', null,
    h('div', { class:'lbl-row' }, h('span', { class:'lbl', text:'Название слайда' }), cnt),
    box, err);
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

const BODY = {
  scripture(b, body){
    b.items.forEach((it, i) => {
      if (i) body.append(h('div', { class:'divider', text:'на этом же слайде' }));
      const box = h('div', { class:'item k-' + it.kind }, itemHead(b, it, i));
      if (it.kind === 'line') box.append(h('div', { class:'line-demo', title:'Тонкая линия во всю ширину текста' }));
      else if (it.kind === 'text') box.append(textItemEditor(b, it, i));
      else if (it.manual){
        const part = partEditor(b, it, i);
        part.append(h('div', { class:'chips' }, chip('plus', 'Стих', () => addVerse(b, it, i))));
        box.append(part);
        if (b.items.findIndex(x => x.kind === 'scripture') === i) box.append(splitSection(b, it));   // введённое вручную место не разбивается: раздел неактивен
      }
      else box.append(scriptureEditor(b, it, i));
      body.append(box);
    });
    const hasScr = b.items.some(it => it.kind === 'scripture');
    if (!isSplit(b)) body.append(h('div', { class:'chips' },   // отрывок разбит на слайды — добавлять нечего (passage.js, isSplit)
      chip('plus', 'Место Писания', () => addItem(b, newScripture())),
      chip('plus', 'Текст', () => addItem(b, newTextItem())),
      chip('plus', 'Линия', () => addItem(b, newLineItem())),
      hasScr && chip('arrow', 'Продолжить на новом слайде', () => continueScripture(b), 'accent')));
    // вид стихов (в строку / с новой строки, рамка, заглавные, перевод, выравнивание) — общий для всех слайдов, в «Настройках слайдов»;
    // подсказка об этом — всплывающая у заголовка панели (slides.js, renderSide)
  },
  splash(b, body, n){
    // этап 9.5: только настройки, все — общие на заставки проповеди. Название, дату и автора меняют в «О проповеди» (шапка)
    const all = () => {
      refreshSplash(); state.blocks.forEach(x => { if (x.type === 'splash') refreshThumb(x); });
      const bar = stageEl && stageEl.querySelector('.stage-bar'); if (bar) bar.replaceWith(stageBar(b, slideNums()[b.id]));   // кнопка «JPEG» у своей заставки неактивна
      splashPanelRefresh();   // строка «на фоне серии» (этап 10.9.3) появляется и пропадает
    };
    // 26.11: наверху — «Создать заставку» / «Загрузить заставку». В «Создать» — сначала «Текст» (название и нижняя строка: включить и размер),
    // ниже «Фон» (текущий / свой) — текст стоит выше, чтобы панель не прыгала при смене фона
    const fill = () => {
      const mode = splashOwnMode(), make = mode !== 'full';
      if (make) splashMakeMode = mode;   // вернуться из «Загрузить» к тому же фону
      const seg = (cls, items, cur, set) => h('div', { class:'toggle ' + cls, role:'group' }, items.map(([k, t]) =>
        h('button', { type:'button', class:'sm-' + k + (k === cur ? ' on' : ''), 'aria-pressed':String(k === cur), disabled:readOnly() ? true : null, onclick:() => set(k) }, t)));
      const setMode = m => { if (m === splashOwnMode()) return; if (m !== 'full') splashMakeMode = m; splashModeSet(m, all); fill(); };
      const kids = [seg('splash-kind', [['make', 'Создать заставку'], ['full', 'Загрузить заставку']], make ? 'make' : 'full',
        k => setMode(k === 'full' ? 'full' : splashMakeMode))];
      if (make){
        const row = (cls, label, on, set, stepper) => {
          const box = h('div', { class:'spl-row ' + cls + (on ? '' : ' off') });
          box.append(h('label', { class:'switch' }, h('input', { type:'checkbox', checked:on, disabled:readOnly() ? true : null,
            onchange:e => { set(e.target.checked); box.classList.toggle('off', !e.target.checked); change(); all(); } }), h('span', { class:'sw' }), label), stepper);
          return box;
        };
        kids.push(h('div', { class:'spl-sec' }, h('div', { class:'lbl', text:'Текст' }),
          row('spl-title', 'Название проповеди', splashTitleOn(b), v => { if (v) delete state.settings.splashTitle; else state.settings.splashTitle = false; }, splashStepper()),
          row('spl-foot', 'Имя и дата внизу', splashFootOn(b), v => { state.settings.splashFoot = v; }, splashFootStepper())));
        kids.push(h('div', { class:'spl-sec' }, h('div', { class:'lbl', text:'Фон' }),
          seg('splash-mode', [['normal', 'Текущий фон'], ['bg', 'Свой фон']], mode, setMode)));
      }
      kids.push(splashPanel(all));   // картинка: «Загрузить · Заменить · Удалить», затемнение (этап 9.6, 10.9.1.1, 10.9.2.1)
      body.querySelectorAll(':scope > .own-splash').forEach(x => x.remove());
      body.append(h('div', { class:'own-splash' }, ...kids));
    };
    fill();
  },
  thesis(b, body, n){
    const parts = b.parts, cnt = parts.length;
    parts.forEach((p, i) => {
      const moveP = d => { const j = i + d; if (j < 0 || j >= cnt) return; parts.splice(i, 1); parts.splice(j, 0, p); syncThesisText(b); syncAutoName(b); change(); rerender(b); };
      const tools = h('div', { class:'itools' });
      if (p.kind === 'text') [['left', 'alignl', 'По левому краю'], ['center', 'alignc', 'По центру'], ['right', 'alignr', 'По правому краю']].forEach(([a, icn, t]) =>
        tools.append(iconBtn(icn, t, () => { p.align = a; change(); rerender(b); }, p.align === a ? 'on' : '')));
      if (cnt > 1) tools.append(iconBtn('up', 'Выше', () => moveP(-1)), iconBtn('down', 'Ниже', () => moveP(1)),
        iconBtn('close', 'Убрать', () => { parts.splice(i, 1); syncThesisText(b); syncAutoName(b); change(); rerender(b); }, 'danger'));
      const box = h('div', { class:'item k-' + p.kind + (p.kind === 'text' ? ' fmt-zone' : '') },
        h('div', { class:'item-head' }, h('span', { class:'half-tag', text:p.kind === 'line' ? 'Линия' : 'Текст' }), tools));
      if (p.kind === 'line') box.append(h('div', { class:'line-demo', title:'Тонкая линия во всю ширину текста' }));
      else {
        box.append(fmtBar(true), rich(p.html, { key:b.id + ':p' + i, lists:true, ph:i ? 'Ещё текст на этом слайде' : 'Мысль, пункт плана или пояснение слова',
          onInput:v => { p.html = v; syncThesisText(b); syncAutoName(b); change(); updateCounter(b); }, onEnter:listEnter }));
        box.append(h('div', { class:'opt-row' }, partStepper(b, p),
          sw('Рамка пунктиром', p.frame, v => { p.frame = v; change(); updateCounter(b); })));
      }
      if (i) body.append(h('div', { class:'divider', text:'на этом же слайде' }));
      body.append(box);
    });
    body.append(h('div', { class:'chips' },
      chip('plus', 'Текст', () => { parts.push(newThesisPart()); change(); rerender(b); focusRich(b.id + ':p' + (parts.length - 1), 0); }),
      chip('plus', 'Линия', () => { parts.push(newLineItem()); change(); rerender(b); })));
    body.append(h('div', { class:'opt-row' }, h('span', { class:'lbl', style:'margin:0' , text:'Весь текст по вертикали' }), valignTools(b)));
  },
  quote(b, body){
    // 26.11: три блока — «Текст» (строка кнопок как у текста на слайде, поле, «Расположение»), «Автор», «Фото»
    const outer = body, grp = (title, cls) => { const g = h('section', { class:'grp ' + cls }, h('div', { class:'grp-head', text:title })); outer.append(g); return g; };
    const ro = readOnly(), half = b.half === 'left' || b.half === 'right', tb = b.textBox || { ha:'center', va:'center' };
    const flag = (cls, label, text, on, set) => h('button', { type:'button', class:'pt-flag ' + cls + (on ? ' on' : ''), title:label, 'aria-label':label, 'aria-pressed':String(on), disabled:ro ? true : null,
      onclick:e => { const v = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', v); e.currentTarget.setAttribute('aria-pressed', String(v)); set(v); change(); updateCounter(b); } }, text);
    // выравнивание в рамке — только у «Текст слева / справа» (у «Во всю ширину» рамки нет)
    const al = (key, list) => h('div', { class:'pt-seg q-' + key }, list.map(([v, icn, t]) => h('button', { type:'button', class:'pt-al' + (tb[key] === v ? ' on' : ''), 'data-a':v, title:t, 'aria-label':t,
      'aria-pressed':String(tb[key] === v), disabled:ro ? true : null, onclick:() => tbSet(b, x => { x[key] = v; }) }, ic(icn))));
    body = grp('Текст', 'grp-text');
    body.append(h('div', { class:'pt-bar q-bar' }, scaleStepper(b),
      half ? al('ha', [['left', 'alignl', 'По левому краю'], ['center', 'alignc', 'По центру'], ['right', 'alignr', 'По правому краю']]) : null,
      half ? al('va', [['top', 'vtop', 'Прижать к верху'], ['center', 'vmid', 'По центру по вертикали'], ['bottom', 'vbot', 'Прижать к низу']]) : null,
      h('div', { class:'pt-seg pt-frame-seg' }, flag('pt-frame q-frame', 'Рамка пунктиром', ic('dashframe'), !!b.frame, v => { b.frame = v; }))));
    body.classList.add('fmt-zone');
    body.append(fmtBar(), rich(b.text, { key:b.id + ':t', ph:'Текст цитаты, без кавычек. Enter — новая строка', onInput:v => { b.text = v; change(); updateCounter(b); } }));
    // «Расположение»: три мини-слайда (где текст, где фото), справа — «Выровнять по свободному месту» и «Сбросить» значками
    const place = h('div', { class:'q-places', role:'group', 'aria-label':'Место текста' }, [['left', 'Текст слева'], ['full', 'Во всю ширину'], ['right', 'Текст справа']].map(([v, t]) =>
      h('button', { type:'button', class:'q-place q-place-' + v + ((b.half || 'full') === v ? ' on' : ''), 'data-v':v, title:t, 'aria-label':t, 'aria-pressed':String((b.half || 'full') === v), disabled:ro ? true : null,
        onclick:() => { if ((b.half || 'full') === v) return; photoHalfSwitch(b, v); textBoxHalfSwitch(b, v); b.half = v; change(); rerender(b); } },
        h('span', { class:'q-mini-t' }), v !== 'full' ? h('span', { class:'q-mini-p' }) : null)));
    const tools = half ? h('div', { class:'pt-seg q-fit' },
      h('button', { type:'button', class:'pt-al tb-fit', title:'Выровнять по свободному месту', 'aria-label':'Выровнять по свободному месту', disabled:ro ? true : null, onclick:() => tbFitFree(b) }, ic('fit')),
      b.textBox ? h('button', { type:'button', class:'pt-al tb-reset', title:'Сбросить: текст на место по «Месту текста»', 'aria-label':'Сбросить', disabled:ro ? true : null, onclick:() => tbReset(b) }, ic('undo')) : null) : null;
    body.append(h('div', { class:'q-place-sec' }, h('div', { class:'lbl', text:'Расположение' }), h('div', { class:'q-place-row' }, place, tools)));
    if (half && !b.textBox) body.append(halfWidthRow(b));   // этап 10.5.5: своя рамка текста заменяет «Ширину текста»
    // этап 10.5: имя и фамилия отдельно (на слайде фамилия жирным); пока печатают — подсказки из фотобанка (photos.js)
    const who = () => { change(); updateCounter(b); };
    const fi = input(b, 'first', 'Корри', { autocomplete:'off', oninput:e => { b.first = e.target.value; who(); } });
    const la = input(b, 'last', 'тен Бум', { autocomplete:'off', oninput:e => { b.last = e.target.value; who(); } });
    const sugg = h('div', { class:'au-sugg', role:'listbox', 'aria-label':'Авторы из фотобанка' });
    authorSuggest(b, fi, sugg); authorSuggest(b, la, sugg);
    // этап 10.5.2: «Из фотобанка» — окно выбора человека и фото (photopick.js), есть всегда, даже без фото
    body = grp('Автор', 'grp-author');
    // 26.11: «Из фотобанка» — в заголовке блока; подписи полей мелко внутри полей
    body.querySelector('.grp-head').append(h('button', { type:'button', class:'btn small au-bank', disabled:readOnly() ? true : null, onclick:() => openPhotoPick(b, false) }, 'Из фотобанка'));
    const inField = (label, inp) => h('label', { class:'q-in' }, h('span', { class:'q-in-lbl', text:label }), inp);
    body.append(h('div', { class:'au-wrap' }, h('div', { class:'grid-2' }, inField('Имя', fi), inField('Фамилия', la)), sugg));
    body.append(inField('Подпись под именем', input(b, 'caption', 'Книга, год, откуда цитата', { oninput:e => { b.caption = e.target.value; change(); updateCounter(b); } })));
    if ((b.half === 'left' || b.half === 'right') && b.photo){   // «Во всю ширину» — фото нет, блока нет
      const g = grp('Фото', 'grp-photo'); g.querySelector('.grp-head').append(photoHideSwitch(b)); g.append(photoPanel(b));
    }
  },
  image(b, body, n){
    body.append(nameField(b, n));
    // этап 10.9.2: «Попросить редактора» (вместо «Найди сам» и «Пришлю отдельно») и «Загрузить» — картинки и текст (slideimages.js)
    body.append(toggle([['ask', 'Попросить редактора'], ['upload', 'Загрузить']], b.mode, v => { b.mode = v; change(); rerender(b); updateCounter(b); }));
    if (b.mode === 'upload'){
      body.append(picPanel(b));
      if (String(b.desc || '').trim()) body.append(field('Описание', descArea(b, '')));   // этап 11.4: описание проповедника к файлу не прячем
    }
    else {
      body.append(field('Требования к картинке', descArea(b, 'Опишите картинку или отправьте её редактору в\u00a0Телеграм.')));
    }
  },
  video(b, body, n){
    body.append(nameField(b, n));
    // 25 декабря: как у картинки — «Попросить редактора» (вместо «Пришлю отдельно») и «Указать ссылку»; время — часы, минуты, секунды
    body.append(toggle([['ask', 'Попросить редактора'], ['link', 'Указать ссылку']], b.mode, v => { b.mode = v; change(); rerender(b); }));
    if (b.mode !== 'link'){ body.append(field('Что должно быть на слайде', descArea(b, 'Опишите видео или отправьте его редактору в\u00a0Телеграм.'))); return; }   // время — только у ссылки
    body.append(field('Ссылка на видео', input(b, 'url', 'https://…', { type:'url', inputmode:'url' })));
    const row = (label, ...kids) => h('div', { class:'field' }, h('span', { class:'lbl', text:label }), h('div', { class:'vt-row' }, ...kids));
    const till = !!b.to || videoTill.has(b.id);
    body.append(row('Показать с', timeInputs(b, 'from', 'Показать с')));
    body.append(row('По', toggle([['end', 'До конца'], ['time', 'Время']], till ? 'time' : 'end', v => {
      if (v === 'time') videoTill.add(b.id); else { videoTill.delete(b.id); if (b.to){ b.to = ''; change(); } }
      rerender(b);
      const f = v === 'time' && document.querySelector('.side .vt-to input'); if (f) f.focus();
    }), till ? timeInputs(b, 'to', 'По') : null));
    body.append(field('Комментарий', descArea(b, 'Со звуком или без, что сказать перед видео…', 2)));
  },
  free(b, body, n){
    body.append(nameField(b, n));
    body.append(field('Что должно быть на слайде', descArea(b, 'Опишите словами: три перевода рядом, схема, особая вёрстка… Можно вставить тексты и ссылки', 4)));
  },
  note(b, body){
    const t = area(b, 'text', 'Например: после слов «…и Он сказал им» запустить видео', 2);
    t.addEventListener('input', () => updateCounter(b));   // жёлтая плашка на сцене и миниатюра меняются сразу
    body.append(t);
    t.title = 'Оператор увидит заметку крупно и заглавными буквами, даже если скроет текст проповеди';
  }
};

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
  // тезис и цитата: курсор сразу в текст (название тезиса сформируется из него само)
  const f = (type === 'thesis' || type === 'quote') ? sideEl.querySelector('.bbody .rich') : type === 'splash' ? stageEl.querySelector('.speech .rich') : sideEl.querySelector('.bbody input, .bbody textarea, .bbody .rich');
  if (f && window.matchMedia('(pointer:fine)').matches) f.focus({ preventScroll:true });
}
function addItem(b, it){
  b.items.push(it);
  change(); rerender(b);
  const i = b.items.length - 1;
  if (it.kind === 'text') focusRich(b.id + ':' + i + ':t', 0);
  else if (it.kind === 'line') return;
  else { if (!it.manual) loadBible(it.lang); const items = sideEl && sideEl.querySelectorAll('.bbody > .item'); if (items && items[i]) items[i].scrollIntoView({ block:'center', behavior:'smooth' }); }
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
  const i = state.blocks.indexOf(b), last = state.blocks.length - 1;
  const j = dir === -Infinity ? 0 : dir === Infinity ? last : i + dir;   // ±Infinity — в самый верх или низ
  if (j < 0 || j > last || j === i) return;
  state.blocks.splice(i, 1); state.blocks.splice(j, 0, b);
  selId = b.id;
  motionFilm(() => { change(); renderMain(); }, { done:() => flash(b.id) });   // соседи плавно отъезжают, слайд доезжает на место
}
/* Перетащили в ленте: поставить слайд перед блоком с номером at (at = длина — в конец) */
function moveTo(b, at, o){
  o = o || {};
  const i = state.blocks.indexOf(b); if (i < 0) return;
  const j = at > i ? at - 1 : at;
  if (j === i){ if (o.prep) motionFilm(o.prep, { lift:o.lift }); return; }
  state.blocks.splice(i, 1); state.blocks.splice(j, 0, b);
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
    case 'video':      return [b.mode === 'link' && b.url, b.desc].filter(Boolean).join('\n');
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


