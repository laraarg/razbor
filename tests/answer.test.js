// Checks how readings are grouped for the popup. Needs `npm run build` first.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { answer } from "../extension/answer.js";

const loadJson = async (name) =>
  JSON.parse(await readFile(new URL(`../extension/data/${name}`, import.meta.url), "utf8"));
const pairs = ({ groups }) => groups.map((g) => `${g.form} < ${g.lemma}`);

test("все: near-duplicates are grouped", async () => {
  const result = await answer(["все"], loadJson);
  assert.deepEqual(pairs(result).sort(), ["все < весь", "все < все", "всё < весь", "всё < всё"]);
});

test("руки: both stresses of one word stay separate", async () => {
  assert.deepEqual(pairs(await answer(["руки"], loadJson)).sort(), ["ру́ки < рука́", "руки́ < рука́"]);
});

test("the second candidate is used if the first is unknown", async () => {
  const result = await answer(["замок-абракадабра", "замок"], loadJson);
  assert.equal(result.word, "замок");
  assert.ok(result.groups.length);
});

test("a participle also shows what its verb means", async () => {
  const { groups } = await answer(["прочитанный"], loadJson);
  assert.ok(groups[0].entries[0].baseMeanings.length);
});

test("an unknown word gives an empty answer", async () => {
  assert.deepEqual(await answer(["абракадабрище"], loadJson), { word: "абракадабрище", groups: [] });
});
