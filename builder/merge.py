"""Combines the two dictionaries. Wiktionary wins; OpenRussian fills gaps."""
from collections import Counter, defaultdict

from .text import normalize, stress_known
from .wiktionary import ADJECTIVE_LIKE


def plain(lemma):
    """Stress removed but ё kept, because все and всё are different words."""
    return lemma.replace("\u0301", "").lower()


def merge(main, extra):
    by_lemma = defaultdict(list)
    for lexeme in main:
        by_lemma[plain(lexeme.lemma)].append(lexeme)
    known_spellings = {normalize(lexeme.lemma) for lexeme in main}
    known_forms = {normalize(form) for lexeme in main for form in lexeme.forms}

    added, counts, disagreements = [], Counter(), []
    for lexeme in extra:
        same = by_lemma.get(plain(lexeme.lemma), [])
        matches = [m for m in same if m.pos == lexeme.pos
                   or (m.pos == "name" and lexeme.pos == "noun")
                   or (m.pos in ADJECTIVE_LIKE | {"participle"} and lexeme.pos == "adj")]
        if not matches:
            # OpenRussian files words like "как" under adjectives. If the word is
            # already known and this row brings no table, it adds nothing.
            spelling = normalize(lexeme.lemma)
            if not lexeme.has_table and (spelling in known_spellings
                                         or (not lexeme.meanings and spelling in known_forms)):
                counts["already known"] += 1
            else:
                counts["added"] += 1
                added.append(lexeme)
            continue

        counts["already known"] += 1
        # A word can have two correct stresses, so look at its forms as well.
        agreeing = [m for m in matches
                    if lexeme.lemma.lower() in {f.lower() for f in [m.lemma, *m.forms]}]
        if not agreeing:
            if stress_known(lexeme.lemma) and all(stress_known(m.lemma) for m in matches):
                disagreements.append((lexeme.pos, lexeme.lemma, sorted({m.lemma for m in matches})))
            continue
        for match in agreeing:
            if not match.has_table and lexeme.has_table and match.pos == lexeme.pos:
                counts["tables filled in"] += 1
                match.has_table = True
                for form, labels in lexeme.forms.items():
                    for label in labels:
                        match.add_form(form, label)
    return main + added, counts, disagreements
