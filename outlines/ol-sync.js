'use strict';

/* ========= «Конспекты»: сохранение (этап 11.3) =========
   Правка сразу ложится черновиком в браузер (localStorage), через секунду после паузы уходит в облако. Нет связи — черновик ждёт и уходит,
   когда связь вернулась: из открытого конспекта, из списка и после перезагрузки страницы.
     OL_SYNC.open(space, id, hooks)  сеанс правки. hooks: apply(o) — показать другую версию, state(вид) — значок в шапке, moved(id) — конспект теперь другой
     OL_SYNC.remote(s, o)            версия из облака (слушатель ol-app.js)
     OL_SYNC.edit(s, o)              человек что-то поменял; o — конспект целиком, строки не меняются на месте, а заменяются
     OL_SYNC.leave(s)                ушли с конспекта: дописать; сеанс доживает сам
     OL_SYNC.flushAll()              отправить черновики закрытых вкладок и неоткрытых конспектов
   Сеанс: o — как на экране; base — rev, от которого правят, baseC — содержимое той версии; sent — отпечатки отправленного, но не подтверждённого
   (ответ потерялся — своя же запись не примется за чужую); conf — версия из облака, которую не сложить со своей.
   Две стороны правили разное — складываются сами (olMerge), одно и то же — окно выбора; вторая версия становится отдельным конспектом.
   Черновик — на вкладку: ключ ol-draft|почта|пространство|id|вкладка. Чужая живая вкладка держит замок navigator.locks, её черновик не трогаем. */
