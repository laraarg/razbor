// Turns the raw readings into what the popup shows. No browser features here,
// so the tests can run it in Node.
import { expressionsAround, expressionsWithin } from "./expressions.js";
import { lookup } from "./lookup.js";

// `words` are the candidates for one word, such as "кто-то" and then "кто".
// `before` and `after` are the text around it. If the reader selected several
// words, `phrase` has them all and `words` is empty.
export async function answer({ words = [], phrase = "", before = "", after = "" }, loadJson) {
  const candidates = phrase ? expressionsWithin(phrase) : expressionsAround(before, words[0], after);
  const expression = await firstFound(candidates, loadJson);
  if (phrase) return { word: phrase, expression, groups: [] };
  const found = await firstFound(words, loadJson);
  return { word: found?.word ?? words[0], expression, groups: found?.groups ?? [] };
}

async function firstFound(candidates, loadJson) {
  for (const word of candidates) {
    const readings = await lookup(word, loadJson);
    if (readings.length) {
      return { word, groups: await addBaseMeanings(groupReadings(readings), loadJson) };
    }
  }
  return null;
}

// все has 11 readings, but only 4 different pairs of form and dictionary form.
// Each pair becomes one group, with one entry per part of speech inside it.
export function groupReadings(readings) {
  const groups = new Map();
  for (const { form, labels, lexeme } of readings) {
    const { lemma, pos, meanings, info = [], base = "", source = "wiktionary" } = lexeme;
    const key = `${form}|${lemma}`;
    if (!groups.has(key)) groups.set(key, { form, lemma, entries: [] });
    groups.get(key).entries.push({ pos, info, labels, meanings, base, source });
  }
  return [...groups.values()];
}

// A participle's own meaning is only "past participle of прочита́ть", so add
// what прочита́ть means.
async function addBaseMeanings(groups, loadJson) {
  for (const entry of groups.flatMap((group) => group.entries)) {
    if (!entry.base) continue;
    const readings = await lookup(entry.base, loadJson);
    const verb = readings.find((r) => r.lexeme.pos === "verb" && r.lexeme.lemma === entry.base);
    if (verb) entry.baseMeanings = verb.lexeme.meanings;
  }
  return groups;
}
