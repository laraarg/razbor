// Prepares what rank.js needs: the nearest words in the sentence, looked up.
import { lookup, normalize } from "./lookup.js";

const WORD = /[а-яё\u0300\u0301\u0306\u0308]+(?:-[а-яё\u0300\u0301\u0306\u0308]+)*/gi;
const SENTENCE_END = /[.!?…;:\n]/;
const NEIGHBOURS = 3;

export async function readContext({ word, before, after, yoAdded = false }, loadJson) {
  // The text around the selection can start or end in the middle of the word.
  const left = before.replace(/[а-яё\u0300\u0301\u0306\u0308-]+$/i, "").split(SENTENCE_END).at(-1);
  const right = after.replace(/^[а-яё\u0300\u0301\u0306\u0308-]+/i, "").split(SENTENCE_END)[0];
  const lookUpAll = (words) => Promise.all(words.map(async (neighbour) => ({
    word: normalize(neighbour),
    readings: await lookup(neighbour, loadJson),
  })));
  const wordsBefore = left.match(WORD) ?? [];
  return {
    word,
    before: await lookUpAll(wordsBefore.slice(-NEIGHBOURS).reverse()),
    after: await lookUpAll((right.match(WORD) ?? []).slice(0, NEIGHBOURS)),
    startsSentence: wordsBefore.length === 0,
    sentenceHasYo: !yoAdded && /ё/i.test(left + right),
  };
}
