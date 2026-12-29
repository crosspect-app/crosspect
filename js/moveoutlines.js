'use strict';

/* ========= Перенос прежних «Конспектов» (этап 11.8) =========
   До этапа 11.8 проповедники набирали текст на отдельной странице (outlines/), конспекты лежали в spaces/{s}/outlines. Теперь конспект один —
   проповедь (sermons). Переносит сама форма при входе владельца, без вопросов:
     1. свои конспекты без пометки movedTo — в каждом пространстве, где человек состоит (moveSpace);
     2. конспект → проповедь с номером MOVE_ID + id: второй раз такую не создать, поэтому повтор, вторая вкладка и второе устройство не плодят копий.
        Из конспекта уже делали конспект (номер «…-ol-<id>») и её не меняли — обновляется она; меняли — остаётся как есть, конспект идёт отдельно;
     3. картинки, корзина и последним — пометка movedTo в прежнем конспекте. Оборвалось раньше — следующий вход доделает.
   Черновики прежней страницы, не ушедшие в облако (localStorage «ol-draft|…», картинки — IndexedDB crosspect-outlines), ложатся в тот же конспект;
   не складываются с облачным — становятся отдельным, «(вторая версия)». Черновик и картинка стираются в браузере, когда облако их приняло.
   Прежние записи не стираются. Правила: outlineMoved в cloud/firestore.rules, запросы — myOutlines … markOutline в cloud-api.mjs. */
const OUTLINE_SEP = '-ol-', MOVE_ID = 'm' + OUTLINE_SEP;
const BLOCKS_MAX = 500;   // столько блоков примет база (firestore.rules, validSermon)
const outlineIdOf = id => { const s = String(id || ''), i = s.lastIndexOf(OUTLINE_SEP); return i < 0 ? '' : s.slice(i + OUTLINE_SEP.length); };
/* busy — перенос идёт (список показывает заготовку, пока пуст), done — обещание текущего прохода, bad — что не перенеслось: названия */
const MOVE = { user:'', busy:false, done:Promise.resolve(), bad:[], t:0, mine:new Map() };
const MOVED_KEY = () => 'swp-moved|' + myEmail();   // пространства, где переносить уже нечего: новых прежних конспектов не бывает
const movedSpaces = () => { try { return JSON.parse(LS.get(MOVED_KEY())) || []; } catch(e){ return []; } };

function moveOutlines(){
  if (!cloudOn() || !cloud.api.myOutlines) return MOVE.done;
  const who = MOVE.user = myEmail();
  if (MOVE.busy) return MOVE.done;
  const spaces = cloud.spaces.filter(sp => !movedSpaces().includes(sp.id) || moveDrafts(sp.id).length);
  if (!spaces.length) return MOVE.done = movePics().catch(() => {});
  MOVE.busy = true;
  const run = async () => {
    MOVE.bad = []; MOVE.mine.clear();
    for (const sp of spaces){ if (MOVE.user !== who || !cloudOn()) return; await moveSpace(sp.id); }
    await movePics();
  };
  /* Две вкладки — по очереди: вторая увидит, что переносить нечего */
  const turn = navigator.locks ? navigator.locks.request('swp-move|' + who, run) : run();
  return MOVE.done = Promise.resolve(turn).catch(() => { if (!MOVE.bad.length) MOVE.bad.push(''); }).then(() => {
    MOVE.busy = false;
    if (screen === 'home' && cloudOn()) renderHomeList();
  });
}
window.addEventListener('online', () => { if (MOVE.bad.length) moveOutlines(); });
/* Одна фраза над списком, пока перенос не удался */
function moveNote(){
  const n = MOVE.bad.length; if (!n || MOVE.busy) return null;
  const t = n === 1 && MOVE.bad[0] ? 'Конспект «' + MOVE.bad[0] + '» не\u00a0перенесён из\u00a0прежней версии.' : 'Часть конспектов не\u00a0перенесена из\u00a0прежней версии.';
  return h('p', { class:'hint home-warn', role:'alert', text:t + ' Проверьте интернет и\u00a0обновите страницу.' });
}

