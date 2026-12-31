// Checks the stress of whole pages. Needs `npm run build` first.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { stressWords } from "../extension/stress.js";

const loadJson = async (name) =>
  JSON.parse(await readFile(new URL(`../extension/data/${name}`, import.meta.url), "utf8"));

const cases = {
  книга: "кни́га", Москвы: "москвы́", шел: "шёл", год: "год", она: "она́", после: "по́сле",
  замок: "?", руки: "?", все: "?", // several stresses are possible
  абракадабрище: "", hello: "", // unknown: never guess
  "кто-то": "кто́-то", "книга-замок": "?", "книга-машина": "кни́га-маши́на",
};
test("known, ambiguous and unknown words", async () => {
  const results = await stressWords(Object.keys(cases), loadJson);
  assert.deepEqual(Object.fromEntries(Object.keys(cases).map((word, i) => [word, results[i]])), cases);
});
