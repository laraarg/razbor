// The extension's background script. It owns the dictionary: pages send it a
// word, and it answers with the readings. Nothing is ever sent to the internet.
import { answer } from "./answer.js";
import { stressInContext, stressWords } from "./stress.js";

const MENU_ID = "look-up";
const MAX_FILES_IN_MEMORY = 40;
const files = new Map(); // file name -> promise of its contents

function loadJson(name) {
  const loaded =
    files.get(name) ??
    fetch(chrome.runtime.getURL(`data/${name}`)).then((response) => {
      if (!response.ok) throw new Error(`Could not read data/${name}`);
      return response.json();
    });
  // Re-adding moves the file to the end, so the first one is the least used.
  files.delete(name);
  files.set(name, loaded);
  if (files.size > MAX_FILES_IN_MEMORY) files.delete(files.keys().next().value);
  loaded.catch(() => files.delete(name)); // so that the next lookup tries again
  return loaded;
}

// Pages receive the font as text, because messages can't carry raw bytes.
// Loading it by address instead would let any website detect the extension.
async function readFont() {
  const response = await fetch(chrome.runtime.getURL("font/noto-sans.woff2"));
  const bytes = new Uint8Array(await response.arrayBuffer());
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "font") {
    readFont().then(sendResponse, () => sendResponse(null));
    return true;
  }
  if (message.type === "stress") {
    stressWords(message.words, loadJson).then(sendResponse, () => sendResponse(null));
    return true;
  }
  if (message.type === "stress-in-context") {
    stressInContext(message.places, loadJson).then(sendResponse, () => sendResponse(null));
    return true;
  }
  if (message.type !== "look-up") return;
  answer(message, loadJson).then(sendResponse, (error) => {
    console.error(error);
    sendResponse({ error: "The dictionary files could not be read." });
  });
  return true; // keeps the channel open until the answer is ready
});

// The toolbar button. The main page decides between on and off, so that frames
// inside the page can't end up doing the opposite.
export async function togglePageStress(tab) {
  const button = (text, title) => Promise.all([
    chrome.action.setBadgeText({ tabId: tab.id, text }),
    chrome.action.setTitle({ tabId: tab.id, title }),
  ]);
  try {
    const on = !(await chrome.tabs.sendMessage(tab.id, { type: "is-page-stressed" }, { frameId: 0 }));
    await chrome.tabs.sendMessage(tab.id, { type: "stress-page", on });
    await button(on ? "on" : "", `${on ? "Hide" : "Show"} stress marks on this page`);
  } catch {
    // A browser page, or one opened before the extension was installed.
    await button("!", "Doesn't work here. If this is a normal page, reload it and try again.");
  }
}
chrome.action.onClicked.addListener(togglePageStress);

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: MENU_ID,
    title: "Look up “%s”",
    contexts: ["selection"],
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab) return;
  chrome.tabs
    .sendMessage(tab.id, { type: "look-up-selection" }, { frameId: info.frameId })
    .catch(() => {}); // pages opened before the extension was installed
});
