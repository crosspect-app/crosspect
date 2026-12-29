'use strict';

/* ========= Меню под слайдом (этап 11.9) =========
   Под выбранным слайдом — только вид: размер, расстояния, выравнивание, рамка, расположение, картинки. Слова и их оформление — на листе.
   Строка меню — uBar(…), в ней uBtn (кнопка), uStep (− 100 % +), uSeg (выбор одного из нескольких).
   У тезиса и Писания слайд состоит из частей. Нажали на часть — меню правит только её (partPick — её номер в parts / items),
   нажали мимо — снова весь слайд. Рамка вокруг выбранной части лежит поверх слайда и в JPEG не попадает.
   Поля вида — необязательные, без них слайд идёт за «Настройками слайдов»:
     тезис, цитата:  lead — между строками, %;
     Писание:        look = { scale, lead, frame, tr } у слайда, look = { scale, align, frame } у места (model.js, normLook). */
let partPick = -1;
const U_SVG = p => '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
const U_LEAD = U_SVG('<path d="M11 6h9M11 12h9M11 18h9M5 5v14M2.800 7.500 5 5l2.200 2.500M2.800 16.500 5 19l2.200-2.500"/>'), U_SIZE = U_SVG('<path d="M5 7V5h14v2M12 5v14M9 19h6"/>');
const uBar = (...kids) => h('div', { class:'ub', role:'toolbar' }, kids);
const uSep = () => h('span', { class:'ub-sep' });
const uBtn = (label, title, fn, o) => h('button', { type:'button', class:'ub-b ' + ((o && o.cls) || '') + (o && o.on ? ' on' : ''), title, 'aria-label':title, 'aria-pressed':o && 'on' in o ? String(!!o.on) : null,
  disabled:readOnly() || (o && o.off) ? true : null, onclick:fn }, label);
/* Размер, расстояние: get() и set(v) — в процентах; шаг — 5 */
function uStep(name, svg, get, set, min, max, cls){
  const val = h('span', { class:'ub-v' }), minus = uBtn('−', name + ': меньше', () => go(-5)), plus = uBtn('+', name + ': больше', () => go(5));
  const show = () => { const v = get(); val.textContent = v + ' %'; minus.disabled = readOnly() || v <= min; plus.disabled = readOnly() || v >= max; };
  const go = d => { const v = get(); set(Math.max(min, Math.min(max, d > 0 ? Math.floor(v / 5) * 5 + 5 : Math.ceil(v / 5) * 5 - 5))); show(); };
  show();
  return h('div', { class:'ub-st ' + (cls || ''), role:'group', 'aria-label':name, title:name }, h('span', { class:'ub-i', html:svg }), minus, val, plus);
}
const uSeg = (cls, list, cur, fn) => h('div', { class:'ub-g ' + cls }, list.map(([v, icn, t]) => uBtn(ic(icn), t, () => fn(v), { on:v === cur, cls:'ub-ic' })));
const U_ALIGN = [['left', 'alignl', 'По левому краю'], ['center', 'alignc', 'По центру'], ['right', 'alignr', 'По правому краю']];
const U_VALIGN = [['top', 'vtop', 'Прижать к верху'], ['center', 'vmid', 'По центру по вертикали'], ['bottom', 'vbot', 'Прижать к низу']];

/* ----- Общее у вида ----- */
const LEAD = { min:70, max:150 }, SCR_SCALE = { min:50, max:150 };
const leadOf = v => { v = Math.round(+v); return v >= LEAD.min && v <= LEAD.max ? v : 100; };
/* Поправить вид слайда и перерисовать меню: b — блок (у отрывка — весь отрывок) */
function uSet(b, fn){ if (readOnly()) return; fn(); change(); rerender(b); }
/* Ползунки и − + меню не пересобирают: кнопка под мышью остаётся */
function uLive(b, fn){ if (readOnly()) return; fn(); change(); if (b.type === 'scripture') unitsOf(b).forEach(schedulePreview); else updateCounter(b); }
const uKeep = (o, k, v, dflt) => { if (v === dflt) delete o[k]; else o[k] = v; };
const uLead = b => uStep('Между строками', U_LEAD, () => leadOf(b.lead), v => uLive(b, () => uKeep(b, 'lead', v, 100)), LEAD.min, LEAD.max, 'ub-lead');

