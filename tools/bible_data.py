#!/usr/bin/env python3
"""Данные Библии (этап 20.7.1): переводы из data/bibles/ (XML) → маленькие JSON по книгам для страницы /bible/.

    python3 tools/bible_data.py [папка]        # по умолчанию data/bible (в .gitignore)
    python3 tools/bible_data.py --only ru,en   # только эти переводы

Файлы в репозиторий не кладутся: CI собирает их при выкладке (ci.yml), тесты — перед своим прогоном (tests/test_bible.py).
Что получается (подробно — docs/arch/bible.md):
    <папка>/<id>/index.json — {"id", "books": {"43": [[1, 51], [2, 25], …]}}  — книга → [глава, сколько стихов]
    <папка>/<id>/<книга>.json — {"1": [[1, "текст"], [2, "текст"], …], …}       — глава → [номер, текст]
Текст стиха чистится так же, как в форме (cleanVerse в js/bible.js); совпадение проверяет тест.
"""
import hashlib
import json
import pathlib
import re
import sys
import xml.etree.ElementTree as ET

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SKIP = {"f", "note", "NOTE", "DIV"}   # сноски и примечания внутри стиха (Zefania), как verseText в js/bible.js


def clean_verse(t):
    """То же, что cleanVerse в js/bible.js: сноски [60], ударения, скобки разметки, пробел после знака, «***»."""
    t = re.sub("[­́]", "", t or "")
    t = re.sub(r"\[\d[^\]]*\]", "", t)
    t = re.sub(r"[\[\]{}|]", "", t)
    t = re.sub(r"^[\s﻿]*\*{3}[\s﻿]*$", "", t)
    t = re.sub(r"([.,;:!?»])(?=[А-ЯЁA-Z])", r"\1 ", t)
    t = re.sub(r"([,;:])(?=[а-яё])", r"\1 ", t)
    t = re.sub(r"[\s﻿]+", " ", t)
    t = re.sub(r" [–-] ", " — ", t)
    return t.strip(" ")


def verse_text(el):
    out = el.text or ""
    for ch in el:
        if ch.tag not in SKIP:
            out += verse_text(ch)
        out += ch.tail or ""
    return out


def num(s):
    try:
        return int(str(s).strip())
    except (TypeError, ValueError):
        return None


def parse(path):
    """XML Beblia или Zefania → {книга: {глава: {стих: текст}}}."""
    root = ET.parse(path).getroot()
    zef = next(root.iter("BIBLEBOOK"), None) is not None
    tb, tc, tv, ab, ac, av = ("BIBLEBOOK", "CHAPTER", "VERS", "bnumber", "cnumber", "vnumber") if zef else ("book", "chapter", "verse", "number", "number", "number")
    data = {}
    for bk in root.iter(tb):
        b = num(bk.get(ab))
        if b is None:
            continue
        chs = data[b] = {}
        for ch in bk.iter(tc):
            c = num(ch.get(ac))
            if c is None:
                continue
            vs = chs[c] = {}
            for v in ch.iter(tv):
                n = num(v.get(av))
                if n is not None:
                    vs[n] = clean_verse(verse_text(v))
    return data


def translations():
    cfg = json.loads((DATA / "config.json").read_text(encoding="utf-8"))
    base = DATA / (cfg.get("bibleBase") or "bibles/")
    out = []
    for t in cfg.get("translations", []):
        if t.get("file"):
            out.append((t["id"], base / t["file"]))
        elif t.get("url") and not re.match(r"^[a-z]+:", t["url"]):
            out.append((t["id"], DATA / t["url"]))
    return out


def stamp(items):
    h = hashlib.sha256(pathlib.Path(__file__).read_bytes())
    h.update((DATA / "config.json").read_bytes())
    for id, p in items:
        st = p.stat()
        h.update(f"{id}:{p.name}:{st.st_size}:{st.st_mtime_ns}".encode())
    return h.hexdigest()


def build(dest, only=None):
    dest = pathlib.Path(dest)
    items = [(i, p) for i, p in translations() if not only or i in only]
    mark = dest / ".built"
    s = stamp(items)
    if mark.exists() and mark.read_text() == s:
        return False   # всё уже собрано из этих же файлов
    dest.mkdir(parents=True, exist_ok=True)
    for id, path in items:
        data = parse(path)
        d = dest / id
        d.mkdir(exist_ok=True)
        for old in d.glob("*.json"):
            old.unlink()
        index = {}
        for b in sorted(data):
            chs = data[b]
            book = {str(c): [[n, chs[c][n]] for n in sorted(chs[c])] for c in sorted(chs) if chs[c]}
            if not book:
                continue
            index[str(b)] = [[int(c), len(v)] for c, v in book.items()]
            (d / f"{b}.json").write_text(json.dumps(book, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        (d / "index.json").write_text(json.dumps({"id": id, "books": index}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    mark.write_text(s)
    return True


if __name__ == "__main__":
    args = sys.argv[1:]
    only = None
    if "--only" in args:
        i = args.index("--only")
        only = set(args[i + 1].split(","))
        del args[i:i + 2]
    out = args[0] if args else DATA / "bible"
    print("собрано" if build(out, only) else "без изменений", out)
