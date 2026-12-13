#!/usr/bin/env python3
"""Синопсис Евангелий (этап 20.7.10): data/syn-src/harmony.txt → data/syn/syn.json.

Источник пишется руками: периоды и события по порядку гармонии А. Т. Робертсона (1922, общественное достояние),
названия свои, места в Синодальной нумерации (в Евангелиях она совпадает с KJV). Скрипт проверяет:
  - каждое место есть в Синодальном (data/bible/ru — собрать: python3 tools/bible_data.py --only ru);
  - каждый стих Мф, Мк, Лк, Ин попал ровно в одно событие (иначе — список пропусков и повторов, выход с ошибкой).
Внутри события тексты выравниваются по смыслу — строками: стихи разных Евангелий в одной строке говорят об одном.
Сходство стихов — по общим словам греческого текста (леммы MACULA из data/orig, редкие слова весят больше),
выравнивание — как у последовательностей (динамическое программирование, ходы 1–1 … 2–3 и пропуски):
сначала строки по первому из Мк, Мф, Лк, Ин, к ним по очереди присоединяются остальные.

Выход: {"periods": [название], "themes": [[буква, название]],
        "events": [{"n": название, "p": № периода, "g": "буквы тем", "r": [[[гл, ст, гл, ст]…] × 4 (Мф, Мк, Лк, Ин)],
                    "rows": [[[стихи Мф], [Мк], [Лк], [Ин]]…]}]}  — стих записан числом гл·1000 + ст.
Запуск: python3 tools/syn_data.py  (≈2 с)
"""
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'data' / 'syn-src' / 'harmony.txt'
OUT = ROOT / 'data' / 'syn'
SYN = ROOT / 'data' / 'bible' / 'ru'
ORIG = ROOT / 'data' / 'orig'
GOSPELS = [40, 41, 42, 43]
THEMES = [['m', 'Чудеса'], ['p', 'Притчи'], ['t', 'Учение'], ['d', 'Споры'], ['e', 'Встречи']]

# выравнивание: порог сходства и штраф за склейку нескольких стихов в одну пару
THRESH = 0.22
MERGE_PENALTY = 0.03
STOP_POS = {'det', 'conj', 'prep', 'pron', 'ptcl'}
FREQ_CAP = 1000   # слова чаще (εἰμί, λέγω, αὐτός…) не считаются


def parse_refs(s, counts, where):
    """«10:1,5-42; 11:1», «8:31-9:1» → список стихов (гл, ст) по порядку"""
    out = []
    s = s.strip()
    if not s:
        return out
    for part in s.split(';'):
        part = part.strip()
        m = re.fullmatch(r'(\d+):(.+)', part)
        if not m:
            raise SystemExit(f'{where}: не понял место «{part}»')
        c = int(m.group(1))
        for piece in m.group(2).split(','):
            piece = piece.strip()
            m2 = re.fullmatch(r'(\d+)(?:-(?:(\d+):)?(\d+))?', piece)
            if not m2:
                raise SystemExit(f'{where}: не понял место «{part}»')
            v1 = int(m2.group(1))
            c2 = int(m2.group(2)) if m2.group(2) else c
            v2 = int(m2.group(3)) if m2.group(3) else (v1 if not m2.group(2) else None)
            if v2 is None:
                v2 = v1
            cc, vv = c, v1
            while True:
                if cc not in counts or not 1 <= vv <= counts[cc]:
                    raise SystemExit(f'{where}: стиха {cc}:{vv} нет в Синодальном')
                out.append((cc, vv))
                if (cc, vv) == (c2, v2):
                    break
                vv += 1
                if vv > counts[cc]:
                    cc, vv = cc + 1, 1
                if cc > c2 + 1:
                    raise SystemExit(f'{where}: странный отрезок «{piece}»')
            c = c2
    return out


def ranges(vs):
    """Стихи по порядку → [[гл, ст, гл, ст]] (подряд идущие слиты)"""
    out = []
    for c, v in vs:
        if out and ((out[-1][2] == c and out[-1][3] + 1 == v) or (out[-1][2] + 1 == c and v == 1)):
            out[-1][2], out[-1][3] = c, v
        else:
            out.append([c, v, c, v])
    return out