async function moveSpace(space){
  const api = cloud.api, me = cloud.user, drafts = moveDrafts(space), alive = await moveAlive();
  const list = await api.myOutlines(space, me), ids = new Set(list.filter(o => !o.movedTo).map(o => o.id));
  const free = drafts.filter(d => !alive(d));   // открытая прежняя вкладка ещё пишет в свой черновик: заберём, когда её закроют
  free.forEach(d => ids.add(d.id));
  const sums = new Map(list.map(o => [o.id, o])), order = [...ids].sort((a, b) => !!(sums.get(a) || {}).deletedAt - !!(sums.get(b) || {}).deletedAt);   // корзина — последней
  let left = drafts.length - free.length;
  for (const id of order){
    try { await moveOne(space, id, free.filter(d => d.id === id)); }
    catch(e){ left++; const o = sums.get(id) || (free.find(d => d.id === id) || {}).o || {}; MOVE.bad.push(o.title || 'Без названия'); if (netErr(e) || /resource-exhausted/.test((e && e.code) || '')) throw e; }
  }
  if (!left) LS.set(MOVED_KEY(), JSON.stringify([...new Set(movedSpaces().concat(space))]));
  else if (free.length < drafts.length){ clearTimeout(MOVE.t); MOVE.t = setTimeout(() => moveOutlines(), 60000); }
}

/* ----- Черновики прежней страницы ----- */
function moveDrafts(space){
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++){
      const key = localStorage.key(i), p = key.split('|');
      if (p[0] !== 'ol-draft' || p[1] !== myEmail() || p[2] !== space) continue;
      const d = JSON.parse(localStorage.getItem(key));
      if (d && d.o && Array.isArray(d.o.rows)) out.push(Object.assign(d, { key, id:p[3], tab:p[4] }));
    }
  } catch(e){}
  return out.sort((a, b) => b.at - a.at);
}
async function moveAlive(){
  let held = null;
  if (navigator.locks) try { held = new Set((await navigator.locks.query()).held.map(l => l.name)); } catch(e){}
  return d => !d.closed && (held ? held.has('ol-tab|' + d.tab) : Date.now() - d.at < 60000);
}
const moveMark = t => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < t.length; i++){ const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36) + t.length; };   // отпечаток, каким прежняя страница отмечала отправленное

/* ----- Один конспект ----- */
async function moveOne(space, id, drafts){
  const api = cloud.api, src = await api.outline(space, id), was = src && olContent(normOutline(src));
  let main = was; const extra = [];
  drafts.forEach((d, i) => {
    const c = olContent(normOutline(d.o));
    if (main && olCanon(c) === olCanon(main)) return;
    if (main && !src.deletedAt){
      const fresh = !i && (d.base === src.rev - (src.movedTo ? 1 : 0) || (d.sent || []).includes(moveMark(olCanon(was))));   // правки поверх той версии, что в облаке (пометка о переносе — ещё +1)
      const m = fresh ? c : olMerge(d.baseC, c, main);
      if (m){ main = m; return; }
    }
    extra.push(c);
  });
  let to = src ? src.movedTo : '';
  if (src && !to){
    to = src.deletedAt ? '' : await moveInto(space, id, main, src.rev);
    if (!to){ to = MOVE_ID + id; await movePut(space, to, id, main, src.rev, !!src.deletedAt); }
  } else if (src && main !== was){   // конспект уже перенесли, а черновик этого браузера — нет
    const cur = await api.getFresh(space, to);
    if (!cur || cur.deletedAt || cur.createdAt !== cur.updatedAt || lockLive(cur.lock) || !(await moveOver(space, cur, id, main, src.rev))) extra.push(main);
  }
  for (const c of extra) await movePut(space, moveMark(olCanon(c)) + OUTLINE_SEP + id, id, src ? Object.assign({}, c, { title:((c.title || 'Без названия') + ' (вторая версия)').slice(0, 300) }) : c, 0, false);
  if (src && !src.movedTo) await api.markOutline(space, id, to);
  drafts.forEach(d => { try { localStorage.removeItem(d.key); } catch(e){} });
}
/* Конспект, которую раньше сделали из этого конспекта: своя, не в корзине и с тех пор не менялась — её и обновляем */
async function moveInto(space, id, c, rev){
  if (!MOVE.mine.has(space)) MOVE.mine.set(space, await cloud.api.mySermons(space, cloud.user));
  for (const r of MOVE.mine.get(space)){
    if (r.deletedAt || r.id.startsWith(MOVE_ID) || outlineIdOf(r.id) !== id) continue;
    const cur = await cloud.api.getFresh(space, r.id); if (!cur || cur.deletedAt) continue;
    if ((cur.settings.outline || {}).id === id){ await movePics2(space, cur, id); return r.id; }   // уже обновлена: прошлый раз оборвался до пометки
    if (cur.createdAt === cur.updatedAt && !lockLive(cur.lock) && await moveOver(space, cur, id, c, rev)) return r.id;
  }
  return '';
}
/* Записать конспект поверх нетронутой проповеди. false — её как раз поменяли */
async function moveOver(space, cur, id, c, rev){
  const doc = await moveDoc(space, cur.id, id, c, rev); doc.cloudAt = cur.cloudAt;
  try { await cloud.api.save(space, doc, cloud.user, { status:MOVE_STATUS[c.status] }); }
  catch(e){ if (/^(conflict|trashed|lost-lock)$/.test((e && e.code) || '')) return false; throw e; }
  await movePics2(space, doc, id);
  return true;
}
const MOVE_STATUS = { work:'draft', ready:'submitted' };
/* Новая проповедь под постоянным номером. Уже есть (повтор, другое устройство) — только доделать картинки и корзину */
async function movePut(space, to, id, c, rev, trash){
  const api = cloud.api;
  let cur = await api.getFresh(space, to);
  if (!cur){
    const doc = await moveDoc(space, to, id, c, rev);
    try { cur = await api.save(space, doc, cloud.user, { status:MOVE_STATUS[c.status] }); }
    catch(e){ if (netErr(e) || !(cur = await api.getFresh(space, to))) throw e; }   // в ту же секунду её создало другое устройство
  }
  if (!cur.deletedAt) await movePics2(space, cur, id);
  if (trash && !cur.deletedAt && cur.createdAt === cur.updatedAt) await api.trash(space, to, cloud.user, { minutes:lockMins() });
}
async function moveDoc(space, to, id, c, rev){
  const s = blank(), last = c.rows.filter(r => r.type === 'scripture' && LANGS[r.lang]).pop();
  s.id = to; s.cloudSpace = space;
  s.meta = { title:c.title, date:c.date, firstName:c.firstName, lastName:c.lastName };
  s.settings.outline = { id, rev }; if (last) s.settings.lang = last.lang;
  s.blocks = outlineBlocks(c.rows);
  if (s.blocks.length > BLOCKS_MAX) throw new Error('В конспекте больше ' + BLOCKS_MAX + ' слайдов и заметок');
  for (const b of s.blocks) if (b.type === 'scripture') for (const it of b.items)   // стихи отмечены, а текст не дошёл (сеть пропала): взять из перевода
    if (!it.manual && it.sel.length > it.verses.length && await loadBible(it.lang).catch(() => false)) syncVerses(it);
  return normalize(s);
}

