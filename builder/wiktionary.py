"""Reads the Russian part of English Wiktionary, as extracted by kaikki.org.

The file has one JSON object per line. There are two kinds of entry:
- real words, with meanings and usually a table of forms;
- "form of" entries, such as него: "genitive of он", which only point elsewhere.
"""
import gzip
import json
import re
from collections import defaultdict
from itertools import batched
from multiprocessing import Pool

from .lexeme import Lexeme, tag_label
from .text import clean, clean_entry, clean_phrase, normalize

SKIPPED_POS = {
    "suffix", "prefix", "infix", "interfix", "combining_form",
    "character", "symbol", "punct",
}
# Usage notes worth showing before a meaning.
USAGE = {
    "archaic", "colloquial", "dated", "derogatory", "figuratively", "historical",
    "literary", "obsolete", "offensive", "poetic", "rare", "slang", "vulgar",
}
# Labels in the entry's headline that are forms of the same word. Others, such
# as "diminutive" (рука → ручка), are different words.
HEAD_FORMS = {"comparative", "superlative"}
HEAD_NOUN_FORMS = {"genitive", "plural"}
HEAD_GENDER_FORMS = {"feminine", "neuter", "plural"}
ADJECTIVE_LIKE = {"adj", "det", "num", "pron"}
NEVER_INFLECTED = {"adv", "conj", "intj", "particle", "prep"}
INFO = {"m", "f", "n", "anim", "inan", "pl", "impf", "pf"}


def split_tables(forms):
    """Separate headline forms from the tables that follow them."""
    head, tables = [], []
    for form in forms:
        tags = form.get("tags", [])
        if not form.get("source"):
            head.append(form)
        elif "table-tags" in tags:
            tables.append({"template": "", "cells": []})
        elif tables and "inflection-template" in tags:
            tables[-1]["template"] = form["form"]
        elif tables and "class" not in tags:
            tables[-1]["cells"].append(form)
    return head, tables


def is_old_spelling(table):
    """Pre-1918 tables label nearly every cell "dated"."""
    cells = table["cells"]
    return sum("dated" in c.get("tags", []) for c in cells) > len(cells) / 2


def modern_table(tables, tidy=clean):
    """The cells we can trust, as (form, label) pairs.

    Template "g" is a chart of all the pronouns at once, repeated on each
    pronoun's page. Its cells don't belong to one word, so it's ignored.

    `tidy` decides which cells are usable. For single words it rejects cells
    with several, such as бу́ду чита́ть. For expressions it rejects single ones.
    """
    result = []
    for table in tables:
        if table["template"] == "g" or is_old_spelling(table):
            continue
        for cell in table["cells"]:
            form = tidy(cell["form"])
            if form:
                result.append((form, tag_label(cell.get("tags", []))))
    return result


def head_forms(head, pos, has_table):
    for item in head:
        tags = set(item.get("tags", []))
        kept = tags & HEAD_FORMS
        if not has_table and "adjective" not in tags:
            if pos in ("noun", "name") and tags <= {"genitive", "nominative", "plural"}:
                kept = tags
            # Not for pronouns: она is listed beside он, but is another word.
            elif pos in ADJECTIVE_LIKE - {"pron"} and tags <= HEAD_GENDER_FORMS:
                kept = tags
        if not kept:
            continue
        # "(по)краси́вее" is short for two words: краси́вее and покраси́вее.
        optional = re.fullmatch(r"\((\w+)\)(.+)", item["form"])
        spellings = [optional[2], optional[1] + optional[2]] if optional else [item["form"]]
        for spelling in spellings:
            form = clean_entry(spelling)
            if form:
                yield form, tag_label(kept)


