// Decides the stress of many words at once, for marking a whole page. No browser
// features here, so the tests can run it in Node.
import { joinStresses } from "./answer.js";
import { findNeighbours, readContext } from "./context.js";
import { findReadings, findShard } from "./lookup.js";
import { rankReadings } from "./rank.js";

const FILES_AT_ONCE = 8;
const plain = (text) => text.replaceAll("\u0301", "").toLowerCase();
const vowels = (text) => text.match(/[аеёиоуыэюя]/gi)?.length ?? 0;
const stressKnown = (form) => vowels(form) < 2 || /[ё\u0301]/i.test(form);

// Looks up many words, reading each dictionary file only once.
async function readAll(words, loadJson) {
  const manifest = await loadJson("manifest.json");
  const readings = new Map(words.map((word) => [word, []]));
  const byFile = Map.groupBy(readings.keys(), (word) => findShard(manifest, word));
  byFile.delete(null);
  const files = [...byFile];
  while (files.length) {
    await Promise.all(files.splice(0, FILES_AT_ONCE).map(async ([number, group]) => {
      const shard = await loadJson(`${number}.json`);
      for (const word of group) readings.set(word, findReadings(manifest, shard, word));
    }));
  }
  return readings;
}

// For each word, returns its form with the stress marked, "?" if several are
// possible, or "" if the dictionary doesn't know.
export async function stressWords(words, loadJson) {
  const readings = await readAll(words, loadJson);
  const results = words.map((word) => chooseStress(word, readings.get(word)));

  // интернет-магазин isn't in the dictionary, but both of its halves are.
  const compounds = words.flatMap((word, index) => (!results[index] && word.includes("-") ? [index] : []));
  if (compounds.length) {
    const parts = compounds.map((index) => words[index].split("-"));
    const stressed = await stressWords(parts.flat(), loadJson);
    for (const [i, index] of compounds.entries()) {
      const own = stressed.splice(0, parts[i].length);
      if (own.includes("?")) results[index] = "?";
      else if (own.every(Boolean)) results[index] = own.join("-");
    }
  }
  return results;
}

// она is nearly always она́, although a rare old word о́на exists. So if one stress
// is at least 50 times more common, it counts as known. On hand-labelled texts
// that was right 228 times out of 228, and a lower limit caused mistakes.
export function chooseStress(word, readings) {
  // A word in small letters isn't a name, unless it can't be anything else.
  const isLowerCase = word === word.toLowerCase();
  const usable = isLowerCase ? readings.filter((r) => r.lexeme.pos !== "name") : readings;
  // How often each form can be expected: the count of its word in real texts,
  // shared among all the forms that the word has.
  const seen = new Map();
  for (const { form, lexeme } of usable.length ? usable : readings) {
    const key = form.toLowerCase();
    seen.set(key, Math.max(seen.get(key) ?? 0, (lexeme.seen ?? 0) / lexeme.forms.length));
  }
  if (!seen.size) return "";
  const [[form, count], runnerUp] = [...seen].sort((a, b) => b[1] - a[1]);
  if (runnerUp && (count < 2 || count < 50 * runnerUp[1])) return "?";
  return stressKnown(form) && plain(form).length === plain(word).length ? form : "";
}

// For words with several possible stresses, returns the one that fits the
// surrounding text best, or "" if the text doesn't favour one.
//
// Measured on hand-labelled sentences: with a lead of at least 0.5 points, 94%
// were right. With a smaller lead only about 60% were, so those aren't shown.
const ENOUGH_LEAD = 0.5;
export async function stressInContext(places, loadJson) {
  const contexts = places.map(findNeighbours);
  const words = contexts.flatMap(({ word, before, after }) => [word, ...before, ...after]);
  const readings = await readAll([...new Set(words)], loadJson);
  return Promise.all(places.map(async (place) => {
    const own = readings.get(place.word);
    if (!own.length) return "";
    const context = await readContext(place, (word) => readings.get(word));
    const ranked = rankReadings(joinStresses(own), context);
    const form = ranked[0].forms[0];
    const rival = ranked.find((reading) => !reading.forms.includes(form));
    const isClear = !rival || ranked[0].score - rival.score >= ENOUGH_LEAD;
    return isClear && stressKnown(form) ? form.toLowerCase() : "";
  }));
}
