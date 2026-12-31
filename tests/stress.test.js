// Checks the stress of whole pages. Needs `npm run build` first.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { stressInContext, stressWords } from "../extension/stress.js";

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

// The word in brackets is the one to stress. "" means that nothing is shown.
const sentences = {
  "Он живёт без [руки]": "руки́",
  "без моей [сестры]": "сестры́",
  "тепло твоей [руки]": "руки́",
  "Устали мои [руки]": "ру́ки",
  "[руки] твоей тепло": "руки́",
  "[Руки] мои устали": "ру́ки",
  "[сестры] моей нет": "сестры́",
  "Он боится холодной [воды]": "воды́",
  "Он достиг [страны]": "страны́",
  "Там не было [сестры]": "сестры́",
  "Я не вижу [реки]": "",
  "Я вижу [реки]": "ре́ки",
  "Её власть [велика]": "велика́",
  "Он родился в конце 1989 [года]": "го́да",
  "В том же [году] он уехал": "году́",
  "[Большая] часть города": "бо́льшая",
  "[Большая] книга": "больша́я",
  "Нож из [стали]": "ста́ли",
  "[Все] люди равны": "все",
  "[Замок] на двери сломан": "",
};
test("ambiguous words get the stress that fits the context, if any", async () => {
  const places = Object.keys(sentences).map((sentence) => {
    const [, before, word, after] = /(.*)\[(.*)\](.*)/.exec(sentence);
    return { word, before, after };
  });
  const results = await stressInContext(places, loadJson);
  assert.deepEqual(Object.fromEntries(Object.keys(sentences).map((s, i) => [s, results[i]])), sentences);
});
