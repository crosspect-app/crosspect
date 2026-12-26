// Связь формы с облаком (Firebase: вход Google + Cloud Firestore).
// Не знает ничего о странице: получает уже подключённый Firebase (`fb`) и отдаёт простые функции.
// Поэтому тот же файл проверяется в эмуляторе (cloud/tests/client.test.mjs) без браузера.
//
// fb = { auth, db, A (модуль firebase/auth), F (модуль firebase/firestore) }
// Права проверяет база (cloud/firestore.rules): что бы ни сделал этот код, чужого она не отдаст и не примет.
//
// Замок (этап 6): lock = { email, name, at — когда взят, beat — последний сигнал «я здесь» }, время ставит сервер.
// Форма знает «свой» замок по паре почта + at: другая вкладка той же почты берёт замок заново, и at меняется.
//
// Сводки (этап 8): у каждой проповеди есть маленькая копия для списка на главной — spaces/{s}/summaries/{id}
// (summaryOf ниже). Она пишется в той же записи (транзакции или пачке), что и сама проповедь, поэтому главная
// слушает только сводки и не качает целые конспекты. Правила проверяют, что сводка совпадает с проповедью.
//
// Корзина (этап 9.1): «Удалить» не стирает проповедь, а ставит пометку deletedAt (время сервера) и deletedBy (кто) —
// в проповеди и в сводке (trash). Такая проповедь не правится и замок на неё не берётся (save и lock — ошибка 'trashed').
// restore снимает пометку, remove стирает насовсем (правила пускают только из корзины). Через 30 дней корзину чистит
// служебный скрипт (cloud/scripts/admin.mjs purge-trash, ночью из crosspect-backup).

//
// «Конспекты» (этап 11.2): spaces/{s}/outlines/{id} и сводка outlineSums/{id} — отдельно от презентаций. Замка нет: правит
// только владелец, а два его устройства разводит номер версии rev (saveOutline — ошибка 'conflict').

const MAX_LIST = 200;               // сколько проповедей показывать на главной
const MAX_BYTES = 900 * 1024;       // документ в Firestore — до 1 МиБ; предупреждаем заранее
const VERSIONS_KEEP = 10;           // история сохранений (этап 9.7): сколько копий держать

/* Одинаковое ли содержимое (meta, settings, blocks) у копии из истории и проповеди: ключи — в любом порядке */
function canonJSON(v){
  if (Array.isArray(v)) return '[' + v.map(canonJSON).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canonJSON(v[k])).join(',') + '}';
  return JSON.stringify(v);
}
const sameContent = (a, b) => canonJSON({ meta: a.meta, settings: a.settings, blocks: a.blocks }) === canonJSON({ meta: b.meta, settings: b.settings, blocks: b.blocks });

/* Сводка проповеди для списка: поля документа проповеди (после записи) → документ summaries/{id}.
   Те же поля, что проверяют правила (validSummary в cloud/firestore.rules). Нужна и служебному скрипту
   (cloud/scripts/admin.mjs migrate-8), поэтому не зависит от Firebase: время и замок копируются как есть. */
export function summaryOf(d){
  const m = d.meta || {}, blocks = Array.isArray(d.blocks) ? d.blocks : [];
  const txt = v => (typeof v === 'string' ? v : '');
  const refs = [];
  blocks.forEach(b => {
    if (b && b.type === 'scripture') (b.items || []).forEach(it => { if (it && typeof it.ref === 'string' && it.ref.trim()) refs.push(it.ref.trim()); });
  });
  return {
    title: txt(m.title), date: txt(m.date), firstName: txt(m.firstName), lastName: txt(m.lastName),
    ...(txt(m.series) ? { series: txt(m.series) } : {}),   // серия (этап 10): для колонки «Серия» и фильтра; «Свободная тема» — без поля
    status: d.status, owner: d.owner, updatedAt: d.updatedAt, updatedBy: d.updatedBy,
    lock: d.lock || null,
    // корзина (этап 9.1): пометки — только у проповеди в корзине (у остальных этих полей нет совсем)
    ...(d.deletedAt ? { deletedAt: d.deletedAt, deletedBy: d.deletedBy || '' } : {}),
    // заметка оператору — не слайд; заставки не считаем (этап 7.7); отрывок — столько слайдов, сколько у него частей (этап 10.4: split.starts, passage.js)
    slides: Math.min(500, blocks.filter(b => b && b.type !== 'note' && b.type !== 'splash')
      .reduce((n, b) => n + (b.type === 'scripture' && b.split && b.split.mode !== 'whole' && Array.isArray(b.split.starts) ? Math.max(1, b.split.starts.length) : 1), 0)),
    refs: refs.join(' · ').slice(0, 2000),
  };
}
/* Сводка конспекта (этап 11.2): те же поля, что проверяют правила (sumMatches). Нужна и служебным скриптам */
export function outlineSum(d){
  return { title: d.title, date: d.date, firstName: d.firstName, lastName: d.lastName, status: d.status, owner: d.owner,
    rev: d.rev, updatedAt: d.updatedAt, ...(d.deletedAt ? { deletedAt: d.deletedAt } : {}) };
}
/* Документ после update: поля из upd поверх прежних, 'lock.beat' — внутрь замка */
function afterUpdate(cur, upd){
  const d = Object.assign({}, cur, upd);
  if ('lock.beat' in upd){ delete d['lock.beat']; d.lock = Object.assign({}, cur.lock || {}, { beat: upd['lock.beat'] }); }
  return d;
}

