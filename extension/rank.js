// Orders the readings of a word by how well they fit the words around it.
//
// Each rule below gives a reading points, and the total decides the order. The
// rules are simple on purpose, so that the popup can say why a reading is on
// top. `npm run score` measures how often the top reading is right.

// Which cases can follow each preposition.
const CASES_AFTER = {};
for (const [cases, words] of [
  ["genitive", "без безо для до из изо от ото у около возле вокруг кроме после против среди вместо ради мимо вдоль внутри вне из-за из-под близ накануне относительно путем посредством ввиду вследствие насчет"],
  ["dative", "к ко благодаря согласно вопреки навстречу"],
  ["accusative", "через сквозь про спустя"],
  ["instrumental", "над надо перед передо"],
  ["prepositional", "при"],
  ["accusative prepositional locative", "в во на о об обо"],
  ["accusative instrumental", "за под подо"],
  ["genitive instrumental", "с со между"],
  ["dative prepositional accusative", "по"],
]) {
  for (const word of words.split(" ")) CASES_AFTER[word] = cases.split(" ");
}
const TWO_TO_FOUR = new Set("два две три четыре оба обе полтора полторы".split(" "));
const MANY = new Set("пять шесть семь восемь девять десять сто много мало немного несколько сколько столько большинство".split(" "));
const PERSON = {
  я: "first-person singular", ты: "second-person singular", мы: "first-person plural",
  вы: "second-person plural", он: "third-person singular", она: "third-person singular",
  оно: "third-person singular", они: "third-person plural",
};
const BEFORE_INFINITIVE = new Set("стать мочь хотеть начать начинать продолжать должен уметь решить пытаться нужно можно надо нельзя".split(" "));

// Verbs whose object is in the genitive, not the accusative: бояться воды.
const GENITIVE_VERBS = new Set(("бояться опасаться пугаться остерегаться стесняться стыдиться избегать избежать "
  + "достигать достигнуть достичь добиваться добиться касаться коснуться лишать лишить лишаться лишиться "
  + "требовать потребовать желать пожелать придерживаться держаться заслуживать хватать хватить "
  + "слушаться послушаться ожидать дождаться дожидаться").split(" "));
const POSSESSIVE = new Set(["его́", "её", "их"]); // his, her, their

const CASES = ["nominative", "genitive", "partitive", "dative", "accusative", "instrumental", "prepositional", "locative"];
const GENDER_NAMES = { m: "masculine", f: "feminine", n: "neuter" };
const GENDERS = ["masculine", "feminine", "neuter"];
const ADJECTIVE_LIKE = new Set(["adj", "det", "participle", "num"]);
const NOUN_LIKE = new Set(["noun", "name", "pron"]);
const OLD = /^\((?:[^)]*, )?(?:archaic|dated|historical|obsolete|rare)\b/;

// мой and этот are listed as pronouns, but change their endings to match a noun,
// just like adjectives. That gives them many forms, while он and кто have few.
const isAdjectiveLike = ({ lexeme }) =>
  ADJECTIVE_LIKE.has(lexeme.pos) || (lexeme.pos === "pron" && lexeme.forms.length >= 10);

const has = (label, tag) => label.split(" ").includes(tag);
const casesOf = (label) => CASES.filter((name) => has(label, name));
const plain = (text) => text.replaceAll("\u0301", "").toLowerCase().replaceAll("ё", "е");

function isFinite(label) {
  return /person|past/.test(label) && !/participle|imperative/.test(label);
}

// Do an adjective and a noun have the same case, number and gender?
function agree(adjective, noun, nounInfo) {
  if (!casesOf(adjective).some((name) => has(noun, name))) return false;
  if (has(noun, "plural")) return has(adjective, "plural") || !GENDERS.some((g) => has(adjective, g));
  if (has(adjective, "plural")) return false;
  const gender = GENDER_NAMES[nounInfo?.find((i) => "mfn".includes(i))];
  const genders = GENDERS.filter((g) => has(adjective, g));
  return !gender || !genders.length || genders.includes(gender);
}

const agreesWithNoun = (label, readings) => readings.some((r) =>
  NOUN_LIKE.has(r.lexeme.pos) && r.labels.some((noun) => agree(label, noun, r.lexeme.info)));
const agreesWithAdjective = (label, info, readings) => readings.some((r) =>
  isAdjectiveLike(r) && r.labels.some((adjective) => agree(adjective, label, info)));

const isNumber = (item) => /^\d/.test(item?.word ?? "");

// Can this word stand between a preposition and its noun? True for adjectives,
// numbers, же in "в том же году" and или in "в 1932 или 1933 году".
function canStandBetween(item, index, items) {
  if (isNumber(item)) return true;
  if (["и", "или"].includes(item.word)) return isNumber(items[index - 1]);
  return item.readings.some((r) => isAdjectiveLike(r) || r.lexeme.pos === "particle");
}