/* ----- Строки (js/ol-model.js) → блоки: строка — блок того же вида, обычный текст — «Текст к слайду» слайда выше, заметка — note ----- */
function outlineBlocks(rows){
  const out = [], ids = new Set(); let cur = null;
  const S = v => String(v == null ? '' : v), named = t => autoName(textToHTML(t));
  const add = (r, type, f) => {
    const b = Object.assign(newBlock(type), f);
    b.id = typeof r.id === 'string' && /^[\w-]{1,60}$/.test(r.id) && !ids.has(r.id) ? r.id : 'r' + out.length + b.id; ids.add(b.id);
    out.push(b); if (TYPES[type].slide) cur = { b, list:[], notes:[] }, units.push(cur);
    return b;
  };
  const units = [], para = t => { if (!cur) add({}, 'splash'); cur.list.push({ text:t, m:'' }); };
  (rows || []).forEach(r => {
    if (!r || typeof r !== 'object') return;
    const text = S(r.text), t = text.trim();
    switch (r.type){
      case 'splash': add(r, 'splash'); return;
      case 'note': { if (!t) return; const b = add(r, 'note', { text }); if (cur) cur.notes.push({ b, n:cur.list.length }); return; }
      case 'scripture': add(r, 'scripture', { items:[outlineScripture(r)] }); return;
      case 'thesis': add(r, 'thesis', { parts:[Object.assign(newThesisPart(), { html:textToHTML(text) })] }); return;
      case 'quote': add(r, 'quote', { text:textToHTML(text), first:S(r.first).trim(), last:S(r.last).trim() }); return;
      case 'free': add(r, 'image', { name:named(t), desc:text }); return;   // «Другое» с 11.10 — «Картинка» без картинки
      case 'video': { const url = S(r.url).trim(), b = add(r, 'video', { mode:url ? 'link' : 'ask', url, desc:text }); if (cur) cur.notes.push({ b, n:cur.list.length }); return; }
      case 'image': {
        const file = S(r.file), on = r.imageId && PIC_ID_RE.test(r.imageId), base = cleanName(file.replace(/\.[a-z0-9]{2,5}$/i, '')).slice(0, slidesCfg().names.maxLength);
        const f = { name:named(t) || base || (on ? 'Картинка' : ''), desc:text };
        if (on && picDim(r.w) && picDim(r.h)) Object.assign(f, { mode:'upload', layers:[{ kind:'pic', id:'p1', imageId:r.imageId, imgW:r.w, imgH:r.h }] });
        else if (on) f.desc = [text, 'Файл' + (file ? ' «' + file + '»' : '') + ' не загрузился.'].filter(Boolean).join('\n');
        add(r, 'image', f); return;
      }
      default: para([text, S(r.url)].filter(Boolean).join('\n'));   // text — и незнакомая строка: её текст не теряем
    }
  });
  if (!out.some(b => b.type === 'splash')) out.unshift(newBlock('splash'));   // первая заставка есть всегда
  units.forEach(u => {   // место заметки внутри текста — как у листа (textrows.js, txApply)
    u.b.speech = txSpeech(u.list);
    const len = txParas(u.b.speech).length;
    u.notes.forEach(z => { if (z.n < len) z.b.at = { s:u.b.id, n:z.n }; });
  });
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

/* ----- Картинки: номера те же, что в конспекте, поэтому повтор видит, что уже лежит ----- */
const moveIdb = (() => {
  let p = null;
  const open = () => p = p || new Promise((ok, no) => {   // базы прежней страницы в этом браузере нет — не заводим
    const r = indexedDB.open('crosspect-outlines', 1);
    r.onupgradeneeded = () => r.transaction.abort(); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => no(r.error);
  });
  const run = (mode, f) => open().then(d => new Promise((ok, no) => { const t = d.transaction('pics', mode), q = f(t.objectStore('pics')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); })).catch(() => null);
  return { get:k => run('readonly', s => s.get(k)), keys:() => run('readonly', s => s.getAllKeys()).then(a => a || []), del:k => run('readwrite', s => s.delete(k)) };
})();
const movePicKey = (space, id, img) => [myEmail(), space, id, img].join('|');
const movePicIds = doc => [...new Set(doc.blocks.filter(b => b.type === 'image').flatMap(b => (b.layers || []).filter(l => l.kind === 'pic').map(l => l.imageId)))];
/* Картинки проповеди doc, которые ещё лежат у конспекта id: в облаке или в этом браузере */
async function movePics2(space, doc, id){
  const api = cloud.api;
  for (const img of movePicIds(doc)){
    if (await api.slideImage(space, doc.id, img)) continue;
    const key = movePicKey(space, id, img), own = await moveIdb.get(key), p = own || await api.outlineImage(space, id, img).catch(e => { if (deniedErr(e)) return null; throw e; });
    if (!p) continue;   // файл остался на другом устройстве: оно и отправит (movePics)
    try { await api.putSlideImage(cloud.user, space, doc.id, img, p.bytes, p.w, p.h); }
    catch(e){ if (!deniedErr(e) || !(await api.slideImage(space, doc.id, img))) throw e; }   // её только что положило другое устройство
    picErr.delete(img); picMissAt.delete(img);
    if (own) await moveIdb.del(key);
  }
}
/* Картинки, которые прежняя страница не успела отправить, а конспект уже перенесён (может быть, другим устройством) */
async function movePics(){
  for (const key of await moveIdb.keys()){
    const [mail, space, id, img] = String(key).split('|');
    if (mail !== myEmail() || !cloud.spaces.some(s => s.id === space)) continue;
    const o = await cloud.api.outline(space, id), doc = o && o.movedTo ? await cloud.api.getFresh(space, o.movedTo) : null;
    if (doc && !doc.deletedAt && movePicIds(doc).includes(img)) await movePics2(space, doc, id);
  }
}

/* ----- Прежние адреса: #o=<id>&sp=<пространство> (outlines/index.html передаёт их сюда) ----- */
async function openMoved(id, space, seq){
  if (screen !== 'home' && screen !== 'sermon'){ screen = 'home'; renderAll(); }
  await moveOutlines();
  let to = '', off = false;
  try {
    let o = await cloud.api.outline(space, id);
    if (o && !o.movedTo && o.owner === myEmail() && !MOVE.bad.length){ LS.set(MOVED_KEY(), '[]'); await moveOutlines(); o = await cloud.api.outline(space, id); }   // пространство считалось перенесённым, а конспект в нём остался
    to = o ? o.movedTo : '';
    if (!to && await cloud.api.getFresh(space, MOVE_ID + id)) to = MOVE_ID + id;
  } catch(e){ off = netErr(e); }
  if (seq !== routeSeq) return;
  if (to){ history.replaceState(null, '', '#s=' + encodeURIComponent(to) + '&sp=' + encodeURIComponent(space)); route(); return; }
  history.replaceState(null, '', LIST_HASH); route();
  if (!MOVE.bad.length) toast(off ? 'Нет связи с облаком, конспект не открылся' : 'Этот конспект не найден');
}
