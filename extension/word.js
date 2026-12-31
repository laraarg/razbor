// Works out which word the reader selected. Content scripts can't use `import`
// directly, so this file shares its functions through one global object.
// That object is visible to our own scripts only, not to the page.
globalThis.RussianReader = {};

{
  const LETTERS = "[а-яёА-ЯЁ\\u0300\\u0301\\u0306\\u0308\\u00ad]";
  const WORD = new RegExp(`${LETTERS}+(?:[-‐‑]${LETTERS}+)*`, "g");

  // Removes invisible hyphenation marks and makes all hyphens the same.
  const tidy = (text) => text.replaceAll("\u00ad", "").replace(/[‐‑]/g, "-");

  // Returns the words to try, best first, or [] if there isn't exactly one word.
  // `text` is the selection. If it lies within one piece of page text, `around`
  // is that piece and `start` is where the selection begins in it.
  RussianReader.wordsToTry = (text, around = text, start = 0) => {
    const selected = text.match(WORD) ?? [];
    // (A selection of several words is handled by phraseInSelection.)
    if (selected.length !== 1) return [];
    const word = tidy(selected[0]);
    // Double-clicking кто-то selects only one half, so look for the whole word.
    const position = start + text.indexOf(selected[0]);
    for (const match of around.matchAll(WORD)) {
      if (match.index <= position && position < match.index + match[0].length) {
        return [...new Set([tidy(match[0]), word])];
      }
    }
    return [word];
  };

  const MAX_PHRASE_WORDS = 10;
  RussianReader.phraseInSelection = (selection) => {
    const words = selection.toString().match(WORD) ?? [];
    return words.length > 1 && words.length <= MAX_PHRASE_WORDS ? tidy(selection.toString().trim()) : "";
  };

  // The text on both sides of a range, within the same paragraph.
  const CONTEXT_LENGTH = 300;
  const LINE_BREAK = "\ue000"; // an unused character, replaced by "\n" at the end
  RussianReader.textAround = (range) => {
    let block = range.commonAncestorContainer;
    while (block.parentElement && !(block instanceof Element && !isInline(block))) block = block.parentElement;
    // In most pages, a line break in the source is only a space on the screen.
    const keepsLines = block instanceof Element && /^(pre|break)/.test(getComputedStyle(block).whiteSpace);
    const visible = (text) =>
      tidy(keepsLines ? text : text.replace(/\s+/g, " ")).replaceAll(LINE_BREAK, "\n");
    return {
      before: visible(collectText(block, range.startContainer, range.startOffset, "previousNode")),
      after: visible(collectText(block, range.endContainer, range.endOffset, "nextNode")),
    };
  };

  // Walks from a position to the start or end of the block, one piece of text at
  // a time, until there's enough. <br> becomes a line break of its own kind, so
  // that it isn't confused with those in the source.
  function collectText(block, container, offset, direction) {
    const isBackwards = direction === "previousNode";
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let text = "";
    if (container.nodeType === Node.TEXT_NODE) {
      text = isBackwards ? container.data.slice(0, offset) : container.data.slice(offset);
      walker.currentNode = container;
    } else if (isBackwards) {
      walker.currentNode = container.childNodes[offset] ?? container;
    } else {
      let last = container.childNodes[offset - 1] ?? container;
      while (offset > 0 && last.lastChild) last = last.lastChild;
      walker.currentNode = last;
    }
    while (text.length < CONTEXT_LENGTH && walker[direction]()) {
      const node = walker.currentNode;
      const piece = node.nodeType === Node.TEXT_NODE ? node.data : node.localName === "br" ? LINE_BREAK : "";
      text = isBackwards ? piece + text : text + piece;
    }
    return isBackwards ? text.slice(-CONTEXT_LENGTH) : text.slice(0, CONTEXT_LENGTH);
  }
  const isInline = (element) => /^(inline|contents)/.test(getComputedStyle(element).display);

  // Selects the word at a point on the screen. Needed inside links, where a
  // double-click may select nothing, or the whole link.
  RussianReader.selectWordAt = (x, y) => {
    const caret = document.caretRangeFromPoint(x, y);
    if (caret?.startContainer.nodeType !== Node.TEXT_NODE) return;
    const { startContainer: node, startOffset: offset } = caret;
    for (const match of node.data.matchAll(WORD)) {
      const end = match.index + match[0].length;
      if (match.index <= offset && offset <= end) {
        getSelection().setBaseAndExtent(node, match.index, node, end);
        return;
      }
    }
  };

  RussianReader.wordsInSelection = (selection) => {
    if (!selection.rangeCount) return [];
    const { startContainer, startOffset } = selection.getRangeAt(0);
    const text = selection.toString();
    const around = startContainer.nodeType === Node.TEXT_NODE ? startContainer.data : "";
    // toString() can differ from the page's text, for example in ALL-CAPS styling.
    return around.startsWith(text, startOffset)
      ? RussianReader.wordsToTry(text, around, startOffset)
      : RussianReader.wordsToTry(text);
  };
}