// Which form follows a number: 1989 года, 2 года, 5 лет.
function formAfterNumber(number, lemma) {
  if (lemma === "год" && /^[12]\d{3}$/.test(number)) return "singular"; // it's a date
  if (/(^|[^1])[234]$/.test(number)) return "genitive singular";
  return /(^|[^1])1$/.test(number) ? "singular" : "plural";
}

// Can this noun be what a short adjective describes? Such as власть in "власть велика".
function isSubjectOf(shortForm, { lexeme, labels }) {
  if (!["noun", "name"].includes(lexeme.pos)) return false;
  const gender = GENDER_NAMES[lexeme.info?.find((i) => "mfn".includes(i))];
  return labels.some((label) => has(label, "nominative")
    && has(shortForm, has(label, "plural") ? "plural" : gender ?? "none"));
}

// How plausible a reading is before looking at its neighbours.
function usualness({ lexeme, form }, { word, startsSentence, sentenceHasYo }) {
  const { pos, seen, meanings } = lexeme;
  const points = [];
  if (seen) points.push([1.2 * Math.log10(1 + seen), "it's used more often"]);
  if (meanings.length && meanings.every((text) => OLD.test(text))) points.push([-3]);
  else if (OLD.test(meanings[0] ?? "")) points.push([-1]);
  if (!meanings.length) points.push([-0.5]);
  if (pos === "name") {
    const capital = /^[А-ЯЁ]/.test(word);
    points.push(capital && !startsSentence ? [3, "it has a capital letter"] : [capital ? 0 : -5]);
  }
  if (pos === "intj") points.push([-2]);
  if (pos === "noun" && plain(form).length === 1) points.push([-5]);
  if (sentenceHasYo && !/ё/i.test(form)) points.push([2, "this text writes ё where it's needed"]);
  return points;
}

// Points for one grammatical label of a reading, such as "genitive singular".
function fit(label, reading, { word, before, after }) {
  const { lexeme } = reading;
  const { pos, info } = lexeme;
  const points = [];
  const [previous] = before;
  const [next] = after;
  const adjectiveLike = isAdjectiveLike(reading) && !has(label, "short-form") && !has(label, "comparative");
  const describesNext = Boolean(next) && adjectiveLike && agreesWithNoun(label, next.readings);
  // этот acts as a noun by itself, but not in "этот город".
  const nounLike = NOUN_LIKE.has(pos) && !describesNext;
  const cases = casesOf(label);

  // In "без моей руки", the preposition is a few words back.
  let distance = before.findIndex((item) => CASES_AFTER[item.word]);
  if (!before.slice(0, Math.max(0, distance)).every(canStandBetween)) distance = -1;
  if (distance >= 0) {
    const { word } = before[distance];
    if (cases.some((name) => CASES_AFTER[word].includes(name))) points.push([4, `it fits after “${word}”`]);
    else if (distance === 0 || nounLike) points.push([-4]);
  } else if (cases.length && cases.every((name) => name === "prepositional" || name === "locative")) {
    points.push([-4]); // these cases always need a preposition
  }

  if (previous && nounLike) {
    if (isNumber(previous)) {
      const wanted = formAfterNumber(previous.word, lexeme.lemma).split(" ");
      points.push(wanted.every((tag) => has(label, tag)) ? [2, `it fits after “${previous.word}”`] : [-2]);
      if (distance < 0 && has(label, "genitive")) points.push([1]);
    } else if (TWO_TO_FOUR.has(previous.word)) {
      points.push(/genitive.*singular/.test(label) ? [4, `it fits after “${previous.word}”`] : [-1]);
    } else if (MANY.has(previous.word)) {
      points.push(has(label, "genitive") ? [3, `it fits after “${previous.word}”`] : [-1]);
    } else if (agreesWithAdjective(label, info, previous.readings)) {
      points.push([2, `it matches “${previous.word}”`]);
    } else if (distance < 0 && has(label, "genitive") && previous.readings.some((r) => r.lexeme.pos === "noun")) {
      points.push([1.5, `it follows the noun “${previous.word}”`]);
    }
    if (previous.word === "нет" && has(label, "genitive")) points.push([2, "it fits after “нет”"]);
  }
  // Songs and poems often put the describing word last: песня моя. But in
  // "сестры моей матери", моей belongs to the noun that follows it.
  if (nounLike && next) {
    const following = after[1]?.readings ?? [];
    const describesThis = next.readings.some((r) => isAdjectiveLike(r) && r.labels.some((adjective) =>
      agree(adjective, label, info) && !agreesWithNoun(adjective, following)));
    if (describesThis) points.push([1.5, `it matches “${next.word}”`]);
    if (has(label, "genitive") && after.slice(0, 2).some((item) => item.word === "нет")) {
      points.push([2, "it fits with “нет”"]);
    }
  }
  if (nounLike && distance < 0) {
    const afterVerb = previous?.readings.some((r) => r.lexeme.pos === "verb");
    // The verb can be a few words back too, as in "боится холодной воды".
    const verbAt = before.findIndex((item, index) =>
      item.readings.some((r) => r.lexeme.pos === "verb") || !canStandBetween(item, index, before));
    const verbs = (before[verbAt]?.readings ?? []).filter((r) => r.lexeme.pos === "verb").map((r) => plain(r.lexeme.lemma));
    const isNegated = before[verbAt + 1]?.word === "не";
    if (has(label, "genitive")) {
      const { word } = before[verbAt] ?? {};
      if (verbs.some((verb) => GENITIVE_VERBS.has(verb))) points.push([3, `“${word}” needs the genitive`]);
      else if (isNegated && verbs.includes("быть")) points.push([2, `it fits after “не ${word}”`]);
      // "не вижу реку" and "не вижу реки" are both possible, so only a little.
      else if (isNegated && verbs.length) points.push([0.8, `it fits after “не ${word}”`]);
    }
    if (has(label, afterVerb ? "accusative" : "nominative")) points.push([0.7]);
  }
  if (lexeme.lemma === "бо́льший" && ["часть", "половина", "доля"].some((noun) =>
    next?.readings.some((r) => r.lexeme.lemma.replaceAll("\u0301", "") === noun))) {
    points.push([6, `it's usual before “${next.word}”`]);
  }
  if (describesNext) {
    points.push([2.5, `it matches “${next.word}”`]);
  }

  if (POSSESSIVE.has(lexeme.lemma)) {
    const owned = after.slice(0, 2).find((item) => item.readings.some((r) => r.lexeme.pos === "noun"));
    points.push(owned ? [4, `it can belong with “${owned.word}”`] : [-2]);
  }

  if (pos === "verb") {
    if (has(label, "infinitive")) points.push([0.7]);
    if (isFinite(label)) {
      const subject = before.slice(0, 2).find((item) => PERSON[item.word]);
      if (subject) {
        const [person, number] = PERSON[subject.word].split(" ");
        const matches = has(label, number) && (has(label, "past") || has(label, person));
        points.push(matches ? [2.5, `it matches “${subject.word}”`] : [-2]);
      } else if (previous?.readings.some((r) => ["noun", "name"].includes(r.lexeme.pos) && r.labels.some((noun) =>
        has(noun, "nominative") && has(label, has(noun, "plural") ? "plural" : "singular")))) {
        points.push([1, `“${previous.word}” can be its subject`]);
      }
    }
    if (/imperative/.test(label)) points.push([-1.5]);
    if (/participle/.test(label)) points.push([-1.5]);
    if (previous?.word === "не") points.push([1, "it follows “не”"]);
    if (BEFORE_INFINITIVE.has(plain(lexeme.lemma)) && next?.readings.some((r) => r.labels.includes("infinitive"))) {
      points.push([2, `“${next.word}” can follow it`]);
    }
  }
  if (has(label, "short-form")) {
    points.push([-0.5]);
    // "власть велика": a short adjective says something about the noun before it.
    // A capital letter there means a name instead, such as Капустин Яр.
    if (word === word.toLowerCase() && previous?.readings.some((r) => isSubjectOf(label, r))) {
      points.push([2.5, `it can describe “${previous.word}”`]);
    }
  }
  if (pos === "adv" && [previous, next].some((item) => item?.readings.some((r) => r.lexeme.pos === "verb"))) {
    const beforeInfinitive = next?.readings.some((r) => r.labels.includes("infinitive"));
    points.push([beforeInfinitive ? 1.5 : 1, "it's next to a verb"]);
  }
  return points;
}

