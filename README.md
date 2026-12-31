# Razbor: Russian Reader

A browser extension that shows the stress, meaning and forms of Russian words.
It works offline, using a dictionary stored on your computer. *Разбор* means
"taking apart": in Russian schools, it's the analysis of a word or sentence.

It shows stress, meanings, grammar and tables of forms, with the likeliest reading first.

## Setup

You need Python 3.12 or newer and Node.js 20 or newer. There is nothing to install.

    npm run download   # about 120 MB, only needed once
    npm run build      # about a minute; writes extension/data/
    npm test

Then load it in Brave (or Chrome):

1. Open `brave://extensions` (or `chrome://extensions`).
2. Turn on "Developer mode".
3. Choose "Load unpacked" and pick the `extension/` folder.
4. Reload any page that was already open.

Hold Alt and double-click a Russian word. Or select a word, right-click it and
choose "Look up". That also works for expressions, such as Добро пожаловать. Escape closes the popup.

Click the extension's toolbar button to show stress marks on the whole page, and
again to remove them. A dotted underline means that the word has several possible stresses. Blue: the
mark shown is the likeliest one here, right about 94% of the time. Red: the context doesn't decide.

After changing the code, press the reload arrow on the extension's card, then
reload the page. `npm run test:browser` tries it in both browsers.

To measure how much of a Russian text the dictionary covers:

    python3 -m builder.build some-text.txt

To measure how often the likeliest reading is the right one:

    npm run score               # sentences for tuning the rules
    npm run score -- test       # sentences to check the result, not for tuning
    npm run score -- --misses   # lists the most frequent mistakes

## How it fits together

- `builder/` (Python, run occasionally) turns the two source dictionaries into `extension/data/`.
  - `wiktionary.py` and `openrussian.py` each read one source.
  - `merge.py` combines them: Wiktionary wins, OpenRussian fills gaps.
  - `frequency.py` counts how often each word is used, which helps the ranking.
  - `shards.py` splits the result by first letters, so a lookup loads one small file.
- `extension/` is what the browser loads.
  - `content.js` runs in each page and notices the double-click. `word.js` works
    out which word was meant, and `popup.js` draws the answer.
  - `page-stress.js` adds stress marks to the whole page, and `stress.js` decides
    which ones.
  - `background.js` keeps the dictionary and answers the pages' questions.
    `lookup.js` finds the readings and `answer.js` groups them for the popup.
    `expressions.js` spots expressions of several words around the one looked up.
    `context.js` looks up the neighbouring words, and `rank.js` uses them to put
    the likeliest reading first. `tables.js` arranges a word's forms into tables.

The spelling rules exist in both `builder/text.py` and `extension/lookup.js`, and must
match. Both are tested against `tests/normalize-cases.json`.

## Privacy

Nothing you read or look up leaves your computer. See [PRIVACY.md](PRIVACY.md).

## Licenses

Font: Noto Sans, SIL Open Font License (`extension/font/OFL.txt`).
Code: MIT (`LICENSE`). Dictionary files: CC BY-SA 4.0 (`DATA-LICENSE.md`).
