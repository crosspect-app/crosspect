'use strict';

/* ========= «Конспекты»: список, новый конспект, корзина (этап 11.2) =========
   Список — свои конспекты из всех пространств, где человеку открыты «Конспекты» (слушатели — ol-app.js, OL.lists).
   Корзина — #trash: вернуть или удалить навсегда; через OL_TRASH_DAYS дней её чистит служебный скрипт (cloud/scripts/admin.mjs purge-trash). */
const OL_TRASH_DAYS = 30;

/* Неотправленные правки (нет связи) видны и в списке: название, дата и статус — из черновика */
const olAll = () => [].concat(...OL.lists.values()).map(o => { const d = !o.deletedAt && OL_SYNC.draftOf(o.space, o.id); return d ? Object.assign({}, o, { title:d.title, date:d.date, status:d.status, unsent:OL_SYNC.stuck(o.space, o.id) }) : o; });
/* Ближайшие сверху: по дате проповеди от поздней к ранней, при равной — последние правки. open — открытый конспект: он новее сводки */
const olList = open => olAll().map(o => open && open.id === o.id && open.space === o.space ? Object.assign({}, o, { title:open.title, date:open.date, status:open.status }) : o).filter(o => !o.deletedAt).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
const olTrashList = () => olAll().filter(o => o.deletedAt).sort((a, b) => b.deletedAt - a.deletedAt);
const olSpaceName = id => (OL.spaces.find(x => x.id === id) || {}).name || '';
const olHref = o => '#o=' + encodeURIComponent(o.id) + '&sp=' + encodeURIComponent(o.space);
const olChip = o => h('span', { class:'chip ' + o.status, text:OL_STATUS[o.status] });

function listScreen(){
  const list = olList(), gone = olTrashList().length;
  return h('main', { class:'page' },
    h('div', { class:'top' }, h('h1', { text:'Конспекты' }), h('div', { class:'sp' }),
      gone ? h('a', { class:'btn ghost', href:'#trash' }, ic('trash'), 'Корзина · ' + gone) : null,
      h('button', { type:'button', class:'btn primary', id:'new', onclick:openNew }, ic('plus'), 'Новый конспект')),
    OL.listError ? h('div', { class:'msg' }, h('p', { role:'alert', text:OL.listError }), h('button', { type:'button', class:'btn', onclick:listenLists }, 'Повторить')) : null,
    listReady() ? list.length ? h('ul', { class:'list' }, list.map(listRow)) : OL.listError ? null : h('p', { class:'msg', text:'Конспектов пока нет' })
      : h('p', { class:'msg', role:'status', text:'Загружаю…' }));
}
function listRow(o){
  return h('li', { 'data-id':o.id },
    h('a', { class:'row-a' + (OL.spaces.length > 1 ? ' has-sp' : ''), href:olHref(o) },
      h('span', { class:'r-t', text:olTitle(o) }), h('span', { class:'r-d', text:olDay(o.date) + (o.unsent ? ' · не\u00a0отправлен' : '') }),
      OL.spaces.length > 1 ? h('span', { class:'r-sp', text:olSpaceName(o.space) }) : null, olChip(o)),
    h('button', { type:'button', class:'icon', 'aria-label':'В корзину: ' + olTitle(o), onclick:() => toTrash(o) }, ic('trash')));
}

