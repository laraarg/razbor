// Turns the raw readings into what the popup shows. No browser features here,
// so the tests can run it in Node.
import { readContext } from "./context.js";
import { expressionsAround, expressionsWithin } from "./expressions.js";
import { lookup } from "./lookup.js";
import { rankReadings } from "./rank.js";

// `words` are the candidates for one word, such as "кто-то" and then "кто".
// `before` and `after` are the text around it. If the reader selected several
// words, `phrase` has them all and `words` is empty.
export async function answer({ words = [], phrase = "", before = "", after = "" }, loadJson) {
  const candidates = phrase ? expressionsWithin(phrase) : expressionsAround(before, words[0], after);
  const expression = await firstFound(candidates, loadJson);
  if (expression) expression.readings = await describe(expression.readings, loadJson);
  if (phrase) return { word: phrase, expression, readings: [] };

  const found = await firstFound(words, loadJson);
  if (!found) return { word: words[0], expression, readings: [] };
  const context = await readContext({ word: found.word, before, after }, loadJson);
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
  return Promise.all(readings.map(async ({ forms, labels, fitting, likely, reason, lexeme }) => {
    const { lemma, pos, meanings, info = [], base = "", source = "wiktionary" } = lexeme;
    const baseMeanings = base ? await meaningsOfVerb(base, loadJson) : [];
    return { forms, lemma, pos, info, labels, fitting, likely, reason, meanings, base, baseMeanings, source };
  }));
}

// A participle's own meaning is only "past participle of прочита́ть", so the
// popup also shows what прочита́ть means.
async function meaningsOfVerb(verb, loadJson) {
  const readings = await lookup(verb, loadJson);
  return readings.find((r) => r.lexeme.pos === "verb" && r.lexeme.lemma === verb)?.lexeme.meanings ?? [];
}
