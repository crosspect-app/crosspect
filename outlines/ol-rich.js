'use strict';

/* ========= Оформление внутри строки (этап 11.6) =========
   Рядом с текстом строки лежит m — строка той же длины: знак — сумма отметок своей буквы в 32-й системе (RICH). Оформления нет — m пустая.
   Поэтому резать и склеивать оформленный текст так же просто, как обычный. Теги — те же, что пропускает sanitize (js/util.js):
     richRead(узел)          → { text, m }    из поля на листе: и то, что вставил сам браузер (strong, em, font-weight…)
     richParse(html)         → { text, m }    <br> — \n
     richHTML(text, m, br)   → html           br — чем станет \n (по умолчанию <br>); тег не переходит через перенос строки
     richPart(x, a, b), richGlue(x, y, …), richTrim(x, начало, конец)    куски { text, m } */
const RICH = { b:1, i:2, u:4, mark:8, up:16 };
const RICH_TAGS = [['mark', '<mark>', '</mark>'], ['up', '<span class="up">', '</span>'], ['b', '<b>', '</b>'], ['i', '<i>', '</i>'], ['u', '<u>', '</u>']];
const richBits = s => parseInt(s || '0', 32) || 0;
const richNorm = m => /[^0]/.test(m) ? m : '';

function richRead(root){
  let text = '', m = '';
  const put = (s, k) => { s = s.replace(/\u00a0/g, ' ').replace(/[\u200b\u00ad]/g, ''); text += s; for (const c of s) m += (c === '\n' ? '0' : k.toString(32)).repeat(c.length); };
  (function walk(p, k){
    p.childNodes.forEach(n => {
      if (n.nodeType === 3){ put(n.data, k); return; }
      if (n.nodeType !== 1) return;
      const t = n.nodeName;
      if (t === 'BR'){ put('\n', 0); return; }
      let q = k;
      if (t === 'B' || t === 'STRONG') q |= 1; else if (t === 'I' || t === 'EM') q |= 2; else if (t === 'U') q |= 4; else if (t === 'MARK') q |= 8;
      if (n.classList.contains('up')) q |= 16;
      const st = n.getAttribute('style');
      if (st){ if (/font-weight:\s*(bold|[7-9]00)/.test(st)) q |= 1; if (/italic/.test(st)) q |= 2; if (/underline/.test(st)) q |= 4; }
      walk(n, q);
    });
  })(root, 0);
  return { text, m:richNorm(m) };
}
function richParse(html){
  if (!html) return { text:'', m:'' };
  const t = document.createElement('template'); t.innerHTML = String(html);
  return richRead(t.content);
}
function richHTML(text, m, br){
  br = br === undefined ? '<br>' : br;
  if (!m) return esc(text).replace(/\n/g, br);
  let out = '', run = '', open = [];
  const flush = () => { out += esc(run); run = ''; };
  const turn = k => {
    let i = 0; while (i < open.length && (k & RICH[open[i][0]])) i++;
    const add = RICH_TAGS.filter(t => (k & RICH[t[0]]) && !open.slice(0, i).includes(t));
    if (i === open.length && !add.length) return;
    flush();
    while (open.length > i) out += open.pop()[2];
    add.forEach(t => { out += t[1]; open.push(t); });
  };
  for (let i = 0; i < text.length; i++){
    if (text[i] === '\n'){ turn(0); flush(); out += br; } else { turn(richBits(m[i])); run += text[i]; }
  }
  turn(0); flush();
  return out;
}
const richPart = (x, a, b) => ({ text:x.text.slice(a, b), m:richNorm((x.m || '').slice(a, b)) });
const richGlue = (...a) => ({ text:a.map(x => x.text).join(''), m:richNorm(a.map(x => (x.m || '').padEnd(x.text.length, '0')).join('')) });
function richTrim(x, from, to){
  let a = 0, b = x.text.length;
  if (from) while (a < b && /\s/.test(x.text[a])) a++;
  if (to) while (b > a && /\s/.test(x.text[b - 1])) b--;
  return a || b < x.text.length ? richPart(x, a, b) : x;
}