/* ----- Тезис ----- */
function underThesis(b){
  const parts = b.parts, p = parts[partPick] || null, R = scaleRange('thesis'), txt = parts.filter(x => x.kind === 'text'), on = p ? (p.kind === 'text' ? [p] : []) : txt;
  const sc = x => Math.min(R.max, Math.max(R.min, Math.round(+x.scale || 100)));
  const same = (k, d) => { const v = on.length ? on[0][k] || d : d; return on.every(x => (x[k] || d) === v) ? v : ''; };
  const kids = [];
  if (on.length) kids.push(uStep('Размер', U_SIZE, () => sc(on[0]), v => uLive(b, () => on.forEach(x => { x.scale = v; })), R.min, R.max, 'ub-size'));
  if (!p) kids.push(uLead(b));
  if (on.length) kids.push(uSep(), uSeg('ub-al', U_ALIGN, same('align', 'center'), v => uSet(b, () => on.forEach(x => { x.align = v; }))));
  if (!p) kids.push(uSep(), uSeg('ub-va', U_VALIGN, b.valign || 'center', v => uSet(b, () => { b.valign = v; })));
  if (on.length){ const fr = on.every(x => x.frame); kids.push(uSep(), uBtn('Рамка', 'Рамка пунктиром', () => uSet(b, () => on.forEach(x => { x.frame = !fr; })), { on:fr, cls:'ub-fr' })); }
  const done = () => { syncThesisText(b); syncAutoName(b); };
  if (p) kids.push(uSep(), ...uOrder(b, parts, done));
  else kids.push(uSep(), uBtn(ic('textplus'), 'Добавить текст', () => { uSet(b, () => { parts.push(newThesisPart()); done(); }); }, { cls:'ub-ic ub-add' }));
  return [uBar(...kids)];
}
/* Выбранную часть — выше, ниже, убрать */
function uOrder(b, list, done){
  const i = partPick, mv = d => uSet(b, () => { const [x] = list.splice(i, 1); list.splice(i + d, 0, x); partPick = i + d; if (done) done(); });
  return [uBtn(ic('layup'), 'Выше', () => mv(-1), { off:i < 1, cls:'ub-ic' }), uBtn(ic('laydown'), 'Ниже', () => mv(1), { off:i >= list.length - 1, cls:'ub-ic' }),
    uBtn(ic('trash'), 'Убрать со слайда', () => uSet(b, () => { list.splice(i, 1); partPick = -1; if (done) done(); }), { off:list.length < 2, cls:'ub-ic ub-del' })];
}

