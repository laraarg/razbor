// Checks which groups of words are tried as expressions. Needs no dictionary.
import assert from "node:assert/strict";
import { test } from "node:test";
import { expressionsAround, expressionsWithin } from "../extension/expressions.js";

test("the longest groups around the word come first", () => {
  assert.deepEqual(expressionsAround("я ", "потому", ", что"), ["я потому что", "я потому", "потому что"]);
});

test("a new sentence ends the group", () => {
  assert.deepEqual(expressionsAround("Привет. ", "Добро", " пожаловать! Это"), ["Добро пожаловать"]);
});

test("the rest of a hyphenated word isn't a neighbour", () => {
  assert.deepEqual(expressionsAround("Там кто-", "кто-то", " был"), ["Там кто-то был", "Там кто-то", "кто-то был"]);
  assert.deepEqual(expressionsAround("", "кто-то", "-то был"), ["кто-то был"]);
});

test("a selected phrase is tried whole, then in parts", () => {
  assert.deepEqual(expressionsWithin("Добро пожаловать в"), ["Добро пожаловать в", "Добро пожаловать", "пожаловать в"]);
});
