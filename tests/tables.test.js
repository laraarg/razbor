// Checks the tables of real words. Needs `npm run build` first.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { answer } from "../extension/answer.js";

const loadJson = async (name) =>
  JSON.parse(await readFile(new URL(`../extension/data/${name}`, import.meta.url), "utf8"));

// Writes a table as text: "/" separates forms, "|" cells, and [ ] marks matches.
async function tablesOf(word, pos, context = {}) {
  const { readings } = await answer({ words: [word], ...context }, loadJson);
  const { tables } = readings.find((r) => r.pos === pos);
  const cell = ({ forms }) => forms.map(({ form, note, match }) =>
    (match === "likely" ? `[${form}]` : match ? `(${form})` : form) + (note ? ` ${note}` : "")).join("/");
  return Object.fromEntries(tables.map(({ title, columns, rows, note }) => [title ?? "note", rows
    ? { columns, ...Object.fromEntries(rows.map((row) => [row.name, row.cells.map(cell).join(" | ")])) }
    : note]));
}

test("noun: the form that fits the context is marked", async () => {
  const { Cases } = await tablesOf("руки", "noun", { before: "без " });
  assert.deepEqual(Cases.columns, ["singular", "plural"]);
  assert.equal(Cases.genitive, "[руки́] | рук");
  assert.equal(Cases.nominative, "рука́ | ру́ки");
});

test("noun: other possible cells are marked lightly", async () => {
  const { Cases } = await tablesOf("стали", "noun", { before: "из " });
  assert.equal(Cases.genitive, "[ста́ли] | ста́лей");
  assert.equal(Cases.nominative, "сталь | (ста́ли)");
});

test("noun: two plurals, extra cases, and no diminutives", async () => {
  const { Cases, "Other forms": other } = await tablesOf("год", "noun");
  assert.equal(Cases.nominative.split(" | ")[1], "го́ды/года́/лета́");
  assert.equal(Cases.locative, "году́ | ");
  assert.equal(other, undefined);
});

test("noun without a plural, and one that never changes", async () => {
  assert.equal((await tablesOf("молоко", "noun")).Cases.columns, null);
  assert.deepEqual(await tablesOf("такси", "noun"), {});
  const { readings } = await answer({ words: ["такси"] }, loadJson);
  assert.ok(readings[0].info.includes("indecl"));
});

test("adjective: genders and short forms", async () => {
  const { Cases, "Other forms": other } = await tablesOf("красивого", "adj");
  assert.deepEqual(Cases.columns, ["masculine", "neuter", "feminine", "plural"]);
  assert.match(Cases.genitive, /^\[краси́вого\] \| \[краси́вого\] \| краси́вой \| краси́вых$/);
  assert.match(Cases["short form"], /^краси́в \| краси́во \| краси́ва \| краси́вы$/);
  assert.match(other.comparative, /краси́вее/);
});

test("imperfective verb", async () => {
  const tables = await tablesOf("читаю", "verb");
  assert.equal(tables.Present["я · мы"], "[чита́ю] | чита́ем");
  assert.match(tables.Future, /бу́ду.*чита́ть/);
  assert.equal(tables.Past[""], "чита́л | чита́ло | чита́ла | чита́ли");
  assert.equal(tables["Other forms"]["active participle, present"], "чита́ющий");
});

test("perfective verb has a one-word future and no present", async () => {
  const tables = await tablesOf("прочитает", "verb");
  assert.equal(tables.Present, undefined);
  assert.equal(tables.Future["он · они́"], "[прочита́ет] | прочита́ют");
});

test("participle is declined like an adjective", async () => {
  const { Cases } = await tablesOf("прочитанной", "participle");
  assert.match(Cases.genitive, /прочи́танной/);
  assert.match(Cases["short form"], /^прочи́тан \|/);
});

test("adjective with only short forms", async () => {
  assert.equal((await tablesOf("рада", "adj"))["Short forms"][""], "рад | ра́до | [ра́да] | ра́ды");
});

test("pronoun and number", async () => {
  assert.equal((await tablesOf("него", "pron")).Cases.columns, null);
  const { Cases } = await tablesOf("две", "num");
  assert.equal(Cases.genitive, "двух | двух | двух");
  assert.match(Cases.nominative, /^два \| два \| \[?\(?две/);
});

test("a diminutive is its own word, and says what it comes from", async () => {
  const { readings } = await answer({ words: ["годика"] }, loadJson);
  assert.equal(readings[0].lemma, "го́дик");
  assert.deepEqual(readings[0].baseMeanings, ["year"]);
});
