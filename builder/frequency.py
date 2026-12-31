"""Counts how often each word is used, and as what part of speech.

The counts come from the "train" part of UD Russian GSD: Wikipedia sentences
whose words were labelled by hand. `npm run score` uses the other two parts, so
the ranking is never scored on sentences it has already seen.
"""
from collections import Counter

from .text import normalize

KINDS = {
    "NOUN": "noun", "PROPN": "name", "VERB": "verb", "AUX": "verb", "ADJ": "adj",
    "DET": "det", "PRON": "pron", "NUM": "num", "ADV": "adv", "ADP": "prep",
    "CCONJ": "conj", "SCONJ": "conj", "PART": "particle",
}


def count_words(path):
    counts = Counter()
    for line in path.read_text(encoding="utf-8").splitlines():
        columns = line.split("\t")
        if len(columns) < 6 or columns[3] not in KINDS:
            continue
        lemma, kind = normalize(columns[2]), KINDS[columns[3]]
        # Participles are listed under their verb.
        counts[lemma, "participle" if "VerbForm=Part" in columns[5] else kind] += 1
    return counts


def add_counts(lexemes, counts):
    for lexeme in lexemes:
        word = normalize(lexeme.base if lexeme.pos == "participle" else lexeme.lemma)
        # The sources draw the line between these two differently.
        kinds = ("det", "pron") if lexeme.pos in ("det", "pron") else (lexeme.pos,)
        lexeme.seen = sum(counts[word, kind] for kind in kinds)