export function createCloudAPI(fb){
  const { auth, db, A, F } = fb;
  const col = space => F.collection(db, 'spaces', space, 'sermons');
  const ref = (space, id) => F.doc(db, 'spaces', space, 'sermons', id);
  const sumRef = (space, id) => F.doc(db, 'spaces', space, 'summaries', id);
  const verCol = (space, id) => F.collection(db, 'spaces', space, 'sermons', id, 'versions');
  const imgDoc = (space, id, img) => F.doc(db, 'spaces', space, 'sermons', id, 'slideImages', img);
  const serImgDoc = (space, img) => F.doc(db, 'spaces', space, 'seriesImages', img);
  const lower = e => String(e || '').trim().toLowerCase();
  const ms = t => (t && typeof t.toMillis === 'function' ? t.toMillis() : 0);
  const err = (code, message, extra) => Object.assign(new Error(message || code), { code }, extra);
  const lockOf = l => (l && l.email ? { email: lower(l.email), name: l.name || '', at: ms(l.at), beat: ms(l.beat) } : null);
  /* Жив ли замок по часам этого компьютера (окончательно решает база по своим часам) */
  const live = (l, minutes) => !!l && Date.now() < l.beat + (minutes || 10) * 60000;
  const denied = e => /permission-denied/.test((e && e.code) || '');
  const pause = msec => new Promise(res => setTimeout(res, msec));
  /* Прочитать документ после своей записи. Пока его слушает onSnapshot, Firestore может отдать копию слушателя,
     в которой этой записи ещё нет: тогда подождать и прочитать ещё раз. ok(snap) — запись уже видна */
  async function readBack(r, ok){
    let snap = null;
    for (let i = 0; i < 12; i++){
      snap = await F.getDocFromServer(r);
      if (ok(snap)) return snap;
      await pause(250);
    }
    return snap;
  }

  /* Документ → проповедь в том виде, как её хранит форма (id, миллисекунды), плюс облачные поля */
  const LIVE = { includeMetadataChanges: true };
  function fromDoc(space, snap, opt){
    const d = snap.data(opt);
    return {
      app: 'swp-sermon', v: d.v, id: snap.id,
      meta: d.meta || {}, settings: d.settings || {}, blocks: d.blocks || [],
      createdAt: ms(d.createdAt), updatedAt: ms(d.updatedAt),
      cloudSpace: space, cloudAt: ms(d.updatedAt), cloudOwner: d.owner || '',
      cloudStatus: d.status || 'draft', cloudBy: d.updatedBy || '', cloudShare: typeof d.shareKey === 'string' ? d.shareKey : '',
      lock: lockOf(d.lock),
      deletedAt: d.deletedAt ? ms(d.deletedAt) || 1 : 0, deletedBy: d.deletedBy || '',   // в корзине (этап 9.1); 0 — нет
    };
  }
  /* Сводка → строка списка на главной (как проповедь, но без слайдов: slides — их число, refs — места Писания) */
  function fromSummary(space, snap, opt){
    const d = snap.data(opt);
    return {
      id: snap.id, summary: true,
      meta: { title: d.title || '', date: d.date || '', firstName: d.firstName || '', lastName: d.lastName || '', ...(d.series ? { series: d.series } : {}) },
      updatedAt: ms(d.updatedAt),
      cloudSpace: space, cloudAt: ms(d.updatedAt), cloudOwner: d.owner || '',
      cloudStatus: d.status || 'draft', cloudBy: d.updatedBy || '',
      lock: lockOf(d.lock), slides: d.slides || 0, refs: d.refs || '',
      deletedAt: d.deletedAt ? ms(d.deletedAt) || 1 : 0, deletedBy: d.deletedBy || '',
    };
  }
  /* Проповедь формы → поля документа: без undefined и без лишнего (Firestore не принимает undefined) */
  function content(s){
    const m = s.meta || {};
    return JSON.parse(JSON.stringify({
      v: s.v || 2,
      meta: { title: m.title || '', date: m.date || '', firstName: m.firstName || '', lastName: m.lastName || '', ...(m.noAuthor === true ? { noAuthor: true } : {}),   // «Без автора» (этап 10.9.6.8)
        // серия и свой формат фона (этап 10): пусто — «Свободная тема» и «По умолчанию», поля тогда нет
        ...(m.series ? { series: String(m.series) } : {}), ...(m.format ? { format: String(m.format) } : {}) },
      settings: s.settings || {},
      // отметки «доработать» и «готово» в проповедь не пишем: «доработать» лежит в закрытом документе editor/state (этап 7)
      blocks: (s.blocks || []).map(b => { const c = Object.assign({}, b); delete c.todo; delete c.done; return c; }),
    }));
  }

  /* ----- «Конспекты» (этап 11.2) ----- */
  const olDoc = (space, id) => F.doc(db, 'spaces', space, 'outlines', id);
  const olSum = (space, id) => F.doc(db, 'spaces', space, 'outlineSums', id);
  const olImg = (space, id, img) => F.doc(db, 'spaces', space, 'outlines', id, 'images', img);
  /* Документ или сводка → конспект для страницы. У сводки строк нет (rows: null) */
  function fromOutline(space, snap, opt){
    const d = snap.data(opt);
    return { id: snap.id, space, v: d.v || 1, title: d.title || '', date: d.date || '', firstName: d.firstName || '', lastName: d.lastName || '',
      status: d.status === 'ready' ? 'ready' : 'work', rows: Array.isArray(d.rows) ? d.rows : null, owner: d.owner || '', rev: d.rev || 0,
      createdAt: ms(d.createdAt), updatedAt: ms(d.updatedAt), deletedAt: d.deletedAt ? ms(d.deletedAt) || 1 : 0 };
  }
  /* Поля, которые правит человек: без undefined (Firestore его не принимает) */
  const olFields = o => JSON.parse(JSON.stringify({ v: o.v || 1, title: String(o.title || '').slice(0, 300), date: o.date,
    firstName: String(o.firstName || '').trim().slice(0, 100), lastName: String(o.lastName || '').trim().slice(0, 100), status: o.status || 'work', rows: o.rows || [] }));
  /* Правка конспекта и его сводки одной транзакцией. change(d, snap) → поля для update или null (ничего не писать); номер версии растёт здесь.
     Возвращает конспект после записи (время — по часам этого устройства, точное придёт слушателю) */
  async function olWrite(space, id, change){
    return F.runTransaction(db, async tx => {
      let snap;
      try { snap = await tx.get(olDoc(space, id)); }
      catch (e) { if (denied(e)) throw err('missing', 'Конспекта нет или он чужой'); throw e; }   // правила не различают «нет» и «чужой»
      if (!snap.exists()) throw err('missing', 'Конспекта нет');
      const d = snap.data(), upd = change(d, snap);
      if (!upd) return fromOutline(space, snap);
      upd.rev = d.rev + 1;
      const next = Object.assign({}, d, upd);
      if (upd.deletedAt === null){ upd.deletedAt = F.deleteField(); delete next.deletedAt; }
      tx.update(olDoc(space, id), upd);
      tx.set(olSum(space, id), outlineSum(next));
      const o = fromOutline(space, { id, data: () => next });
      if (upd.updatedAt) o.updatedAt = Date.now();
      if (next.deletedAt && !o.deletedAt) o.deletedAt = Date.now();
      return o;
    });
  }

  /* История сохранений (этап 9.7): копии конспекта, новые сверху */
  /* Люди (этап 10.1.2): ключ без почты — p- и 12 латинских строчных букв и цифр (так его узнают правила) */
  const pKey = () => 'p-' + Array.from({ length: 12 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
  const TG_RE = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;
  /* Запись человека: почта — только если есть; Telegram — только если указан; кто и когда добавил (время сервера) */
  function memberDoc(p, email, me){
    const d = { role: p.role, firstName: String(p.firstName || '').trim(), lastName: String(p.lastName || '').trim(),
      addedBy: lower(me.email), addedAt: F.serverTimestamp() };
    if (email) d.email = email;
    const tg = String(p.tg || '').trim();
    if (tg) d.tg = tg;
    return d;
  }
  async function spaceUsage(space){
    const snap = await F.getDocs(F.collection(db, 'spaces', space, 'summaries'));
    const series = {};
    snap.docs.forEach(d => { const x = d.data().series; if (x) series[x] = (series[x] || 0) + 1; });
    const ols = await F.getDocs(F.collection(db, 'spaces', space, 'outlineSums'));   // «Конспекты» (этап 11.2)
    return { sermons: snap.size, series, outlines: ols.size };
  }
  async function listVersions(space, id){
    const snap = await F.getDocs(F.query(verCol(space, id), F.orderBy('savedAt', 'desc')));
    return snap.docs.map(d => { const x = d.data({ serverTimestamps: 'estimate' });
      return { id: d.id, savedAt: ms(x.savedAt), savedBy: x.savedBy || '', name: x.name || '', status: x.status || 'draft',
        v: x.v || 2, meta: x.meta || {}, settings: x.settings || {}, blocks: x.blocks || [] }; });
  }

  return {
    MAX_BYTES,

    /* ----- вход ----- */
    onUser(cb){ return A.onAuthStateChanged(auth, u => cb(u ? { email: lower(u.email), name: u.displayName || '', photo: u.photoURL || '' } : null)); },
    async signIn(){
      const p = new A.GoogleAuthProvider();
      p.setCustomParameters({ prompt: 'select_account' });
      await A.signInWithPopup(auth, p);
    },
    signOut(){ return A.signOut(auth); },

    /* ----- пространство ----- */
    /* В каких пространствах эта почта состоит (запрос по всем «members», индекс есть) */
    async spacesOf(email){
      const snap = await F.getDocs(F.query(F.collectionGroup(db, 'members'), F.where('email', '==', lower(email))));
      return snap.docs.map(d => Object.assign({ spaceId: d.ref.parent.parent.id }, d.data()));
    },
    async getSpace(space){
      const snap = await F.getDoc(F.doc(db, 'spaces', space));
      return snap.exists() ? snap.data() : null;
    },
    /* Админ всей формы (этап 8): его почта лежит в admins/{почта}; свою запись может прочитать каждый */
    async isAdmin(email){
      try { return (await F.getDoc(F.doc(db, 'admins', lower(email)))).exists(); }
      catch (e) { if (denied(e)) return false; throw e; }
    },
    /* Новое пространство (этап 10) — только админу: id случайный, участников пока нет. Возвращает { id, name, settings } */
    async createSpace(me, name){
      const r = F.doc(F.collection(db, 'spaces')), settings = { lockMinutes: 10, preachersSeeAll: true };
      await F.setDoc(r, { name: String(name || '').trim().slice(0, 100), settings,
        createdAt: F.serverTimestamp(), createdBy: lower(me.email), updatedAt: F.serverTimestamp(), updatedBy: lower(me.email) });
      return { id: r.id, name: String(name || '').trim().slice(0, 100), settings };
    },
    /* Название и настройки пространства (этап 10) — только админу. fields: { name?, lockMinutes? } */
    async updateSpace(space, me, fields){
      const upd = { updatedAt: F.serverTimestamp(), updatedBy: lower(me.email) };
      if (fields.name != null) upd.name = String(fields.name).trim().slice(0, 100);
      if (fields.lockMinutes != null) upd['settings.lockMinutes'] = Math.round(+fields.lockMinutes);
      await F.updateDoc(F.doc(db, 'spaces', space), upd);
    },

    /* ----- люди пространства (этапы 10 и 10.1.2): spaces/{s}/members/{ключ} -----
       Ключ — почта (с ней человек входит в форму) или p-<случайный> у людей без почты (гость-автор, оператор).
       Строка: { key, email, role, firstName, lastName, tg, seenAt (мс, последний вход), seen } */
    watchMembers(space, onList, onError){
      return F.onSnapshot(F.collection(db, 'spaces', space, 'members'), snap => {
        onList(snap.docs.map(d => { const x = d.data(); return { key: d.id, email: x.email || (d.id.includes('@') ? d.id : ''),
          role: x.role === 'admin' ? 'editor' : x.role === 'claude' ? 'operator' : x.role || 'preacher', firstName: x.firstName || '', lastName: x.lastName || '',
          tg: x.tg || '', seenAt: ms(x.seenAt), seen: !!x.seenAt }; }));
      }, onError);
    },
    /* p: { email?, role, firstName, lastName, tg? }. Возвращает ключ записи; почта уже есть — ошибка 'exists' */
    async addMember(space, me, p){
      const email = lower(p.email);
      const key = email || pKey();
      const r = F.doc(db, 'spaces', space, 'members', key);
      if (email && (await F.getDoc(r)).exists()) throw err('exists', 'Человек с такой почтой уже есть');
      await F.setDoc(r, memberDoc(p, email, me));
      return key;
    },
    /* fields: role, firstName, lastName, tg ('' — убрать). Почта меняется только переносом: setMemberEmail */
    async updateMember(space, key, fields){
      const upd = {};
      ['role', 'firstName', 'lastName'].forEach(k => { if (fields[k] != null) upd[k] = k === 'role' ? fields[k] : String(fields[k]).trim(); });
      if (fields.tg != null) upd.tg = String(fields.tg).trim() ? String(fields.tg).trim() : F.deleteField();
      await F.updateDoc(F.doc(db, 'spaces', space, 'members', key), upd);
    },
    /* Почту добавили, сменили или убрали (этап 10.1.2): запись переезжает на новый ключ одной пачкой. «Последний вход» не переезжает:
       он был у прежней почты. Новая почта уже занята — 'exists'. Возвращает новый ключ */
    async setMemberEmail(space, me, key, email){
      email = lower(email);
      const from = F.doc(db, 'spaces', space, 'members', key);
      const snap = await F.getDoc(from);
      if (!snap.exists()) throw err('missing', 'Этого человека уже нет');
      const nextKey = email || pKey(), to = F.doc(db, 'spaces', space, 'members', nextKey);
      if (nextKey === key) return key;
      if (email && (await F.getDoc(to)).exists()) throw err('exists', 'Человек с такой почтой уже есть');
      const b = F.writeBatch(db);
      b.set(to, memberDoc(snap.data(), email, me));
      b.delete(from);
      await b.commit();
      return nextKey;
    },
    async removeMember(space, key){ await F.deleteDoc(F.doc(db, 'spaces', space, 'members', key.includes('@') ? lower(key) : key)); },
    /* Последний вход (этап 10.1.2): человек сам ставит время сервера при каждом входе */
    async markSeen(space, email){
      await F.updateDoc(F.doc(db, 'spaces', space, 'members', lower(email)), { seenAt: F.serverTimestamp() });
    },
    /* Операторы этапа 10.1 (config/operators) → люди с ролью «Оператор», одной пачкой; документ удаляется.
       Кто с таким Telegram уже есть — не повторяется. Документа нет — ничего не делает. Возвращает, сколько людей добавлено */
    async migrateOperators(space, me){
      const r = F.doc(db, 'spaces', space, 'config', 'operators');
      const snap = await F.getDoc(r);
      if (!snap.exists()) return 0;
      const ops = snap.data().operators || {};
      const people = await F.getDocs(F.collection(db, 'spaces', space, 'members'));
      const have = new Set(people.docs.map(d => String(d.data().tg || '').toLowerCase()).filter(Boolean));
      const b = F.writeBatch(db);
      let n = 0;
      Object.keys(ops).sort().forEach(id => {
        const o = ops[id] || {}, tg = String(o.tg || '').replace(/^@/, ''), name = String(o.name || '').trim().replace(/\s+/g, ' ');
        if (!TG_RE.test(tg) || have.has(tg.toLowerCase())) return;
        const sp = name.indexOf(' ');
        b.set(F.doc(db, 'spaces', space, 'members', pKey()), memberDoc({ role: 'operator', tg,
          firstName: sp < 0 ? name : name.slice(0, sp), lastName: sp < 0 ? '' : name.slice(sp + 1) }, '', me));
        have.add(tg.toLowerCase()); n++;
      });
      b.delete(r);
      await b.commit();
      return n;
    },
    /* Сколько конспектов в пространстве (с корзиной) и сколько из них в каждой серии — по сводкам (этап 10.1.2).
       Только админу и редактору: { sermons, series: { <id>: число }, outlines — сколько документов в «Конспектах» } */
    spaceUsage,
    /* Удалить пространство (этап 10.1.2) — только админу и только пустое: ни конспектов, ни корзины (иначе 'not-empty' с count).
       Вместе с ним — люди, настройки и сводки; сам документ пространства — последним */
    async deleteSpace(space){
      const left = await F.getDocs(F.query(col(space), F.limit(1)));
      if (!left.empty){ const u = await spaceUsage(space); throw err('not-empty', 'В пространстве есть презентации', { count: Math.max(1, u.sermons) }); }
      const ols = await F.getDocs(F.collection(db, 'spaces', space, 'outlineSums'));   // «Конспекты» (этап 11.2): чужой конспект админ не сотрёт
      if (!ols.empty) throw err('not-empty', 'В пространстве есть конспекты', { count: 0, outlines: ols.size });
      const refs = [];
      // картинки фона заставки серий (этап 10.9.3): списка у seriesImages нет — берём id из серий; «сирот» стирает ночная уборка
      const ser = await F.getDoc(F.doc(db, 'spaces', space, 'config', 'series'));
      const sm = ser.exists() ? (ser.data().series || {}) : {};
      Object.keys(sm).forEach(k => { const x = sm[k] && sm[k].splash; if (x && typeof x.imageId === 'string' && x.imageId) refs.push(serImgDoc(space, x.imageId)); });
      (await F.getDocs(F.collection(db, 'spaces', space, 'members'))).docs.forEach(d => refs.push(d.ref));
      (await F.getDocs(F.collection(db, 'spaces', space, 'summaries'))).docs.forEach(d => refs.push(d.ref));
      ['slides', 'series', 'operators'].forEach(c => refs.push(F.doc(db, 'spaces', space, 'config', c)));
      for (let i = 0; i < refs.length; i += 400){
        const b = F.writeBatch(db);
        refs.slice(i, i + 400).forEach(r => b.delete(r));
        await b.commit();
      }
      await F.deleteDoc(F.doc(db, 'spaces', space));
    },

    /* ----- серии проповедей (этап 10): spaces/{s}/config/series, series = { <id>: { name, active, format } } ----- */
    watchSeries(space, onSeries, onError){
      return F.onSnapshot(F.doc(db, 'spaces', space, 'config', 'series'), snap => {
        onSeries(snap.exists() ? (snap.data().series || {}) : {});
      }, onError);
    },
    async setSeries(space, me, series){
      await F.setDoc(F.doc(db, 'spaces', space, 'config', 'series'),
        { series: JSON.parse(JSON.stringify(series || {})), updatedAt: F.serverTimestamp(), updatedBy: lower(me.email) });
    },

    /* Все пространства — только админу (остальным база откажет): [{ id, name, settings }] */
    async allSpaces(){
      const snap = await F.getDocs(F.collection(db, 'spaces'));
      return snap.docs.map(d => ({ id: d.id, name: d.data().name || '', settings: d.data().settings || {} }));
    },

    /* ----- проповеди ----- */
    /* Живой список — по сводкам (этап 8): строки без слайдов (fromSummary). restrictTo — почта: автор, которому
       не открыты чужие проповеди, спрашивает только свои (иначе база отклонит весь запрос).
       Возвращает функцию «перестать слушать». */
    listen(space, restrictTo, onList, onError){
      const c = F.collection(db, 'spaces', space, 'summaries');
      const q = restrictTo
        ? F.query(c, F.where('owner', '==', lower(restrictTo)), F.limit(MAX_LIST))
        : F.query(c, F.orderBy('updatedAt', 'desc'), F.limit(MAX_LIST));
      return F.onSnapshot(q, snap => {
        onList(snap.docs.filter(d => d.data({ serverTimestamps: 'estimate' }).updatedAt).map(d => fromSummary(space, d, { serverTimestamps: 'estimate' })), snap.metadata.fromCache);
      }, onError);
    },
    async get(space, id){
      const snap = await F.getDoc(ref(space, id));
      return snap.exists() ? fromDoc(space, snap) : null;
    },

    /* Живая проповедь: onDoc(проповедь | null, { fromCache }) на каждое изменение, в том числе замка.
       Возвращает функцию «перестать слушать». */
    watch(space, id, onDoc, onError){
      return F.onSnapshot(ref(space, id), snap => {
        onDoc(snap.exists() ? fromDoc(space, snap, { serverTimestamps: 'estimate' }) : null, { fromCache: snap.metadata.fromCache });
      }, onError);
    },

    /* Сохранить. Новая проповедь создаётся, существующая обновляется, но только если с тех пор, как форма
       её читала (baseAt), в облаке ничего не менялось. Иначе — ошибка 'conflict' с облачной версией:
       форма спросит человека. force: true — всё равно заменить. Возвращает новую облачную версию.
       lock: { name, at, release, minutes } — правка под замком (этап 6): at — мой замок (мс), 0 — замка ещё нет.
         Под моим замком запись продлевает его; release: true — отпускает. Если замок теперь чужой и живой —
         ошибка 'lost-lock' ({ lock, remote }), ничего не записано. Пока замок мой, свои же прежние записи
         (например, дошедшие после обрыва связи) конфликтом не считаются. */
    async save(space, s, me, opts){
      opts = opts || {};
      const body = content(s);
      if (new TextEncoder().encode(JSON.stringify(body)).length * 1.1 > MAX_BYTES) throw err('too-big', 'Презентация слишком большая для облака');
      const r = ref(space, s.id), my = lower(me.email), L = opts.lock || null, ts = F.serverTimestamp();
      const stamp = { updatedAt: ts, updatedBy: my };
      const newLock = () => ({ email: my, name: String(L.name || my).slice(0, 200), at: ts, beat: ts });
      const fresh = () => Object.assign({}, body, stamp, {
        status: opts.status || 'draft', owner: lower(opts.owner != null ? opts.owner : me.email),
        createdBy: my, createdAt: ts,
      }, L && !L.release ? { lock: newLock() } : {});
      let before = -1;   // updatedAt до моей записи: перечитанная версия должна быть новее
      if (s.cloudAt || opts.force){
        // проповедь уже в облаке: обновляем, если с тех пор её никто не менял (или человек велел заменить)
        await F.runTransaction(db, async tx => {
          const cur = await tx.get(r);
          if (!cur.exists()) { const f = fresh(); tx.set(r, f); tx.set(sumRef(space, s.id), summaryOf(f)); return; }
          const d = cur.data(), at = ms(d.updatedAt), l = lockOf(d.lock);
          before = at;
          if (d.deletedAt) throw err('trashed', 'Презентация в корзине', { remote: fromDoc(space, cur) });   // правила такую запись всё равно не пустят
          const held = !!(L && L.at && l && l.email === my && l.at === L.at);   // замок взят этой вкладкой и всё ещё её
          if (L && l && !held && live(l, L.minutes)) throw err('lost-lock', 'Презентацию сейчас правит другой', { lock: l, remote: fromDoc(space, cur) });
          const ownLater = held && at >= l.at && d.updatedBy === my;   // версия новее моей, но записана мной же под моим замком
          if (!opts.force && at !== s.cloudAt && !ownLater) throw err('conflict', 'В облаке презентацию успели изменить', { remote: fromDoc(space, cur) });
          const upd = Object.assign({}, body, stamp);
          if (opts.status) upd.status = opts.status;   // «Черновик» (draft) / «Готова к вёрстке» (submitted) / «У редактора» (work, только редактор): правила проверяют
          if (L){
            if (L.release) upd.lock = null;
            else if (held) upd['lock.beat'] = ts;
            else upd.lock = newLock();   // замка нет или он истёк: берём заново
          }
          tx.update(r, upd);
          tx.set(sumRef(space, s.id), summaryOf(afterUpdate(d, upd)));
        });
      } else {
        // новая или из файла: если такая уже есть — не затираем. Чтение несуществующей проповеди проповеднику в закрытом
        // пространстве база отказывает (permission-denied) — это не ошибка: создаём, а чужую запись правила всё равно не пустят
        let cur = null;
        try { cur = await F.getDocFromServer(r); }
        catch (e) { if (!denied(e)) throw e; }
        if (cur && cur.exists()) throw err(cur.data().deletedAt ? 'trashed' : 'conflict', 'В облаке уже есть такая презентация', { remote: fromDoc(space, cur) });
        const f = fresh(), b = F.writeBatch(db);
        b.set(r, f);
        b.set(sumRef(space, s.id), summaryOf(f));
        await b.commit();
      }
      const back = await readBack(r, snap => snap.exists() && ms(snap.data().updatedAt) > before);   // время ставит сервер: читаем его обратно
      return fromDoc(space, back);
    },

    /* Взять замок, чтобы править. Чужой живой замок — ошибка 'locked' ({ lock }); force: true — забрать
       (чужой — только редактор, так решает база; свой из другой вкладки — любой). at — мой прежний замок (мс):
       если он всё ещё мой, время начала сохраняется (перезагрузка страницы). Возвращает проповедь с замком. */
    async lock(space, id, me, name, opts){
      opts = opts || {};
      const r = ref(space, id), my = lower(me.email), ts = F.serverTimestamp();
      let seen = null;
      try {
        await F.runTransaction(db, async tx => {
          const cur = await tx.get(r);
          if (!cur.exists()) throw err('missing', 'Этой презентации уже нет в облаке');
          if (cur.data().deletedAt) throw err('trashed', 'Презентация в корзине');
          const raw = cur.data().lock || null, l = seen = lockOf(raw);
          const same = !!(l && l.email === my && opts.at && l.at === opts.at);
          if (l && !same && live(l, opts.minutes) && !opts.force) throw err('locked', 'Презентацию сейчас правят', { lock: l });
          const upd = { lock: { email: my, name: String(name || my).slice(0, 200), at: same ? raw.at : ts, beat: ts } };
          tx.update(r, upd);
          tx.set(sumRef(space, id), summaryOf(afterUpdate(cur.data(), upd)));
        });
      } catch (e) {
        if (denied(e) && seen && seen.email !== my) throw err('locked', 'Презентацию сейчас правят', { lock: seen });
        throw e;
      }
      const was = seen && seen.email === my ? seen.beat : 0;   // сигнал моего замка ставится заново: ждём версию с ним
      return fromDoc(space, await readBack(r, snap => { const l = snap.exists() && lockOf(snap.data().lock); return !!l && l.email === my && l.beat > was; }));
    },

    /* Сигнал «я здесь»: продлить свой замок (и замок в сводке). Если замок забрали, база откажет (permission-denied) */
    async beat(space, id){
      const r = ref(space, id);
      await F.runTransaction(db, async tx => {
        const cur = await tx.get(r);
        if (!cur.exists()) throw err('missing', 'Этой презентации уже нет в облаке');
        const upd = { 'lock.beat': F.serverTimestamp() };
        tx.update(r, upd);
        if (cur.data().lock) tx.set(sumRef(space, id), summaryOf(afterUpdate(cur.data(), upd)));   // замка нет — база всё равно откажет
      });
    },

    /* Отпустить свой замок (at — какой именно: чужой или взятый в другой вкладке не трогаем) */
    async release(space, id, me, at){
      const r = ref(space, id), my = lower(me.email);
      await F.runTransaction(db, async tx => {
        const cur = await tx.get(r);
        if (!cur.exists()) return;
        const l = lockOf(cur.data().lock);
        if (l && l.email === my && (!at || l.at === at)){
          tx.update(r, { lock: null });
          tx.set(sumRef(space, id), summaryOf(afterUpdate(cur.data(), { lock: null })));
        }
      });
    },

    /* Статус конспекта отдельно от содержимого (этап 7.2): 'draft' — «Черновик», 'submitted' — «Готова к вёрстке», 'work' — «У редактора».
       С этапа 7.3 форма меняет статус обычной правкой (save с opts.status) и эту функцию не вызывает; оставлена для служебных случаев.
       Можно, когда замок свободен (нет или истёк) или мой; под чужим живым замком — ошибка 'locked' ({ lock }).
       Истёкший чужой замок при этом снимается (так требуют правила). Возвращает новую облачную версию */
    async setStatus(space, id, me, status, opts){
      opts = opts || {};
      const r = ref(space, id), my = lower(me.email), ts = F.serverTimestamp();
      let before = -1;
      await F.runTransaction(db, async tx => {
        const cur = await tx.get(r);
        if (!cur.exists()) throw err('missing', 'Этой презентации уже нет в облаке');
        const d = cur.data(), l = lockOf(d.lock);
        before = ms(d.updatedAt);
        if (l && l.email !== my && live(l, opts.minutes)) throw err('locked', 'Презентацию сейчас правят', { lock: l });
        const upd = { status, updatedAt: ts, updatedBy: my };
        if (l && l.email !== my) upd.lock = null;   // чужой истёкший замок
        tx.update(r, upd);
        tx.set(sumRef(space, id), summaryOf(afterUpdate(d, upd)));
      });
      const back = await readBack(r, snap => snap.exists() && ms(snap.data().updatedAt) > before);
      return fromDoc(space, back);
    },

    /* Настройки экрана человека (этап 7.2): people/{почта}/prefs/screen = { layout, updatedAt }. Видит и пишет только он сам.
       layout — ширина и порядок панелей; {} — как по умолчанию. Нет документа — null */
    async getPrefs(me){
      const snap = await F.getDoc(F.doc(db, 'people', lower(me.email), 'prefs', 'screen'));
      return snap.exists() ? (snap.data().layout || {}) : null;
    },
    async setPrefs(me, layout){
      await F.setDoc(F.doc(db, 'people', lower(me.email), 'prefs', 'screen'),
        { layout: JSON.parse(JSON.stringify(layout || {})), updatedAt: F.serverTimestamp() });
    },

    /* Библия (этап 20.7.4): people/{почта}/prefs/bible = { bible, updatedAt } — окна, их ширина, порядок переводов,
       «≠ Различия», ⇅, недавние места. Одни на телефоне и компьютере, видит и пишет только сам человек. Нет документа — null */
    async getBible(me){
      const snap = await F.getDoc(F.doc(db, 'people', lower(me.email), 'prefs', 'bible'));
      return snap.exists() ? (snap.data().bible || {}) : null;
    },
    async setBible(me, bible){
      await F.setDoc(F.doc(db, 'people', lower(me.email), 'prefs', 'bible'),
        { bible: JSON.parse(JSON.stringify(bible || {})), updatedAt: F.serverTimestamp() });
    },
    /* Библия, «О книге» (этап 20.7.8): people/{почта}/books/{книга 1–66} = { note, themes: [{ n, p }], updatedAt } — свои заметки
       и свои темы к книге. Видит и пишет только сам человек. Нет документа — null */
    async getBookNote(me, b){
      const snap = await F.getDoc(F.doc(db, 'people', lower(me.email), 'books', String(b)));
      if (!snap.exists()) return null;
      const d = snap.data();
      return { note: d.note || '', themes: d.themes || [] };
    },
    async setBookNote(me, b, d){
      await F.setDoc(F.doc(db, 'people', lower(me.email), 'books', String(b)),
        { note: String((d && d.note) || ''), themes: JSON.parse(JSON.stringify((d && d.themes) || [])), updatedAt: F.serverTimestamp() });
    },

    /* Отметки редактора («доработать»): документ editor/state, пишет только редактор (и админ), замок не нужен;
       с этапа 9.7 читают все, кто видит проповедь (автор тоже видит отметки).
       flags = { <id слайда>: { t: 1 | 0 } }. Нет документа или нет прав — пустой набор */
    async getFlags(space, id){
      try {
        const snap = await F.getDoc(F.doc(db, 'spaces', space, 'sermons', id, 'editor', 'state'));
        return snap.exists() ? (snap.data().flags || {}) : {};
      } catch (e) { if (denied(e)) return {}; throw e; }
    },
    async setFlags(space, id, me, flags){
      await F.setDoc(F.doc(db, 'spaces', space, 'sermons', id, 'editor', 'state'),
        { flags: JSON.parse(JSON.stringify(flags || {})), updatedAt: F.serverTimestamp(), updatedBy: lower(me.email) });
    },

    /* История сохранений (этап 9.7): spaces/{s}/sermons/{id}/versions/{v} = содержимое проповеди на момент «Сохранить»
       + status, savedAt (время сервера), savedBy, name. Видят и пишут те, кто может править. Копию не меняют:
       addVersion добавляет новую и стирает старые сверх keep (10). Если содержимое такое же, как у последней копии, —
       новой не будет (вернёт null). Возвращает список, как versions */
    async addVersion(space, s, me, opts){
      opts = opts || {};
      const keep = opts.keep || VERSIONS_KEEP, body = content(s);
      const list = await listVersions(space, s.id);
      if (list.length && sameContent(list[0], body)) return null;
      const r = F.doc(verCol(space, s.id));
      await F.setDoc(r, Object.assign({}, body, {
        status: s.cloudStatus || 'draft', savedAt: F.serverTimestamp(), savedBy: lower(me.email),
        name: String(opts.name || '').slice(0, 200),
      }));
      const extra = list.slice(keep - 1);   // новая — первая, из прежних остаются keep − 1
      for (const v of extra) { try { await F.deleteDoc(F.doc(verCol(space, s.id), v.id)); } catch (e) { /* не стёрлась — сотрём в следующий раз */ } }
      return listVersions(space, s.id);
    },
    /* Список копий, новые сверху: [{ id, savedAt (мс), savedBy, name, status, v, meta, settings, blocks }] */
    versions: listVersions,

    /* Картинки конспекта (этап 10.9.1): spaces/{s}/sermons/{id}/slideImages/{img} { img (Bytes, WebP, ≤ 900 КБ), w, h }.
       Одноразовые и только этого конспекта; сама картинка не меняется — правка кладёт новую с новым id. Читает тот, кто видит конспект,
       пишет тот, кто его правит. Списка нет: нужные id лежат в блоках конспекта (поле imageId). */
    async putSlideImage(me, space, id, img, bytes, w, h){
      if (bytes.length > 921600) throw new Error('картинка больше 900 КБ');   // форма сжимает заранее (slideimages.js): сюда не доходит
      await F.setDoc(imgDoc(space, id, img), { img: F.Bytes.fromUint8Array(bytes), w, h, updatedAt: F.serverTimestamp(), updatedBy: lower(me.email) });
    },
    /* { bytes: Uint8Array (WebP), w, h } или null, если записи нет */
    async slideImage(space, id, img){
      const sn = await F.getDoc(imgDoc(space, id, img));
      if (!sn.exists()) return null;
      const x = sn.data();
      return x.img && x.img.toUint8Array ? { bytes: x.img.toUint8Array(), w: x.w, h: x.h } : null;
    },
    /* Убрать картинки по одной (слайд удалили или заменили картинку); уже стёртые не мешают */
    async removeSlideImages(space, id, ids){
      for (const img of ids) { try { await F.deleteDoc(imgDoc(space, id, img)); } catch (e) { if (!denied(e)) throw e; } }
    },

    /* Фон заставки серии (этап 10.9.3): spaces/{s}/seriesImages/{img} { img (Bytes, WebP, ≤ 900 КБ), w, h }. Читают все участники
       пространства, пишут и удаляют админ и редактор (те, кто правит серии). Картинка не меняется: «Заменить» кладёт новую.
       Ссылка — в config/series: series[id].splash { mode, imageId, imgW, imgH, dim } */
    async putSeriesImage(me, space, img, bytes, w, h){
      if (bytes.length > 921600) throw new Error('картинка больше 900 КБ');
      await F.setDoc(serImgDoc(space, img), { img: F.Bytes.fromUint8Array(bytes), w, h, updatedAt: F.serverTimestamp(), updatedBy: lower(me.email) });
    },
    async seriesImage(space, img){
      const sn = await F.getDoc(serImgDoc(space, img));
      if (!sn.exists()) return null;
      const x = sn.data();
      return x.img && x.img.toUint8Array ? { bytes: x.img.toUint8Array(), w: x.w, h: x.h } : null;
    },
    async removeSeriesImages(space, ids){
      for (const img of ids) { try { await F.deleteDoc(serImgDoc(space, img)); } catch (e) { if (!denied(e)) throw e; } }
    },

    /* Фотобанк (этап 10.5.2): люди — bankPeople/{id} { first, last, caption, aliases }; фото — bankPhotos/{id} { person, kind ('cut' — без фона,
       'bg' — с фоном), faces ('right' | 'front', только у 'cut'), w, h, source, order, preset (вид по умолчанию), thumb (миниатюра 160 px, Bytes) };
       сама картинка — bankFiles/{id} { img (Bytes, ≤ 900 КБ) }: отдельно, чтобы списки не качали большие картинки.
       Общий для всех пространств: читает любой, кто вошёл, пишет и удаляет только админ всей формы.
       onData('people' | 'photos', { id: запись }) — сразу и при каждом изменении; у фото thumb — Uint8Array */
    watchBank(onData, onError){
      const strs = v => Array.isArray(v) ? v.map(String) : [];
      const u1 = F.onSnapshot(F.collection(db, 'bankPeople'), snap => {
        const out = {};
        snap.docs.forEach(d => { const x = d.data(); out[d.id] = { first: x.first || '', last: x.last || '', caption: x.caption || '', aliases: strs(x.aliases) }; });
        onData('people', out);
      }, onError);
      const u2 = F.onSnapshot(F.collection(db, 'bankPhotos'), snap => {
        const out = {};
        snap.docs.forEach(d => {
          const x = d.data();
          out[d.id] = { person: x.person, kind: x.kind, faces: x.faces || null, w: x.w, h: x.h, source: x.source || '', order: x.order || 0,
            preset: x.preset || null, thumb: x.thumb && x.thumb.toUint8Array ? x.thumb.toUint8Array() : null };
        });
        onData('photos', out);
      }, onError);
      return () => { u1(); u2(); };
    },
    /* Картинка фото: Uint8Array (WebP) или null, если записи нет */
    async bankFile(id){
      const s = await F.getDoc(F.doc(db, 'bankFiles', id));
      const x = s.exists() ? s.data().img : null;
      return x && x.toUint8Array ? x.toUint8Array() : null;
    },
    /* Человек: создать или дописать поля { first, last, caption, aliases } */
    async setBankPerson(me, id, fields){
      const d = {};
      ['first', 'last', 'caption'].forEach(k => { if (fields[k] != null) d[k] = String(fields[k]).trim().slice(0, k === 'caption' ? 200 : 100); });
      if (fields.aliases) d.aliases = fields.aliases.map(x => String(x).trim().slice(0, 100)).filter(Boolean).slice(0, 20);
      await F.setDoc(F.doc(db, 'bankPeople', id), Object.assign(d, { updatedAt: F.serverTimestamp(), updatedBy: lower(me.email) }), { merge: true });
    },
    /* Новое фото: meta { person, kind, faces?, w, h, source, order, preset? }, img и thumb — Uint8Array (WebP). Одной записью */
    async addBankPhoto(me, id, meta, img, thumb){
      const by = { updatedAt: F.serverTimestamp(), updatedBy: lower(me.email) }, b = F.writeBatch(db);
      const m = { person: meta.person, kind: meta.kind, w: meta.w, h: meta.h, order: meta.order, source: String(meta.source || '').trim().slice(0, 300),
        thumb: F.Bytes.fromUint8Array(thumb) };
      if (meta.kind === 'cut') m.faces = meta.faces === 'front' ? 'front' : 'right';
      if (meta.preset) m.preset = JSON.parse(JSON.stringify(meta.preset));
      b.set(F.doc(db, 'bankPhotos', id), Object.assign(m, by));
      b.set(F.doc(db, 'bankFiles', id), Object.assign({ img: F.Bytes.fromUint8Array(img) }, by));
      await b.commit();
    },
    /* Поля фото, которые можно менять: { order?, preset?, source? }; changes — { id: поля } (порядок меняется у двух фото сразу) */
    async setBankPhotos(me, changes){
      const b = F.writeBatch(db);
      Object.entries(changes).forEach(([id, f]) => {
        const d = {};
        if (f.order != null) d.order = f.order;
        if (f.preset) d.preset = JSON.parse(JSON.stringify(f.preset));
        if (f.source != null) d.source = String(f.source).trim().slice(0, 300);
        b.set(F.doc(db, 'bankPhotos', id), Object.assign(d, { updatedAt: F.serverTimestamp(), updatedBy: lower(me.email) }), { merge: true });
      });
      await b.commit();
    },
    /* Удалить фото (ids) и, если person задан, самого человека — одной записью */
    async removeBank(me, ids, person){
      const b = F.writeBatch(db);
      ids.forEach(id => { b.delete(F.doc(db, 'bankPhotos', id)); b.delete(F.doc(db, 'bankFiles', id)); });
      if (person) b.delete(F.doc(db, 'bankPeople', person));
      await b.commit();
    },

    /* Настройки слайдов пространства (этап 7.1): документ config/slides, общий для всех проповедей.
       Читают все участники, пишут админ и редактор. onCfg(slides | null) на каждое изменение; null — документа ещё нет */
    watchSlides(space, onCfg, onError){
      return F.onSnapshot(F.doc(db, 'spaces', space, 'config', 'slides'), snap => {
        onCfg(snap.exists() ? (snap.data().slides || null) : null);
      }, onError);
    },
    async getSlides(space){
      const snap = await F.getDoc(F.doc(db, 'spaces', space, 'config', 'slides'));
      return snap.exists() ? (snap.data().slides || null) : null;
    },
    async setSlides(space, me, slides){
      await F.setDoc(F.doc(db, 'spaces', space, 'config', 'slides'),
        { slides: JSON.parse(JSON.stringify(slides || {})), updatedAt: F.serverTimestamp(), updatedBy: lower(me.email) });
    },

    /* Ссылка для оператора (этап 9): снимок конспекта лежит в shares/{ключ}, читается по ключу без входа; ключ запоминается в проповеди
       (поле shareKey). Создать и отключить ссылку — такая же запись проповеди, как смена статуса: замок свободен или мой (чужой живой —
       ошибка 'locked'), время правки и сводка обновляются. Права проверяют правила (shares/{ключ}, canEditSermon).
       Снимок пишется ОТДЕЛЬНОЙ записью, не в одной транзакции с проповедью: под замком правка проповеди, сводки и снимка вместе
       упирается в предел правил Firestore (1000 вычислений на запрос; проверено в эмуляторе). Порядок выбран так, чтобы при сбое не оставалось
       открытого снимка без ссылки в проповеди: включаем — сначала ключ в проповеди, потом снимок (сбой: ключ есть, снимка нет — следующее
       нажатие создаст его под тем же ключом); отключаем — сначала удаляем снимок, потом стираем ключ (сбой: ключ есть, снимка нет — то же). */

    /* Включить ссылку: key — новый ключ (20–64 знака); если у проповеди ссылка уже есть, остаётся прежняя (key игнорируется), а снимок
       обновляется. snapshot — то, что видит оператор (форма собирает его в js/operator.js). Возвращает { key, remote }. */
    async shareOn(space, id, me, key, snapshot, opts){
      opts = opts || {};
      if (new TextEncoder().encode(JSON.stringify(snapshot)).length * 1.1 > MAX_BYTES) throw err('too-big', 'Презентация слишком большая для ссылки');
      const r = ref(space, id), my = lower(me.email), ts = F.serverTimestamp();
      let before = -1, wrote = false, used = key;
      await F.runTransaction(db, async tx => {
        wrote = false; used = key;
        const cur = await tx.get(r);
        if (!cur.exists()) throw err('missing', 'Этой презентации уже нет в облаке');
        const d = cur.data(), l = lockOf(d.lock);
        before = ms(d.updatedAt);
        if (l && l.email !== my && live(l, opts.minutes)) throw err('locked', 'Презентацию сейчас правят', { lock: l });
        const had = typeof d.shareKey === 'string' && d.shareKey ? d.shareKey : '';
        used = had || key;
        if (had) return;
        const upd = { shareKey: used, updatedAt: ts, updatedBy: my };
        if (l && l.email !== my) upd.lock = null;   // чужой истёкший замок (так требуют правила)
        tx.update(r, upd);
        tx.set(sumRef(space, id), summaryOf(afterUpdate(d, upd)));
        wrote = true;
      });
      const back = wrote ? await readBack(r, snap => snap.exists() && ms(snap.data().updatedAt) > before) : await F.getDocFromServer(r);
      const sh = F.doc(db, 'shares', used), body = { sermon: JSON.parse(JSON.stringify(snapshot)), updatedAt: ts };
      if ((await F.getDoc(sh)).exists()) await F.updateDoc(sh, body);
      else await F.setDoc(sh, Object.assign({ spaceId: space, sermonId: id, createdBy: my }, body));
      return { key: used, remote: fromDoc(space, back) };
    },

    /* С этапа 9.2 форма его не зовёт (кнопку «Отключить ссылку» убрали: ссылка живёт, пока жив конспект). Оставлен вместе с тестами слоя облака.
       Отключить ссылку: снимок удаляется, shareKey стирается у проповеди. Нет ссылки — ничего не делает. Возвращает проповедь */
    async shareOff(space, id, me, opts){
      opts = opts || {};
      const r = ref(space, id), my = lower(me.email), ts = F.serverTimestamp();
      const pre = await F.getDocFromServer(r);
      if (!pre.exists()) throw err('missing', 'Этой презентации уже нет в облаке');
      const had = typeof pre.data().shareKey === 'string' && pre.data().shareKey ? pre.data().shareKey : '';
      if (!had) return fromDoc(space, pre);
      const l0 = lockOf(pre.data().lock);
      if (l0 && l0.email !== my && live(l0, opts.minutes)) throw err('locked', 'Презентацию сейчас правят', { lock: l0 });   // до того, как снимок тронут
      const sh = F.doc(db, 'shares', had);
      if ((await F.getDoc(sh)).exists()) await F.deleteDoc(sh);   // удалять то, чего нет, правила не дают
      let before = -1;
      await F.runTransaction(db, async tx => {
        const cur = await tx.get(r);
        if (!cur.exists()) throw err('missing', 'Этой презентации уже нет в облаке');
        const d = cur.data(), l = lockOf(d.lock);
        before = ms(d.updatedAt);
        if (l && l.email !== my && live(l, opts.minutes)) throw err('locked', 'Презентацию сейчас правят', { lock: l });
        const upd = { shareKey: F.deleteField(), updatedAt: ts, updatedBy: my };
        if (l && l.email !== my) upd.lock = null;
        tx.update(r, upd);
        tx.set(sumRef(space, id), summaryOf(afterUpdate(d, upd)));
      });
      return fromDoc(space, await readBack(r, snap => snap.exists() && ms(snap.data().updatedAt) > before));
    },

    /* Обновить снимок после сохранения конспекта (форма зовёт, только если ссылка уже есть). Отдельная запись, не в записи проповеди:
       сбой здесь не мешает сохранению конспекта; следующее сохранение попробует снова */
    async shareSync(key, snapshot){
      await F.updateDoc(F.doc(db, 'shares', key), { sermon: JSON.parse(JSON.stringify(snapshot)), updatedAt: F.serverTimestamp() });
    },

    /* Страница оператора (без входа): слушает снимок. onShare({ sermon, updatedAt } | null, { fromCache }) на каждое изменение;
       null — документа нет (ссылку отключили, конспект удалили или ключ неверный). fromCache: ответа сервера ещё не было */
    watchShare(key, onShare, onError){
      return F.onSnapshot(F.doc(db, 'shares', key), snap => {
        const d = snap.exists() ? snap.data({ serverTimestamps: 'estimate' }) : null;
        onShare(d ? { sermon: d.sermon || {}, updatedAt: ms(d.updatedAt) } : null, { fromCache: snap.metadata.fromCache });
      }, onError);
    },

    /* ----- Корзина (этап 9.1) ----- */
    /* Убрать в корзину: пометка deletedAt / deletedBy в проповеди и сводке, свой замок (или чужой истёкший) снимается.
       Под чужим живым замком — ошибка 'locked' ({ lock }). Ссылка для оператора перестаёт работать: снимок удаляется ОТДЕЛЬНОЙ
       записью до пометки (как в remove: не удалился — проповедь не трогаем), ключ остаётся в проповеди — restore вернёт ссылку.
       Возвращает { shareKey } — какой ключ был у ссылки ('' — не было) */
    async trash(space, id, me, opts){
      opts = opts || {};
      const r = ref(space, id), my = lower(me.email), ts = F.serverTimestamp();
      const pre = await F.getDocFromServer(r);
      if (!pre.exists()) throw err('missing', 'Этой презентации уже нет в облаке');
      const pd = pre.data();
      if (pd.deletedAt) return { shareKey: typeof pd.shareKey === 'string' ? pd.shareKey : '' };   // уже в корзине
      const l0 = lockOf(pd.lock);
      if (l0 && l0.email !== my && live(l0, opts.minutes)) throw err('locked', 'Презентацию сейчас правят', { lock: l0 });   // до того, как снимок тронут
      const key = typeof pd.shareKey === 'string' ? pd.shareKey : '';
      if (key){
        const sh = F.doc(db, 'shares', key);
        let has = false;
        try { has = (await F.getDoc(sh)).exists(); } catch (e) { /* не прочитали — не мешаем */ }
        if (has) await F.deleteDoc(sh);
      }
      await F.runTransaction(db, async tx => {
        const cur = await tx.get(r);
        if (!cur.exists()) throw err('missing', 'Этой презентации уже нет в облаке');
        const d = cur.data(), l = lockOf(d.lock);
        if (d.deletedAt) return;
        if (l && l.email !== my && live(l, opts.minutes)) throw err('locked', 'Презентацию сейчас правят', { lock: l });
        const upd = { deletedAt: ts, deletedBy: my };
        if (d.lock) upd.lock = null;
        tx.update(r, upd);
        tx.set(sumRef(space, id), summaryOf(afterUpdate(d, upd)));
      });
      return { shareKey: key };
    },

    /* Вернуть из корзины: пометки снимаются в проповеди и сводке. Не в корзине — ничего не делает.
       Ссылку для оператора (если была) форма восстанавливает сама: снимок собирается из полной проповеди (js/operator.js).
       Возвращает проповедь, как get */
    async restore(space, id){
      const r = ref(space, id);
      await F.runTransaction(db, async tx => {
        const cur = await tx.get(r);
        if (!cur.exists()) throw err('missing', 'Этой презентации уже нет в облаке');
        const d = cur.data();
        if (!d.deletedAt) return;
        tx.update(r, { deletedAt: F.deleteField(), deletedBy: F.deleteField() });
        const after = Object.assign({}, d); delete after.deletedAt; delete after.deletedBy;
        tx.set(sumRef(space, id), summaryOf(after));
      });
      const back = await readBack(r, snap => snap.exists() && !snap.data().deletedAt);
      return back.exists() ? fromDoc(space, back) : null;
    },

    /* Удалить насовсем (с этапа 9.1 правила пускают только из корзины): проповедь, сводку, отметки редактора
       и снимок для оператора, если он остался */
    async remove(space, id){
      let key = '';
      const pics = new Set();   // картинки слайдов (этап 10.9.1) — из блоков конспекта и его истории
      const takePics = blocks => (Array.isArray(blocks) ? blocks : []).forEach(x => { if (x && typeof x.imageId === 'string' && x.imageId) pics.add(x.imageId); });
      try {
        const cur = await F.getDoc(ref(space, id));
        if (cur.exists()){ if (typeof cur.data().shareKey === 'string') key = cur.data().shareKey; takePics(cur.data().blocks); takePics([cur.data().settings && cur.data().settings.customSplashImage]); }
      }
      catch (e) { if (!denied(e)) throw e; }
      let share = null;
      if (key){ try { const sn = await F.getDoc(F.doc(db, 'shares', key)); if (sn.exists()) share = sn.ref; } catch (e) { /* снимка не нашли — не мешаем удалению */ } }
      if (share) await F.deleteDoc(share);   // отдельной записью (предел правил, см. выше); не удалился — конспект не трогаем, чтобы открытый снимок не остался без хозяина
      let vers = [];   // история сохранений (этап 9.7) и картинки слайдов уходят вместе с конспектом
      try { const sn = await F.getDocs(verCol(space, id)); vers = sn.docs.map(d => d.ref); sn.docs.forEach(d => { takePics(d.data().blocks); takePics([d.data().settings && d.data().settings.customSplashImage]); }); }
      catch (e) { if (!denied(e)) throw e; }
      const b = F.writeBatch(db);
      vers.forEach(r => b.delete(r));
      pics.forEach(i => b.delete(imgDoc(space, id, i)));   // чего уже нет, то и так нет; «сирот» (слайд убрали, а картинка осталась) стирает ночной скрипт
      b.delete(F.doc(db, 'spaces', space, 'sermons', id, 'editor', 'state'));
      b.delete(sumRef(space, id));
      b.delete(ref(space, id));
      await b.commit();
    },

    /* ----- «Конспекты» (этап 11.2): страница outlines/ -----
       Конспект: { id, space, v, title, date, firstName, lastName, status ('work' | 'ready'), rows, owner, rev, createdAt, updatedAt, deletedAt }.
       Строки (rows) описаны в outlines/ol-model.js */
    /* Живой список по сводкам (rows: null), вместе с корзиной. owner — почта: только свои; null — все (редактор и админ, этап 11.4) */
    /* LIVE: база ответила то же, что лежит в копии браузера (список и там пуст), — без этого Firestore промолчит, и страница решит, что связи нет */
    watchOutlines(space, owner, onList, onError){
      const c = F.collection(db, 'spaces', space, 'outlineSums');
      return F.onSnapshot(owner ? F.query(c, F.where('owner', '==', lower(owner))) : c, LIVE, snap => {
        onList(snap.docs.map(d => fromOutline(space, d, { serverTimestamps: 'estimate' })), { fromCache: snap.metadata.fromCache });
      }, onError);
    },
    /* Один конспект: сразу и при каждом изменении; null — его нет. Чужой в работе и чужой в корзине — ошибка permission-denied */
    watchOutline(space, id, onDoc, onError){
      return F.onSnapshot(olDoc(space, id), LIVE, snap => {
        onDoc(snap.exists() ? fromOutline(space, snap, { serverTimestamps: 'estimate' }) : null, { fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites });
      }, onError);
    },
    async outline(space, id){
      try { const snap = await F.getDoc(olDoc(space, id)); return snap.exists() ? fromOutline(space, snap) : null; }
      catch (e) { if (denied(e)) return null; throw e; }
    },
    /* Новый конспект; o: { title, date, firstName, lastName, rows }. Транзакция, а не пачка: без сети — сразу ошибка, а не тихая очередь */
    async createOutline(space, me, o){
      const r = F.doc(F.collection(db, 'spaces', space, 'outlines')), ts = F.serverTimestamp();
      const d = Object.assign(olFields(o), { status: 'work', owner: lower(me.email), rev: 1, createdAt: ts, updatedAt: ts });
      await F.runTransaction(db, async tx => { tx.set(r, d); tx.set(olSum(space, r.id), outlineSum(d)); });
      return r.id;
    },
    /* Сохранить (для редактора, этап 11.3). o — конспект целиком; base — rev, с которого начата правка. В облаке уже другая версия —
       ошибка 'conflict' ({ remote }), ничего не записано; force — записать поверх. То же содержимое (запись дошла, а ответ потерялся) — не конфликт.
       Ещё ошибки: 'missing', 'trashed', 'too-big'. Возвращает конспект с новым rev: он — base следующей записи */
    async saveOutline(space, o, base, opts){
      const f = olFields(o);
      if (new TextEncoder().encode(JSON.stringify(f)).length * 1.1 > MAX_BYTES) throw err('too-big', 'Конспект слишком большой');
      return olWrite(space, o.id, (d, snap) => {
        if (d.deletedAt) throw err('trashed', 'Конспект в корзине');
        if (d.rev !== base && !(opts && opts.force)){
          if (canonJSON(olFields(d)) === canonJSON(f)) return null;
          throw err('conflict', 'Конспект изменён на другом устройстве', { remote: fromOutline(space, snap) });
        }
        return Object.assign({}, f, { updatedAt: F.serverTimestamp() });
      });
    },
    /* Только статус: 'work' — «В работе», 'ready' — «Готово» */
    async setOutlineStatus(space, id, status){
      return olWrite(space, id, d => {
        if (d.deletedAt) throw err('trashed', 'Конспект в корзине');
        return d.status === status ? null : { status, updatedAt: F.serverTimestamp() };
      });
    },
    async trashOutline(space, id){ return olWrite(space, id, d => d.deletedAt ? null : { deletedAt: F.serverTimestamp() }); },
    async restoreOutline(space, id){ return olWrite(space, id, d => d.deletedAt ? { deletedAt: null } : null); },
    /* Насовсем — только из корзины. Картинки — по одной и раньше конспекта: после него их уже не стереть (правила смотрят на владельца) */
    async removeOutline(space, id){
      const snap = await F.getDoc(olDoc(space, id));
      if (!snap.exists() || !snap.data().deletedAt) throw err('missing', 'Конспекта нет в корзине');
      const pics = [...new Set((snap.data().rows || []).map(r => r && r.imageId).filter(x => typeof x === 'string' && x))];
      for (const img of pics) await F.deleteDoc(olImg(space, id, img));
      const b = F.writeBatch(db);
      b.delete(olSum(space, id)); b.delete(olDoc(space, id));
      await b.commit();
    },
    /* Картинка строки: { bytes, w, h }; не меняется — замена кладёт новую с новым id (строчные латинские, цифры и «-») */
    async putOutlineImage(space, id, img, bytes, w, h){
      if (bytes.length > 921600) throw err('too-big', 'картинка больше 900 КБ');
      await F.setDoc(olImg(space, id, img), { img: F.Bytes.fromUint8Array(bytes), w, h, updatedAt: F.serverTimestamp() });
    },
    async outlineImage(space, id, img){
      const sn = await F.getDoc(olImg(space, id, img));
      if (!sn.exists()) return null;
      const x = sn.data();
      return x.img && x.img.toUint8Array ? { bytes: x.img.toUint8Array(), w: x.w, h: x.h } : null;
    },
    async removeOutlineImage(space, id, img){ await F.deleteDoc(olImg(space, id, img)); },
  };
}

/* Человеческое объяснение ошибки облака */
export function explain(e){
  const c = (e && e.code) || '';
  if (c === 'conflict') return 'conflict';
  if (/resource-exhausted/.test(c)) return 'База на сегодня исчерпала бесплатный лимит, заработает около 9:00. Изменения сохранены в этом браузере.';
  if (c === 'lost-lock' || c === 'locked') return 'Презентацию сейчас правит другой человек.';
  if (c === 'missing') return 'Этой презентации уже нет в облаке.';
  if (c === 'trashed') return 'Эта презентация в корзине. Верните её из корзины, чтобы править.';
  if (c === 'too-big') return 'Презентация слишком большая для облака (больше 900 КБ). Уберите лишнее или скачайте файл: «⋯ → Скачать файл».';
  if (/permission-denied/.test(c)) return 'Нет прав на это действие. Проверьте, что вы вошли под своей почтой.';
  if (/unavailable|network|deadline|failed-precondition/.test(c) || /offline|network/i.test(String(e && e.message))) return 'Нет связи с облаком. Проверьте интернет и попробуйте ещё раз.';
  if (/popup-closed-by-user|cancelled-popup-request/.test(c)) return '';
  if (/popup-blocked/.test(c)) return 'Браузер заблокировал окно входа. Разрешите всплывающие окна для этого сайта и нажмите «Войти» ещё раз.';
  if (/unauthorized-domain/.test(c)) return 'Вход с этого адреса не разрешён. Откройте форму по основной ссылке.';
  return 'Не получилось: ' + (e && e.message ? e.message : c || 'неизвестная ошибка');
}