def headline(entry):
    """Read "замо́к • (zamók) m inan (...)" into its lemmas and grammar info.

    There are several lemmas if the stress varies, as in "добро́ or до́бро • ...".
    """
    templates = entry.get("head_templates") or [{}]
    text = templates[0].get("expansion", "")
    left, _, right = text.partition(" • ")
    word = clean_entry(entry["word"])
    options = [clean_entry(part) for part in [left, *re.split(r" or |, ", left)]] if right else []
    lemmas = [lemma for lemma in dict.fromkeys(options)
              if lemma and normalize(lemma) == normalize(word)]
    after = re.sub(r"^\([^)]*\)\s*", "", right).split("(")[0]
    info = [part for part in after.split() if part in INFO]
    if "(indeclinable" in right:
        info.append("indecl")
    return lemmas or [word], list(dict.fromkeys(info))


def meaning_text(sense):
    text = ": ".join(gloss.rstrip(":") for gloss in sense["glosses"])
    usage = [tag for tag in sense.get("tags", []) if tag in USAGE]
    return f"({', '.join(usage)}) {text}" if usage else text


def is_respelling(sense, word):
    """True for все → "alternative spelling of всё", which е/ё matching covers."""
    return any(normalize(o["word"]) == normalize(word) for o in sense.get("alt_of", []))


GENDER_OR_ANIMACY = {"masculine", "feminine", "neuter", "animate", "inanimate", "passive"}


def is_related_word(sense, pos):
    """True for го́дик ("diminutive of год"), which is a word of its own.

    Wiktionary marks it as a "form of" год, just like го́да. The difference is that
    го́да has a grammatical label, such as "genitive singular".
    """
    if not sense.get("form_of") or sense["glosses"][0].startswith("inflection of"):
        return False
    if re.match("(diminutive|augmentative|pejorative|endearing)", sense["glosses"][0]):
        return True
    labels = set(tag_label(sense.get("tags", [])).split())
    if pos in ADJECTIVE_LIKE and labels & {"masculine", "feminine", "neuter"}:
        return False  # две, "feminine of два", really is a form
    return not labels - GENDER_OR_ANIMACY


def read_entry(line):
    """Return (real word or None, "form of" pointer or None) for one line."""
    entry = json.loads(line)
    if entry["pos"] in SKIPPED_POS or not clean_entry(entry["word"]):
        return None, None
    lemmas, info = headline(entry)
    senses = [s for s in entry.get("senses", [])
              if s.get("glosses") and not is_respelling(s, entry["word"])]
    related = [s for s in senses if is_related_word(s, entry["pos"])]
    real = [s for s in senses if not s.get("form_of") or s in related]
    # Only the parts needed later, since these are copied between processes.
    pointing = [{"glosses": s["glosses"], "tags": s.get("tags", []), "form_of": s["form_of"][:1]}
                for s in senses if s.get("form_of") and s not in related]
    head, tables = split_tables(entry.get("forms", []))
    cells = modern_table(tables, clean if clean(entry["word"]) else clean_phrase)
    word = pointer = None
    if real:
        meanings = list(dict.fromkeys(meaning_text(s) for s in real))
        lexeme = Lexeme(lemmas[0], entry["pos"], "wiktionary", meanings, info)
        if real[0] in related:
            lexeme.base = target_of(real[0])
        if len(lemmas) > 1 and not cells:
            for lemma in lemmas:
                lexeme.add_form(lemma, "")
        word = (lexeme, head, cells, entry.get("etymology_number"))
    if pointing:
        pointer = (lemmas, entry["pos"], pointing, cells, info)
    return word, pointer


def read_batch(lines):
    return [read_entry(line) for line in lines]


def read_entries(path):
    """Return the real words and the "form of" pointers, both still raw.

    The file is close to 1 GB unpacked, so several processes share the work.
    imap keeps the original order, so every build gives the same result.
    """
    words, pointers = [], []
    with gzip.open(path, "rt", encoding="utf-8") as lines, Pool(6) as pool:
        for results in pool.imap(read_batch, batched(lines, 2000)):
            for word, pointer in results:
                if word:
                    words.append(word)
                if pointer:
                    pointers.append(pointer)
    return words, pointers


