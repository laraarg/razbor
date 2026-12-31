# Russian Reader (working name)

A browser extension, in progress, that shows the stress, meaning and forms of
Russian words. It works offline, using a dictionary stored on your computer.

So far there is the dictionary builder and the lookup code, but no popup yet.

## Setup

You need Python 3.12 or newer and Node.js 20 or newer. There is nothing to install.

    npm run download   # about 115 MB, only needed once
    npm run build      # about a minute; writes data/
    npm test

To measure how much of a Russian text the dictionary covers:

    python3 -m builder.build some-text.txt

## How it fits together

- `builder/` (Python, run occasionally) turns the two source dictionaries into `data/`.
  - `wiktionary.py` and `openrussian.py` each read one source.
  - `merge.py` combines them: Wiktionary wins, OpenRussian fills gaps.
  - `shards.py` splits the result by first letters, so a lookup loads one small file.
- `src/lookup.js` finds a word in `data/` and returns every possible reading.

The spelling rules exist in both `builder/text.py` and `src/lookup.js`, and must
match. Both are tested against `tests/normalize-cases.json`.

## Licenses

Code: MIT (`LICENSE`). Dictionary files: CC BY-SA 4.0 (`DATA-LICENSE.md`).
