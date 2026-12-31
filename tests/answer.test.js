// Checks how readings are grouped for the popup. Needs `npm run build` first.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { answer } from "../extension/answer.js";

const loadJson = async (name) =>
  JSON.parse(await readFile(new URL(`../extension/data/${name}`, import.meta.url), "utf8"));
const pairs = ({ groups }) => groups.map((g) => `${g.form} < ${g.lemma}`);

test("все: near-duplicates are grouped", async () => {
  const result = await answer({ words: ["все"] }, loadJson);
  assert.deepEqual(pairs(result).sort(), ["все < весь", "все < все", "всё < весь", "всё < всё"]);
});

test("руки: both stresses of one word stay separate", async () => {
  assert.deepEqual(pairs(await answer({ words: ["руки"] }, loadJson)).sort(), ["ру́ки < рука́", "руки́ < рука́"]);
});

test("the second candidate is used if the first is unknown", async () => {
  const result = await answer({ words: ["замок-абракадабра", "замок"] }, loadJson);
  assert.equal(result.word, "замок");
  assert.ok(result.groups.length);
});

test("a participle also shows what its verb means", async () => {
  const { groups } = await answer({ words: ["прочитанный"] }, loadJson);
  assert.ok(groups[0].entries[0].baseMeanings.length);
});

test("an unknown word gives an empty answer", async () => {
  assert.deepEqual(await answer({ words: ["абракадабрище"] }, loadJson), { word: "абракадабрище", expression: null, groups: [] });
});

test("an expression is found from either of its words, or both", async () => {
  for (const query of [
    { words: ["Добро"], after: " пожаловать в Википедию," },
    { words: ["пожаловать"], before: "Добро ", after: " в Википедию," },
    { phrase: "Добро пожаловать" },
    { phrase: "Добро пожаловать в Википедию" },
  ]) {
    const { expression } = await answer(query, loadJson);
    assert.deepEqual(expression.groups[0].entries[0].meanings, ["welcome!"], JSON.stringify(query));
  }
});

test("an expression is recognized in other cases", async () => {
  const { expression } = await answer({ words: ["дороги"], before: "у железной " }, loadJson);
  assert.equal(expression.groups[0].lemma, "желе́зная доро́га");
});
