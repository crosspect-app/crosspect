'use strict';

/* ========= Библия: нумерация стихов в разных переводах (этап 20.7.2) =========
   Переводы нумеруют по-разному: Псалом 22 Синодального — это 23-й в KJV, надписание псалма где-то считают стихом,
   Рим 14:24–26 у одних — это 16:25–27 у других, в Иоиле и Малахии по-разному делят главы.
   Всё переводится через «западную» нумерацию (KJV): стих основного перевода → западный → стих другого.
   Какая схема у перевода, видно по числу стихов в его index.json, списков по переводам нет. Адрес места: [глава, стих]. */

/* Стихов в каждом псалме по западной нумерации (как в KJV), без надписаний */
const WEST_PS = [6,12,8,8,12,10,17,9,20,18,7,8,6,7,5,11,15,50,14,9,13,31,6,10,22,12,14,9,11,12,24,11,22,22,28,12,40,22,13,17,13,11,5,26,17,11,9,14,20,23,19,9,6,7,23,13,11,11,17,12,8,12,11,10,13,20,7,35,36,5,24,20,28,23,10,12,20,72,13,19,16,8,18,12,13,17,7,18,52,17,16,15,5,23,11,13,12,9,9,5,8,28,22,35,45,48,43,13,31,7,10,10,9,8,18,19,2,29,176,7,8,9,4,8,5,6,5,6,8,8,3,18,3,3,21,26,9,8,24,13,10,7,12,15,21,10,20,14,9,6];

const vCount = (idx, b, c) => { const x = (idx[b] || []).find(r => r[0] === c); return x ? x[1] : 0; };
const lxxPsalms = idx => vCount(idx, 19, 9) > 30;   // 9-й и 10-й псалмы — один (синодальная нумерация)

/* Псалмы, где одна нумерация делит или склеивает псалмы другой. [синодальный псалом, с, по, западный псалом, первый стих] */
const PS_JOINS = [
  [9, 1, 21, 9, 1], [9, 22, 39, 10, 1],
  [113, 1, 8, 114, 1], [113, 9, 26, 115, 1],
  [114, 1, 9, 116, 1], [115, 1, 10, 116, 10],
  [146, 1, 11, 147, 1], [147, 1, 9, 147, 12]
];
/* Номер псалма без склеек: синодальный ↔ западный */
const psWest = p => (p >= 10 && p <= 112) || (p >= 116 && p <= 145) ? p + 1 : p;
const psLxx = w => (w >= 11 && w <= 113) || (w >= 117 && w <= 146) ? w - 1 : w;
/* Сколько стихов занимает надписание: на столько перевод длиннее западного псалма */
const titleShift = (idx, p, w) => { const n = vCount(idx, 19, p) - WEST_PS[w - 1]; return n === 1 || n === 2 ? n : 0; };

/* Позиция в западном псалме: 1 и дальше — стихи, 0 и −1 — надписание. В переводе без счёта надписания
   первый стих занимает и их, поэтому в переводе со счётом покажутся все три строки */
const psSpan = (w, pos) => pos === 1 ? [[w, -1], [w, 0], [w, 1]] : [[w, pos]];

function psToWest(idx, c, v){
  if (lxxPsalms(idx)){
    const j = PS_JOINS.find(r => r[0] === c && v >= r[1] && v <= r[2]);
    if (j) return [[j[3], j[4] + (v - j[1]) - (j[3] === 9 ? 1 : 0)]];   // 9:1 — надписание; с 9:22 начинается западный 10-й, у него надписания нет
    const w = psWest(c), k = titleShift(idx, c, w);
    return k ? [[w, v - k]] : psSpan(w, v);
  }
  const k = titleShift(idx, c, c);
  return k ? [[c, v - k]] : psSpan(c, v);
}
function psFromWest(idx, w, pos){
  if (!lxxPsalms(idx)) return [[w, Math.max(1, pos + titleShift(idx, w, w))]];
  if (w === 9) return [[9, Math.max(1, pos + 1)]];
  const at = Math.max(1, pos);
  const j = PS_JOINS.find(r => r[3] === w && at >= r[4] && at <= r[4] + (r[2] - r[1]));
  if (j) return [[j[0], j[1] + (at - j[4])]];
  const p = psLxx(w);
  return [[p, Math.max(1, pos + titleShift(idx, p, w))]];
}

