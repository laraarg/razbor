// Checks which readings the popup gets, and in what order. Needs `npm run build` first.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { answer } from "../extension/answer.js";

const loadJson = async (name) =>
  JSON.parse(await readFile(new URL(`../extension/data/${name}`, import.meta.url), "utf8"));
const top = async (query) => (await answer(query, loadJson)).readings[0];

test("руки: both stresses stay separate, because their grammar differs", async () => {
  const { readings } = await answer({ words: ["руки"] }, loadJson);
  assert.deepEqual(readings.map((r) => r.forms).sort(), [["руки́"], ["ру́ки"]].sort());
});

test("two correct stresses of one word are one reading", async () => {
  const { readings } = await answer({ words: ["добро"] }, loadJson);
  assert.deepEqual(readings.find((r) => r.pos === "adv").forms, ["добро́", "до́бро"]);
});

// The word in brackets is looked up.
const sentences = [
  ["Он живёт без [руки]", "руки́", "noun"],
  ["У него две [руки]", "руки́", "noun"],
  ["Он поднял [руки]", "ру́ки", "noun"],
  ["[Добро] пожаловать в Википедию", "добро́", "adv"],
  ["Он говорит [хорошо]", "хорошо́", "adv"],
  ["Люди [стали] читать", "ста́ли", "verb"],
  ["Нож из [стали]", "ста́ли", "noun"],
  ["[Все] люди равны", "все", "det"],
];
for (const [sentence, form, pos] of sentences) {
  test(sentence, async () => {
    const [, before, word, after] = /(.*)\[(.*)\](.*)/.exec(sentence);
    const reading = await top({ words: [word], before, after });
    assert.deepEqual([reading.forms[0], reading.pos], [form, pos]);
  });
}

test("the reason is given when the context decides, and only then", async () => {
  assert.equal((await top({ words: ["руки"], before: "без " })).reason, "it fits after “без”");
  assert.equal((await top({ words: ["Замок"], after: " на двери сломан" })).likely, false);
});

test("the second candidate is used if the first is unknown", async () => {
  const result = await answer({ words: ["замок-абракадабра", "замок"] }, loadJson);
  assert.equal(result.word, "замок");
  assert.ok(result.readings.length);
});

test("a participle also shows what its verb means", async () => {
  assert.ok((await top({ words: ["прочитанный"] })).baseMeanings.length);
});

test("an unknown word gives an empty answer", async () => {
  assert.deepEqual(await answer({ words: ["абракадабрище"] }, loadJson), { word: "абракадабрище", expression: null, readings: [] });
});

test("an expression is found from either of its words, or both", async () => {
  for (const query of [
    { words: ["Добро"], after: " пожаловать в Википедию," },
    { words: ["пожаловать"], before: "Добро ", after: " в Википедию," },
    { phrase: "Добро пожаловать" },
    { phrase: "Добро пожаловать в Википедию" },
  ]) {
    const { expression } = await answer(query, loadJson);
    assert.deepEqual(expression.readings[0].meanings, ["welcome!"], JSON.stringify(query));
  }
});

test("an expression is recognized in other cases", async () => {
  const { expression } = await answer({ words: ["дороги"], before: "у железной " }, loadJson);
  assert.equal(expression.readings[0].lemma, "желе́зная доро́га");
});
