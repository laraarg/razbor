// Arranges a word's forms into tables. No browser features here: the result is
// plain data, which popup.js draws.
//
// A table is { title, columns, rows, note }, and a row is { name, cells }. Each
// cell has a list of forms, because some have several (года́ and го́ды).

const CASES = [
  "nominative", "genitive", "dative", "accusative", "instrumental", "prepositional",
  "partitive", "locative", "vocative",
];
const GENDERS = ["masculine", "neuter", "feminine"];
const PERSONS = [["я · мы", "first-person"], ["ты · вы", "second-person"], ["он · они́", "third-person"]];
const OTHER_FORMS = [
  ["infinitive", ["infinitive"]],
  ["imperative", ["imperative"]],
  ["active participle, present", ["participle", "active", "present"]],
  ["active participle, past", ["participle", "active", "past"]],
  ["passive participle, present", ["participle", "passive", "present"]],
  ["passive participle, past", ["participle", "passive", "past"]],
  ["adverbial participle, present", ["participle", "adverbial", "present"]],
  ["adverbial participle, past", ["participle", "adverbial", "past"]],
  ["comparative", ["comparative"]],
  ["superlative", ["superlative"]],
];

// `reading` says which forms and labels match the word on the page.
export function buildTables(lexeme, forms, reading) {
  const { labels = [], fitting = labels.length } = reading;
  const matchOf = (form, label) => {
    const position = reading.forms.includes(form) ? labels.indexOf(label) : -1;
    return position < 0 ? null : position < fitting ? "likely" : "possible";
  };
  const entries = forms.flatMap(({ form, labels: own }) =>
    own.filter(Boolean).map((label) => ({ form, tags: new Set(label.split(" ")), match: matchOf(form, label) })));

  const declined = entries.filter(({ tags }) => CASES.some((name) => tags.has(name)) && !tags.has("participle"));
  const finite = entries.filter(({ tags }) => !tags.has("participle") && !tags.has("imperative"));
  const past = finite.filter(({ tags }) => tags.has("past"));
  return [
    declension(lexeme, declined, entries) ?? shortForms(entries),
    persons("Present", finite.filter(({ tags }) => tags.has("present"))),
    persons("Future", finite.filter(({ tags }) => tags.has("future"))),
    compoundFuture(lexeme, finite),
    past.length ? byGenderAndPlural("Past", past) : null,
    otherForms(entries),
  ].filter(Boolean);
}

// Merges entries into the content of one cell. The same form can come from
// several entries, and keeps the strongest match.
function cellOf(entries) {
  const forms = new Map();
  for (const { form, tags, match } of entries) {
    const known = forms.get(form) ?? { form, animacy: new Set(), match: null };
    for (const animacy of ["animate", "inanimate"]) if (tags.has(animacy)) known.animacy.add(animacy);
    if (!known.match || match === "likely") known.match = match ?? known.match;
    forms.set(form, known);
  }
  return {
    forms: [...forms.values()].map(({ form, animacy, match }) =>
      ({ form, match, note: animacy.size === 1 ? { animate: "anim.", inanimate: "inan." }[[...animacy][0]] : "" })),
  };
}

function declension({ lemma }, entries, allEntries) {
  const forms = new Set(entries.map(({ form }) => form));
  if (!forms.size) return null;
  // A table that only repeats the dictionary form would say nothing.
  if (forms.size === 1 && forms.has(lemma)) return null;
  const hasGender = ({ tags }) => GENDERS.some((gender) => tags.has(gender));
  const isPlural = ({ tags }) => tags.has("plural");
  const hasNumber = ({ tags }) => tags.has("singular") || tags.has("plural");

  // Adjectives have a column per gender. Nouns have singular and plural. Words
  // like он have neither, and get a single column.
  let columns;
  const byGender = entries.filter(hasGender).length > entries.length / 4;
  if (byGender) {
    columns = GENDERS.map((gender) => [gender, (entry) => entry.tags.has(gender)
      ? !isPlural(entry) || entry.tags.has("singular")
      : !hasGender(entry) && !hasNumber(entry)]);
    columns.push(["plural", isPlural]);
  } else if (entries.some(hasNumber)) {
    columns = [["singular", (entry) => !isPlural(entry) || entry.tags.has("singular")], ["plural", isPlural]];
  } else {
    columns = [["", () => true]];
  }
  columns = columns.filter(([, belongs]) => entries.some(belongs));

  const rowOf = (name, inRow) =>
    ({ name, cells: columns.map(([, belongs]) => cellOf(inRow.filter(belongs))) });
  const rows = CASES
    .map((name) => [name, entries.filter(({ tags }) => tags.has(name))])
    .filter(([, inRow]) => inRow.length)
    .map(([name, inRow]) => rowOf(name, inRow));
  const short = allEntries.filter(isShortForm);
  if (byGender && short.length) rows.push(rowOf("short form", short));
  return { title: "Cases", columns: columns.length > 1 ? columns.map(([name]) => name) : null, rows };
}

const isShortForm = ({ tags }) =>
  tags.has("short-form") && !tags.has("participle") && !tags.has("past");

// рад ("glad") has only these.
function shortForms(entries) {
  const short = entries.filter(isShortForm);
  return short.length ? byGenderAndPlural("Short forms", short) : null;
}

function byGenderAndPlural(title, entries) {
  const columns = [...GENDERS, "plural"];
  const cells = columns.map((name) => cellOf(entries.filter(({ tags }) =>
    tags.has(name) && (name === "plural" || !tags.has("plural")))));
  return { title, columns, rows: [{ name: "", cells }] };
}

function persons(title, entries) {
  if (!entries.length) return null;
  const rows = PERSONS.map(([name, person]) => ({
    name,
    cells: ["singular", "plural"].map((number) =>
      cellOf(entries.filter(({ tags }) => tags.has(person) && tags.has(number)))),
  }));
  return { title, columns: ["singular", "plural"], rows };
}

// Imperfective verbs build their future from two words.
function compoundFuture({ lemma, info = [] }, finite) {
  const isImperfective = info.includes("impf") && !info.includes("pf");
  const hasPresent = finite.some(({ tags }) => tags.has("present"));
  if (!isImperfective || !hasPresent || finite.some(({ tags }) => tags.has("future"))) return null;
  return { title: "Future", note: `бу́ду, бу́дешь, бу́дет… + ${lemma}` };
}

function otherForms(entries) {
  const rows = OTHER_FORMS
    .map(([name, tags]) => ({ name, cells: [cellOf(entries.filter((entry) => tags.every((t) => entry.tags.has(t))))] }))
    .filter(({ cells }) => cells[0].forms.length);
  return rows.length ? { title: "Other forms", columns: null, rows } : null;
}