const OL_SYNC = (() => {
  const IDLE = window.CROSSPECT_OL_IDLE || 1200, MAX = 12000, RETRY = [3000, 6000, 12000, 30000, 60000], ROWS_MAX = 1000;
  const TAB = uid(), live = new Map();   // live: «пространство|id» → сеанс
  const P = 'ol-draft|';
  const user = () => AUTH.user || {}, api = () => AUTH.api, sid = (space, id) => space + '|' + id;
  const net = e => !navigator.onLine || /unavailable|network|deadline|failed-precondition|timeout|internal|aborted|cancelled/i.test((e && e.code) || '') || /offline|network|fetch/i.test(String(e && e.message));
  const limit = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(Object.assign(new Error('timeout'), { code:'timeout' })), ms); p.then(x => { clearTimeout(t); ok(x); }, e => { clearTimeout(t); no(e); }); });
  if (navigator.locks) navigator.locks.request('ol-tab|' + TAB, () => new Promise(() => {})).catch(() => {});

  const mark = t => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < t.length; i++){ const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return (a >>> 0).toString(36) + (b >>> 0).toString(36) + t.length; };

  /* ----- Черновики ----- */
  const draftKey = s => P + [user().email, s.space, s.id, TAB].join('|');
  function writeDraft(s, closed){
    clearTimeout(s.dt); s.dt = 0;
    if (!s.dirty && !s.conf){ dropDraft(s); return; }
    try { localStorage.setItem(s.key, JSON.stringify({ o:s.o, base:s.base, baseC:s.baseC, sent:s.sent, at:s.at, closed:!!closed })); s.nodraft = false; }
    catch(e){ s.nodraft = true; }   // место в браузере кончилось: облако остаётся, вкладку закрывать нельзя (beforeunload)
  }
  function dropDraft(s){ clearTimeout(s.dt); s.dt = 0; s.nodraft = false; try { localStorage.removeItem(s.key); } catch(e){} }
  /* Черновики этого человека, которые можно забрать: свои и закрытых вкладок. Новые — первыми */
  async function drafts(space, id){
    let alive = null;
    if (navigator.locks) try { alive = new Set((await navigator.locks.query()).held.map(l => l.name)); } catch(e){}
    const out = [];
    try {
      for (let i = 0; i < localStorage.length; i++){
        const key = localStorage.key(i), p = key.split('|');
        if (p[0] !== 'ol-draft' || p[1] !== user().email || (id && (p[2] !== space || p[3] !== id))) continue;
        const d = JSON.parse(localStorage.getItem(key));
        if (!d || !d.o || !Array.isArray(d.o.rows)) continue;
        if (p[4] !== TAB && !d.closed && (alive ? alive.has('ol-tab|' + p[4]) : Date.now() - d.at < 60000)) continue;
        out.push(Object.assign(d, { key, space:p[2], id:p[3] }));
      }
    } catch(e){}
    return out.sort((a, b) => b.at - a.at);
  }
  /* Есть ли у конспекта неотправленное — для списка: содержимое черновика или null */
  function draftOf(space, id){
    const s = live.get(sid(space, id));
    if (s && s.o && (s.dirty || s.conf)) return s.o;
    let best = null;
    try { for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k.startsWith(P + [user().email, space, id, ''].join('|'))){ const d = JSON.parse(localStorage.getItem(k)); if (d && d.o && (!best || d.at > best.at)) best = d; } } } catch(e){}
    return best && best.o;
  }
  /* Правки застряли в этом браузере: нет связи, ошибка или две версии */
  const stuck = (space, id) => { const s = live.get(sid(space, id)); return !s || !!s.conf || s.st === 'off' || s.st === 'err'; };
  function forget(space, id){   // конспект стёрли навсегда здесь же: черновики не нужны
    live.delete(sid(space, id));
    try { Object.keys(localStorage).filter(k => k.startsWith(P + [user().email, space, id, ''].join('|'))).forEach(k => localStorage.removeItem(k)); } catch(e){}
  }

  /* ----- Сеанс ----- */
  function make(space, id, d){
    const s = { space, id, o:null, base:0, baseC:null, sent:[], dirty:false, busy:false, conf:null, later:null, hooks:null, tries:0, t:0, t0:0, dt:0, at:Date.now(), local:new Set(), st:'ok', told:false };
    s.key = draftKey(s);
    if (d){
      Object.assign(s, { o:normOutline(d.o), base:d.base || 0, baseC:d.baseC || null, sent:Array.isArray(d.sent) ? d.sent : [], at:d.at || Date.now(), dirty:true });
      writeDraft(s);
      if (d.key !== s.key && !s.nodraft) try { localStorage.removeItem(d.key); } catch(e){}
    }
    live.set(sid(space, id), s);
    return s;
  }
  async function open(space, id, hooks){
    let s = live.get(sid(space, id));
    if (!s){ const d = (await drafts(space, id))[0]; s = live.get(sid(space, id)) || make(space, id, d); }   // пока читали черновики, flushAll мог начать сеанс сам
    s.hooks = hooks;
    await PICS.pending(s);
    if ((s.dirty && !s.conf) || need(s).length) schedule(s, 0);
    return s;
  }
  /* Картинки, которые ещё не в облаке, но нужны строкам (s.local — все неотправленные: убранную строку может вернуть отмена) */
  const need = s => [...s.local].filter(img => !s.o || s.o.rows.some(r => r.imageId === img));
  function state(s, k){ s.st = k; if (s.hooks) s.hooks.state(k); }
  function edit(s, o){
    s.o = o; s.at = Date.now(); s.dirty = true;
    if (!s.dt) s.dt = setTimeout(() => writeDraft(s), 200);
    if (s.conf) return;
    if (s.st !== 'off') state(s, 'busy');
    schedule(s, IDLE);
  }
  function schedule(s, ms){
    if (s.st === 'off' && s.t && ms) return;   // без связи ждём своей очереди, а не дёргаем облако каждой буквой
    const now = Date.now();
    if (!s.t0) s.t0 = now;
    clearTimeout(s.t);
    s.t = setTimeout(() => { s.t = 0; push(s); }, Math.max(0, Math.min(ms, s.t0 + MAX - now)));
  }

  /* Версия из облака */
  function remote(s, doc){
    doc = normOutline(doc);
    if (!s.o){ s.o = olContent(doc); s.base = doc.rev; s.baseC = s.o; return; }
    if (doc.rev <= s.base) return;
    if (s.busy){ if (!s.later || doc.rev > s.later.rev) s.later = doc; return; }
    rebase(s, doc);
  }
  function rebase(s, doc){
    const r = olContent(doc), cr = olCanon(r), cm = olCanon(olContent(s.o));
    const on = () => { s.base = doc.rev; s.baseC = r; s.sent = []; s.conf = null; };
    if (!s.dirty || cr === cm){ on(); s.dirty = false; if (cr !== cm){ s.o = r; show(s); } settle(s); return; }
    if (s.sent.includes(mark(cr))){ on(); writeDraft(s); schedule(s, IDLE); return; }   // своя запись, ответ о которой не дошёл
    const m = olMerge(s.baseC, olContent(s.o), r);
    if (m){ on(); s.o = m; s.dirty = olCanon(m) !== cr; show(s); writeDraft(s); if (s.dirty) schedule(s, IDLE); else settle(s); return; }
    s.conf = doc; s.sent = []; writeDraft(s); state(s, 'conf'); ask(s);
  }
  const show = s => { if (s.hooks) s.hooks.apply(s.o); };
  /* Всё ли ушло */
  function settle(s){
    if (s.conf) return;
    if (s.dirty || need(s).length){ if (s.st !== 'busy') state(s, 'busy'); schedule(s, IDLE); return; }
    dropDraft(s); s.t0 = 0; s.tries = 0; s.told = false;
    clearTimeout(s.t); s.t = 0;
    state(s, 'ok');
    if (!s.hooks && live.get(sid(s.space, s.id)) === s){ PICS.drop(s); live.delete(sid(s.space, s.id)); listChanged(); }
  }
  async function push(s){
    if (s.busy || s.conf || !user().email) return;
    if (!s.dirty && !need(s).length){ settle(s); return; }
    clearTimeout(s.t); s.t = 0; s.t0 = 0; s.busy = true;
    const who = user().email;
    let bad = null;
    if (s.st !== 'off') state(s, 'busy');
    try {
      if (s.dirty){
        const c = olContent(s.o), body = olCanon(c);
        if (c.rows.length > ROWS_MAX) throw Object.assign(new Error('rows'), { code:'too-big' });
        if (!navigator.onLine) throw Object.assign(new Error('offline'), { code:'unavailable' });
        s.sent = s.sent.concat(mark(body)).slice(-20); writeDraft(s);
        const r = await limit(api().saveOutline(s.space, Object.assign({ id:s.id }, c), s.base), 25000);
        s.base = r.rev; s.baseC = c; s.sent = [];
        s.dirty = olCanon(olContent(s.o)) !== body;
        writeDraft(s);
      }
      if (need(s).length) await PICS.send(s);
    } catch(e){ bad = e; }
    s.busy = false;
    if (user().email !== who) return;
    const later = s.later; s.later = null;
    if (!bad){
      s.tries = 0;
      if (later && later.rev > s.base) rebase(s, later); else settle(s);
      return;
    }
    const c = bad.code || '';
    if (c === 'conflict' && bad.remote){ s.tries = 0; const d = normOutline(bad.remote); if (d.rev > s.base) rebase(s, d); else { s.base = d.rev; schedule(s, IDLE); } return; }
    if (later && later.rev > s.base) rebase(s, later);   // запись дошла, а ответ — нет, или правили и на другом устройстве
    if (s.conf) return;
    if (c === 'missing'){ recreate(s); return; }
    const quota = /resource-exhausted/.test(c);
    if (quota || net(bad)){
      state(s, 'off');
      if (quota ? !s.told : s.hooks && !s.told){ s.told = true; toast(quota ? olExplain(bad) : OFFLINE); }
      clearTimeout(s.t);
      s.t = setTimeout(() => { s.t = 0; push(s); }, quota ? 300000 : RETRY[Math.min(s.tries++, RETRY.length - 1)]);
      return;
    }
    state(s, 'err'); if (s.hooks) toast(olExplain(bad));   // следующая правка попробует снова
  }
  const OFFLINE = 'Нет связи. Правки сохранены в\u00a0этом браузере и\u00a0отправятся, когда связь появится.';
  /* Конспект стёрли на другом устройстве, а здесь есть неотправленное: правки — в новый конспект */
  async function recreate(s){
    try {
      const id = await copy(s, s.o, s.o.title || 'Без названия');
      PICS.drop(s); s.dirty = false; dropDraft(s); live.delete(sid(s.space, s.id));
      toast('Конспект удалён на\u00a0другом устройстве. Ваши правки\u00a0— в\u00a0новом конспекте.');
      if (s.hooks) s.hooks.moved(id);
    } catch(e){ if (net(e)){ state(s, 'off'); s.t = setTimeout(() => { s.t = 0; push(s); }, 30000); } else state(s, 'err'); }
  }
  async function copy(s, o, title){
    const c = olContent(o), id = await limit(api().createOutline(s.space, user(), Object.assign({}, c, { title:title.slice(0, 300) })), 25000);
    for (const img of new Set(c.rows.map(r => r.imageId).filter(Boolean))){
      const p = await PICS.get(s, img).catch(() => null);
      if (p) await limit(api().putOutlineImage(s.space, id, img, p.bytes, p.w, p.h), 60000);
    }
    if (c.status === 'ready') await api().setOutlineStatus(s.space, id, 'ready');
    return id;
  }

  /* ----- Окно выбора: на двух устройствах правили одно и то же ----- */
  function ask(s){
    if (!s.hooks || !s.conf || document.querySelector('.dlg.two-v')) return;
    const mine = s.o, theirs = olContent(s.conf), err = h('p', { class:'err', role:'alert' }), btns = [];
    const line = o => { const a = o.rows.map(rowText), b = (o === mine ? theirs : mine).rows.map(rowText); const i = a.findIndex((x, k) => x && x !== b[k]); return i >= 0 ? a[i] : a.find(Boolean) || ''; };
    const when = t => t ? new Date(t).toLocaleString('ru-RU', { day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' }) : '';
    const card = (name, o, at, other, act) => {
      const b = h('button', { type:'button', class:'btn primary', onclick:async () => {
        btns.forEach(x => { x.disabled = true; }); err.textContent = '';
        try {
          await copy(s, other, (other.title || 'Без названия') + ' (вторая версия)');
          act(); d.close();
        } catch(e){ err.textContent = olExplain(e); btns.forEach(x => { x.disabled = false; }); }
      } }, 'Продолжить с\u00a0этой');
      btns.push(b);
      return h('div', { class:'ver' }, h('b', { text:name }), h('span', { class:'ver-at', text:when(at) }), h('p', { text:(o.title !== other.title ? o.title + '\n' : '') + line(o) }), b);
    };
    const on = () => { s.base = s.conf.rev; s.baseC = theirs; s.conf = null; s.sent = []; };
    const d = openDialog('У\u00a0конспекта две версии', h('p', { text:'Его правили и\u00a0на другом устройстве или в\u00a0другой вкладке. Вторая версия сохранится отдельным конспектом.' }),
      card('Эта версия', mine, s.at, theirs, () => { on(); s.dirty = true; writeDraft(s); state(s, 'busy'); schedule(s, 0); }),
      card('Другая версия', theirs, s.conf.updatedAt, mine, () => { on(); s.o = theirs; s.dirty = false; show(s); settle(s); }), err);
    d.classList.add('two-v');
  }
  const rowText = r => r.type === 'scripture' ? olRef(r) : [r.text, r.first, r.last, r.url, r.file].filter(Boolean).join(' ');

  /* ----- Картинки: до отправки лежат в IndexedDB этого браузера ----- */
  const PICS = (() => {
    const mem = new Map();   // «пространство|id|картинка» → { bytes, w, h }
    let dbp = null;
    const db = () => dbp = dbp || new Promise((ok, no) => { const r = indexedDB.open('crosspect-outlines', 1); r.onupgradeneeded = () => r.result.createObjectStore('pics'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const run = (mode, f) => db().then(d => new Promise((ok, no) => { const t = d.transaction('pics', mode), q = f(t.objectStore('pics')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); })).catch(() => null);
    const k = (s, img) => [user().email, s.space, s.id, img].join('|');
    return {
      async add(s, p){
        const img = uid();
        mem.set(k(s, img), p); s.local.add(img);
        await run('readwrite', st => st.put({ bytes:p.bytes, w:p.w, h:p.h }, k(s, img)));
        return img;
      },
      async pending(s){ ((await run('readonly', st => st.getAllKeys())) || []).forEach(x => { if (x.startsWith(k(s, ''))) s.local.add(x.split('|')[3]); }); },
      async all(){ return ((await run('readonly', st => st.getAllKeys())) || []).map(x => x.split('|')).filter(p => p[0] === user().email); },
      async get(s, img){
        const key = k(s, img);
        if (mem.has(key)) return mem.get(key);
        let p = await run('readonly', st => st.get(key));
        if (!p) p = await limit(api().outlineImage(s.space, s.id, img), 30000);
        if (p) mem.set(key, p);
        return p || null;
      },
      async send(s){
        for (const img of need(s)){
          const p = await this.get(s, img);
          if (p){
            if (!navigator.onLine) throw Object.assign(new Error('offline'), { code:'unavailable' });
            try { await limit(api().putOutlineImage(s.space, s.id, img, p.bytes, p.w, p.h), 60000); }
            catch(e){ if (!/permission-denied/.test(e.code || '') || !(await api().outlineImage(s.space, s.id, img).catch(() => null))) throw e; }   // уже лежит: первая попытка дошла без ответа
          }
          s.local.delete(img);
          await run('readwrite', st => st.delete(k(s, img)));
        }
      },
      drop(s){ s.local.forEach(img => run('readwrite', st => st.delete(k(s, img)))); s.local.clear(); }
    };
  })();

  /* ----- Закрытые вкладки и неоткрытые конспекты ----- */
  async function flushAll(){
    if (!user().email) return;
    for (const d of await drafts()){ if (!live.has(sid(d.space, d.id))){ const s = make(d.space, d.id, d); await PICS.pending(s); state(s, 'busy'); push(s); } }
    for (const p of await PICS.all()) if (!live.has(sid(p[1], p[2]))){ const s = make(p[1], p[2]); await PICS.pending(s); push(s); }   // текст ушёл, картинка — не успела
    live.forEach(s => { if (!s.hooks && !s.t && !s.busy) push(s); });
  }
  function leave(s){
    s.hooks = null;
    writeDraft(s);
    clearTimeout(s.t); s.t = 0; s.t0 = 0;
    push(s);
  }
  /* Перед выходом из аккаунта: дождаться отправки, но не дольше ms. Не успело — уйдёт из черновика при следующем входе */
  async function settled(ms){ const t = Date.now() + ms; while (navigator.onLine && Date.now() < t && [...live.values()].some(s => (s.dirty || s.busy) && !s.conf && s.st !== 'off' && s.st !== 'err')) await new Promise(ok => setTimeout(ok, 100)); }
  function reset(){ live.forEach(s => { writeDraft(s, true); clearTimeout(s.t); clearTimeout(s.dt); }); live.clear(); }
  const each = f => live.forEach(s => { if (s.o) f(s); });
  window.addEventListener('online', () => { each(s => { s.tries = 0; push(s); }); flushAll(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') each(s => { writeDraft(s); push(s); }); });
  window.addEventListener('pagehide', () => each(s => writeDraft(s, true)));
  window.addEventListener('pageshow', e => { if (e.persisted) each(s => { writeDraft(s); push(s); }); });
  window.addEventListener('beforeunload', e => { let bad = false; each(s => { if (s.dirty && s.nodraft) bad = true; }); if (bad){ e.preventDefault(); e.returnValue = ''; } });
  setInterval(() => { if (AUTH.mode === 'in') flushAll(); }, 30000);

  return { open, settled, remote, edit, leave, flushAll, reset, draftOf, stuck, forget, drafts, now:s => { clearTimeout(s.t); s.t = 0; push(s); }, ask, tell:s => { if (s.conf) ask(s); else if (s.st === 'off') toast(OFFLINE); }, pics:PICS, live };
})();
