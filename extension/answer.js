// Turns the raw readings into what the popup shows. No browser features here,
// so the tests can run it in Node.
import { lookup } from "./lookup.js";

// Tries each candidate in turn, such as "кто-то" and then "кто".
export async function answer(words, loadJson) {
  for (const word of words) {
    const readings = await lookup(word, loadJson);
    if (readings.length) {
      return { word, groups: await addBaseMeanings(groupReadings(readings), loadJson) };
    }
  }
  return { word: words[0], groups: [] };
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