def parse(counts):
    periods, events = [], []
    for ln, line in enumerate(SRC.read_text('utf-8').splitlines(), 1):
        line = line.rstrip()
        if not line or line.startswith('#'):
            continue
        if line.startswith('=='):
            periods.append(line[2:].strip())
            continue
        cols = [x.strip() for x in line.split('|')]
        if len(cols) != 6:
            raise SystemExit(f'строка {ln}: нужно 6 частей через «|», а их {len(cols)}')
        if not periods:
            raise SystemExit(f'строка {ln}: событие до первого периода')
        name, refs, tags = cols[0], cols[1:5], cols[5].split()
        bad = [t for t in tags if t not in dict(THEMES)]
        if bad:
            raise SystemExit(f'строка {ln}: неизвестная тема {bad}')
        vs = [parse_refs(r, counts[g], f'строка {ln} ({name})') for r, g in zip(refs, GOSPELS)]
        if not any(vs):
            raise SystemExit(f'строка {ln}: у события нет мест')
        events.append({'n': name, 'p': len(periods) - 1, 'g': ''.join(tags), 'vs': vs})
    return periods, events


def check_cover(events, counts):
    problems = []
    for gi, g in enumerate(GOSPELS):
        seen = {}
        for e in events:
            for cv in e['vs'][gi]:
                seen.setdefault(cv, []).append(e['n'])
        for c in sorted(counts[g]):
            for v in range(1, counts[g][c] + 1):
                who = seen.get((c, v), [])
                if not who:
                    problems.append(f'{g} {c}:{v} — нет ни в одном событии')
                elif len(who) > 1:
                    problems.append(f'{g} {c}:{v} — в нескольких: {", ".join(who)}')
    return problems


# ---------- выравнивание по смыслу ----------
class Words:
    def __init__(self):
        lex = json.loads((ORIG / 'lex-g.json').read_text('utf-8'))
        self.w = {}
        for i, row in enumerate(lex):
            cnt, pos = row[4], row[5]
            if pos in STOP_POS or cnt > FREQ_CAP or cnt < 1:
                continue
            self.w[i] = math.log(20000 / (cnt + 1))
        self.books = {g: json.loads((ORIG / f'b{g}.json').read_text('utf-8')) for g in GOSPELS}
        self.cache = {}

    def verse(self, g, cv):
        k = (g, cv)
        if k not in self.cache:
            book = self.books[g]
            keys = book.get('_inv')
            if keys is None:
                inv = {}
                for vk in book['v']:
                    for sk in (book.get('s', {}).get(vk) or [vk]):
                        inv.setdefault(sk, []).append(vk)
                book['_inv'] = keys = inv
            lem = set()
            for vk in keys.get(f'{cv[0]}:{cv[1]}', []):
                for word in book['v'][vk]:
                    for part in word[3]:
                        if part[0] in self.w:
                            lem.add(part[0])
            self.cache[k] = frozenset(lem)
        return self.cache[k]

    def weight(self, s):
        return sum(self.w[x] for x in s)

    def sim(self, a, b):
        if not a or not b:
            return 0.0
        both = a & b
        if not both:
            return 0.0
        c, wa, wb = self.weight(both), self.weight(a), self.weight(b)
        s = (c / math.sqrt(wa * wb) + c / min(wa, wb)) / 2   # косинус и вхождение короткого в длинный
        # одно общее слово у длинных стихов — скорее совпадение (Мф 4:8 и Лк 4:13: «диавол»)
        return s / 2 if len(both) < 2 and max(len(a), len(b)) > 2 else s


def row_sim(W, row, lem):
    """Сходство группы стихов с уже собранной строкой: лучшее по Евангелиям строки"""
    best = 0.0
    for gi, vs in enumerate(row):
        if vs:
            s = W.sim(frozenset().union(*(W.verse(GOSPELS[gi], cv) for cv in vs)), lem)
            best = max(best, s)
    return best