/* ----- Писание ----- */
const lookScale = o => { const v = o && o.look ? Math.round(+o.look.scale) : 100; return v >= SCR_SCALE.min && v <= SCR_SCALE.max ? v : 100; };
const lookSet = (o, k, v, dflt) => { const l = Object.assign({}, o.look); uKeep(l, k, v, dflt); if (Object.keys(l).length) o.look = l; else delete o.look; };
/* Рамка и подпись перевода: своё у места, своё у слайда, иначе — как в «Настройках слайдов» */
const scrFrame = (b, it) => it && it.look && typeof it.look.frame === 'boolean' ? it.look.frame : b.look && typeof b.look.frame === 'boolean' ? b.look.frame : versesCfg().frame;
const scrTr = b => b.look && typeof b.look.tr === 'boolean' ? b.look.tr : versesCfg().showTr;
const scrAlign = it => it && it.look && it.look.align ? it.look.align : versesCfg().align;
function underScripture(u){
  const b = srcOf(u), V = versesCfg(), items = b.items, p = items[partPick] || null, kids = [];
  if (p){
    if (p.kind === 'text'){
      const R = scaleRange('scrText');
      kids.push(uStep('Размер', U_SIZE, () => Math.min(R.max, Math.max(R.min, Math.round(+p.scale || 100))), v => uLive(b, () => { p.scale = v; }), R.min, R.max, 'ub-size'), uSep(),
        uSeg('ub-al', U_ALIGN, p.align || 'center', v => uSet(b, () => { p.align = v; })));
    } else if (p.kind === 'scripture'){
      const fr = scrFrame(b, p);
      kids.push(uStep('Размер', U_SIZE, () => lookScale(p), v => uLive(b, () => lookSet(p, 'scale', v, 100)), SCR_SCALE.min, SCR_SCALE.max, 'ub-size'), uSep(),
        uSeg('ub-al', U_ALIGN, scrAlign(p), v => uSet(b, () => lookSet(p, 'align', v, V.align))), uSep(),
        uBtn('Рамка', 'Рамка пунктиром', () => uSet(b, () => lookSet(p, 'frame', !fr, scrFrame(b, null))), { on:fr, cls:'ub-fr' }));
    }
    if (items.length > 1) kids.push(kids.length ? uSep() : null, ...uOrder(b, items));
    return [uBar(...kids)];
  }
  const places = items.filter(it => it.kind === 'scripture'), fr = places.length ? places.every(it => scrFrame(b, it)) : scrFrame(b, null), tr = scrTr(b);
  kids.push(uStep('Размер', U_SIZE, () => lookScale(b), v => uLive(b, () => lookSet(b, 'scale', v, 100)), SCR_SCALE.min, SCR_SCALE.max, 'ub-size'),
    uStep('Между строками', U_LEAD, () => leadOf(b.look && b.look.lead), v => uLive(b, () => lookSet(b, 'lead', v, 100)), LEAD.min, LEAD.max, 'ub-lead'), uSep(),
    uBtn('Рамка', 'Рамка пунктиром', () => uSet(b, () => { places.forEach(it => lookSet(it, 'frame', undefined, undefined)); lookSet(b, 'frame', !fr, V.frame); }), { on:fr, cls:'ub-fr' }),
    uBtn('Перевод', 'Название перевода на слайде', () => uSet(b, () => lookSet(b, 'tr', !tr, V.showTr)), { on:tr, cls:'ub-tr' }));
  const rows = [uBar(...kids)], more = underSplit(b);
  if (more.length) rows.push(uBar(...more));
  return rows;
}
/* Отрывок по слайдам: сколько стихов на слайде или целиком; «Вручную» — щелчком между стихами на листе */
function underSplit(b){
  const it = splitItem(b), out = [], n = it ? (it.verses || []).length : 0, on = isSplit(b);
  if (n > 1){
    const byV = on && b.split.mode === 'verses', per = Math.max(1, (b.split && b.split.per) || suggestPer(b, SQUEEZE[b.id]));
    const set = (m, k) => { partPick = -1; uSet(b, () => setSplitMode(b, m, k)); };
    out.push(uBtn('По стихам', 'Разделить: по нескольку стихов на слайде', () => { if (!byV) set('verses', Math.min(n - 1, per)); }, { on:byV, cls:'ub-split' }));
    if (byV) out.push(h('div', { class:'ub-st ub-per', role:'group', 'aria-label':'Стихов на слайде', title:'Стихов на слайде' }, uBtn('−', 'Меньше стихов на слайде', () => set('verses', per - 1), { off:per <= 1 }),
      h('span', { class:'ub-v', text:String(per) }), uBtn('+', 'Больше стихов на слайде', () => set('verses', per + 1), { off:per >= n - 1 })));
    if (on) out.push(uBtn('Целиком', 'Убрать деление', () => set('whole'), { cls:'ub-whole' }));
  }
  if (!on && b.items.some(x => x.kind === 'scripture' && (x.manual || x.sel.length))) out.push(out.length ? uSep() : null, uBtn([ic('arrow'), 'Продолжить на новом слайде'], 'Следующий стих — новым слайдом', () => continueScripture(b), { cls:'ub-next' }));
  return out.filter(Boolean);
}

