'use strict';

/* ========= Ссылка для оператора и страница оператора (этап 9) =========
   Ссылка делается из конспекта: форма собирает снимок «что нужно оператору» (opSnapshot: слайды, места Писания, тезисы, цитаты,
   текст к слайду, заметки; подсказок для того, кто делает слайды, в нём нет) и кладёт его в облако, shares/{ключ}. Ключ запоминается
   в конспекте (shareKey), поэтому повторное нажатие даёт ту же ссылку. Снимок обновляется при каждом сохранении конспекта (lock.js → opSync).
   Страница оператора — адрес #op=<ключ>: открывается на телефоне без входа, слушает снимок и обновляется сама. Права проверяют правила базы
   (cloud/firestore.rules, shares/{ключ}); создать и отключить ссылку можно тому, кто может править конспект. */

const OP_VIEW_KEY = 'swp-op-view';   // размер текста и «Всё / Только слайды» — помнятся в этом телефоне
const opView = { size:1, showText:true };
try { Object.assign(opView, JSON.parse(LS.get(OP_VIEW_KEY) || '{}')); } catch(e){}
const opState = { key:'', status:'load', data:null, unsub:null };   // status: load — ждём ответ, ok — показываем, gone — ссылка не работает, error — не подключились
const opSent = {};   // ключ → последний записанный в облако снимок (строкой): если для оператора ничего не изменилось, запись не нужна

const opMode = () => new URLSearchParams(location.hash.slice(1)).has('op');
const opUrl = key => location.href.split('#')[0] + '#op=' + key;

/* ----- Снимок для оператора ----- */
/* Конспект → то, что видит оператор. Всё уже очищено (sanitize), как в PDF для оператора (print.js). s — конспект формы */
function opSnapshot(s){
  const m = s.meta || {};
  let n = 0;   // номера — по порядку, как slideNums (state.js)
  const blocks = [];
  { const l = sanitize(leadText(s)); if (plain(l).trim()) blocks.push({ t:'text', html:l }); }   // текст до первого слайда
  allUnits((s.blocks || []).filter(Boolean)).forEach(b => {   // части отрывка — отдельные слайды (этап 10.4)
    if (!b || !TYPES[b.type]) return;
    if (b.type === 'note'){ const t = String(b.text || '').trim(); if (t) blocks.push({ t:'note', text:t }); return; }
    if (b.type === 'video'){ const url = String(b.url || '').trim(), text = String(b.desc || '').trim(); if (url || text) blocks.push({ t:'video', url, text }); return; }   // не слайд, без номера (этап 11.10)
    const o = { t:b.type, n:++n };
    switch (b.type){
      case 'scripture':
        o.items = [];
        (b.items || []).forEach(it => {
          if (it.kind === 'line') return;
          if (it.kind === 'text'){ const x = opText(it.html); if (plain(x).trim()) o.items.push({ kind:'text', html:x }); return; }
          const verses = (it.verses || []).filter(v => plain(v.text).trim()).map(v => ({ num:String(v.num || ''), text:sanitize(v.text) }));
          o.items.push({ kind:'ref', ref:String((b._part ? b._part.full : it.ref) || ''), tr:String(it.translation || ''), verses });
        });
        if (b._part) o.part = { k:b._part.k + 1, n:b._part.n, on:b._part.on };
        break;
      case 'thesis': o.html = opThesis(b); break;
      case 'quote': o.html = opText(b.text); o.author = quoteAuthor(b); o.caption = String(b.caption || ''); break;   // снимок для оператора — по-прежнему одной строкой (этап 10.5)
      case 'image': o.name = cleanName(b.name); break;
    }
    const sp = sanitize(b.speech);
    if (plain(sp).trim()) o.speech = sp;
    blocks.push(o);
  });
  return { v:1, title:String(m.title || ''), date:String(m.date || ''), author:preacherName(m), total:n, blocks };
}

