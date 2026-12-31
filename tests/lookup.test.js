// Looks up real words in the built dictionary. Run `npm run build` first.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { lookup, normalize } from "../extension/lookup.js";

const read = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const find = (word) => lookup(word, (name) => read(`../extension/data/${name}`));

// Checks that some reading has this form, dictionary form and grammar label.
async function expectReading(word, form, lemma, label = "") {
  const readings = await find(word);
  const found = readings.some(
    (r) => r.form === form && r.lexeme.lemma === lemma && r.labels.join(", ").includes(label),
  );
  assert.ok(found, `${word}: got ${JSON.stringify(readings.map((r) => [r.form, r.lexeme.lemma, r.labels]))}`);
}

test("normalize gives the same results as the Python version", async () => {
  for (const [word, expected] of await read("normalize-cases.json")) {
    assert.equal(normalize(word), expected);
  }
});

const cases = [
  ["дизайнер", "диза́йнер", "диза́йнер", "nominative singular"],
  ["замок", "за́мок", "за́мок", "nominative singular"],
  ["замок", "замо́к", "замо́к", "nominative singular"],
  ["книги", "кни́ги", "кни́га", "genitive singular"],
  ["руки", "ру́ки", "рука́", "nominative plural"],
  ["руки", "руки́", "рука́", "genitive singular"],
  ["все", "все", "весь", "nominative plural"],
  ["все", "всё", "всё", "nominative singular"],
  ["стали", "ста́ли", "стать", "past"],
  ["стали", "ста́ли", "сталь", "genitive singular"],
  ["людей", "люде́й", "челове́к", "genitive plural"],
  ["шел", "шёл", "идти́", "past masculine singular"],
  ["Москвы", "Москвы́", "Москва́", "genitive singular"],
  ["него", "него́", "он", "genitive"],
  ["позже", "по́зже", "по́здний", "comparative"],
  ["красив", "краси́в", "краси́вый", "short-form"],
  ["прочитанного", "прочи́танного", "прочи́танный", "genitive"],
  ["деньги", "де́ньги", "де́ньги", "nominative plural"],
  ["добро", "до́бро", "добро́"],
  ["брюнетке", "брюне́тке", "брюне́тка", "dative singular"],
];
for (const [word, form, lemma, label] of cases) {
  test(`${word} → ${form} (${lemma})`, () => expectReading(word, form, lemma, label));
}

test("typing ё means ё", async () => {
  assert.deepEqual([...new Set((await find("всё")).map((r) => r.form))], ["всё"]);
});

test("a participle is not listed a second time under its verb", async () => {
  assert.deepEqual((await find("прочитанный")).map((r) => r.lexeme.pos), ["participle"]);
});

test("unknown words give no result", async () => {
  for (const word of ["абракадабрище", "hello", "", "ъъъ"]) assert.deepEqual(await find(word), []);
});
