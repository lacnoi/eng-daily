"""Checks and tidies the word packs in src/content/*.json.

- Every entry has the expected keys, a known category and part of speech, and 2 examples.
- A word appears in one level only: a repeat in a higher level is removed.
- Thai translations drop the polite endings ครับ / ค่ะ / คะ, so the app reads the same for everyone.

Run: python3 scripts/check-content.py   (rewrites the files in place, prints what it changed)
"""

import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent / "src" / "content"
ORDER = ["a1", "a2", "b1", "b2", "c1"]
KEYS = {"id", "word", "ipa", "pos", "th", "level", "cat", "ex"}
CATS = {"work", "travel", "daily", "general"}
POS = {"noun", "verb", "adjective", "adverb", "phrase", "preposition", "pronoun", "determiner", "conjunction", "interjection"}
ENDINGS = ("ครับ", "ค่ะ", "คะ")


def strip_polite(text: str) -> str:
    t = text.rstrip()
    for e in ENDINGS:
        if t.endswith(e):
            return t[: -len(e)].rstrip()
    return t


seen: dict[str, str] = {}
problems = 0
def files():
    # Same order as the app: by level, the core pack (a1.json) before topic packs (a1-work.json).
    for level in ORDER:
        core = ROOT / f"{level}.json"
        if core.exists():
            yield core
        yield from sorted(ROOT.glob(f"{level}-*.json"))


totals: dict[str, int] = {}
for path in files():
    name = path.stem
    entries = json.loads(path.read_text(encoding="utf-8"))
    kept = []
    for e in entries:
        issues = []
        if set(e) != KEYS:
            issues.append(f"keys {sorted(set(e) ^ KEYS)}")
        if e.get("cat") not in CATS:
            issues.append(f"category {e.get('cat')}")
        if e.get("pos") not in POS:
            issues.append(f"pos {e.get('pos')}")
        if len(e.get("ex", [])) != 2:
            issues.append("needs 2 examples")
        if issues:
            problems += 1
            print(f"{e.get('id')}: {', '.join(issues)}")
        key = e["word"].strip().lower()
        if key in seen:
            print(f"{e['id']}: '{e['word']}' already in {seen[key]}, removed")
            continue
        seen[key] = name
        for ex in e["ex"]:
            ex["th"] = strip_polite(ex["th"])
        e["th"] = strip_polite(e["th"])
        kept.append(e)
    path.write_text(json.dumps(kept, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    counts = {c: sum(1 for e in kept if e["cat"] == c) for c in sorted(CATS)}
    print(f"{name}: {len(kept)} words {counts}")
    level = name.split("-")[0].upper()
    totals[level] = totals.get(level, 0) + len(kept)

print("total:", totals, sum(totals.values()))

sys.exit(1 if problems else 0)
