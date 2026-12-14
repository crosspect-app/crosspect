#!/usr/bin/env python3
"""«Анализ → Предложение» (этап 20.7.11): части предложения по синтаксическим деревьям MACULA.

Источник — деревья lowfat тех же версий MACULA Greek (Nestle 1904) и MACULA Hebrew (WLC), что и у tools/orig_data.py
(CC BY 4.0, docs/LICENSES.md). Скачиваются git'ом в --src (≈100 МБ греческих и ≈400 МБ еврейских XML), в репозиторий не кладутся.
Нужны готовые data/orig/b<книга>.json и morph-h.json: слова дерева привязываются к словам подстрочника.

Запуск: python3 tools/sent_data.py [--src ~/.cache/crosspect-sent] [--out data/orig] [--only 43,1]   (≈1–2 мин)

Выход — data/orig/s<книга>.json: {"l": "g"|"h", "v": {"глава:стих": [строка, …]}}
  строка = [глубина, роль блока-родителя ("" у верхних), [блок, …]] — строки по порядку чтения, вложенные — сразу после своей;
  блок = [роль, [слово, …], "слова Синодального"], слово — номер слова стиха в b<книга>.json (у еврейского — слово·8 + часть).
Роли: s v vc o o2 io p adv aux — как у MACULA; pp — еврейское «слово с предлогом»; cj — союз (связка); x — служебное слово без роли.
Устройство — docs/arch/bible.md, раздел «Предложение».
"""
import argparse, collections, json, os, re, subprocess, sys, unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import orig_data  # noqa: E402

COMMIT = {lang: re.search(r'/([0-9a-f]{40})/', orig_data.SOURCES[k][0]).group(1) for lang, k in (('g', 'greek'), ('h', 'hebrew'))}
REPO = {'g': ('https://github.com/Clear-Bible/macula-greek', 'Nestle1904/lowfat'),
        'h': ('https://github.com/Clear-Bible/macula-hebrew', 'WLC/lowfat')}

ROLES = {'s', 'v', 'vc', 'o', 'o2', 'io', 'p', 'adv', 'pp', 'aux'}
LINK = {'cj', 'x'}                                      # не «настоящие» части: союз и служебное слово
CONJ_WORD = {'conj', 'cj'}
RU_CONJ = {'и', 'а', 'но', 'да', 'же', 'или', 'ибо', 'то'}
MAX_LEAF_PART = 8


def fetch(src: Path, lang):
    """Деревья нужной версии: неглубокий git без лишних файлов. Уже скачанные не трогаем."""
    url, sub = REPO[lang]
    d = src / ('greek' if lang == 'g' else 'hebrew')
    if (d / sub).is_dir() and any((d / sub).glob('*.xml')):
        return d / sub
    d.mkdir(parents=True, exist_ok=True)
    git = lambda *a: subprocess.run(['git', '-C', str(d), '-c', 'gc.auto=0', *a], check=True, stdout=subprocess.DEVNULL)
    if not (d / '.git').exists():
        git('init', '-q')
        git('remote', 'add', 'origin', url)
    print('скачиваю деревья', lang, file=sys.stderr)
    git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', COMMIT[lang])
    git('sparse-checkout', 'set', '--no-cone', sub + '/*.xml')
    git('checkout', '-q', 'FETCH_HEAD')
    return d / sub


def nfc(s):
    return unicodedata.normalize('NFC', s or '')


def strip_marks(s):
    """Сравнение текста дерева и подстрочника: без ударений, огласовок и знаков препинания."""
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c)[0] == 'L')


# ---------- слово дерева → слово подстрочника ----------

def ref_parts(w):
    """'JHN 19:30!3' → ('JHN', '19:30', 3)."""
    bk, rest = w.get('ref').split(' ')
    vk, n = rest.split('!')
    return bk, vk, int(re.sub(r'\D', '', n) or 0)


def leaf_map(words_of_verse, lang):
    """Слова стиха из дерева (в порядке xml:id) → номер листа. Греческий: слово по счёту; еврейский: слово·8 + часть."""
    out = {}
    if lang == 'g':
        for i, w in enumerate(words_of_verse):
            out[id(w)] = i
        return out
    groups = collections.OrderedDict()
    for w in words_of_verse:
        groups.setdefault(ref_parts(w)[2], []).append(w)
    for wi, parts in enumerate(groups.values()):
        for pj, w in enumerate(parts):
            assert pj < MAX_LEAF_PART, w.get('ref')
            out[id(w)] = wi * MAX_LEAF_PART + pj
    return out


