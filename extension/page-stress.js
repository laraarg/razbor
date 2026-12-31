// Adds stress marks to the whole page, and takes them away again.
//
// It only changes the text itself, never the page's structure, and remembers
// every original. Words with several possible stresses get the one that fits the
// context, if any, and are always underlined as a warning: blue if one is likely, red in a tie. That
// uses "custom highlights", which colour text without adding anything to the page.
{
  const SKIPPED = "script, style, noscript, textarea, input, select, code, kbd, samp, [role=textbox]";
  // Other languages that use Cyrillic, such as Wikipedia's links to its Ukrainian version.
  const OTHER_LANGUAGES = /^(ab|ba|be|bg|bxr|ce|cu|cv|kk|kv|ky|mk|mn|os|rue|sah|sr|tg|tt|udm|uk)\b/i;
  const WORD = /(?<![\p{L}\p{M}])[а-яё\u00ad]+(?:[-‐‑][а-яё\u00ad]+)*(?![\p{L}\p{M}])/giu;
  const WAIT_FOR_CHANGES = 300; // milliseconds

  let isOn = false;
  const changed = new Map(); // text node -> { original, stressed }
  const answers = new Map(); // word -> its stressed form, "?" or ""
  const likely = new Highlight();
  const tied = new Highlight();
  const HIGHLIGHTS = { "russian-reader-likely": likely, "russian-reader-tied": tied };

  RussianReader.isPageStressed = () => isOn;

  const tidy = (word) => word.replaceAll("\u00ad", "").replace(/[‐‑]/g, "-");

  function isReadable(node) {
    const parent = node.parentElement;
    if (!parent || parent.closest(SKIPPED) || parent.isContentEditable) return false;
    return !OTHER_LANGUAGES.test(parent.closest("[lang]")?.lang ?? "");
  }

  function textNodesIn(root) {
    if (root.nodeType === Node.TEXT_NODE) return [root];
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }

  function isOnScreen(node) {
    const box = node.parentElement.getBoundingClientRect();
    return box.bottom > 0 && box.top < innerHeight;
  }

  // Copies the marks from the dictionary's form onto the word as it's written,
  // keeping its capitals and invisible hyphenation marks.
  RussianReader.copyStress = (word, form) => {
    let result = "";
    let position = 0;
    for (const letter of word) {
      result += letter;
      if (letter === "\u00ad") continue;
      if (form[position] === "ё" && /е/i.test(letter)) {
        result = result.slice(0, -1) + (letter === "Е" ? "Ё" : "ё");
      }
      position++;
      if (form[position] === "\u0301") {
        result += "\u0301";
        position++;
      }
    }
    return result;
  };

  async function mark(nodes) {
    const wanted = new Set();
    for (const node of nodes) {
      for (const [word] of node.data.matchAll(WORD)) if (!answers.has(tidy(word))) wanted.add(tidy(word));
    }
    if (wanted.size) {
      const words = [...wanted];
      const stressed = await ask({ type: "stress", words });
      for (const [index, word] of words.entries()) answers.set(word, stressed[index]);
    }
    const choices = await chooseByContext(nodes);
    if (isOn) for (const node of nodes) markNode(node, choices.get(node));
  }

  async function ask(message) {
    const reply = await chrome.runtime.sendMessage(message);
    if (!reply) throw new Error("no answer");
    return reply;
  }

  function rangeOf(node, from, to) {
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    return range;
  }

  // Returns, for each text node, the chosen forms of its ambiguous words in order.
  async function chooseByContext(nodes) {
    const places = [];
    const owners = [];
    for (const node of nodes) {
      for (const { 0: word, index } of node.data.matchAll(WORD)) {
        if (answers.get(tidy(word)) !== "?") continue;
        const around = RussianReader.textAround(rangeOf(node, index, index + word.length));
        places.push({ word: tidy(word), ...around, yoAdded: true });
        owners.push(node);
      }
    }
    const choices = new Map(owners.map((node) => [node, { text: node.data, forms: [] }]));
    if (places.length) {
      const forms = await ask({ type: "stress-in-context", places });
      for (const [index, node] of owners.entries()) choices.get(node).forms.push(forms[index]);
    }
    return choices;
  }

  function markNode(node, choice) {
    if (!node.isConnected || changed.get(node)?.stressed === node.data) return;
    const original = node.data;
    // If the page changed this text in the meantime, the choices no longer apply.
    const forms = choice?.text === original ? [...choice.forms] : [];
    const ambiguous = [];
    let stressed = "";
    let end = 0;
    for (const match of original.matchAll(WORD)) {
      const answer = answers.get(tidy(match[0]));
      const isAmbiguous = answer === "?";
      const form = isAmbiguous ? forms.shift() : answer;
      stressed += original.slice(end, match.index);
      end = match.index + match[0].length;
      const start = stressed.length;
      stressed += form ? RussianReader.copyStress(match[0], form) : match[0];
      if (isAmbiguous) ambiguous.push([start, stressed.length, form ? likely : tied]);
    }
    stressed += original.slice(end);
    if (stressed !== original) node.data = stressed;
    if (stressed !== original || ambiguous.length) changed.set(node, { original, stressed });
    for (const [from, to, highlight] of ambiguous) highlight.add(rangeOf(node, from, to));
  }

  // Pages add text later, for example while scrolling. Our own changes are
  // reported here too, and markNode() ignores them.
  const waiting = new Set();
  let timer = 0;
  const observer = new MutationObserver((records) => {
    for (const { type, target, addedNodes } of records) {
      for (const node of type === "characterData" ? [target] : addedNodes) waiting.add(node);
    }
    clearTimeout(timer);
    timer = setTimeout(() => {
      const nodes = [...waiting].filter((node) => node.isConnected).flatMap(textNodesIn)
        .filter((node) => changed.get(node)?.stressed !== node.data && isReadable(node));
      waiting.clear();
      for (const node of changed.keys()) if (!node.isConnected) changed.delete(node);
      if (nodes.length) mark(nodes).catch(() => {}); // the extension was updated
    }, WAIT_FOR_CHANGES);
  });

  async function turnOn() {
    isOn = true;
    for (const [name, highlight] of Object.entries(HIGHLIGHTS)) CSS.highlights.set(name, highlight);
    observer.observe(document.body, { childList: true, characterData: true, subtree: true });
    const nodes = textNodesIn(document.body).filter((node) => /[а-яё]/i.test(node.data) && isReadable(node));
    // What the reader can see comes first.
    const visible = new Set(nodes.filter(isOnScreen));
    await mark([...visible]);
    await mark(nodes.filter((node) => !visible.has(node)));
  }

  function turnOff() {
    isOn = false;
    observer.disconnect();
    clearTimeout(timer);
    waiting.clear();
    // If the page has changed a text since, that newer text stays.
    for (const [node, { original, stressed }] of changed) if (node.data === stressed) node.data = original;
    changed.clear();
    for (const [name, highlight] of Object.entries(HIGHLIGHTS)) {
      highlight.clear();
      CSS.highlights.delete(name);
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "is-page-stressed") sendResponse(isOn);
    if (message.type === "stress-page" && message.on !== isOn && document.body) {
      RussianReader.closePopup();
      if (message.on) turnOn().catch(turnOff);
      else turnOff();
    }
  });
}
