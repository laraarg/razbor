// Turns the raw readings into what the popup shows. No browser features here,
// so the tests can run it in Node.
import { readContext } from "./context.js";
import { expressionsAround, expressionsWithin } from "./expressions.js";
import { allForms, lookup } from "./lookup.js";
import { rankReadings } from "./rank.js";
import { buildTables } from "./tables.js";

// `words` are the candidates for one word, such as "кто-то" and then "кто".
// `before` and `after` are the text around it. If the reader selected several
// words, `phrase` has them all and `words` is empty. `yoAdded` means that we put
// the page's ё letters there ourselves, so they say nothing about its author.
export async function answer({ words = [], phrase = "", before = "", after = "", yoAdded = false }, loadJson) {
  const candidates = phrase ? expressionsWithin(phrase) : expressionsAround(before, words[0], after);
  const expression = await firstFound(candidates, loadJson);
  if (expression) expression.readings = await describe(expression.readings, loadJson);
  if (phrase) return { word: phrase, expression, readings: [] };

  const found = await firstFound(words, loadJson);
  if (!found) return { word: words[0], expression, readings: [] };
  const context = await readContext(
    { word: found.word, before, after, yoAdded }, (word) => lookup(word, loadJson));
  const ranked = rankReadings(found.readings, context);
  return { word: found.word, expression, readings: await describe(ranked, loadJson) };
}

async function firstFound(candidates, loadJson) {
  for (const word of candidates) {
    const readings = await lookup(word, loadJson);
    if (readings.length) return { word, readings: joinStresses(readings) };
  }
  return null;
}

// Some words have two correct stresses, such as добро́ and до́бро ("kindly").
// Those are one reading with two forms. But ру́ки and руки́ have different
// grammar, so they stay apart.
export function joinStresses(readings) {
  const joined = [];
  for (const reading of readings) {
    const twin = joined.find((other) =>
      other.lexeme === reading.lexeme && other.labels.join() === reading.labels.join());
    if (twin) twin.forms.push(reading.form);
    else joined.push({ ...reading, forms: [reading.form] });
  }
  return joined;
}

async function describe(readings, loadJson) {
  const manifest = await loadJson("manifest.json");
  return Promise.all(readings.map(async (reading) => {
    const { forms, labels, fitting, likely, tied, reason, lexeme } = reading;
    const { lemma, pos, meanings, info = [], base = "", source = "wiktionary" } = lexeme;
    const baseMeanings = base ? await meaningsOfBase(lexeme, loadJson) : [];
    const tables = buildTables(lexeme, allForms(manifest, lexeme), reading);
    return {
      forms, lemma, pos, info, labels, fitting, likely, tied, reason, meanings, base, baseMeanings, source, tables,
    };
  }));
}

// Some meanings only point to another word: "past participle of прочита́ть", or
// "diminutive of год". So the popup also shows what that word means.
async function meaningsOfBase({ base, pos }, loadJson) {
  const readings = await lookup(base, loadJson);
  const wanted = pos === "participle" ? "verb" : pos;
  return readings.find((r) => r.lexeme.pos === wanted && r.lexeme.lemma === base)?.lexeme.meanings ?? [];
}
