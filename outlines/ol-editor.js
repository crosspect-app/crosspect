'use strict';

/* ========= «Конспекты»: лист конспекта (этап 11.2 — просмотр, редактор — этап 11.3) =========
   Единственная точка входа для листа. ol-app.js зовёт её сам, шапку (назад, статус) и загрузку держит у себя:
     OL_EDITOR.open(host, o, ctx)  открыть конспект o (normOutline) в пустом элементе host. ctx: { api, user, mine } —
                                   mine: свой ли конспект; чужой («Готово», видят редактор и админ) только читают
     OL_EDITOR.update(o)           пришла новая версия из облака (в том числе своя запись): o.rev вырос
     OL_EDITOR.close()             уходят с конспекта: дописать несохранённое
   Для сохранения — ctx.api.saveOutline(o.space, o, base) (js/cloud-api.mjs), для картинок — putOutlineImage и outlineImage. */
const OL_EDITOR = {
  host:null, ctx:null, pics:{},
  open(host, o, ctx){ this.host = host; this.ctx = ctx; this.update(o); },
  update(o){
    if (!this.host) return;
    this.host.replaceChildren(h('div', { class:'doc' },
      h('h1', { class:'doc-t', text:olTitle(o) }),
      h('p', { class:'doc-sub', text:[olDay(o.date), olName(o)].filter(Boolean).join(' · ') }),
      o.rows.map(r => this.row(o, r))));
  },
  close(){
    Object.values(this.pics).forEach(p => p.then(u => { if (u) URL.revokeObjectURL(u); }, () => {}));
    this.host = this.ctx = null; this.pics = {};
  },
  row(o, r){
    const line = (cls, text) => text ? h('p', { class:cls, text }) : null;
    if (r.type === 'text') return h('p', { class:'ln', text:r.text });
    const body = r.type === 'splash' ? line('ln-b', 'Заставка')
      : r.type === 'scripture' ? [line('ln-b', olRef(r)), r.verses.map(v => h('p', { class:'ln-v' }, h('i', { text:v.num }), v.text))]
      : r.type === 'quote' ? [line('', r.text), r.first || r.last ? h('p', { class:'ln-who' }, r.first ? r.first + ' ' : '', h('b', { text:r.last })) : null]
      : r.type === 'image' ? [line('', r.text), r.imageId ? this.pic(o, r) : null]
      : line(r.type === 'thesis' ? 'ln-b' : '', r.text || '');
    return h('div', { class:'ln box' + (r.type === 'note' ? ' nt' : ''), 'data-type':r.type }, body);
  },
  pic(o, r){
    const img = h('img', { class:'ln-pic', alt:r.text || r.file || 'Картинка', width:r.w || null, height:r.h || null });
    const p = this.pics[r.imageId] = this.pics[r.imageId] || this.ctx.api.outlineImage(o.space, o.id, r.imageId)
      .then(x => x ? URL.createObjectURL(new Blob([x.bytes], { type:imgMime(x.bytes) })) : '');
    p.then(u => { if (u) img.src = u; else img.replaceWith(h('p', { text:r.file || 'Картинка' })); }, () => { delete this.pics[r.imageId]; });
    return img;
  }
};