/* ----- Цитата ----- */
function underQuote(b){
  const ro = readOnly(), half = b.half === 'left' || b.half === 'right', tb = b.textBox || { ha:'center', va:'center' }, R = scaleRange('quote');
  const place = h('div', { class:'q-places', role:'group', 'aria-label':'Место текста' }, [['left', 'Текст слева'], ['full', 'Во всю ширину'], ['right', 'Текст справа']].map(([v, t]) =>
    h('button', { type:'button', class:'q-place q-place-' + v + ((b.half || 'full') === v ? ' on' : ''), 'data-v':v, title:t, 'aria-label':t, 'aria-pressed':String((b.half || 'full') === v), disabled:ro ? true : null,
      onclick:() => { if ((b.half || 'full') === v) return; photoHalfSwitch(b, v); textBoxHalfSwitch(b, v); uSet(b, () => { b.half = v; }); } },
      h('span', { class:'q-mini-t' }), v !== 'full' ? h('span', { class:'q-mini-p' }) : null)));
  const rows = [uBar(uStep('Размер', U_SIZE, () => blkScale(b), v => uLive(b, () => { b.scale = v; }), R.min, R.max, 'ub-size'), uLead(b), uSep(),
    uBtn('Рамка', 'Рамка пунктиром', () => uSet(b, () => { b.frame = !b.frame; }), { on:!!b.frame, cls:'ub-fr q-frame' }), uSep(), place)];
  if (half) rows.push(uBar(uSeg('ub-al q-ha', U_ALIGN, tb.ha, v => tbSet(b, x => { x.ha = v; })), uSep(), uSeg('ub-va q-va', U_VALIGN, tb.va, v => tbSet(b, x => { x.va = v; })), uSep(),
    b.textBox ? null : halfWidthRow(b),
    uBtn(ic('fit'), 'Выровнять по свободному месту', () => tbFitFree(b), { cls:'ub-ic tb-fit' }), b.textBox ? uBtn(ic('undo'), 'Текст — на место по умолчанию', () => tbReset(b), { cls:'ub-ic tb-reset' }) : null));
  rows.push(half && b.photo ? h('section', { class:'grp grp-photo ub-card' }, h('div', { class:'grp-head' }, 'Фото', h('button', { type:'button', class:'btn small au-bank', disabled:ro ? true : null, onclick:() => openPhotoPick(b, false) }, 'Другой человек'), photoHideSwitch(b)), photoPanel(b))
    : uBar(uBtn([ic('image'), 'Фото автора'], 'Выбрать фото из фотобанка', () => openPhotoPick(b, false), { cls:'au-bank' })));
  return rows;
}

/* ----- Заставка: настройки одни на все заставки проповеди ----- */
function underSplash(b){
  const box = h('div', { class:'own-splash' });
  const all = () => {
    refreshSplash(); state.blocks.forEach(x => { if (x.type === 'splash') refreshThumb(x); });
    const u = curBlock(), bar = stageEl && stageEl.querySelector('.stage-bar'); if (bar && u) bar.replaceWith(stageBar(u, slideNums()[u.id]));   // кнопка «JPEG» у своей заставки неактивна
    splashPanelRefresh();   // строка «на фоне серии» (этап 10.9.3) появляется и пропадает
  };
  const fill = () => {
    const mode = splashOwnMode(), make = mode !== 'full';
    if (make) splashMakeMode = mode;   // вернуться из «Загрузить» к тому же фону
    const seg = (cls, items, cur, set) => h('div', { class:'ub-g ' + cls, role:'group' }, items.map(([k, t]) => uBtn(t, t, () => set(k), { on:k === cur, cls:'sm-' + k })));
    const setMode = m => { if (m === splashOwnMode()) return; if (m !== 'full') splashMakeMode = m; splashModeSet(m, all); fill(); };
    const kids = [];
    if (make){
      const part = (cls, label, on, set, step) => h('div', { class:'spl-row ' + cls + (on ? '' : ' off') }, uBtn(label, label, () => { if (readOnly()) return; set(!on); change(); all(); fill(); }, { on }), step);
      const R = scaleRange('splash');
      kids.push(uBar(part('spl-title', 'Название', splashTitleOn(b), v => { if (v) delete state.settings.splashTitle; else state.settings.splashTitle = false; },
          uStep('Размер названия', U_SIZE, splashScale, v => { state.settings.splash = v; change(); all(); }, R.min, R.max)), uSep(),
        part('spl-foot', 'Имя и дата', splashFootOn(b), v => { state.settings.splashFoot = v; },
          uStep('Размер имени и даты', U_SIZE, () => splashFootScale(), v => { uKeep(state.settings, 'splashFootSize', v, 100); change(); all(); }, SPLASH_FOOT_MIN, SPLASH_FOOT_MAX))));
    }
    kids.push(uBar(seg('splash-kind', [['make', 'Создать заставку'], ['full', 'Загрузить заставку']], make ? 'make' : 'full', k => setMode(k === 'full' ? 'full' : splashMakeMode)),
      make ? uSep() : null, make ? seg('splash-mode', [['normal', 'Текущий фон'], ['bg', 'Свой фон']], mode, setMode) : null));
    kids.push(splashPanel(all));   // картинка: «Загрузить · Заменить · Удалить», затемнение (этап 9.6, 10.9.1.1, 10.9.2.1)
    box.replaceChildren(...kids);
  };
  fill();
  return box;
}