/* Конспект сохранён — обновить снимок, если ссылка есть. Запись отдельная, не в записи конспекта: сбой тут сохранению не мешает */
async function opSync(key, snap){
  const json = JSON.stringify(snap);
  if (!key || opSent[key] === json || !cloud.api || !cloud.api.shareSync) return;
  try { await cloud.api.shareSync(key, snap); opSent[key] = json; } catch(e){ /* следующее сохранение попробует снова */ }
}

/* Ключ ссылки хранится в конспекте. В правке облачная копия может быть свежее той, что в state (ссылку сделал или отключил другой) */
function shareKeyNow(){
  if (!state) return '';
  const r = ed.id === state.id ? ed.remote : null;
  return (r ? r.cloudShare : state.cloudShare) || '';
}
/* Случайный ключ: 24 знака из 62, ≈143 бита — перебрать нельзя (правила требуют 20–64 знака) */
function opNewKey(){
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', buf = new Uint8Array(48);
  let out = '';
  while (out.length < 24){
    crypto.getRandomValues(buf);
    for (const x of buf){ if (x < 248 && out.length < 24) out += A[x % 62]; }   // 248 = 62·4: без перекоса
  }
  return out;
}

/* ----- «⋯ → Поделиться» (этап 10.1.3; было «Ссылка для оператора») -----
   Видят все, кто видит конспект. Два раздела: «Ссылка на конспект» — только тем, кто может его править (форма делает снимок
   для страницы оператора, как раньше); «PDF-файл» — всем. PDF собирается сразу, как открыли окно: системное «Поделиться»
   с файлом (navigator.share) браузер разрешает только сразу после нажатия — ждать сборки после нажатия нельзя.
   Где делиться файлами нельзя (часть браузеров на компьютере), «В Telegram» скачивает PDF и открывает чат человека */
let opBusy = false, shareWin = null;
function openShare(){
  if (!cloudOn() || screen !== 'sermon' || !state) return;
  shareFrame(true);
  if (canEditCloud() && !isSpeaker()) openOpLink();   // проповеднику ссылка для оператора закрыта и в базе
}
/* Окно «Поделиться»; уже открыто для этого конспекта — то же. pdf — начать собирать PDF */
function shareFrame(pdf){
  if (shareWin && shareWin.id === state.id && shareWin.sheet.isConnected && settingsOverlay.classList.contains('open')) return shareWin;
  const w = shareWin = { id:state.id, link:h('div', { class:'share-box' }), pdf:h('div', { class:'share-box' }), file:null, busy:false, sheet:null };
  const sec = (title, box) => h('section', { class:'share-sec' }, h('div', { class:'lbl', text:title }), box);
  w.sheet = h('div', { class:'sheet oplink share', role:'dialog', 'aria-label':'Поделиться' },
    h('div', { class:'sheet-head' }, h('div', { class:'sheet-title', text:'Поделиться' }), iconBtn('close', 'Закрыть', () => closeSettings())),
    canEditCloud() && !isSpeaker() ? sec('Ссылка на конспект', w.link) : null,
    sec('PDF-файл', w.pdf));
  settingsOverlay.innerHTML = '';
  settingsOverlay.append(w.sheet);
  settingsOverlay.classList.add('open');
  if (pdf) sharePdf(w); else w.pdf.append(h('p', { class:'hint', text:'PDF соберётся, когда вы откроете «Поделиться».' }));
  return w;
}
const shareLive = w => shareWin === w && w.sheet.isConnected && settingsOverlay.classList.contains('open');

