// Prepares what rank.js needs: the nearest words in the sentence, looked up.
import { normalize } from "./lookup.js";

// Words and also numbers, because "5 лет" and "1989 года" depend on them.
const WORD = /[а-яё\u0300\u0301\u0306\u0308]+(?:-[а-яё\u0300\u0301\u0306\u0308]+)*|\d+/gi;
const SENTENCE_END = /[.!?…;:\n]/;
const NEIGHBOURS = 5;

// Finds the neighbouring words, without looking them up yet.
export function findNeighbours({ word, before = "", after = "", yoAdded = false }) {
  // The text around the selection can start or end in the middle of the word.
  const left = before.replace(/[а-яё\u0300\u0301\u0306\u0308-]+$/i, "").split(SENTENCE_END).at(-1);
  const right = after.replace(/^[а-яё\u0300\u0301\u0306\u0308-]+/i, "").split(SENTENCE_END)[0];
  const wordsBefore = left.match(WORD) ?? [];
  return {
    word,
    before: wordsBefore.slice(-NEIGHBOURS).reverse(),
    after: (right.match(WORD) ?? []).slice(0, NEIGHBOURS),
    startsSentence: wordsBefore.length === 0,
    sentenceHasYo: !yoAdded && /ё/i.test(left + right),
  };
}

// `readingsOf` gives a word's readings, either directly or as a promise.
export async function readContext(query, readingsOf) {
  const context = findNeighbours(query);
  const lookUpAll = (words) => Promise.all(words.map(async (word) =>
    ({ word: normalize(word), readings: await readingsOf(word) })));
  return { ...context, before: await lookUpAll(context.before), after: await lookUpAll(context.after) };
}
