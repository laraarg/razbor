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
  };
  const MEANINGS_SHOWN = 4;
  const CSS = `
    :host { color-scheme: light dark; }
    .box {
      --text: light-dark(#1f2328, #e8e6e3); --muted: light-dark(#59636e, #a5a19b);
      --line: light-dark(#d9dde2, #45423e); --accent: light-dark(#9a3324, #f0a08f);
      box-sizing: border-box; width: min(360px, calc(100vw - 16px)); max-height: min(420px, calc(100vh - 16px));
      overflow: auto; overscroll-behavior: contain; padding: 12px 14px;
      font: 14px/1.45 "Russian Reader Noto Sans", "Noto Sans", sans-serif; text-align: left; color: var(--text);
      background: light-dark(#fff, #262422); border: 1px solid var(--line); border-radius: 8px;
      box-shadow: 0 6px 24px rgb(0 0 0 / .22);
    }
    button { font: inherit; color: var(--muted); background: none; border: 0; padding: 0; cursor: pointer; }
    button:hover { color: var(--text); }
    .close { float: right; width: 24px; height: 24px; margin: -4px -6px 0 8px; font-size: 18px; line-height: 1; }
    section + section { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--line); }
    h2 { display: inline; margin: 0; font-size: 20px; line-height: 1.3; font-weight: 600; }
    .lemma, .kind, .note, footer { color: var(--muted); }
    .lemma { margin-left: 8px; }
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

  function drawEntry(entry, isExpression) {
    // весь is masculine but its form всё is neuter. When the form's own gender
    // is listed below, showing the dictionary form's gender would only confuse.
    const hasGender = entry.labels.some((label) => /masculine|feminine|neuter/.test(label));
    const info = entry.info.filter((code) => !(hasGender && ["m", "f", "n"].includes(code)));
    const kind = [isExpression && "expression", POS[entry.pos] ?? entry.pos, ...info.map((code) => INFO[code] ?? code)];
    const box = element("div", "entry", element("div", "kind", kind.filter(Boolean).join(", ")));
    if (entry.labels.length) box.append(element("div", "labels", entry.labels.join(" · ")));
    if (entry.meanings.length) box.append(...meaningList(entry.meanings));
    else box.append(element("p", "note", "No English meaning in the dictionary."));
    if (entry.baseMeanings?.length) {
      const text = entry.baseMeanings.slice(0, MEANINGS_SHOWN).join("; ");
      box.append(element("p", "", russian("b", "", entry.base), `: ${text}`));
    }
    return box;
  }

  function stressMissing(form) {
    return form.split(" ").some((word) => {
      const vowels = word.match(/[аеёиоуыэюя]/gi) ?? [];
      return vowels.length > 1 && !/[ё\u0301]/i.test(word);
    });
  }

  function drawGroup(group, word) {
    const section = element("section", "", russian("h2", "", group.form));
    if (group.lemma !== group.form) section.append(russian("span", "lemma", `from ${group.lemma}`));
    if (/ё/i.test(group.form) && !/ё/i.test(word.normalize("NFC"))) {
      section.append(element("p", "note", "The text may have е where this word has ё."));
    }
    if (stressMissing(group.form)) section.append(element("p", "note", "Stress not recorded."));
    section.append(...group.entries.map((entry) => drawEntry(entry, group.lemma.includes(" "))));
    return section;
  }

  function drawAnswer({ word, expression, groups }) {
    const isPhrase = /\s/.test(word);
    if (!groups.length && !expression) {
      const advice = isPhrase
        ? "This expression isn't in the dictionary. Try its words one at a time."
        : "Not found in the dictionary.";
      return [russian("h2", "", word), element("p", "note", advice)];
    }
    const all = [...(expression?.groups ?? []), ...groups];
    const sources = new Set(all.flatMap((g) => g.entries.map((e) => e.source)));
    const names = [sources.has("wiktionary") && "Wiktionary", sources.has("openrussian") && "OpenRussian"];
    const credit = `${names.filter(Boolean).join(" and ")}, CC BY-SA 4.0`;
    const sections = groups.map((g) => drawGroup(g, word));
    if (expression) {
      const drawn = expression.groups.map((g) => drawGroup(g, expression.word));
      for (const section of drawn) section.className = "expression";
      sections.unshift(...drawn);
      if (!groups.length && !isPhrase) sections.push(element("section", "note", `${word} isn't in the dictionary by itself.`));
    }
    return [...sections, element("footer", "", credit)];
  }

  // Below the word if it fits there, otherwise above it, and never off screen.
  function place(rect) {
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
    place(rect);
  }

  RussianReader.showAnswer = (rect, answer) => show(rect, drawAnswer(answer));
  RussianReader.showMessage = (rect, text) => show(rect, [element("p", "", text)]);
  RussianReader.closePopup = () => {
    host?.remove();
    host = null;
  };
  RussianReader.isInPopup = (event) => host !== null && event.composedPath().includes(host);
}