/* Ссылка: снимок для оператора в облаке (делает тот, кто может править конспект) */
async function openOpLink(){
  if (opBusy || !cloudOn() || screen !== 'sermon' || !state) return;
  const w = shareFrame(false);
  if (!canEditCloud()){ shareMsg(w.link, authorWaits() ? atEditorMsg() : 'Ссылку делает тот, кто может править этот конспект.'); return; }
  const id = state.id, had = shareKeyNow();
  if (!had && !docFull(state)){ shareMsg(w.link, 'Конспект пока пустой.'); return; }
  opBusy = true;
  shareMsg(w.link, 'Делаю ссылку…');
  try {
    // что ещё не ушло в облако, уходит сначала: оператор увидит то же, что лежит в облаке
    if (editing() && isDirty()){ saveNow(); if (ed.pending) await ed.pending; }
    if (!state || state.id !== id) throw Object.assign(new Error('closed'), { code:'closed' });
    if (!state.cloudAt) throw Object.assign(new Error('unsaved'), { code:'unsaved' });
    const snap = opSnapshot(state);
    const r = await cloud.api.shareOn(cloud.space, id, cloud.user, had || opNewKey(), snap, { minutes:lockMins() });
    opSent[r.key] = JSON.stringify(snap);
    if (state && state.id === id){ state.cloudShare = r.key; if (ed.id === id) ed.remote = r.remote; }
    if (shareLive(w)) opLinkSheet(r.key);   // этап 9.3: сама ссылка не копируется, человек выбирает кнопку
  } catch(e){
    const msg = e.code === 'locked' ? 'Сейчас конспект правит ' + lockWho(e.lock) + '. Ссылку можно сделать, когда он закончит.'
      : e.code === 'unsaved' ? 'Конспект ещё не сохранился в облаке. Попробуйте ещё раз через минуту.'
      : e.code === 'closed' ? '' : (cloudExplain(e) || 'Не получилось сделать ссылку.');
    if (msg && shareLive(w)) shareMsg(w.link, msg, 'Повторить', () => openOpLink());
  } finally { opBusy = false; }
}
function shareMsg(box, text, act, fn){
  box.replaceChildren(h('p', { class:'hint', text }), act ? h('button', { type:'button', class:'btn small', onclick:fn }, act) : '');
}
/* Ссылка готова: поле и три кнопки (без пояснения и без «Отключить ссылку», этап 9.2: ссылка живёт, пока жив конспект) */
function opLinkSheet(key){
  const w = shareFrame(false), url = opUrl(key);
  const field = h('input', { type:'text', class:'input oplink-url', readonly:'readonly', value:url, 'aria-label':'Ссылка', onfocus:e => e.target.select() });
  w.link.replaceChildren(field,
    h('div', { class:'sheet-foot wrap' },
      h('button', { type:'button', class:'btn', onclick:() => opCopy(url, false, field, null, opLinkHTML(url)) }, ic('dup'), 'Скопировать'),
      h('button', { type:'button', class:'btn', onclick:() => opCopy(opShareLines(url).join('\n'), false, null, 'Текст скопирован') }, ic('dup'), 'Скопировать с форматом'),
      h('button', { type:'button', class:'btn primary', 'aria-haspopup':tgPeople().length ? 'listbox' : null, onclick:e => opTelegramPick(e.currentTarget, url) }, ic('telegram'), 'В Telegram')));
}

