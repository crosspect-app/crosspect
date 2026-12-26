// Служебные действия с пространствами — в обход правил, ключом сервисного аккаунта.
// Нужны, пока в форме нет настроек пространства (этап 10). Запускаются из приватного
// репозитория (workflow «Пространства»), чтобы почты не попадали в публичные логи.
//
//   node scripts/admin.mjs create-space --name "Słowo Wiary Poznań" [--email редактор@почта] [--first Имя] [--last Фамилия] [--id свой-id]
//   node scripts/admin.mjs set-member --space <id> --email a@b.c --role editor|preacher|speaker [--first Имя] [--last Фамилия]
//   node scripts/admin.mjs remove-member --space <id> --email a@b.c
//   node scripts/admin.mjs set-admin --email a@b.c        админ всей формы (этап 8): видит все пространства
//   node scripts/admin.mjs remove-admin --email a@b.c
//   node scripts/admin.mjs migrate-8 [--email a@b.c]      перенос данных этапа 8 (можно запускать сколько угодно раз):
//                                                         роль admin у участников → editor, сводки для списка,
//                                                         --email — сразу сделать эту почту админом всей формы
//   node scripts/admin.mjs purge-trash [--days 30] [--dry-run]
//                                                         корзина (этап 9.1): стереть насовсем конспекты, которые лежат
//                                                         в корзине дольше --days дней (со сводкой, отметками редактора
//                                                         и снимком для оператора). Ночью — из crosspect-backup после копии.
//                                                         Заодно (этап 10.9.1) стирает «сирот» — картинки слайдов, на которые
//                                                         не ссылается ни конспект, ни его история, старше --orphan-hours (24),
//                                                         и (этап 10.9.3) картинки фона заставки, на которые не ссылается ни одна серия.
//                                                         «Конспекты» (этап 11.2) — так же: корзина и картинки без строки
//   node scripts/admin.mjs list
import { FieldValue } from 'firebase-admin/firestore';
import { connect, args, fail } from './lib.mjs';
import { summaryOf } from '../../js/cloud-api.mjs';

const ROLES = ['editor', 'preacher', 'speaker'];   // роль admin у участника пространства убрана на этапе 8
const SPACE_DEFAULTS = { lockMinutes: 10, preachersSeeAll: true };

const a = args();
const cmd = a._[0];
const opt = (k) => (typeof a[k] === 'string' ? a[k].trim() : '');

function email() {
  const e = opt('email').toLowerCase();
  if (!/^[^@/ ]+@[^@/ ]+$/.test(e)) fail(`Неверная почта: «${opt('email')}»`);
  return e;
}
function names() {
  const out = {};
  if (opt('first')) out.firstName = opt('first');
  if (opt('last')) out.lastName = opt('last');
  return out;
}

const db = connect();

async function spaceRef() {
  const id = opt('space');
  if (!id) fail('Укажите --space <id пространства> (список: node scripts/admin.mjs list)');
  const ref = db.collection('spaces').doc(id);
  if (!(await ref.get()).exists) fail(`Пространства «${id}» нет`);
  return ref;
}
async function setAdmin(e) {
  const ref = db.collection('admins').doc(e);
  const old = await ref.get();
  if (!old.exists) await ref.set({ email: e, addedAt: FieldValue.serverTimestamp() });
  return !old.exists;
}