/* ----- Меню слайда целиком ----- */
function underRows(u){
  switch (u.type){
    case 'thesis': return underThesis(u);
    case 'scripture': return underScripture(u);
    case 'quote': return underQuote(u);
    case 'image': return [picPanel(u)];
    case 'splash': return [underSplash(u)];
  }
  return [];
}
/* От чего зависит состав меню: поменялось не отсюда (на листе) — меню собирается заново (slides.js, syncSide) */
function underKey(u){
  const b = srcOf(u);
  if (b.type === 'thesis') return b.parts.map(p => [p.kind, p.align, p.frame, p.scale].join(':')).join(',') + b.valign + b.lead;
  if (b.type === 'scripture') return JSON.stringify([b.look, b.split && [b.split.mode, b.split.per], b.items.map(it => [it.kind, it.look, it.align, it.scale, (it.verses || []).length > 1, !!(it.sel || []).length])]);
  if (b.type === 'splash'){ const s = state.settings; return JSON.stringify([s.splash, s.splashTitle, s.splashFoot, s.splashFootSize, s.splashMode, s.splashDim, s.customSplashImage]); }
  if (b.type === 'image') return JSON.stringify([b.mode, (b.layers || []).map(l => [l.id, l.kind, l.imageId, l.text])]);
  if (b.type === 'quote') return JSON.stringify([b.scale, b.lead, b.half, b.halfW, b.frame, b.textBox, !!b.photo, b.photo && b.photo.id, b.photo && b.photo.off]);
  return '';
}

/* ----- Выбрать часть прямо на слайде ----- */
const partsOn = u => !!u && !readOnly() && (u.type === 'thesis' || (u.type === 'scripture' && !isPart(u)));
/* Прямоугольник части в долях слайда: части помечены data-i (preview.js) */
function partRect(sl, i){
  const els = [...sl.querySelectorAll('[data-i="' + i + '"]')]; if (!els.length) return null;
  const q = sl.getBoundingClientRect(), r = els.map(x => x.getBoundingClientRect());
  const l = Math.min(...r.map(x => x.left)), t = Math.min(...r.map(x => x.top)), R = Math.max(...r.map(x => x.right)), B = Math.max(...r.map(x => x.bottom));
  return { l:l - q.left, t:t - q.top, w:R - l, h:B - t };
}
function partAt(sl, e){
  let best = -1, d0 = 14;   // линия тонкая: рядом — тоже она
  new Set([...sl.querySelectorAll('[data-i]')].map(x => +x.dataset.i)).forEach(i => {
    const r = partRect(sl, i), q = sl.getBoundingClientRect(), x = e.clientX - q.left, y = e.clientY - q.top; if (!r) return;
    const d = Math.max(r.l - x, x - r.l - r.w, r.t - y, y - r.t - r.h, 0); if (d < d0){ d0 = d; best = i; }
  });
  return best;
}
/* Рамка выбранной части и части под мышью; зовёт runPreview после раскладки */
function paintParts(){
  const u = curBlock(), box = stageEl && stageEl.querySelector('.stage-slide'), sl = box && box.querySelector('.sl'); if (!box) return;
  const on = !!sl && partsOn(u); box.classList.toggle('pk-on', on);
  let m = box.querySelector(':scope > .pk'); if (on && partPick >= (u.parts || u.items).length) partPick = -1;
  const r = on && partPick >= 0 && partRect(sl, partPick);
  if (!r){ if (m) m.remove(); return; }
  if (!m) box.append(m = h('div', { class:'pk', 'aria-hidden':'true' }));
  Object.assign(m.style, { left:r.l - 5 + 'px', top:r.t - 5 + 'px', width:r.w + 10 + 'px', height:r.h + 10 + 'px' });
}
function pickPart(i){
  if (i === partPick) i = -1;   // ещё раз по той же части — снова весь слайд
  partPick = i; paintParts(); renderSide();
}
mainEl.addEventListener('click', e => {
  const box = e.target.closest && e.target.closest('.stage-slide.pk-on'), u = box && curBlock(); if (!box || !partsOn(u)) return;
  const i = partAt(box.querySelector('.sl'), e); if (i !== partPick || i >= 0) pickPart(i);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && partPick >= 0 && inSlides() && !document.querySelector('.overlay.open, .dd-list')){ partPick = -1; paintParts(); renderSide(); } });
