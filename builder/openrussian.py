"""Reads the OpenRussian CSV files. Stress is written as an apostrophe: замо'к."""
import csv
import re

from .lexeme import Lexeme, tag_label
from .text import ACUTE, clean, clean_entry

NAMES = {
    "sg": "singular", "pl": "plural", "m": "masculine", "f": "feminine", "n": "neuter",
    "nom": "nominative", "gen": "genitive", "dat": "dative", "acc": "accusative",
    "inst": "instrumental", "prep": "prepositional", "short": "short-form",
    "sg1": "first-person singular", "sg2": "second-person singular",
    "sg3": "third-person singular", "pl1": "first-person plural",
    "pl2": "second-person plural", "pl3": "third-person plural",
    "comparative": "comparative", "superlative": "superlative",
    "imperative": "imperative", "past": "past",
}
FILES = {"nouns": "noun", "verbs": "verb", "adjectives": "adj", "others": "other"}
ASPECTS = {"imperfective": ["impf"], "perfective": ["pf"], "both": ["impf", "pf"]}


def column_label(column, aspect):
    """Turn a column name such as "decl_m_gen" into "genitive masculine"."""
    tags = []
    for part in column.split("_"):
        if part == "presfut":
            tags.append("future" if aspect == "perfective" else "present")
        else:
            tags += NAMES.get(part, "").split()
    return tag_label(tags)


def cell_forms(cell):
    for piece in re.split(r"[,;/]", cell):
        form = clean(piece.replace("'", ACUTE))
        if form:
            yield form


def read_row(row, pos):
    lemma = clean_entry((row["accented"] or row["bare"]).replace("'", ACUTE))
    if not lemma:
        return None
    meanings = [m.strip() for m in (row["translations_en"] or "").split(";") if m.strip()]
    if " " in lemma and not meanings:
        return None  # an expression is only useful with its meaning
    lexeme = Lexeme(lemma, pos, "openrussian", meanings)
    aspect = row.get("aspect") or ""
    if pos == "noun":
        gender = row["gender"] if row["gender"] in ("m", "f", "n") else ""
        animacy = {"1": "anim", "0": "inan"}.get(row["animate"], "")
        lexeme.info = [part for part in (gender, animacy) if part]
    elif pos == "verb":
        lexeme.info = ASPECTS.get(aspect, [])
        lexeme.add_form(lemma, "infinitive")
    for column in list(row)[4:]:
        label = column_label(column or "", aspect)
        if not label or not row[column]:
            continue
        if row.get("sg_only") == "1" and column.startswith("pl_"):
            continue
        if row.get("pl_only") == "1" and column.startswith("sg_"):
            continue
        for form in cell_forms(row[column]):
            lexeme.add_form(form, label)
            lexeme.has_table = True
    return lexeme


def load(folder):
    lexemes = []
    for name, pos in FILES.items():
        with open(folder / f"{name}.csv", encoding="utf-8", newline="") as file:
            for row in csv.DictReader(file, delimiter="\t", quoting=csv.QUOTE_NONE):
                lexeme = read_row(row, pos)
                if lexeme:
                    lexemes.append(lexeme)
    return lexemes