def align_one(W, rows, gi, seq):
    """Присоединить стихи одного Евангелия (seq) к строкам rows: ходы 1–1 … 2–3 и пропуски, порядок сохраняется"""
    lem = [W.verse(GOSPELS[gi], cv) for cv in seq]
    R, N = len(rows), len(seq)
    NEG = -1e9
    best = [[NEG] * (N + 1) for _ in range(R + 1)]
    back = [[None] * (N + 1) for _ in range(R + 1)]
    best[0][0] = 0.0
    for i in range(R + 1):
        for j in range(N + 1):
            cur = best[i][j]
            if cur == NEG:
                continue
            if i < R and cur > best[i + 1][j]:
                best[i + 1][j], back[i + 1][j] = cur, ('row', i, j)
            if j < N and cur > best[i][j + 1]:
                best[i][j + 1], back[i][j + 1] = cur, ('verse', i, j)
            for a in (1, 2):
                if i + a > R:
                    break
                merged = [sum((rows[i + k][x] for k in range(a)), []) for x in range(4)]
                for b in (1, 2, 3):
                    if j + b > N:
                        break
                    s = row_sim(W, merged, frozenset().union(*lem[j:j + b]))
                    if s <= THRESH:
                        continue
                    sc = cur + s - THRESH - MERGE_PENALTY * (a + b - 2)
                    if sc > best[i + a][j + b]:
                        best[i + a][j + b], back[i + a][j + b] = sc, ('match', i, j, a, b)
    steps, i, j = [], R, N
    while (i, j) != (0, 0):
        st = back[i][j]
        steps.append(st)
        i, j = st[1], st[2]
    steps.reverse()
    new = []
    for st in steps:
        if st[0] == 'row':
            new.append(rows[st[1]])
        elif st[0] == 'verse':
            r = [[] for _ in range(4)]
            r[gi] = [seq[st[2]]]
            new.append(r)
        else:
            _, i0, j0, a, b = st
            r = [sum((rows[i0 + k][x] for k in range(a)), []) for x in range(4)]
            r[gi] = list(seq[j0:j0 + b])
            new.append(r)
    return new


def align_event(W, vs):
    order = [1, 0, 2, 3]   # Мк, Мф, Лк, Ин
    present = [gi for gi in order if vs[gi]]
    first = present[0]
    rows = [[[cv] if gi == first else [] for gi in range(4)] for cv in vs[first]]
    for gi in present[1:]:
        rows = align_one(W, rows, gi, vs[gi])
    # уточнение: каждое Евангелие по очереди вынимается и присоединяется заново к строкам остальных
    for _ in range(2 if len(present) > 2 else 0):
        for gi in present:
            rest = [[[] if x == gi else r[x] for x in range(4)] for r in rows]
            rest = [r for r in rest if any(r)]
            rows = align_one(W, rest, gi, vs[gi])
    return rows


def main():
    if not (SYN / 'index.json').exists():
        sys.exit('Нет data/bible/ru: сначала python3 tools/bible_data.py --only ru')
    idx = json.loads((SYN / 'index.json').read_text('utf-8'))['books']
    counts = {g: {c: n for c, n in idx[str(g)]} for g in GOSPELS}
    periods, events = parse(counts)
    problems = check_cover(events, counts)
    if problems:
        print('\n'.join(problems[:80]))
        sys.exit(f'Синопсис: {len(problems)} стихов без события или в нескольких (выше)')
    W = Words()
    out = []
    for e in events:
        rows = align_event(W, e['vs'])
        out.append({'n': e['n'], 'p': e['p'], 'g': e['g'],
                    'r': [ranges(v) for v in e['vs']],
                    'rows': [[[c * 1000 + v for c, v in cell] for cell in r] for r in rows]})
    OUT.mkdir(parents=True, exist_ok=True)
    data = {'periods': periods, 'themes': THEMES, 'events': out}
    (OUT / 'syn.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', 'utf-8')
    multi = sum(1 for e in out if sum(1 for r in e['r'] if r) > 1)
    print(f'Синопсис: {len(periods)} периодов, {len(out)} событий ({multi} у нескольких евангелистов) → data/syn/syn.json')


if __name__ == '__main__':
    main()
