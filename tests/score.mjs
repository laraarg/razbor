// Measures how often the top reading is right, using sentences whose words were
// labelled by hand (UD Russian GSD, CC BY-SA 4.0; `npm run download` fetches it).
// Tune the rules on "dev" only. "test" stays unseen, for an honest final score.
// Usage: npm run score [dev|test] [--misses]
import { readFile } from "node:fs/promises";
import { joinStresses } from "../extension/answer.js";
import { readContext } from "../extension/context.js";
import { lookup, normalize } from "../extension/lookup.js";
import { rankReadings } from "../extension/rank.js";

const part = process.argv.includes("test") ? "test" : "dev";
const root = new URL("..", import.meta.url);
const files = new Map();
const loadJson = (name) => {
  if (!files.has(name)) files.set(name, readFile(new URL(`extension/data/${name}`, root), "utf8").then(JSON.parse));
  return files.get(name);
};

const KINDS = {
  NOUN: ["noun", "name"], PROPN: ["name", "noun"], VERB: ["verb", "participle"], AUX: ["verb"],
  ADJ: ["adj", "participle", "det", "num"], DET: ["det", "pron", "adj"], PRON: ["pron", "det"],
  NUM: ["num"], ADV: ["adv", "other"], ADP: ["prep", "other"], CCONJ: ["conj", "other"],
  SCONJ: ["conj", "pron", "adv", "other"], PART: ["particle", "conj", "adv", "other"],
};
const CASE = {
  Nom: "nominative", Gen: "genitive", Dat: "dative", Acc: "accusative", Ins: "instrumental", Loc: "prepositional",
};

function isRight(reading, gold) {
  const { pos, lemma } = reading.lexeme;
  const base = pos === "participle" ? reading.lexeme.base : "";
  return KINDS[gold.kind].includes(pos) && [lemma, base].some((l) => normalize(l) === normalize(gold.lemma));
}
function hasRightCase(reading, gold) {
  const name = CASE[/Case=(\w+)/.exec(gold.features)?.[1]];
  if (!name) return true;
  const number = { Sing: "singular", Plur: "plural" }[/Number=(\w+)/.exec(gold.features)?.[1]];
  return reading.labels.slice(0, reading.fitting ?? undefined).some((label) =>
    label.includes(name) && (!["noun", "name"].includes(reading.lexeme.pos) || !number || label.includes(number)));
}

const count = { all: 0, first: 0, ranked: 0, likely: 0, likelyRight: 0, firstCase: 0, rankedCase: 0 };
const misses = new Map();
const text = await readFile(new URL(`.cache/gsd/ru_gsd-ud-${part}.conllu`, root), "utf8");
for (const sentence of text.trim().split("\n\n")) {
  const rows = sentence.split("\n").filter((line) => /^\d+\t/.test(line)).map((line) => line.split("\t"));
  const words = rows.map(([, form, lemma, kind, , features, , , , extra]) =>
    ({ form, lemma, kind, features, space: extra.includes("SpaceAfter=No") ? "" : " " }));
  const join = (list) => list.map((w) => w.form + w.space).join("");
  for (const [index, gold] of words.entries()) {
    if (!KINDS[gold.kind]) continue;
    const readings = joinStresses(await lookup(gold.form, loadJson));
    // Only words where there is something to choose, and a right answer exists.
    if (readings.length < 2) continue;
    if (!readings.some((r) => isRight(r, gold))) continue;
    const context = await readContext(
      { word: gold.form, before: join(words.slice(0, index)), after: ` ${join(words.slice(index + 1))}` },
      (word) => lookup(word, loadJson));
    const [top] = rankReadings(readings, context);
    const right = isRight(top, gold);
    count.all++;
    count.first += isRight(readings[0], gold);
    count.firstCase += isRight(readings[0], gold) && hasRightCase({ ...readings[0], fitting: 1 }, gold);
    count.ranked += right;
    count.rankedCase += right && hasRightCase(top, gold);
    count.likely += Boolean(top.likely);
    count.likelyRight += Boolean(top.likely) && right;
    if (!right) {
      const key = `${normalize(gold.form)}: ${top.lexeme.lemma} ${top.lexeme.pos}, should be ${gold.lemma} ${gold.kind}`;
      misses.set(key, (misses.get(key) ?? 0) + 1);
    }
  }
}
const percent = (value, all = count.all) => `${((100 * value) / all).toFixed(1)}%`;
console.log(`${part}: ${count.all} words with several readings`);
console.log(`  right word on top:            ${percent(count.ranked)} (without ranking ${percent(count.first)})`);
console.log(`  right word and right case:    ${percent(count.rankedCase)} (without ranking ${percent(count.firstCase)})`);
console.log(`  marked "likely":              ${percent(count.likely)}, of which right ${percent(count.likelyRight, count.likely)}`);
if (process.argv.includes("--misses")) {
  for (const [miss, times] of [...misses].sort((a, b) => b[1] - a[1]).slice(0, 45)) console.log(`  ${times} × ${miss}`);
}