/* PDF-файл: собрать сразу, потом «Отправить PDF…» (системное окно) или «В Telegram» (скачать и открыть чат) */
const canShareFile = f => !!(navigator.share && navigator.canShare && (() => { try { return navigator.canShare({ files:[f] }); } catch(e){ return false; } })());
async function sharePdf(w){
  if (!docFull(state)){ shareMsg(w.pdf, 'Конспект пока пустой.'); return; }
  const miss = missingNames();
  if (miss.length){
    const nums = slideNums();
    shareMsg(w.pdf, 'Для PDF нужны названия слайдов: ' + miss.map(b => nums[b.id]).join(', ') + '.', 'Написать названия', () => { closeSettings(); checkNames(); });
    return;
  }
  if (exporting){ shareMsg(w.pdf, 'Сейчас собираются другие файлы. Откройте «Поделиться» ещё раз, когда они скачаются.'); return; }
  shareMsg(w.pdf, 'Готовлю PDF…');
  exporting = true; w.busy = true;
  try {
    const f = await operatorPdfFile((i, n) => { if (shareLive(w) && n > 1) shareMsg(w.pdf, 'Готовлю PDF: страница ' + i + ' из ' + n + '…'); });
    w.file = f;
    if (shareLive(w)) sharePdfReady(w);
  } catch(e){
    if (shareLive(w)) shareMsg(w.pdf, 'Не получилось собрать PDF: ' + (e && e.message ? e.message : 'ошибка') + '.', 'Повторить', () => sharePdf(w));
  } finally { exporting = false; w.busy = false; }
}
function sharePdfReady(w){
  const f = w.file;
  if (canShareFile(f)){
    w.pdf.replaceChildren(h('div', { class:'sheet-foot wrap' },
      h('button', { type:'button', class:'btn primary', onclick:() => sharePdfSystem(f) }, ic('share'), 'Отправить PDF…')));
    return;
  }
  w.pdf.replaceChildren(
    h('p', { class:'hint', text:'PDF скачается, а Telegram откроет чат: перетащите файл в него.' }),
    h('div', { class:'sheet-foot wrap' },
      h('button', { type:'button', class:'btn primary', 'aria-haspopup':tgPeople().length ? 'listbox' : null, onclick:e => pdfTelegramPick(e.currentTarget, f) }, ic('telegram'), 'В Telegram')));
}
async function sharePdfSystem(f){
  try { await navigator.share({ files:[f], title:f.name }); }
  catch(e){ if (!e || e.name !== 'AbortError') toast('Не получилось открыть окно «Поделиться». Скачайте PDF через «Экспорт»'); }   // AbortError — окно просто закрыли
}
/* Компьютер без «Поделиться» с файлами: человек из «Людей» с Telegram — скачать и открыть его чат; «Другому…» — скачать и открыть Telegram */
function pdfTelegramPick(anchor, f){
  const ops = tgPeople(), go = tg => { download(f, f.name); tgOpen(tg); toast('PDF скачан. Перетащите его в чат Telegram'); };
  if (!ops.length){ go(''); return; }
  dropdown(anchor, tgItems(o => go(o.tg), () => go('')));
  if (typeof ddEl !== 'undefined' && ddEl){
    ddEl.style.minWidth = '220px';
    ddEl.style.left = Math.max(8, Math.min(parseFloat(ddEl.style.left), innerWidth - 228)) + 'px';
  }
}
/* Пункты списка «В Telegram»: группы с подписями (автор конспекта, операторы, авторы, редакторы), линия, «Другому…» */
function tgItems(pick, other){
  const items = [];
  tgGroups().forEach(g => { items.push({ head:g.title }); g.list.forEach(o => items.push({ label:o.name, pick:() => pick(o) })); });
  items.push({ sep:true }, { label:'Другому…', pick:other });
  return items;
}
/* Открыть чат в Telegram (tg — имя пользователя) или само приложение (tg пустое) */
function tgOpen(tg){
  if (tg) window.open('https://t.me/' + encodeURIComponent(tg), '_blank', 'noopener');
  else { const a = h('a', { href:'tg://' }); document.body.append(a); a.click(); a.remove(); }
}

/* Копировать: после ожидания ответа облака браузер иногда не даёт писать в буфер без нажатия — тогда молча остаётся кнопка «Скопировать ссылку».
   field — поле со ссылкой (запасной путь: выделить его); без него запасной путь — скрытое поле. okMsg — что написать при успехе.
   html — то же с оформлением (этап 10.9.6.8): его возьмут почта и документы, остальные — простой текст */
async function opCopy(text, quiet, field, okMsg, html){
  let ok = false;
  if (html && window.ClipboardItem && navigator.clipboard && navigator.clipboard.write){
    try {
      const part = (type, s) => new Blob([s], { type });
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain':part('text/plain', text), 'text/html':part('text/html', html) })]); ok = true;
    } catch(e){}
  }
  if (!ok) try { await navigator.clipboard.writeText(text); ok = true; } catch(e){
    try {
      const f = field || h('textarea', { readonly:'readonly', style:'position:fixed;left:-9999px;top:0' });
      if (!field){ f.value = text; document.body.append(f); }
      f.select(); ok = document.execCommand('copy');
      if (!field) f.remove();
    } catch(e2){}
  }
  if (ok) toast(okMsg || 'Ссылка скопирована');
  else if (!quiet) toast(field ? 'Не получилось скопировать. Выделите ссылку и скопируйте её вручную' : 'Не получилось скопировать');
}
/* Текст для «Скопировать» и «В Telegram» (этап 9.2) — один и тот же, простой, без оформления: ссылка, линия из «─», «Конспект для оператора слайдов»,
   «Название | Автор» (нет автора — только название), дата словами («8 ноября 2026 г.», нет даты — строки нет) */