# ---------- дерево → строки ----------

class Tree:
    def __init__(self, lang, leaf, verse_of):
        self.lang, self.leaf, self.verse_of = lang, leaf, verse_of

    @staticmethod
    def role(n):
        r = n.get('role')
        return r if r in ROLES else None

    @staticmethod
    def kids(n):
        return [c for c in n if c.tag in ('w', 'wg')]

    def words(self, n):
        return [n] if n.tag == 'w' else [w for w in n.iter('w')]

    def leaves(self, n, vk):
        return sorted(self.leaf[id(w)] for w in self.words(n) if self.verse_of[id(w)] == vk)

    def structured(self, n):
        """Внутри есть свои части или придаточные — разбираем дальше, иначе это один блок."""
        return any(x is not n and x.tag == 'wg' and (x.get('class') == 'cl' or self.role(x)) or (x is not n and x.tag == 'w' and self.role(x))
                   for x in n.iter())

    def top_clauses(self, n):
        out = []
        for c in self.kids(n):
            if c.tag == 'wg' and c.get('class') == 'cl':
                out.append(c)
            elif c.tag == 'wg':
                out += self.top_clauses(c)
        return out

    def plain_role(self, n):
        ws = self.words(n)
        cls = {w.get('class') for w in ws}
        if cls <= CONJ_WORD:
            return 'cj'
        if self.lang == 'h' and cls == {'ij'}:
            return 'aux'
        return 'x'

    def collect(self, n, vk, depth, parent):
        """Части узла по порядку: ('b', блок, вложенные строки) | ('c', блок союза) | ('r', узел-предложение)."""
        out = []
        for c in self.kids(n):
            r = self.role(c)
            if r:
                lv = self.leaves(c, vk)
                if not lv:
                    continue
                if c.tag == 'wg' and c.get('class') == 'cl':
                    nested = self.rows(c, vk, depth + 1, r)
                else:
                    nested = [row for t in self.top_clauses(c) for row in self.rows(t, vk, depth + 1, r)]
                out.append(('b', [r, lv], nested))
            elif c.tag == 'wg' and c.get('class') == 'cl':
                out.append(('r', c))
            elif c.tag == 'wg' and self.structured(c):
                out += self.collect(c, vk, depth, parent)
            else:
                lv = self.leaves(c, vk)
                if lv:
                    pr = self.plain_role(c)
                    out.append(('c' if pr == 'cj' else 'b', [pr, lv], []))
        return out

    def rows(self, n, vk, depth, parent):
        rows, cur, pending, after = [], [], [], []

        def flush():
            nonlocal cur, after
            blocks = sorted(cur, key=lambda b: b[1][0])
            real = sum(b[0] not in LINK for b in blocks)
            if blocks and (depth == 0 or real >= 2):
                rows.append([depth, parent, blocks])
                rows.extend(after)
            cur, after = [], []

        for it in self.collect(n, vk, depth, parent):
            if it[0] == 'c':
                pending.append(it[1])
            elif it[0] == 'b':
                cur += pending + [it[1]]
                pending = []
                after += it[2]
            else:
                flush()
                sub = self.rows(it[1], vk, depth, parent)
                if sub and pending:
                    sub[0][2] = sorted(pending + sub[0][2], key=lambda b: b[1][0])
                    pending = []
                rows += sub
        cur += pending
        flush()
        return rows


# ---------- слова Синодального у блока ----------

def ru_of(block_leaves, verse_words, lang, morph, owner):
    """Слова Синодального для блока. Еврейское слово, разделённое между блоками: союз «и» — блоку союза,
    остальное — блоку с главной частью слова (owner: слово → лист главной части)."""
    out, seen = [], set()
    by_word = collections.OrderedDict()
    for lf in block_leaves:
        wi, pj = (lf, 0) if lang == 'g' else divmod(lf, MAX_LEAF_PART)
        by_word.setdefault(wi, []).append(pj)
    for wi, parts in by_word.items():
        w = verse_words[wi]
        ru = w[2] if len(w) > 2 else ''
        if not ru:
            continue
        if lang == 'h' and len(parts) < len(w[3]):
            toks = ru.split()
            pos0 = morph[w[3][0][1]][1] if w[3] else ''
            conj = toks[0] if toks and pos0 == 'conjunction' and toks[0].lower() in RU_CONJ else None
            main = owner[wi]
            if main in parts:
                ru = ' '.join(toks[1:]) if conj and 0 not in parts else ru
            elif conj and all(morph[w[3][p][1]][1] == 'conjunction' for p in parts):
                ru = conj
            else:
                ru = ''
        if ru and ru not in seen:
            out.append(ru)
            seen.add(ru)
    return ' '.join(out)


