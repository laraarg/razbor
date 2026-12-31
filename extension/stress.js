// Decides the stress of many words at once, for marking a whole page. No browser
// features here, so the tests can run it in Node.
import { findReadings, findShard } from "./lookup.js";

const FILES_AT_ONCE = 8;
const plain = (text) => text.replaceAll("\u0301", "").toLowerCase();
const vowels = (text) => text.match(/[аеёиоуыэюя]/gi)?.length ?? 0;
const stressKnown = (form) => vowels(form) < 2 || /[ё\u0301]/i.test(form);

// For each word, returns its form with the stress marked, "?" if several are
// possible, or "" if the dictionary doesn't know.
export async function stressWords(words, loadJson) {
  const manifest = await loadJson("manifest.json");
  const results = new Array(words.length).fill("");
  const byFile = new Map();
  for (const [index, word] of words.entries()) {
    const number = findShard(manifest, word);
    if (number === null) continue;
    if (!byFile.has(number)) byFile.set(number, []);
    byFile.get(number).push(index);
  }
  const files = [...byFile];
  while (files.length) {
    await Promise.all(files.splice(0, FILES_AT_ONCE).map(async ([number, indexes]) => {
      const shard = await loadJson(`${number}.json`);
      for (const index of indexes) {
        results[index] = chooseStress(words[index], findReadings(manifest, shard, words[index]));
      }
    }));
  }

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
