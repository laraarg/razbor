// Finds which groups of neighbouring words could be a dictionary expression,
// such as "добро пожаловать" around "добро". The longest are tried first.
const MAX_WORDS = 8;
const LETTERS = "[а-яё\\u0300\\u0301\\u0306\\u0308]";
const WORD = `${LETTERS}+(?:-${LETTERS}+)*`;
const GAP = "[\\s,«»]+"; // a full stop or a dash ends the expression
const WORDS = new RegExp(WORD, "gi");
const RUN = new RegExp(`${WORD}(?:${GAP}${WORD})*`, "gi");
const RUN_BEFORE = new RegExp(`(?:${WORD}${GAP})+$`, "i");
const RUN_AFTER = new RegExp(`^(?:${GAP}${WORD})+`, "i");
// After double-clicking кто in кто-то, the text around it starts with "-то".
const REST_OF_WORD_BEFORE = new RegExp(`(?:${LETTERS}|-)+$`, "i");
const REST_OF_WORD_AFTER = new RegExp(`^(?:${LETTERS}|-)+`, "i");

const wordsOf = (text) => text?.match(WORDS) ?? [];

// Every run of 2 to 8 words that includes the word at `index`.
function runsThrough(words, index) {
  const runs = [];
  for (let start = Math.max(0, index - MAX_WORDS + 1); start <= index; start++) {
    for (let end = Math.max(index + 1, start + 2); end <= Math.min(words.length, start + MAX_WORDS); end++) {
      runs.push(words.slice(start, end));
    }
  }
  return runs;
}

const longestFirst = (runs) =>
  [...new Set(runs.sort((a, b) => b.length - a.length).map((run) => run.join(" ")))];

export function expressionsAround(before, word, after) {
  const left = wordsOf(before.replace(REST_OF_WORD_BEFORE, "").match(RUN_BEFORE)?.[0]);
  const right = wordsOf(after.replace(REST_OF_WORD_AFTER, "").match(RUN_AFTER)?.[0]);
  const near = left.slice(-MAX_WORDS + 1);
  return longestFirst(runsThrough([...near, word, ...right.slice(0, MAX_WORDS - 1)], near.length));
}

// For a selection of several words: all of them first, then shorter parts.
export function expressionsWithin(phrase) {
  const runs = (phrase.match(RUN) ?? []).flatMap((run) => {
    const words = wordsOf(run);
    return words.flatMap((_, index) => runsThrough(words, index));
  });
  return longestFirst(runs);
}