/* ----- Корзина ----- */
async function toTrash(o){
  try { await AUTH.api.trashOutline(o.space, o.id); toast('«' + olTitle(o) + '» в\u00a0корзине', 'Вернуть', () => fromTrash(o)); }
  catch(e){ toast(olExplain(e)); }
}
async function fromTrash(o){
  try { await AUTH.api.restoreOutline(o.space, o.id); toast('«' + olTitle(o) + '» снова в\u00a0списке'); }
  catch(e){ toast(olExplain(e)); }
}
function purge(o){
  const err = h('p', { class:'err', role:'alert' });
  const yes = h('button', { type:'button', class:'btn danger', onclick:async () => {
    yes.disabled = true; err.textContent = '';
    try { await AUTH.api.removeOutline(o.space, o.id); OL_SYNC.forget(o.space, o.id); d.close(); }
    catch(e){ err.textContent = olExplain(e); yes.disabled = false; }
  } }, 'Удалить навсегда');
  const no = h('button', { type:'button', class:'btn', onclick:() => d.close() }, 'Отмена');
  const d = openDialog('Удалить «' + olTitle(o) + '» навсегда?', h('p', { text:'Вернуть этот конспект будет нельзя.' }), err, h('div', { class:'foot' }, no, yes));
  no.focus();
}
function trashScreen(){
  const list = olTrashList();
  return h('main', { class:'page' },
    h('div', { class:'top' }, h('a', { class:'icon', href:'#', 'aria-label':'К списку конспектов' }, ic('back')), h('h1', { text:'Корзина' })),
    listReady() ? list.length ? h('ul', { class:'list' }, list.map(o => h('li', { class:'t-row', 'data-id':o.id },
      h('div', { class:'t-info' }, h('span', { class:'r-t', text:olTitle(o) }),
        h('span', { class:'r-d', text:[olDay(o.date), 'удалится ' + trashDay(o.deletedAt)].filter(Boolean).join(' · ') })),
      h('button', { type:'button', class:'btn', onclick:() => fromTrash(o) }, 'Восстановить'),
      h('button', { type:'button', class:'btn danger', onclick:() => purge(o) }, 'Удалить навсегда')))) : h('p', { class:'msg', text:'Корзина пуста' })
      : h('p', { class:'msg', role:'status', text:'Загружаю…' }));
}
const trashDay = ms => new Date(Math.max(Date.now(), ms + OL_TRASH_DAYS * 86400000)).toLocaleDateString('ru-RU', { day:'numeric', month:'long' });

/* ----- Новый конспект: название и дата обязательны; имя и фамилия — из «Людей». Нет их там (админ, не заполнены) — поля в окне ----- */
function openNew(){
  const err = h('p', { class:'err', role:'alert' });
  const title = h('input', { type:'text', name:'title', maxlength:'300', autocomplete:'off', enterkeyhint:'done' });
  const m = { date:nextSunday() };
  const last = LS.get('swp-space'), space = OL.spaces.find(x => x.id === last) || OL.spaces[0];
  const sel = OL.spaces.length > 1 ? h('select', { name:'space', onchange:() => names() },
    OL.spaces.map(x => h('option', { value:x.id, selected:x === space, text:x.name || x.id }))) : null;
  const first = h('input', { type:'text', name:'first', maxlength:'100', autocomplete:'given-name' }), sur = h('input', { type:'text', name:'last', maxlength:'100', autocomplete:'family-name' });
  const field = (label, el) => h('label', { class:'fld' }, h('span', { text:label }), el);
  const who = h('div', { class:'two' }, field('Имя', first), field('Фамилия', sur));
  const cur = () => sel ? OL.spaces.find(x => x.id === sel.value) : space;
  const names = () => { who.hidden = !!olName(cur()); };
  names();
  const ok = h('button', { type:'submit', class:'btn primary' }, 'Создать');
  const bad = (el, text) => { err.textContent = text; el.focus(); };
  const form = h('form', { novalidate:true, onsubmit:async e => {
    e.preventDefault();
    if (ok.disabled) return;
    err.textContent = '';
    const t = title.value.trim(), sp = cur();
    if (!t) return bad(title, 'Укажите название');
    const n = olName(sp) ? sp : { firstName:first.value.trim(), lastName:sur.value.trim() };
    if (!olName(n)) return bad(first, 'Укажите имя и фамилию');
    ok.disabled = true;
    try {
      const id = await AUTH.api.createOutline(sp.id, AUTH.user, { title:t, date:m.date, firstName:n.firstName, lastName:n.lastName, rows:olNewRows() });
      LS.set('swp-space', sp.id);
      d.close();
      location.hash = olHref({ id, space:sp.id });
    } catch(ex){ err.textContent = olExplain(ex); ok.disabled = false; }
  } }, field('Название', title), dateField(m, () => {}), sel ? field('Пространство', sel) : null, who, err,
    h('div', { class:'foot' }, h('button', { type:'button', class:'btn', onclick:() => d.close() }, 'Отмена'), ok));
  const d = openDialog('Новый конспект', form);
  title.focus();
}