const OP_LINE = '─'.repeat(20);
function opShareLines(url){
  const m = (state && state.meta) || {}, author = preacherName(m), date = fmtDate(m.date);
  const title = String(m.title || '').trim() || 'Без названия';
  const lines = [url, OP_LINE, 'Конспект для оператора слайдов', author ? title + ' | ' + author : title];
  if (date) lines.push(date);
  return lines;
}
/* Ссылка с подписью «Название — Автор» (этап 10.9.6.8): сервисы сами берут общий заголовок страницы, он у всех ссылок один */
function opLinkHTML(url){
  const m = (state && state.meta) || {};
  return '<a href="' + esc(url) + '">' + esc([String(m.title || '').trim() || 'Без названия', preacherName(m)].filter(Boolean).join(' — ')) + '</a>';
}
/* «В Telegram» (этапы 10.1 и 10.1.2): ни у кого в «Людях» нет Telegram — как раньше; есть — список имён по алфавиту, линия и «Другому…» */
function opTelegramPick(anchor, url){
  const ops = tgPeople();
  if (!ops.length){ opTelegram(url); return; }
  dropdown(anchor, tgItems(o => opTelegramTo(o.tg, url), () => opTelegram(url)));
  if (typeof ddEl !== 'undefined' && ddEl){   // кнопка узкая, имена длиннее: список шире кнопки, но не за краем окна
    ddEl.style.minWidth = '220px';
    ddEl.style.left = Math.max(8, Math.min(parseFloat(ddEl.style.left), innerWidth - 228)) + 'px';
  }
}
/* Чат с оператором и готовое сообщение в поле ввода (core.telegram.org/api/links, «Public username links»): у такой ссылки нет отдельного
   url, поэтому ссылка на конспект идёт первой строкой самого текста */
function opTelegramTo(tg, url){
  window.open('https://t.me/' + encodeURIComponent(tg) + '?text=' + encodeURIComponent(opShareLines(url).join('\n')), '_blank', 'noopener');
}
/* Telegram сам ставит адрес первой строкой, поэтому в text его нет: сообщение выходит таким же, как скопированный текст */
function opTelegram(url){
  const text = opShareLines(url).slice(1).join('\n');
  window.open('https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text), '_blank', 'noopener');
}

/* ----- Страница оператора ----- */
function openOperator(key){
  if (screen === 'op' && opState.key === key){ if (!opState.unsub && opState.status !== 'gone') opStart(); return; }   // route() зовут и вход, и смена пользователя
  opStop();
  Object.assign(opState, { key, status:'load', data:null });
  screen = 'op';
  renderAll();
  opStart();
}
function opStart(){
  if (!cloud.api){
    if (cloud.mode === 'error'){ opState.status = 'error'; renderOperator(); }
    return;   // облако ещё подключается: initCloud позовёт route() снова
  }
  opWake();
  const key = opState.key;
  opState.unsub = cloud.api.watchShare(key, (d, meta) => {
    if (opState.key !== key) return;
    if (d){ opState.data = d; opState.status = 'ok'; }
    else if (!(meta && meta.fromCache)) Object.assign(opState, { data:null, status:'gone' });   // сервер ответил: документа нет. Пока ответа сервера нет (нет сети), «не работает» не пишем
    else return;
    renderOperator();
  }, () => {
    if (opState.key !== key || opState.data) return;   // уже что-то показываем: связь пропала, текст остаётся
    opState.status = 'error'; renderOperator();
  });
}
function opStop(){
  if (opState.unsub){ try { opState.unsub(); } catch(e){} opState.unsub = null; }
  opRelease();
}
function closeOperator(){
  opStop();
  Object.assign(opState, { key:'', status:'load', data:null });
  screen = 'home';
  if (cloud.api) startAuth();   // со страницы оператора ушли в форму: теперь нужен вход
}

/* Экран не гаснет, пока страница открыта (Wake Lock, где телефон позволяет; нет — молча) */
let opWakeLock = null;
async function opWake(){
  try {
    if (!navigator.wakeLock || document.visibilityState !== 'visible' || opWakeLock || screen !== 'op') return;
    const l = await navigator.wakeLock.request('screen');
    opWakeLock = l;
    l.addEventListener('release', () => { if (opWakeLock === l) opWakeLock = null; });
  } catch(e){}
}
function opRelease(){ const l = opWakeLock; opWakeLock = null; if (l){ try { l.release(); } catch(e){} } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && screen === 'op') opWake(); });   // при выключении экрана замок снимается сам