const total = (points) => points.reduce((sum, [value]) => sum + value, 0);

// How many points ahead a reading must be to count as likely. On hand-labelled
// sentences, 97% of those were right. Anything closer is treated as a tie.
export const CLEAR_LEAD = 0.5;

// `context` has the word itself, its neighbours (nearest first, each with its own
// readings) and two facts about the sentence. Adds to each reading: its score,
// its labels sorted by fit, and how many of those fit best.
export function rankReadings(readings, context) {
  const ranked = readings.map((reading) => {
    const base = usualness(reading, context);
    const labels = (reading.labels.length ? reading.labels : [""])
      .map((label) => ({ label, points: fit(label, reading, context) }))
      .sort((a, b) => total(b.points) - total(a.points));
    const best = total(labels[0].points);
    return {
      ...reading,
      labels: reading.labels.length ? labels.map((item) => item.label) : [],
      fitting: labels.filter((item) => total(item.points) === best).length,
      points: [...base, ...labels[0].points],
      score: total(base) + best,
    };
  });
  // sort() keeps the dictionary's order for equal scores.
  ranked.sort((a, b) => b.score - a.score);

  const [first, second] = ranked;
  if (second) {
    // Name the strongest clue that the runner-up doesn't have as strongly.
    const others = new Map(second.points.map(([value, reason]) => [reason, value]));
    const clues = first.points
      .filter(([value, reason]) => reason && value - (others.get(reason) ?? 0) > 0.5)
      .sort((a, b) => b[0] - a[0]);
    first.likely = first.score - second.score >= CLEAR_LEAD;
    if (first.likely && clues.length) first.reason = clues[0][1];
    for (const reading of ranked) reading.tied = !first.likely && first.score - reading.score < CLEAR_LEAD;
  }
  return ranked;
}