/* Иоиль: западные 2:28–32 и 3:1–21 */
const joelKind = idx => vCount(idx, 29, 2) !== 27 ? 'west' : vCount(idx, 29, 3) === 26 ? 'long3' : 'heb';
/* Малахия: западная 4:1–6 — это 3:19–24 */
const malHeb = idx => vCount(idx, 39, 3) >= 23;
/* Рим: славословие в конце 14-й главы вместо 16:25–27 */
const romDox14 = idx => vCount(idx, 45, 14) === 26;

function toWest(idx, b, c, v){
  if (b === 19) return psToWest(idx, c, v);
  if (b === 45 && c === 14 && v >= 24 && romDox14(idx)) return [[16, v + 1]];
  if (b === 29){
    const k = joelKind(idx);
    if (k === 'long3' && c === 3) return v <= 5 ? [[2, v + 27]] : [[3, v - 5]];
    if (k === 'heb' && c === 3) return [[2, v + 27]];
    if (k === 'heb' && c === 4) return [[3, v]];
  }
  if (b === 39 && c === 3 && v >= 19 && malHeb(idx)) return [[4, v - 18]];
  return [[c, v]];
}
function fromWest(idx, b, c, v){
  if (b === 19) return psFromWest(idx, c, v);
  if (b === 45 && c === 16 && v >= 25 && romDox14(idx)) return [[14, v - 1]];
  if (b === 29){
    const k = joelKind(idx);
    if (k !== 'west' && c === 2 && v >= 28) return [[3, v - 27]];
    if (k === 'long3' && c === 3) return [[3, v + 5]];
    if (k === 'heb' && c === 3) return [[4, v]];
  }
  if (b === 39 && c === 4 && malHeb(idx)) return [[3, v + 18]];
  return [[c, v]];
}

/* Стихи места (глава c, стихи vs перевода с index from) в переводе с index to: { refs:[[глава, стих]], shaky }.
   shaky — в этой главе у переводов разное число стихов, а причину мы не знаем: номера могут не совпасть */
function mapVerses(from, to, b, c, vs){
  const refs = [], seen = new Set(), west = [];
  vs.forEach(v => toWest(from, b, c, v).forEach(([wc, wv]) => {
    west.push([wc, wv]);
    fromWest(to, b, wc, wv).forEach(r => { const k = r[0] + ':' + r[1]; if (!seen.has(k)){ seen.add(k); refs.push(r); } });
  }));
  let shaky = false;
  const special = b === 19 || b === 29 || (b === 39 && malHeb(from) !== malHeb(to)) || (b === 45 && romDox14(from) !== romDox14(to));
  if (!special && refs.length) shaky = vCount(from, b, c) !== vCount(to, b, refs[0][0]);
  return { refs, shaky };
}

/* ----- Надписания псалмов (этап 20.7.4) ----- */
/* Сколько первых стихов псалма c (в нумерации перевода) — надписание: 0 — перевод его не нумерует */
function titleVerses(idx, c){
  if (lxxPsalms(idx)){
    if (c === 9) return 1;
    if (PS_JOINS.some(r => r[0] === c)) return 0;
    return titleShift(idx, c, psWest(c));
  }
  return titleShift(idx, c, c);
}
/* Стих v псалма c — надписание в переводе from, а перевод to надписание не нумерует: { c: псалом в to, first: первая строка надписания }.
   Иначе null — стих сопоставляется как обычно (mapVerses) */
function titleGap(from, to, c, v){
  const k = titleVerses(from, c);
  if (!k || v > k) return null;
  const [w, pos] = psToWest(from, c, v)[0];
  const [tc] = psFromWest(to, w, pos)[0];
  if (titleVerses(to, tc)) return null;
  return { c:tc, first:v === 1 || (c === 9 && lxxPsalms(from)) };
}
