'use strict';

/* ========= Дата: ближайшие воскресенья и календарь =========
   Общее для формы («О проповеди») и «Конспектов» (этап 11.5): dateField — поле с кнопками, datePop — те же кнопки во всплывающем окне,
   calendarPop — календарь. Вид — css/calendar.css. Страница задаёт CAL.taken — занятые даты — и CAL.has — подпись к точке. */
const CAL = { taken:() => new Set(), has:'уже есть презентация', tips:true };   // tips — подсказки у стрелок месяца
const isoOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dateOf = s => { const x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return x ? new Date(+x[1], +x[2] - 1, +x[3]) : null; };
function sundaysAhead(n){
  const d = dateOf(nextSunday()), out = [];
  for (let i = 0; i < n; i++){ out.push(isoOf(d)); d.setDate(d.getDate() + 7); }
  return out;
}
/* «Вс, 15 ноября» */
function fmtDay(s){
  const d = dateOf(s); if (!d) return '';
  const t = d.toLocaleDateString('ru-RU', { weekday:'short', day:'numeric', month:'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
/* «Вс, 15 ноября», в другом году — с годом */
function rowDateLabel(iso){
  const t = fmtDay(iso); if (!t) return '';
  return iso.slice(0, 4) === String(new Date().getFullYear()) ? t : t + ' ' + iso.slice(0, 4);
}
/* Кнопки: три ближайших воскресенья, выбранная другая дата, «Другая дата…» */
function dateChips(cur, pick, openOther){
  const suns = sundaysAhead(3);
  const chip = (iso, label, small) => h('button', { type:'button', class:'chip date-chip' + (iso === cur ? ' on' : ''), 'aria-pressed':String(iso === cur),
    onclick:() => pick(iso) }, label, small ? h('small', { text:small }) : null);
  const other = h('button', { type:'button', class:'chip date-other', 'aria-haspopup':'dialog', onclick:() => openOther(other) }, ic('calendar'), 'Другая дата…');
  return h('div', { class:'date-chips', role:'group', 'aria-label':'Дата' },
    suns.map((iso, i) => chip(iso, fmtDay(iso), i === 0 ? 'ближайшее' : '')),
    cur && !suns.includes(cur) ? chip(cur, rowDateLabel(cur)) : null, other);
}
function dateField(m, upd){
  const wrap = h('div', { class:'field date-field' });
  const set = iso => { m.date = iso; upd(); draw(); };
  const draw = () => {
    wrap.innerHTML = '';
    wrap.append(h('span', { class:'lbl', text:'Дата' }), dateChips(m.date || '', set, other => calendarPop(other, m.date, iso => { set(iso); const on = wrap.querySelector('.on'); if (on) on.focus({ preventScroll:true }); })));
  };
  draw();
  return wrap;
}

/* ----- Всплывающее окно ----- */
let calEl = null;
function closeCalendar(){ if (calEl){ calEl.remove(); calEl = null; } }
/* Под кнопкой, а не помещается — над ней; всегда внутри видимой части экрана. Открыли с клавиатурой — она прячется, и окно встаёт на место заново */
function calPlace(){
  if (!calEl || !calEl._at || !calEl._at.isConnected) return;
  const v = window.visualViewport, zoom = v && Math.abs(v.scale - 1) > 0.01, top = v && !zoom ? Math.max(0, v.offsetTop) : 0, bottom = v && !zoom ? top + v.height : innerHeight;
  const r = calEl._at.getBoundingClientRect(), hgt = calEl.offsetHeight, below = r.bottom + 8;
  calEl.style.left = Math.max(8, Math.min(innerWidth - calEl.offsetWidth - 8, r.left)) + 'px';
  calEl.style.top = Math.max(top + 8, below + hgt <= bottom - 8 ? below : Math.min(bottom - hgt - 8, r.top - hgt - 8)) + 'px';
}
window.addEventListener('resize', calPlace);
if (window.visualViewport) visualViewport.addEventListener('resize', calPlace);
function calShow(el, anchor){
  const a = document.activeElement;
  if (a && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName))) a.blur();   // клавиатура телефона
  calEl = el; el._at = anchor;
  (anchor.closest('dialog') || document.body).append(el);   // окно <dialog> лежит поверх страницы: календарь — внутри него
  calPlace();
  setTimeout(() => {
    const away = e => { if (calEl !== el){ document.removeEventListener('pointerdown', away, true); return; } if (!el.contains(e.target) && !anchor.contains(e.target)){ closeCalendar(); document.removeEventListener('pointerdown', away, true); } };
    document.addEventListener('pointerdown', away, true);
  }, 0);
}
/* Кнопки выбора даты под anchor; «Другая дата…» — на их месте календарь */
function datePop(anchor, value, pick){
  if (calEl){ closeCalendar(); return; }
  const el = h('div', { class:'cal date-pop', role:'dialog', 'aria-label':'Дата' },
    dateChips(value || '', iso => { closeCalendar(); pick(iso); anchor.focus({ preventScroll:true }); }, () => { closeCalendar(); calendarPop(anchor, value, pick); }));
  calShow(el, anchor);
  (el.querySelector('.on') || el.querySelector('button')).focus({ preventScroll:true });
}
/* Календарь: Unbounded в заголовке, воскресенья жёлтым, сегодня — в рамке, выбранный день — жёлтый,
   точка — на эту дату уже есть конспект. Внизу «Ближайшее воскресенье» и «Сегодня». Esc и щелчок мимо — закрыть */
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
function calendarPop(anchor, value, pick){
  if (calEl){ closeCalendar(); return; }
  const today = isoOf(new Date()), taken = CAL.taken();
  const sel = dateOf(value) || dateOf(nextSunday());
  let y = sel.getFullYear(), mo = sel.getMonth();
  const done = iso => { closeCalendar(); if (anchor.isConnected) anchor.focus({ preventScroll:true }); pick(iso); };
  const el = h('div', { class:'cal', role:'dialog', 'aria-label':'Календарь' });
  const nav = (icon, label, k) => { const b = iconBtn(icon, label, () => shift(k)); if (!CAL.tips) b.removeAttribute('title'); return b; };
  const shift = k => { mo += k; if (mo < 0){ mo = 11; y--; } if (mo > 11){ mo = 0; y++; } draw(); calPlace(); };
  const draw = () => {
    el.innerHTML = '';
    const first = new Date(y, mo, 1), start = new Date(y, mo, 1 - ((first.getDay() + 6) % 7));   // неделя с понедельника
    const days = [];
    for (let i = 0; i < 42; i++){
      const d = new Date(start); d.setDate(start.getDate() + i);
      if (i >= 35 && d.getMonth() !== mo) break;
      const iso = isoOf(d), out = d.getMonth() !== mo, sun = d.getDay() === 0;
      days.push(h('button', { type:'button', class:'d' + (out ? ' out' : '') + (sun ? ' sun' : '') + (iso === today ? ' today' : '') + (iso === value ? ' sel' : '') + (taken.has(iso) ? ' has' : ''),
        'aria-label':fmtDay(iso) + (taken.has(iso) ? ', ' + CAL.has : ''), 'aria-pressed':String(iso === value), onclick:() => done(iso) }, String(d.getDate())));
    }
    el.append(
      h('div', { class:'cal-h' }, h('span', { text:MONTHS[mo] + ' ' + y }),
        h('span', { class:'cal-nav' }, nav('back', 'Предыдущий месяц', -1), nav('next', 'Следующий месяц', 1))),
      h('div', { class:'cal-g' }, ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(w => h('span', { class:'wd' + (w === 'Вс' ? ' sun' : ''), text:w })), days),
      h('div', { class:'cal-f' },
        h('button', { type:'button', class:'chip', onclick:() => done(nextSunday()) }, 'Ближайшее воскресенье'),
        h('button', { type:'button', class:'chip', onclick:() => done(today) }, 'Сегодня')));
    if (taken.size) el.append(h('div', { class:'cal-legend' }, h('i'), CAL.has));
  };
  draw();
  calShow(el, anchor);
  const sb = el.querySelector('.d.sel') || el.querySelector('.d.today') || el.querySelector('.d');
  if (sb) sb.focus({ preventScroll:true });
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !calEl) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const at = calEl._at; closeCalendar();
  if (at && at.isConnected) at.focus({ preventScroll:true });
}, true);