if (cmd === 'create-space') {
  const name = opt('name');
  if (!name || name.length > 100) fail('Укажите --name (до 100 знаков)');
  const ed = opt('email') ? email() : '';
  const ref = opt('id') ? db.collection('spaces').doc(opt('id')) : db.collection('spaces').doc();
  const batch = db.batch();
  batch.create(ref, {
    name, settings: SPACE_DEFAULTS,
    createdAt: FieldValue.serverTimestamp(), createdBy: 'admin-script',
  });
  if (ed) batch.create(ref.collection('members').doc(ed), {
    email: ed, role: 'editor', ...names(),
    addedBy: 'admin-script', addedAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
  console.log(`Пространство «${name}» создано: ${ref.id}.` + (ed ? ` Редактор: ${ed}` : ''));
} else if (cmd === 'set-member') {
  const ref = await spaceRef();
  const e = email();
  const role = opt('role');
  if (!ROLES.includes(role)) fail(`Роль — одна из: ${ROLES.join(', ')} (админ всей формы — команда set-admin)`);
  const m = ref.collection('members').doc(e);
  const old = await m.get();
  await m.set({
    email: e, role, ...names(),
    ...(old.exists ? {} : { addedBy: 'admin-script', addedAt: FieldValue.serverTimestamp() }),
  }, { merge: true });
  console.log(`${old.exists ? 'Изменён' : 'Добавлен'} участник ${e}: ${role}`);
} else if (cmd === 'remove-member') {
  const ref = await spaceRef();
  const e = email();
  const m = ref.collection('members').doc(e);
  if (!(await m.get()).exists) fail(`Участника ${e} нет`);
  await m.delete();
  console.log(`Участник ${e} удалён`);
} else if (cmd === 'set-admin') {
  const e = email();
  console.log((await setAdmin(e)) ? `${e} теперь админ всей формы` : `${e} уже админ`);
} else if (cmd === 'remove-admin') {
  const e = email();
  const ref = db.collection('admins').doc(e);
  if (!(await ref.get()).exists) fail(`${e} не админ`);
  await ref.delete();
  console.log(`${e} больше не админ`);
} else if (cmd === 'migrate-8') {
  if (opt('email')) {
    const e = email();
    console.log((await setAdmin(e)) ? `Админ всей формы: ${e}` : `Админ всей формы: ${e} (уже был)`);
  }
  let roles = 0, sums = 0, orphans = 0;
  for (const s of (await db.collection('spaces').get()).docs) {
    for (const m of (await s.ref.collection('members').where('role', '==', 'admin').get()).docs) {
      await m.ref.update({ role: 'editor' });
      roles++;
      console.log(`${s.id}: ${m.id} — роль admin → editor`);
    }
    const sermons = await s.ref.collection('sermons').get();
    const ids = new Set();
    let batch = db.batch(), n = 0;
    for (const d of sermons.docs) {
      ids.add(d.id);
      batch.set(s.ref.collection('summaries').doc(d.id), summaryOf(d.data()));
      sums++;
      if (++n === 400) { await batch.commit(); batch = db.batch(); n = 0; }
    }
    for (const d of (await s.ref.collection('summaries').get()).docs) {
      if (!ids.has(d.id)) { batch.delete(d.ref); orphans++; if (++n === 400) { await batch.commit(); batch = db.batch(); n = 0; } }
    }
    if (n) await batch.commit();
  }
  console.log(`Готово. Роль admin → editor: ${roles}; сводок записано: ${sums}; лишних сводок удалено: ${orphans}`);
} else if (cmd === 'purge-trash') {
  const days = opt('days') ? Number(opt('days')) : 30;
  if (!Number.isFinite(days) || days < 1 || days > 3650) fail('--days — число дней от 1 до 3650');
  const dry = !!a['dry-run'];
  const cutoff = new Date(Date.now() - days * 86400000);
  let gone = 0;
  for (const s of (await db.collection('spaces').get()).docs) {
    const old = await s.ref.collection('sermons').where('deletedAt', '<', cutoff).get();
    for (const d of old.docs) {
      const x = d.data(), when = x.deletedAt.toDate().toISOString().slice(0, 10);
      console.log(`${s.id}/${d.id} — в корзине с ${when}` + (dry ? ' (только проверка, не удалён)' : ''));
      if (dry) continue;
      if (typeof x.shareKey === 'string' && x.shareKey) await db.collection('shares').doc(x.shareKey).delete();   // нет снимка — delete и так ничего не делает
      const batch = db.batch();
      for (const v of (await d.ref.collection('versions').get()).docs) batch.delete(v.ref);   // история сохранений (этап 9.7)
      for (const r of await d.ref.collection('slideImages').listDocuments()) batch.delete(r);   // картинки слайдов (этап 10.9.1), без скачивания
      batch.delete(d.ref.collection('editor').doc('state'));
      batch.delete(s.ref.collection('summaries').doc(d.id));
      batch.delete(d.ref);
      await batch.commit();
      gone++;
    }
  }
  console.log(dry ? 'Проверка закончена, ничего не удалено' : `Корзина: удалено насовсем ${gone} (дольше ${days} дн.)`);

  // «Сироты» (этап 10.9.1): картинку загрузили, а слайд потом убрали или картинку заменили. Нужна, пока на неё ссылается
  // конспект или его история (из истории конспект можно вернуть). Свежие не трогаем: блок со ссылкой мог ещё не сохраниться.
  const hours = opt('orphan-hours') ? Number(opt('orphan-hours')) : 24;
  if (!Number.isFinite(hours) || hours < 0 || hours > 24 * 365) fail('--orphan-hours — число часов от 0 до 8760');
  const fresh = Date.now() - hours * 3600000;
  // у «Картинки» с этапа 10.9.2 картинки — в списке слоёв блока (layers[].imageId); старые блоки — imageId у самого блока
  const refsOf = (blocks, set) => (Array.isArray(blocks) ? blocks : []).forEach((x) => {
    if (x && typeof x.imageId === 'string') set.add(x.imageId);
    if (x && Array.isArray(x.layers)) x.layers.forEach((l) => { if (l && typeof l.imageId === 'string') set.add(l.imageId); });
  });
  let orphans = 0;
  for (const s of (await db.collection('spaces').get()).docs) {
    for (const sr of await s.ref.collection('sermons').listDocuments()) {   // и стёртые конспекты, у которых что-то осталось внутри
      const pics = await sr.collection('slideImages').select('updatedAt').get();   // без самих картинок
      if (pics.empty) continue;
      const used = new Set(), snap = await sr.get();
      if (snap.exists) {
        refsOf(snap.get('blocks'), used);
        refsOf([snap.get('settings.customSplashImage')], used);   // картинка своей заставки (этап 10.9.1.1) лежит в настройках конспекта
        for (const v of (await sr.collection('versions').select('blocks', 'settings').get()).docs){ refsOf(v.get('blocks'), used); refsOf([v.get('settings.customSplashImage')], used); }
      }
      for (const p of pics.docs) {
        const at = p.get('updatedAt');
        if (used.has(p.id) || (at && at.toMillis && at.toMillis() > fresh)) continue;
        console.log(`${s.id}/${sr.id}: картинка ${p.id} — ни в конспекте, ни в истории` + (dry ? ' (только проверка, не удалена)' : ''));
        if (!dry) await p.ref.delete();
        orphans++;
      }
    }
  }
  console.log(dry ? `Картинок без слайда: ${orphans}` : `Картинок без слайда удалено: ${orphans}`);

  // «Конспекты» (этап 11.2): корзина — со сводкой и картинками; потом картинки, на которые не ссылается ни одна строка
  // (в том числе у стёртых конспектов)
  let olGone = 0, olOrphans = 0;
  for (const sp of await db.collection('spaces').listDocuments()) {
    for (const d of (await sp.collection('outlines').where('deletedAt', '<', cutoff).get()).docs) {
      console.log(`${sp.id}/${d.id} — конспект в корзине с ${d.get('deletedAt').toDate().toISOString().slice(0, 10)}` + (dry ? ' (только проверка, не удалён)' : ''));
      if (dry) continue;
      const batch = db.batch();
      for (const r of await d.ref.collection('images').listDocuments()) batch.delete(r);
      batch.delete(sp.collection('outlineSums').doc(d.id));
      batch.delete(d.ref);
      await batch.commit();
      olGone++;
    }
    for (const or of await sp.collection('outlines').listDocuments()) {
      const pics = await or.collection('images').select('updatedAt').get();
      if (pics.empty) continue;
      const used = new Set();
      ((await or.get()).get('rows') || []).forEach((r) => { if (r && typeof r.imageId === 'string') used.add(r.imageId); });
      for (const p of pics.docs) {
        const at = p.get('updatedAt');
        if (used.has(p.id) || (at && at.toMillis && at.toMillis() > fresh)) continue;
        console.log(`${sp.id}/${or.id}: картинка ${p.id} — ни в одной строке конспекта` + (dry ? ' (только проверка, не удалена)' : ''));
        if (!dry) await p.ref.delete();
        olOrphans++;
      }
    }
  }
  console.log(dry ? `Картинок без строки: ${olOrphans}` : `Конспектов удалено насовсем: ${olGone}, картинок без строки: ${olOrphans}`);

  // Фон заставки серий (этап 10.9.3): spaces/{s}/seriesImages нужна, пока на неё ссылается серия (config/series, series[id].splash.imageId).
  // Форма стирает прежнюю картинку сама после «Сохранить»; здесь — то, что не стёрлось (обрыв связи, закрытая вкладка, удалённое пространство)
  let serOrphans = 0;
  for (const sp of await db.collection('spaces').listDocuments()) {   // и удалённые пространства, у которых что-то осталось внутри
    const pics = await sp.collection('seriesImages').select('updatedAt').get();
    if (pics.empty) continue;
    const used = new Set(), ser = await sp.collection('config').doc('series').get();
    const map = (ser.exists && ser.get('series')) || {};
    Object.values(map).forEach((x) => { if (x && x.splash && typeof x.splash.imageId === 'string') used.add(x.splash.imageId); });
    for (const p of pics.docs) {
      const at = p.get('updatedAt');
      if (used.has(p.id) || (at && at.toMillis && at.toMillis() > fresh)) continue;
      console.log(`${sp.id}: картинка фона серии ${p.id} — ни у одной серии` + (dry ? ' (только проверка, не удалена)' : ''));
      if (!dry) await p.ref.delete();
      serOrphans++;
    }
  }
  console.log(dry ? `Картинок фона без серии: ${serOrphans}` : `Картинок фона без серии удалено: ${serOrphans}`);
} else if (cmd === 'list') {
  const admins = await db.collection('admins').get();
  console.log('Админы всей формы: ' + (admins.empty ? 'нет' : admins.docs.map((d) => d.id).join(', ')));
  const spaces = await db.collection('spaces').get();
  if (spaces.empty) console.log('Пространств пока нет');
  for (const s of spaces.docs) {
    const members = await s.ref.collection('members').get();
    const sermons = await s.ref.collection('sermons').count().get();
    console.log(`\n${s.id} — ${s.get('name')} (проповедей: ${sermons.data().count})`);
    for (const m of members.docs) {
      const d = m.data();
      console.log(`  ${d.role.padEnd(8)} ${d.email || '(без почты)'}  ${[d.firstName, d.lastName].filter(Boolean).join(' ')}`);
    }
  }
} else {
  fail('Команда: create-space | set-member | remove-member | set-admin | remove-admin | migrate-8 | purge-trash | list (подробности в начале файла)');
}
