"""Downloads the dictionaries and the labelled sentences into .cache/ (about 120 MB).

The sentences are for counting common words and for `npm run score`.
"""
import shutil
import urllib.request

from .paths import CACHE, SOURCES

KAIKKI = "https://kaikki.org/dictionary/Russian/kaikki.org-dictionary-Russian.jsonl.gz"
# This exact version of the OpenRussian files, so that they can't change under us.
OPENRUSSIAN = ("https://raw.githubusercontent.com/Badestrand/russian-dictionary/"
               "50e210c4803237779cb562bc1abcea529066031c/")
SENTENCES = ("https://raw.githubusercontent.com/UniversalDependencies/UD_Russian-GSD/"
             "71b92ce4c8da2b779450b0297abada721796425f/")
FILES = {
    SOURCES / "kaikki-ru.jsonl.gz": KAIKKI,
    **{SOURCES / f"{name}.csv": f"{OPENRUSSIAN}{name}.csv"
       for name in ("nouns", "verbs", "adjectives", "others")},
    **{CACHE / "gsd" / name: SENTENCES + name
       for name in ("ru_gsd-ud-train.conllu", "ru_gsd-ud-dev.conllu", "ru_gsd-ud-test.conllu")},
}


def main():
    for target, url in FILES.items():
        name = target.name
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists():
            print(f"{name}: already downloaded (delete it to fetch a new copy)")
            continue
        print(f"{name}: downloading")
        partial = target.with_name(name + ".partial")
        with urllib.request.urlopen(url, timeout=60) as reply, open(partial, "wb") as file:
            shutil.copyfileobj(reply, file)
        partial.rename(target)


if __name__ == "__main__":
    main()
