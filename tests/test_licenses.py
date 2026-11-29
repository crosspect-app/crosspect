"""Этап 20.7.1: у каждого перевода из config.json есть строка в docs/LICENSES.md, а у строки — свой файл."""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent


def rows():
    text = (ROOT / "docs" / "LICENSES.md").read_text(encoding="utf-8")
    return {m.group(1): m.group(2) for m in re.finditer(r"^\| `([^`]+)` \|.*\| `([^`]+)` \|$", text, re.M)}


def test_every_translation_has_license_row():
    cfg = json.loads((ROOT / "data" / "config.json").read_text(encoding="utf-8"))
    have = rows()
    for t in cfg["translations"]:
        assert t["id"] in have, f"перевода {t['id']} нет в docs/LICENSES.md"
        file = t.get("file") or pathlib.Path(t.get("url", "")).name
        assert have[t["id"]] == file, f"{t['id']}: в LICENSES.md файл {have[t['id']]}, в config.json — {file}"
    extra = set(have) - {t["id"] for t in cfg["translations"]}
    assert not extra, f"в LICENSES.md лишние переводы: {extra}"
