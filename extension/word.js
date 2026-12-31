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
