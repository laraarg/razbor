// Runs in every page: notices when a word should be looked up, asks the
// background script about it, and shows the answer.
{
  let latest = 0; // so that a slow, older answer can't replace a newer one

  async function lookUpSelection({ explain }) {
    const selection = getSelection();
    if (!selection.rangeCount) return;
    const words = RussianReader.wordsInSelection(selection);
    const phrase = RussianReader.phraseInSelection(selection);
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    if (!words.length && !phrase) {
      if (explain) RussianReader.showMessage(rect, "Select a Russian word or a short expression.");
      return;
    }
    const request = ++latest;
    let answer;
    try {
      [answer] = await Promise.all([
        chrome.runtime.sendMessage({
          type: "look-up", words, phrase, ...RussianReader.textAround(selection.getRangeAt(0)),
          yoAdded: RussianReader.isPageStressed(),
        }),
        RussianReader.loadFont(),
      ]);
    } catch {
      // Happens in tabs that were already open when the extension was updated.
      answer = { error: "Russian Reader was updated. Reload this page to use it." };
    }
    if (request !== latest) return;
    if (answer.error) RussianReader.showMessage(rect, answer.error);
    else RussianReader.showAnswer(rect, answer);
  }

  function close() {
    latest++; // also cancels a lookup that is still on its way
    RussianReader.closePopup();
  }

  const linkAt = (event) => event.target instanceof Element && event.target.closest("a[href]");

  // This is a double-click: `detail` counts the clicks. The "dblclick" event
  // itself can't be used, because Chrome doesn't send it for Alt+clicks on links.
  // `true` means we hear about the event before the page does, so a page that
  // blocks clicks can't stop the lookup.
  document.addEventListener("mouseup", (event) => {
    if (event.button !== 0 || event.detail !== 2 || !event.altKey) return;
    if (RussianReader.isInPopup(event)) return;
    if (linkAt(event)) RussianReader.selectWordAt(event.clientX, event.clientY);
    lookUpSelection({ explain: false });
  }, true);

  // Alt+click on a link normally downloads it. Skip that for Russian links, or
  // looking up a word in one would download the page twice.
  document.addEventListener("click", (event) => {
    const link = event.altKey && linkAt(event);
    if (link && /[а-яё]/i.test(link.textContent)) event.preventDefault();
  }, true);

  document.addEventListener("pointerdown", (event) => {
    if (!RussianReader.isInPopup(event)) close();
  }, true);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
  }, true);

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === "look-up-selection") lookUpSelection({ explain: true });
  });
}
