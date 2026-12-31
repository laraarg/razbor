"""Downloads the source dictionaries into .cache/sources (about 115 MB)."""
import shutil
import urllib.request

from .paths import SOURCES

KAIKKI = "https://kaikki.org/dictionary/Russian/kaikki.org-dictionary-Russian.jsonl.gz"
# This exact version of the OpenRussian files, so that they can't change under us.
OPENRUSSIAN = ("https://raw.githubusercontent.com/Badestrand/russian-dictionary/"
               "50e210c4803237779cb562bc1abcea529066031c/")
FILES = {
    "kaikki-ru.jsonl.gz": KAIKKI,
    **{f"{name}.csv": f"{OPENRUSSIAN}{name}.csv"
       for name in ("nouns", "verbs", "adjectives", "others")},
}


def main():
    SOURCES.mkdir(parents=True, exist_ok=True)
    for name, url in FILES.items():
        target = SOURCES / name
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
