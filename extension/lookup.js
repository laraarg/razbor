// Finds a word in the dictionary files. No browser features are used here, so
// the tests can run this file directly in Node.

const STRESS_MARKS = /[\u0300\u0301]/g;

// The spelling used for searching: lower case, no stress marks, ё as е.
// Must give the same result as normalize() in builder/text.py.
export function normalize(word) {
  return withoutStress(word).replaceAll("ё", "е");
}

function withoutStress(word) {
  return word.normalize("NFD").replace(STRESS_MARKS, "").normalize("NFC").toLowerCase();
}

// Shards are named after first letters of different lengths. The longest name
// that the word starts with is the right one. Returns null if there is none.
export function findShard(manifest, word) {
  const key = normalize(word);
  for (let length = key.length; length > 0; length--) {
    const prefix = key.slice(0, length);
    if (Object.hasOwn(manifest.shards, prefix)) return manifest.shards[prefix];
  }
  return null;
}

// Each file's forms by their search spelling. Made once per file, because one
// lookup also needs the neighbouring words. A WeakMap forgets unused files.
const indexes = new WeakMap();
function formsIn(shard) {
  if (indexes.has(shard)) return indexes.get(shard);
  const index = new Map();
  for (const lexeme of shard) {
    for (const [form, ...labelIds] of lexeme.forms) {
      // The builder has already tidied these forms, so this much is enough. It's
      // several times faster than normalize(), which matters for whole pages.
      const key = form.replaceAll("\u0301", "").toLowerCase().replaceAll("ё", "е");
      if (!index.has(key)) index.set(key, []);
      index.get(key).push({ form, labelIds, lexeme });
    }
  }
  indexes.set(shard, index);
  return index;
}

// Returns every possible reading of the word: one per lexeme and stress.
export function findReadings(manifest, shard, word) {
  const key = normalize(word);
  // Most texts write ё as е, so шел must find шёл. But someone who typed всё
  // did mean ё, so все is then not a match.
  const exact = /ё/i.test(word.normalize("NFC")) ? withoutStress(word) : null;
  const readings = [];
  for (const { form, labelIds, lexeme } of formsIn(shard).get(key) ?? []) {
    if (exact && withoutStress(form) !== exact) continue;
    const labels = labelIds.map((id) => manifest.labels[id]).filter(Boolean);
    readings.push({ form, labels, lexeme });
  }
  return readings.filter((reading) => !isCoveredByParticiple(reading, readings));
}

// All forms of a word, with their labels written out.
export function allForms(manifest, lexeme) {
  return lexeme.forms.map(([form, ...ids]) => ({ form, labels: ids.map((id) => manifest.labels[id]) }));
}

// прочитанный is both a cell in прочитать's table and a word with its own
// table. Keep only the second one, which says more.
function isCoveredByParticiple(reading, all) {
  const { labels, lexeme } = reading;
  if (lexeme.pos !== "verb" || !labels.length) return false;
  if (!labels.every((label) => label.startsWith("participle"))) return false;
  return all.some(
    (other) =>
      other.lexeme.pos === "participle" &&
      other.lexeme.base === lexeme.lemma &&
      other.form === reading.form,
  );
}

// `loadJson(name)` reads one file from data/. The extension and the tests each
// pass in their own version.
export async function lookup(word, loadJson) {
  const manifest = await loadJson("manifest.json");
  const number = findShard(manifest, word);
  if (number === null) return [];
  return findReadings(manifest, await loadJson(`${number}.json`), word);
}
