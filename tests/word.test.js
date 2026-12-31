// Checks how a selection becomes a word. Needs no dictionary and no browser.
import assert from "node:assert/strict";
import { test } from "node:test";
import "../extension/word.js";

const { wordsToTry } = globalThis.RussianReader;

test("plain selections", () => {
  assert.deepEqual(wordsToTry(" замок, "), ["замок"]);
  assert.deepEqual(wordsToTry("замо́к"), ["замо́к"]);
  assert.deepEqual(wordsToTry("не\u00adбо"), ["небо"]);
  for (const text of ["", "hello", "два слова"]) assert.deepEqual(wordsToTry(text), []);
});

test("half of a hyphenated word finds the whole word first", () => {
  const text = "Там кто-то был";
  assert.deepEqual(wordsToTry("кто", text, 4), ["кто-то", "кто"]);
  assert.deepEqual(wordsToTry("то", text, 8), ["кто-то", "то"]);
});

test("a repeated word uses the selected place, not the first match", () => {
  assert.deepEqual(wordsToTry("то", "кто-то или то", 11), ["то"]);
});
