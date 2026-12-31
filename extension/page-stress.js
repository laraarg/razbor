// Adds stress marks to the whole page, and takes them away again.
//
// It only changes the text itself, never the page's structure, and remembers
// every original. Ambiguous words are underlined with a "custom highlight",
// which colours text without adding anything to the page.
{
  const SKIPPED = "script, style, noscript, textarea, input, select, code, kbd, samp, [role=textbox]";
  // Other languages that use Cyrillic, such as Wikipedia's links to its Ukrainian version.
  const OTHER_LANGUAGES = /^(ab|ba|be|bg|bxr|ce|cu|cv|kk|kv|ky|mk|mn|os|rue|sah|sr|tg|tt|udm|uk)\b/i;
  const WORD = /(?<![\p{L}\p{M}])[а-яё\u00ad]+(?:[-‐‑][а-яё\u00ad]+)*(?![\p{L}\p{M}])/giu;
  const HIGHLIGHT = "russian-reader-ambiguous";
  const WAIT_FOR_CHANGES = 300; // milliseconds

  let isOn = false;
  const changed = new Map(); // text node -> { original, stressed }
  const answers = new Map(); // word -> its stressed form, "?" or ""
  const highlight = new Highlight();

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
      const stressed = await chrome.runtime.sendMessage({ type: "stress", words });
      if (!stressed) throw new Error("no answer");
      for (const [index, word] of words.entries()) answers.set(word, stressed[index]);
    }
    if (isOn) for (const node of nodes) markNode(node);
  }

  function markNode(node) {
    if (!node.isConnected || changed.get(node)?.stressed === node.data) return;
    const original = node.data;
    const ambiguous = [];
    let stressed = "";
    let end = 0;
    for (const match of original.matchAll(WORD)) {
      const answer = answers.get(tidy(match[0]));
      stressed += original.slice(end, match.index);
      end = match.index + match[0].length;
      if (answer === "?") ambiguous.push([stressed.length, stressed.length + match[0].length]);
      stressed += answer && answer !== "?" ? RussianReader.copyStress(match[0], answer) : match[0];
    }
    stressed += original.slice(end);
    if (stressed !== original) node.data = stressed;
    if (stressed !== original || ambiguous.length) changed.set(node, { original, stressed });
    for (const [from, to] of ambiguous) {
      const range = document.createRange();
      range.setStart(node, from);
      range.setEnd(node, to);
      highlight.add(range);
    }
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
    CSS.highlights.set(HIGHLIGHT, highlight);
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
    highlight.clear();
    CSS.highlights.delete(HIGHLIGHT);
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
