"""Small helpers for Russian text. extension/lookup.js has a matching normalize()."""
import re
import unicodedata
from functools import lru_cache

ACUTE = "\u0301"  # the stress mark, stored as a separate character after the vowel
GRAVE = "\u0300"  # marks a weaker, secondary stress; we don't show it
VOWELS = set("аеёиоуыэюя")
WORD = re.compile(rf"[а-яё{ACUTE}]+(?:-[а-яё{ACUTE}]+)*", re.IGNORECASE)


@lru_cache(maxsize=None)  # the same forms come up many times in one build
def normalize(word):
    """The spelling used for searching: lower case, no stress marks, ё as е."""
    split = unicodedata.normalize("NFD", word)  # NFD: letters and marks apart
    split = split.replace(ACUTE, "").replace(GRAVE, "")
    return unicodedata.normalize("NFC", split).lower().replace("ё", "е")


def count_vowels(word):
    return sum(letter in VOWELS for letter in word.lower())


@lru_cache(maxsize=None)
def clean(word):
    """Return a tidy modern Russian word, or None if this isn't one.

    Old letters such as ѣ and ъ at the end of a word mean pre-1918 spelling.
    """
    word = unicodedata.normalize("NFD", word).replace(GRAVE, "")
    word = unicodedata.normalize("NFC", word)
    word = re.sub(r"[\^*△†‡§⁰¹²³⁴-⁹\s]+$", "", word.strip()).lstrip("*")
    if not WORD.fullmatch(word) or word.lower().replace(ACUTE, "").endswith("ъ"):
        return None
    if count_vowels(word) < 2:
        word = word.replace(ACUTE, "")  # one vowel: the stress is obvious
    return word


def stress_known(word):
    return count_vowels(word) < 2 or ACUTE in word or "ё" in word.lower()