function opSave(){ LS.set(OP_VIEW_KEY, JSON.stringify(opView)); }
function opUpdated(ts){
  if (!ts) return '';
  const d = new Date(ts), t = new Date();
  const sameDay = d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth() && d.getDate() === t.getDate();
  return 'Обновлено ' + (sameDay ? '' : d.toLocaleDateString('ru-RU', { day:'numeric', month:'long' }) + ' ') + 'в ' + fmtTime(ts);
}

function renderOperator(){
  if (screen !== 'op') return;
  const ws = window.scrollY, d = opState.data;
  document.title = (d && d.sermon.title ? d.sermon.title : 'Конспект') + ' · для оператора';
  mainEl.innerHTML = '';
  if (opState.status === 'ok' && d){
    const sm = d.sermon, blocks = Array.isArray(sm.blocks) ? sm.blocks : [];
    const setSize = x => { opView.size = Math.max(0.8, Math.min(1.8, Math.round((opView.size + x) * 10) / 10)); opSave(); renderOperator(); };
    const root = h('div', { class:'opv', style:'--ops:' + opView.size },
      h('header', { class:'opv-head' },
        h('div', { class:'opv-kick', text:'Для оператора' }),
        h('h1', { class:'opv-title', text:sm.title || 'Без названия' }),
        h('div', { class:'opv-meta', text:[fmtDate(sm.date), sm.author].filter(Boolean).join(' · ') }),
        h('div', { class:'opv-upd', text:opUpdated(d.updatedAt) })),
      h('div', { class:'opv-bar' },
        toggle([['all', 'Всё'], ['slides', 'Только слайды']], opView.showText ? 'all' : 'slides', v => { opView.showText = v === 'all'; opSave(); renderOperator(); }),
        h('div', { class:'size' }, h('button', { type:'button', title:'Мельче', 'aria-label':'Мельче', onclick:() => setSize(-0.1) }, 'A−'), h('button', { type:'button', title:'Крупнее', 'aria-label':'Крупнее', onclick:() => setSize(0.1) }, 'A+'))));
    const list = h('div', { class:'opv-list' });
    blocks.forEach(b => { const el = opBlock(b); if (el) list.append(el); });
    if (!blocks.length) list.append(h('p', { class:'opv-empty', text:'Конспект пока пустой.' }));
    root.append(list);
    wrapScripts(root);
    mainEl.append(root);
  } else if (opState.status === 'gone'){
    mainEl.append(opMessage('Эта ссылка больше не работает', 'Попросите новую у автора или редактора.'));
  } else if (opState.status === 'error'){
    mainEl.append(opMessage('Не получилось подключиться', 'Проверьте интернет и откройте ссылку ещё раз.', h('button', { type:'button', class:'btn primary', onclick:() => location.reload() }, 'Повторить')));
  } else {
    mainEl.append(opMessage('Открываю конспект…', ''));
  }
  window.scrollTo(0, ws);
}
function opMessage(title, text, action){
  return h('div', { class:'opv opv-msg' }, h('div', { class:'opv-kick', text:'Для оператора' }), h('h1', { class:'opv-title', text:title }), text ? h('p', { class:'opv-text', text }) : null, action || null);
}