def share_tables(words):
    """Give a table to neighbours that lack one.

    Wiktionary prints весь's table once, below its determiner, pronoun and
    adverb sections, and the extraction attaches it only to the last one.
    """
    groups = defaultdict(list)
    for item in words:
        lexeme, _, _, etymology = item
        groups[(lexeme.lemma, etymology)].append(item)
    result = []
    for item in words:
        lexeme, head, cells, etymology = item
        if lexeme.pos in NEVER_INFLECTED:
            cells = []
        elif lexeme.pos in ADJECTIVE_LIKE and not cells:
            for other, _, other_cells, _ in groups[(lexeme.lemma, etymology)]:
                if other_cells and other.pos in ADJECTIVE_LIKE | NEVER_INFLECTED:
                    cells = other_cells
                    break
        result.append((lexeme, head, cells))
    return result


def add_participles(lexemes, pointers):
    """Participles are "form of" entries, but have a table of their own.

    Returns the pointers that are left.
    """
    participles, left = {}, []
    for lemmas, pos, senses, cells, info in pointers:
        form = lemmas[0]
        others = []
        for sense in senses:
            if "participle" not in sense.get("tags", []) or not cells:
                others.append(sense)
                continue
            base = target_of(sense)
            if (form, base) not in participles:
                lexeme = Lexeme(form, "participle", "wiktionary",
                                [meaning_text(sense)], info, base=base, has_table=True)
                for cell, label in cells:
                    lexeme.add_form(cell, label)
                participles[form, base] = lexeme
        if others:
            left += [(form, pos, others, info) for form in lemmas]
    lexemes.extend(participles.values())
    return left


def target_of(sense):
    # The target sometimes has a note after it, as in "стать pf".
    return clean_entry(re.sub(r" (im)?pf$", "", sense["form_of"][0]["word"])) or ""


def attach_pointers(lexemes, pointers):
    """Add forms such as него to their main word, here он.

    If no dictionary has the main word, the pointer becomes a small entry of its
    own, because "genitive of X" is still better than nothing.
    """
    by_lemma, by_spelling = defaultdict(list), defaultdict(list)
    for lexeme in lexemes:
        by_lemma[lexeme.lemma].append(lexeme)
        by_spelling[normalize(lexeme.lemma)].append(lexeme)

    orphans = {}
    for form, pos, senses, info in pointers:
        for sense in senses:
            label = tag_label(sense.get("tags", []))
            if not label and len(senses) > 1:
                continue  # an empty "inflection of X" heading; details follow
            target = target_of(sense)
            found = by_lemma.get(target) or by_spelling.get(normalize(target), [])
            homes = [h for h in found if h.pos == pos]
            if not homes and pos in ADJECTIVE_LIKE:
                homes = [h for h in found if h.pos in ADJECTIVE_LIKE]
            if not homes and label == "comparative":
                homes = found  # позже is an adverb, but поздний an adjective
            for home in homes:
                if home.pos in NEVER_INFLECTED and label != "comparative":
                    continue
                if not home.has_table or form not in home.forms:
                    home.add_form(form, label)
            if homes:
                continue
            key = (form, pos, target)
            if key not in orphans:
                orphans[key] = Lexeme(form, pos, "wiktionary", info=info, base=target)
            text = meaning_text(sense)
            if text not in orphans[key].meanings:
                orphans[key].meanings.append(text)
    lexemes.extend(orphans.values())
    return len(orphans)


def load(path):
    """Return the words, and the pointers to attach once all words are known."""
    words, pointers = read_entries(path)
    lexemes = []
    for lexeme, head, cells in share_tables(words):
        lexeme.has_table = bool(cells)
        for form, label in [*cells, *head_forms(head, lexeme.pos, bool(cells))]:
            lexeme.add_form(form, label)
        lexemes.append(lexeme)
    return lexemes, add_participles(lexemes, pointers)
