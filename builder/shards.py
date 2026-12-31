"""Splits the dictionary into small files ("shards") by a word's first letters.

A lookup then loads one small file instead of the whole dictionary. A lexeme is
copied into every shard that one of its forms belongs to, so шёл is found under
"ше" even though its dictionary form is идти.
"""
import json
import shutil
from collections import defaultdict

from .text import normalize

MAX_BYTES = 250_000


def to_record(lexeme, label_ids):
    record = {"lemma": lexeme.lemma, "pos": lexeme.pos, "meanings": lexeme.meanings}
    if lexeme.info:
        record["info"] = lexeme.info
    if lexeme.base:
        record["base"] = lexeme.base
    if lexeme.seen:
        record["seen"] = lexeme.seen
    if lexeme.source == "openrussian":
        record["source"] = "openrussian"
    record["forms"] = [
        [form, *(label_ids.setdefault(label, len(label_ids)) for label in labels)]
        for form, labels in lexeme.forms.items()
    ]
    return record


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def split(prefix, items, shards):
    """Store items under prefix, or under longer prefixes if there are too many.

    items is a list of (record as text, record's searchable forms).
    """
    here, longer = [], defaultdict(list)
    size = sum(len(text.encode()) for text, _ in items)
    if len(prefix) >= 2 and size <= MAX_BYTES:
        shards[prefix] = [text for text, _ in items]
        return
    for text, forms in items:
        if prefix in forms:
            here.append(text)
        for start in {f[: len(prefix) + 1] for f in forms if len(f) > len(prefix)}:
            longer[start].append((text, {f for f in forms if f.startswith(start)}))
    if here:
        shards[prefix] = here
    for start, group in longer.items():
        split(start, group, shards)


def write(lexemes, folder, sources):
    label_ids = {}
    items = []
    for lexeme in lexemes:
        if not any(normalize(f) == normalize(lexeme.lemma) for f in lexeme.forms):
            lexeme.add_form(lexeme.lemma, "")
        text = encode(to_record(lexeme, label_ids))
        items.append((text, {normalize(form) for form in lexeme.forms}))
    shards = {}
    split("", items, shards)

    if folder.exists():
        shutil.rmtree(folder)
    folder.mkdir(parents=True)
    # Numbered names avoid Cyrillic file names, which some tools handle badly.
    numbers = {prefix: number for number, prefix in enumerate(sorted(shards))}
    for prefix, number in numbers.items():
        (folder / f"{number}.json").write_text("[" + ",\n".join(shards[prefix]) + "]\n", encoding="utf-8")
    manifest = {"version": 1, "sources": sources, "labels": list(label_ids), "shards": numbers}
    (folder / "manifest.json").write_text(encode(manifest) + "\n", encoding="utf-8")
    return shards
