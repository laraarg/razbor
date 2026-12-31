"""Builds extension/data/ from the downloaded dictionaries.

Usage: python3 -m builder.build [text file to measure coverage on]
"""
import gc
import gzip
import hashlib
import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

from . import openrussian, shards, wiktionary
from .frequency import add_counts, count_words
from .merge import merge
from .paths import CACHE, DATA, REPORT, SOURCES
from .text import normalize, stress_known


def fingerprint(path):
    with open(path, "rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def print_coverage(text, groups, lexemes):
    words = [normalize(w) for w in re.findall("[а-яё]+", text.lower())]
    print(f"\nCoverage of {len(words):,} words:")
    for name, group in groups.items():
        known = {normalize(form) for lexeme in group for form in [lexeme.lemma, *lexeme.forms]}
        missing = Counter(w for w in words if w not in known)
        print(f"  {name}: {100 * (1 - missing.total() / len(words)):.1f}%")
    print("  most frequent misses:", ", ".join(w for w, _ in missing.most_common(25)))
    stresses = defaultdict(set)
    for lexeme in lexemes:
        for form in lexeme.forms:
            if stress_known(form):
                stresses[normalize(form)].add(form.lower())
    several = sum(len(stresses[w]) > 1 for w in words)
    print(f"  words with more than one possible stress: {100 * several / len(words):.1f}%")


def main():
    # Python keeps re-checking millions of objects for unused ones. Nearly all of
    # ours stay in use until the end, so that only costs time here.
    gc.disable()
    start = time.monotonic()

    def done(stage):
        print(f"[{time.monotonic() - start:4.0f} s] {stage}", flush=True)

    main_words, pointers = wiktionary.load(SOURCES / "kaikki-ru.jsonl.gz")
    done("read Wiktionary")
    extra_words = openrussian.load(SOURCES)
    done("read OpenRussian")
    lexemes, counts, disagreements = merge(main_words, extra_words)
    orphans = wiktionary.attach_pointers(lexemes, pointers)
    for lexeme in lexemes:
        lexeme.drop_unstressed_copies()
    add_counts(lexemes, count_words(CACHE / "gsd" / "ru_gsd-ud-train.conllu"))
    done("merged")
    sources = {path.name: fingerprint(path) for path in sorted(SOURCES.glob("*.*"))}
    files = shards.write(lexemes, DATA, sources)
    done("wrote files")

    REPORT.write_text("part of speech\tOpenRussian\tWiktionary\n" + "".join(
        f"{pos}\t{ours}\t{', '.join(theirs)}\n" for pos, ours, theirs in disagreements),
        encoding="utf-8")

    written = [path.read_bytes() for path in DATA.iterdir()]
    sizes = sorted(len(content) for content in written)
    compressed = sum(len(gzip.compress(content)) for content in written)
    print(f"Wiktionary: {len(main_words):,} words. OpenRussian: {len(extra_words):,} words "
          f"({', '.join(f'{n:,} {name}' for name, n in counts.items())}).")
    print(f"Expressions: {sum(' ' in lexeme.lemma for lexeme in lexemes):,}")
    print(f"Forms whose main word is in neither dictionary: {orphans:,}")
    print(f"Without any meaning: {sum(not lexeme.meanings for lexeme in lexemes):,}")
    print(f"Stress disagreements between sources: {len(disagreements):,} (see {REPORT})")
    print(f"Files: {len(files):,}, largest {sizes[-1] / 1e3:.0f} kB, "
          f"total {sum(sizes) / 1e6:.1f} MB, compressed {compressed / 1e6:.1f} MB")
    if len(sys.argv) > 1:
        groups = {"Wiktionary only": main_words, "OpenRussian only": extra_words,
                  "both, with a meaning": [x for x in lexemes if x.meanings], "both": lexemes}
        print_coverage(Path(sys.argv[1]).read_text(encoding="utf-8"), groups, lexemes)


if __name__ == "__main__":
    main()