/* Один слайд или заметка. Данные из облака проходят sanitize ещё раз: страницу открывают без входа, верить содержимому слепо не нужно */
function opBlock(b){
  if (!b || typeof b !== 'object') return null;
  if (b.t === 'text'){ const l = sanitize(b.html); return opView.showText && l ? h('div', { class:'opv-speech', html:l }) : null; }
  if (b.t === 'note'){
    const t = String(b.text || '').trim();
    return t ? h('div', { class:'opv-note' }, h('div', { class:'opv-note-tag', text:'⚠ Оператору' }), h('div', { class:'opv-note-body', text:t })) : null;
  }
  if (b.t === 'video' && !b.n){
    const url = String(b.url || ''), web = /^https?:\/\/\S+$/.test(url);
    return h('div', { class:'opv-video' }, h('div', { class:'opv-play', text:'▶ Видео' }),
      url ? web ? h('a', { class:'opv-url', href:url, target:'_blank', rel:'noopener', text:url }) : h('div', { class:'opv-url', text:url }) : null, b.text ? h('div', { class:'opv-vcm', text:String(b.text) }) : null);
  }
  const T = TYPES[b.t] || (b.t === 'free' ? TYPES.image : null);   // free, видео с номером — снимки до 11.10
  if (!T) return null;
  const card = h('section', { class:'opv-slide' + (b.t === 'splash' ? ' cover' : ''), style:'--tc:' + (OP_COLORS[b.t] || '#ecdfcf') },
    h('div', { class:'opv-row' }, h('span', { class:'opv-num', text:pad(b.n || 0) }), h('span', { class:'opv-type', text:T.label })));
  switch (b.t){
    case 'scripture':
      (Array.isArray(b.items) ? b.items : []).forEach(it => {
        if (it.kind === 'text'){ const x = sanitize(it.html); if (x) card.append(h('div', { class:'opv-p opv-verses', html:x })); return; }
        const vs = (Array.isArray(it.verses) ? it.verses : []).map(v => (v.num ? '<sup>' + esc(String(v.num)) + '</sup>' + NBSP : '') + sanitize(v.text)).join(' ');
        const P = b.part && typeof b.part === 'object' ? b.part : null;
        card.append(h('div', { class:'opv-p' },
          h('div', { class:'opv-ref' }, it.ref || 'Место не указано', it.tr ? h('span', { class:'opv-tr', text:it.tr }) : null),
          P ? h('div', { class:'opv-part', text:'Слайд ' + (+P.k || 1) + ' из ' + (+P.n || 1) + ' · на экране ' + String(P.on || '') }) : null,
          vs ? h('div', { class:'opv-verses', html:vs }) : null));
      });
      break;
    case 'thesis':
      card.append(h('div', { class:'opv-thesis', html:sanitize(b.html) }));
      break;
    case 'quote':
      card.append(h('div', { class:'opv-verses', html:'«' + sanitize(b.html) + '»' }));
      if (b.author || b.caption) card.append(h('div', { class:'opv-author', text:'— ' + [b.author, b.caption].filter(Boolean).join(', ') }));
      break;
    case 'video':
      card.append(h('div', { class:'opv-name', text:b.name || 'Видео' }));
      if (b.from || b.to) card.append(h('div', { class:'opv-play', text:'▶ с ' + (b.from || '0:00') + ' до ' + (b.to || 'конца') }));
      break;
    case 'splash': break;
    default: card.append(h('div', { class:'opv-name', text:b.name || T.label }));
  }
  const wrap = h('div', { class:'opv-blk' }, card);
  if (opView.showText && b.speech){ const sp = sanitize(b.speech); if (sp) wrap.append(h('div', { class:'opv-speech', html:sp })); }
  return wrap;
}