MAIN_POS = {'verb', 'noun', 'adjective', 'pronoun', 'adverb'}


def main_part(w, morph):
    i = next((j for j, p in enumerate(w[3]) if morph[p[1]][1] in MAIN_POS), None)
    return i if i is not None else len(w[3]) - 1


# ---------- сборка ----------

def book_files(tree_dir: Path, lang):
    """{книга: [файлы]} — у греческого файл на книгу, у еврейского — на главу."""
    out = collections.defaultdict(list)
    for f in sorted(tree_dir.glob('*.xml')):
        m = re.match(r'(\d\d)-', f.name)
        if not m:
            continue
        n = int(m.group(1)) + (39 if lang == 'g' else 0)
        out[n].append(f)
    return out


def build_book(b, files, lang, out: Path, morph, stat):
    data = json.loads((out / f'b{b}.json').read_text(encoding='utf-8'))
    V = data['v']
    sentences = []
    for f in files:
        root = ET.parse(f).getroot()
        sentences += root.iter('sentence')
    # слова каждого стиха по порядку xml:id → листья
    per_verse = collections.defaultdict(list)
    verse_of = {}
    for s in sentences:
        for w in s.iter('w'):
            _, vk, _ = ref_parts(w)
            per_verse[vk].append(w)
            verse_of[id(w)] = vk
    leaf = {}
    for vk, ws in per_verse.items():
        ws.sort(key=lambda w: w.get('{http://www.w3.org/XML/1998/namespace}id'))
        leaf.update(leaf_map(ws, lang))
        # проверка: текст дерева = текст подстрочника
        for w in ws:
            lf = leaf[id(w)]
            words = V.get(vk)
            stat['leaves'] += 1
            if not words:
                stat['no_verse'] += 1
                continue
            wi, pj = (lf, 0) if lang == 'g' else divmod(lf, MAX_LEAF_PART)
            if wi >= len(words) or pj >= len(words[wi][3]):
                stat['bad_leaf'] += 1
                continue
            mine = words[wi][0] if lang == 'g' else (words[wi][3][pj] + [''] * 5)[4]
            if strip_marks(nfc(mine)) != strip_marks(nfc(w.text)):
                stat['text_diff'] += 1
    T = Tree(lang, leaf, verse_of)
    owner = {}
    res = collections.OrderedDict((k, []) for k in V)
    for s in sentences:
        verses = list(dict.fromkeys(verse_of[id(w)] for w in s.iter('w')))
        roots = [c for c in s if c.tag in ('wg', 'w')]
        for vk in verses:
            if vk not in V:
                continue
            for r in roots:
                fake = ET.Element('wg')
                fake.append(r)
                res[vk] += T.rows(fake, vk, 0, '')
    for vk, rows in res.items():
        words = V[vk]
        if lang == 'h':
            owner = {wi: main_part(w, morph) for wi, w in enumerate(words)}
        for row in rows:
            for bl in row[2]:
                bl.append(ru_of(bl[1], words, lang, morph, owner))
                stat['blocks'] += 1
        stat['verses'] += 1
        if not rows:
            stat['empty'] += 1
    res = {k: v for k, v in res.items() if v}
    orig_data.write(out / f's{b}.json', {'l': lang, 'v': res})


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=os.path.expanduser('~/.cache/crosspect-sent'))
    ap.add_argument('--out', default=str(ROOT / 'data' / 'orig'))
    ap.add_argument('--only', default='')
    a = ap.parse_args()
    out = Path(a.out)
    only = {int(x) for x in a.only.split(',') if x}
    morph = json.loads((out / 'morph-h.json').read_text(encoding='utf-8'))
    report = {}
    for lang in 'gh':
        tree_dir = fetch(Path(a.src), lang)
        for b, files in sorted(book_files(tree_dir, lang).items()):
            if only and b not in only:
                continue
            stat = collections.Counter()
            build_book(b, files, lang, out, morph, stat)
            report[orig_data.USFM[b - 1]] = dict(stat)
            print(orig_data.USFM[b - 1], dict(stat), file=sys.stderr)
    if not only:
        orig_data.write(out / 'sent-report.json', report, indent=1)


if __name__ == '__main__':
    main()
