"""A lexeme is one dictionary word together with all of its forms.

За́мок (castle) and замо́к (lock) are two lexemes, even though they look alike.
"""
from dataclasses import dataclass, field

from .text import normalize, stress_known

# Grammar labels we keep, in the order we want to show them.
TAG_ORDER = [
    "infinitive", "participle", "adverbial", "active", "passive",
    "present", "past", "future", "imperative",
    "first-person", "second-person", "third-person",
    "nominative", "genitive", "partitive", "dative", "accusative",
    "instrumental", "prepositional", "locative", "vocative",
    "animate", "inanimate", "masculine", "feminine", "neuter",
    "singular", "plural", "short-form", "comparative", "superlative",
]
TAG_RANK = {tag: rank for rank, tag in enumerate(TAG_ORDER)}


def tag_label(tags):
    """Turn {'singular', 'genitive', 'other'} into 'genitive singular'."""
    return " ".join(sorted((t for t in tags if t in TAG_RANK), key=TAG_RANK.get))


@dataclass
class Lexeme:
    lemma: str  # dictionary form, with stress
    pos: str  # part of speech
    source: str  # "wiktionary" or "openrussian"
    meanings: list = field(default_factory=list)
    info: list = field(default_factory=list)  # gender, animacy, aspect
    base: str = ""  # the word it comes from: прочита́ть for прочи́танный, год for го́дик
    has_table: bool = False
    seen: int = 0  # how often it occurs in the texts that frequency.py counts
    forms: dict = field(default_factory=dict)  # form -> list of tag labels

    def add_form(self, form, label):
        labels = self.forms.setdefault(form, [])
        if label not in labels:
            labels.append(label)

    def drop_unstressed_copies(self):
        """Remove собрались if собрали́сь, with its stress, is here too."""
        stressed = {normalize(form) for form in self.forms if stress_known(form)}
        self.forms = {form: labels for form, labels in self.forms.items()
                      if stress_known(form) or normalize(form) not in stressed}
