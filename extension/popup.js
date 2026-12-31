// Draws the popup. It lives in a Shadow DOM, a separate little document whose
// styles can't clash with the page's. All text is added as plain text, never
// as HTML, so nothing in the dictionary can run as code.
{
  const POS = {
    adj: "adjective", adv: "adverb", conj: "conjunction", det: "determiner",
    intj: "interjection", name: "name", num: "number", prep: "preposition",
    pron: "pronoun", other: "", prep_phrase: "",
  };
  const INFO = {
    m: "masculine", f: "feminine", n: "neuter", pl: "plural",
    anim: "animate", inan: "inanimate", impf: "imperfective", pf: "perfective",
    indecl: "never changes",
  };
  const MEANINGS_SHOWN = 4;
  const READINGS_SHOWN = 5;
  const CSS = `
    :host { color-scheme: light dark; }
    .box {
      --text: light-dark(#1f2328, #e8e6e3); --muted: light-dark(#59636e, #a5a19b);
      --line: light-dark(#d9dde2, #45423e); --accent: light-dark(#9a3324, #f0a08f);
      box-sizing: border-box; width: max-content; min-width: min(360px, calc(100vw - 16px)); max-width: min(540px, calc(100vw - 16px));
      max-height: min(520px, calc(100vh - 16px));
      overflow: auto; overscroll-behavior: contain; padding: 12px 14px;
      font: 14px/1.45 "Russian Reader Noto Sans", "Noto Sans", sans-serif; text-align: left; color: var(--text);
      background: light-dark(#fff, #262422); border: 1px solid var(--line); border-radius: 8px;
      box-shadow: 0 6px 24px rgb(0 0 0 / .22);
    }
    button { font: inherit; color: var(--muted); background: none; border: 0; padding: 0; cursor: pointer; }
    button:hover { color: var(--text); }
    .close { float: right; width: 24px; height: 24px; margin: -4px -6px 0 8px; font-size: 18px; line-height: 1; }
    section { margin-bottom: 10px; }
    details { padding: 7px 0; }
    .readings > details:first-of-type { padding-top: 0; }
    .readings > details + details, section + .readings { border-top: 1px solid var(--line); }
    section + .readings { padding-top: 7px; }
    summary { display: flex; align-items: baseline; gap: 8px; cursor: pointer; list-style: none; }
    summary:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    details:not([open]) h2 { font-size: 15px; white-space: nowrap; }
    details:not([open]) .lemma { display: none; }
    details[open] .brief { display: none; }
    .brief { color: var(--muted); font-size: 13px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .forms { border: 0; padding: 4px 0 0; }
    .forms summary { color: var(--muted); font-size: 13px; text-decoration: underline; }
    .table { margin-top: 10px; overflow-x: auto; }
    h3 { margin: 0 0 2px; font-size: 13px; font-weight: 600; }
    table { border-collapse: collapse; font-size: 13px; }
    th { font-weight: 400; color: var(--muted); text-align: left; }
    th, td { padding: 2px 12px 2px 0; vertical-align: top; white-space: nowrap; }
    tr + tr > *, tbody tr > * { border-top: 1px solid var(--line); }
    .tag { color: var(--muted); font-size: 11px; }
    .likely, .possible { margin: 0 -3px; padding: 0 3px; border-radius: 3px; }
    .likely { font-weight: 600; background: light-dark(#f6d9d2, #6b3329); }
    .possible { background: light-dark(#f3efe9, #3a3632); }
    .why { font-size: 13px; color: var(--muted); margin-bottom: 2px; }
    .options { margin: 4px 0 6px; }
    .option > summary { display: block; padding-left: 16px; }
    .option > summary::before { content: "▸"; float: left; margin-left: -16px; color: var(--muted); }
    .option[open] > summary::before { content: "▾"; }
    .option .entry { margin-left: 16px; }
    .option .form { font-weight: 600; margin-right: 8px; }
    .option > summary .kind { margin-left: 8px; }
    h2 { display: inline; margin: 0; font-size: 20px; line-height: 1.3; font-weight: 600; }
    .lemma, .kind, .note, footer { color: var(--muted); }
    section .lemma { margin-left: 8px; }
    .entry { margin-top: 6px; }
    .kind { font-size: 13px; }
    .labels { font-size: 13px; color: var(--accent); }
    ol { margin: 2px 0 0; padding-left: 20px; }
    li { overflow-wrap: anywhere; }
    p { margin: 2px 0 0; }
    .more { font-size: 13px; text-decoration: underline; }
    footer { margin-top: 12px; font-size: 12px; }
  `;

  let host = null;
  let font = null;
  let anchor = null; // where the word is, measured from the top of the page

  // Many fonts put the stress mark in the wrong place, so we bring our own.
  // It's loaded once per page, at the first lookup.
  RussianReader.loadFont = () => {
    font ??= chrome.runtime.sendMessage({ type: "font" }).then(async (text) => {
      const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
      const face = new FontFace("Russian Reader Noto Sans", bytes, { weight: "400 600" });
      document.fonts.add(await face.load());
    }).catch(() => {}); // without it, the popup still works in another font
    return font;
  };

  function element(tag, className, ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
  }

  function russian(tag, className, text) {
    const node = element(tag, className, text);
    node.lang = "ru";
    return node;
  }

  function meaningList(meanings) {
    const list = element("ol", "", ...meanings.map((text) => element("li", "", text)));
    const extra = [...list.children].slice(MEANINGS_SHOWN);
    if (!extra.length) return [list];
    for (const item of extra) item.hidden = true;
    const more = element("button", "more", `${extra.length} more`);
    more.type = "button";
    more.addEventListener("click", () => {
      for (const item of extra) item.hidden = false;
      more.remove();
    });
    return [list, more];
  }

  const posName = (reading) => (reading.lemma.includes(" ") ? "expression" : POS[reading.pos] ?? reading.pos);

  function drawLabels({ labels, fitting = labels.length }) {
    const line = element("div", "labels", labels.slice(0, fitting).join(" · "));
    if (fitting < labels.length) {
      line.append(element("span", "kind", ` (could also be ${labels.slice(fitting).join(" · ")})`));
    }
    return line;
  }

  // Everything about one reading, except its heading.
  function drawDetails(reading, word) {
    const { info, labels, meanings, base, baseMeanings } = reading;
    // весь is masculine but its form всё is neuter. When the form's own gender
    // is listed below, showing the dictionary form's gender would only confuse.
    const hasGender = labels.some((label) => /masculine|feminine|neuter/.test(label));
    const shownInfo = info.filter((code) => !(hasGender && ["m", "f", "n"].includes(code)));
    const kind = [posName(reading), ...shownInfo.map((code) => INFO[code] ?? code)];
    const box = element("div", "entry", element("div", "kind", kind.filter(Boolean).join(", ")));
    if (labels.length) box.append(drawLabels(reading));
    if (meanings.length) box.append(...meaningList(meanings));
    else box.append(element("p", "note", "No English meaning in the dictionary."));
    if (baseMeanings.length) {
      const text = baseMeanings.slice(0, MEANINGS_SHOWN).join("; ");
      box.append(element("p", "", russian("b", "", base), `: ${text}`));
    }
    if (reading.forms.some((form) => /ё/i.test(form)) && !/ё/i.test(word.normalize("NFC"))) {
      box.append(element("p", "note", "The text may have е where this word has ё."));
    }
    if (reading.forms.some(stressMissing)) box.append(element("p", "note", "Stress not recorded."));
    box.append(...reading.tables.map(drawTable));
    return box;
  }

  // Cells that match the word on the page are marked: strongly if they fit the
  // context, lightly if they are only possible.
  function drawCell({ forms }) {
    const cell = element("td", "");
    if (!forms.length) cell.append(element("span", "kind", "–"));
    for (const { form, note, match } of forms) {
      const line = element("div", "", russian("span", match ?? "", form));
      if (match) line.firstChild.ariaCurrent = "true";
      if (note) line.append(element("span", "tag", ` ${note}`));
      cell.append(line);
    }
    return cell;
  }

  function drawTable({ title, columns, rows, note }) {
    const box = element("div", "table");
    if (title) box.append(element("h3", "", title));
    if (rows) {
      const table = element("table", "");
      if (columns) {
        const heads = columns.map((name) => element("th", "", name));
        for (const head of heads) head.scope = "col";
        table.append(element("thead", "", element("tr", "", element("td", ""), ...heads)));
      }
      const body = element("tbody", "");
      for (const { name, cells } of rows) {
        const head = element("th", "", name);
        head.scope = "row";
        body.append(element("tr", "", head, ...cells.map(drawCell)));
      }
      table.append(body);
      box.append(table);
    }
    if (note) box.append(element("p", "note", note));
    return box;
  }

  // One reading as a line that unfolds. Readings share a `name`, which makes the
  // browser close one when another opens.
  function drawReading(reading, word) {
    const { forms, lemma, meanings } = reading;
    const heading = russian("h2", "", forms.join(" / "));
    const summary = element("summary", "", heading);
    if (!forms.includes(lemma)) summary.append(russian("span", "lemma", `from ${lemma}`));
    const brief = [posName(reading), meanings[0]].filter(Boolean).join(" · ");
    summary.append(element("span", "brief", brief));
    const details = element("details", "", summary, drawDetails(reading, word));
    details.name = "reading";
    return details;
  }

  // One of several readings that fit equally well. Its line shows what sets it
  // apart from the others: the stress, the meaning or only the grammar.
  function drawOption(reading, word, others, sameForm) {
    const { forms, lemma, pos, info, labels, fitting, meanings } = reading;
    const summary = element("summary", "");
    if (!sameForm) summary.append(russian("span", "form", forms.join(" / ")));
    const twoMeanings = meanings.slice(0, 2).join("; ");
    summary.append((twoMeanings.length <= 40 ? twoMeanings : meanings[0]) || "no English meaning");
    const gender = info.find((code) => ["m", "f", "n"].includes(code));
    const isSameWord = others.some((other) => other.lemma === lemma && other.pos === pos && other.meanings[0] === meanings[0]);
    const kind = [posName(reading), INFO[gender], isSameWord && labels.slice(0, fitting).join(" · ")];
    summary.append(element("span", "kind", kind.filter(Boolean).join(", ")));
    const details = element("details", "option", summary, drawDetails(reading, word));
    details.name = "reading";
    return details;
  }

  // In a tie, all the options come first, folded, so that none looks chosen.
  function drawTie(tied, word) {
    const [first] = tied;
    const sameForm = tied.every((reading) => reading.forms.join() === first.forms.join());
    const options = tied.map((reading) =>
      drawOption(reading, word, tied.filter((other) => other !== reading), sameForm));
    return [
      russian("h2", "", sameForm ? first.forms.join(" / ") : word),
      element("div", "why", `${tied.length} options fit here:`),
      element("div", "options", ...options),
    ];
  }

  function drawReadings(readings, word, startOpen) {
    const tied = readings.filter((reading) => reading.tied);
    if (tied.length > 1) {
      const others = readings.filter((reading) => !reading.tied).map((reading) => drawReading(reading, word));
      return element("div", "readings", ...drawTie(tied, word), ...foldAfter(others, 0));
    }
    const drawn = readings.map((reading) => drawReading(reading, word));
    if (startOpen) drawn[0].open = true;
    const box = element("div", "readings", ...foldAfter(drawn, READINGS_SHOWN));
    const { likely, reason } = readings[0];
    if (likely) box.prepend(element("div", "why", `Likely${reason ? `: ${reason}` : ""}`));
    return box;
  }

  // Hides all but the first few readings behind a button.
  function foldAfter(drawn, count) {
    const extra = drawn.slice(count);
    if (!extra.length) return drawn;
    for (const item of extra) item.hidden = true;
    const more = element("button", "more", `${extra.length} less likely`);
    more.type = "button";
    more.addEventListener("click", () => {
      for (const item of extra) item.hidden = false;
      more.remove();
    });
    return [...drawn, more];
  }

  function stressMissing(form) {
    return form.split(" ").some((word) => {
      const vowels = word.match(/[аеёиоуыэюя]/gi) ?? [];
      return vowels.length > 1 && !/[ё\u0301]/i.test(word);
    });
  }

  function drawAnswer({ word, expression, readings }) {
    const isPhrase = /\s/.test(word);
    if (!readings.length && !expression) {
      const advice = isPhrase
        ? "This expression isn't in the dictionary. Try its words one at a time."
        : "Not found in the dictionary.";
      return [russian("h2", "", word), element("p", "note", advice)];
    }
    const parts = [];
    for (const reading of expression?.readings ?? []) {
      const section = element("section", "", russian("h2", "", reading.forms.join(" / ")));
      if (!reading.forms.includes(reading.lemma)) section.append(russian("span", "lemma", `from ${reading.lemma}`));
      const { tables } = reading;
      section.append(drawDetails({ ...reading, tables: [] }, expression.word));
      if (tables.length) {
        section.append(element("details", "forms", element("summary", "", "Forms"), ...tables.map(drawTable)));
      }
      parts.push(section);
    }
    // With an expression, its meaning comes first and the single word stays folded.
    if (readings.length) parts.push(drawReadings(readings, word, !expression));
    else if (!isPhrase) parts.push(element("p", "note", `${word} isn't in the dictionary by itself.`));

    const sources = new Set([...(expression?.readings ?? []), ...readings].map((r) => r.source));
    const names = [sources.has("wiktionary") && "Wiktionary", sources.has("openrussian") && "OpenRussian"];
    parts.push(element("footer", "", `${names.filter(Boolean).join(" and ")}, CC BY-SA 4.0`));
    return parts;
  }

  // Below the word if it fits there, otherwise above it, and never off screen.
  function place() {
    const rect = {
      left: anchor.left - scrollX, top: anchor.top - scrollY, bottom: anchor.bottom - scrollY,
    };
    const { width, height } = host.getBoundingClientRect();
    const right = document.documentElement.clientWidth - width - 8;
    const fitsBelow = rect.bottom + 8 + height <= innerHeight;
    const top = fitsBelow ? rect.bottom + 8 : Math.max(8, rect.top - 8 - height);
    host.style.setProperty("left", `${scrollX + Math.max(8, Math.min(rect.left, right))}px`, "important");
    host.style.setProperty("top", `${scrollY + top}px`, "important");
  }

  function show(rect, children) {
    RussianReader.closePopup();
    host = document.createElement("div");
    // Inline !important styles win over anything the page's stylesheet says.
    const styles = {
      all: "initial", position: "absolute", inset: "auto", margin: "0", padding: "0",
      border: "0", background: "none", overflow: "visible", display: "block", "z-index": "2147483647",
    };
    for (const [name, value] of Object.entries(styles)) host.style.setProperty(name, value, "important");
    host.popover = "manual"; // puts it above everything else on the page

    const close = element("button", "close", "×");
    close.type = "button";
    close.ariaLabel = "Close";
    close.addEventListener("click", RussianReader.closePopup);
    const box = element("div", "box", close, ...children);
    box.role = "dialog";
    box.ariaLabel = "Russian Reader";
    box.lang = "en";

    const root = host.attachShadow({ mode: "open" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
    root.append(box);
    document.documentElement.append(host);
    host.showPopover();
    anchor = { left: rect.left + scrollX, top: rect.top + scrollY, bottom: rect.bottom + scrollY };
    place();
    // Unfolding a reading changes the popup's size, so it may need to move.
    for (const details of root.querySelectorAll("details")) {
      details.addEventListener("toggle", () => host?.shadowRoot === root && place());
    }
  }

  RussianReader.showAnswer = (rect, answer) => show(rect, drawAnswer(answer));
  RussianReader.showMessage = (rect, text) => show(rect, [element("p", "", text)]);
  RussianReader.closePopup = () => {
    host?.remove();
    host = null;
  };
  RussianReader.isInPopup = (event) => host !== null && event.composedPath().includes(host);
}
