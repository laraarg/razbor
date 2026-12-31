// Tries the extension in a real browser, using a temporary empty profile.
// Usage: node tests/browser/run.mjs brave-browser [folder for screenshots]
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const [browserName = "brave-browser", screenshots] = process.argv.slice(2);
const extension = fileURLToPath(new URL("../../extension", import.meta.url));
const html = await readFile(new URL("page.html", import.meta.url));

// A page with strict security rules and styles that try to break the popup.
let downloads = 0;
const server = createServer((request, response) => {
  if (request.url === "/download") downloads++;
  const css = request.url === "/style.css";
  response.setHeader("content-type", css ? "text/css" : "text/html; charset=utf-8");
  response.setHeader("content-security-policy", "default-src 'none'; style-src 'self'; frame-src 'self'");
  if (css) response.end("div, button { display: none !important; color: lime !important }");
  else if (request.url === "/frame.html") response.end("<meta charset=utf-8><p id=framed>деньги</p>");
  else response.end(html);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}/`;

// Browsers can be controlled by exchanging JSON messages over a pipe.
const profile = await mkdtemp(join(tmpdir(), "russian-reader-"));
const browser = spawn(browserName, [
  "--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
  `--user-data-dir=${profile}`, "--no-first-run", "--window-size=1000,800", "about:blank",
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
const waiting = new Map();
let lastId = 0;
let buffer = "";
browser.stdio[4].setEncoding("utf8").on("data", (chunk) => {
  const messages = (buffer + chunk).split("\0");
  buffer = messages.pop();
  for (const { id, result, error } of messages.map((m) => JSON.parse(m))) {
    if (!waiting.has(id)) continue;
    const { resolve, reject } = waiting.get(id);
    waiting.delete(id);
    if (error) reject(new Error(error.message));
    else resolve(result);
  }
});
function send(method, params = {}, sessionId) {
  const id = ++lastId;
  browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    setTimeout(() => reject(new Error(`${method} timed out`)), 20_000).unref();
  });
}

async function attach(targetId) {
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  return {
    send: (method, params) => send(method, params, sessionId),
    async run(expression) {
      const { result, exceptionDetails } = await send("Runtime.evaluate",
        { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
      return result.value;
    },
  };
}

async function check(name, action) {
  try {
    await action();
    console.log(`✔ ${name}`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`✖ ${name}\n  ${error.message}`);
  }
}

try {
  const { id: extensionId } = await send("Extensions.loadUnpacked", { path: extension });
  const { targetId } = await send("Target.createTarget", { url });
  const page = await attach(targetId);
  await sleep(1000);

  const POPUP = `document.querySelector("[popover]")`;
  const popupText = () => page.run(`${POPUP}?.shadowRoot.querySelector(".box").innerText ?? null`);
  async function waitForPopup() {
    for (let i = 0; i < 100; i++) {
      const text = await popupText();
      if (text !== null) return text;
      await sleep(20);
    }
    throw new Error("no popup appeared");
  }
  const close = () => page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
  async function doubleClick(selector, { alt = true, frame = false } = {}) {
    await close();
    const doc = frame ? `document.querySelector("iframe").contentDocument` : "document";
    const { x, y } = await page.run(`(() => {
      const target = ${doc}.querySelector("${selector}");
      target.scrollIntoView({ block: "center" });
      const range = ${doc}.createRange(); range.selectNodeContents(target);
      const box = range.getBoundingClientRect();
      const outer = ${frame} ? document.querySelector("iframe").getBoundingClientRect() : { left: 0, top: 0 };
      return { x: outer.left + ${frame ? 2 : 0} + box.left + 10, y: outer.top + ${frame ? 2 : 0} + box.top + box.height / 2 };
    })()`);
    for (const clickCount of [1, 2]) {
      for (const type of ["mousePressed", "mouseReleased"]) {
        await page.send("Input.dispatchMouseEvent",
          { type, x, y, button: "left", clickCount, modifiers: alt ? 1 : 0 });
      }
    }
  }
  async function screenshot(name) {
    if (!screenshots) return;
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    await writeFile(join(screenshots, `${browserName}-${name}.png`), Buffer.from(data, "base64"));
  }
  async function expectText(selector, ...parts) {
    await doubleClick(selector);
    const text = await waitForPopup();
    for (const part of parts) assert.ok(text.includes(part), `"${part}" is missing from:\n${text}`);
  }

  await check("замок: both stresses and meanings", async () => {
    await expectText("#lock", "за́мок", "castle", "замо́к", "lock");
    await screenshot("lock");
  });
  await check("the page's styles don't affect the popup", async () => {
    const style = await page.run(`(() => { const s = getComputedStyle(${POPUP}.shadowRoot.querySelector("button"));
      return [s.display === "none", s.color]; })()`);
    assert.equal(style[0], false);
    assert.notEqual(style[1], "rgb(0, 255, 0)");
  });
  await check("our own font is used", async () => {
    assert.ok(await page.run(`[...document.fonts].some((f) => f.family.includes("Russian Reader") && f.status === "loaded")`));
  });
  await check("все: in a tie, all start folded; opening one closes the other", async () => {
    await expectText("#all", "все", "всё");
    const open = () => page.run(`[...${POPUP}.shadowRoot.querySelectorAll("details")].map((d) => d.open).join()`);
    assert.match(await open(), /^false(,false)+$/);
    await page.run(`${POPUP}.shadowRoot.querySelectorAll("summary")[0].click()`);
    assert.match(await open(), /^true(,false)+$/);
    await page.run(`${POPUP}.shadowRoot.querySelectorAll("summary")[1].click()`);
    assert.match(await open(), /^false,true(,false)+$/);
    await screenshot("all");
  });
  const inPopup = (code) => page.run(`((root) => { ${code} })(${POPUP}.shadowRoot)`);
  await check("руки after без: table with the right cell marked", async () => {
    await expectText("#hands", "Cases", "genitive", "рука́ми");
    assert.equal(await inPopup(`return [...root.querySelectorAll("details[open] .likely")].map((c) => c.innerText).join()`), "руки́");
    await screenshot("hands");
  });
  await check("the reason stands above the word", async () => {
    assert.match(await popupText(), /^×\s*Likely: it fits after “без”\s*руки́/);
  });
  await check("голова: a tie shows all options first, folded, and one opens", async () => {
    await expectText("#head", "голова́", "2 options fit here", "head", "chief");
    assert.equal(await inPopup(`return root.querySelectorAll("details[open]").length`), 0);
    await screenshot("tie");
    await inPopup(`root.querySelector("summary").click()`);
    assert.ok((await popupText()).includes("Cases"));
    await screenshot("tie-open");
    await expectText("#hands", "genitive");
  });
  await check("only one table set is visible, also after opening another reading", async () => {
    const visible = `return [...root.querySelectorAll("details")].filter((d) => d.querySelector("table")?.checkVisibility()).length`;
    assert.equal(await inPopup(visible), 1);
    await inPopup(`root.querySelectorAll("summary")[1].click()`);
    assert.equal(await inPopup(visible), 1);
  });
  await check("verb and adjective tables fit in the popup", async () => {
    for (const [selector, name, text] of [["#reads", "reads", "Present"], ["#pretty", "pretty", "short form"]]) {
      await expectText(selector, text);
      assert.ok(await inPopup(`return [...root.querySelectorAll("details[open] .table")].every((t) => t.scrollWidth <= t.clientWidth)`));
      await screenshot(name);
    }
  });
  await check("шел: found as шёл, and says so", () => expectText("#went", "шёл", "from идти́", "may have е"));
  await check("кто-то: whole hyphenated word", () => expectText("#who", "someone"));
  await check("рука́: stress already in the text", () => expectText("#stressed", "hand"));
  await check("прочитанный: also the verb's meaning", () => expectText("#participle", "прочита́ть", "to read"));
  await check("unknown word: says not found", () => expectText("#unknown", "Not found"));
  await check("Добро пожаловать: found from one word", async () => {
    await expectText("#welcome1", "добро́ пожа́ловать", "expression", "welcome!");
    assert.equal(await page.run(`${POPUP}.shadowRoot.querySelectorAll("details[open]").length`), 0);
    await screenshot("welcome");
  });
  await check("popup stays on screen near the edge", async () => {
    await expectText("#corner", "люде́й");
    const inside = await page.run(`(() => { const b = ${POPUP}.getBoundingClientRect();
      return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; })()`);
    assert.ok(inside);
    await screenshot("corner");
  });
  await check("Russian link: looked up, not downloaded", async () => {
    await expectText("#link", "кни́ги", "book");
    assert.equal(downloads, 0);
  });
  await check("works inside a frame", async () => {
    await doubleClick("#framed", { frame: true });
    for (let i = 0; i < 100; i++) {
      const text = await page.run(`document.querySelector("iframe").contentDocument
        .querySelector("[popover]")?.shadowRoot.querySelector(".box").innerText ?? ""`);
      if (text.includes("money")) return;
      await sleep(20);
    }
    throw new Error("no popup in the frame");
  });
  await check("nothing happens for English words or without Alt", async () => {
    for (const [selector, options] of [["#english", {}], ["#lock2", { alt: false }]]) {
      await doubleClick(selector, options);
      await sleep(300);
      assert.equal(await popupText(), null);
    }
  });
  await check("Escape and clicking elsewhere close the popup", async () => {
    await expectText("#lock2", "castle");
    await close();
    assert.equal(await popupText(), null);
    await expectText("#lock2", "castle");
    await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 990, y: 5, button: "left", clickCount: 1 });
    assert.equal(await popupText(), null);
  });

  await check("line breaks: <br> separates words, a break in the source doesn't", async () => {
    // Content scripts have their own variables, so ask in their "world".
    const { frameTree } = await page.send("Page.getFrameTree");
    const context = async (selector) => {
      const { executionContextId } = await page.send("Page.createIsolatedWorld", { frameId: frameTree.frame.id, worldName: "word-test" });
      const source = await readFile(join(extension, "word.js"), "utf8");
      const { result, exceptionDetails } = await page.send("Runtime.evaluate", { contextId: executionContextId, returnByValue: true, expression: `${source}
        ;(() => { const range = document.createRange(); range.selectNodeContents(document.querySelector("${selector}").firstChild);
          return RussianReader.textAround(range); })()` });
      assert.ok(!exceptionDetails, exceptionDetails?.exception?.description);
      return result.value;
    };
    assert.deepEqual(await context("#verse"), { before: "Моя ладонь\n", after: "\nмои" });
    assert.deepEqual(await context("#wrapped"), { before: "Он живёт без ", after: "" });
  });

  // The menu itself is drawn by the operating system, so it can't be clicked
  // here. This sends the message that clicking it would send.
  const { targetInfos } = await send("Target.getTargets");
  const worker = await attach(targetInfos.find(
    (t) => t.type === "service_worker" && t.url.includes(extensionId)).targetId);
  const menuMessage = () => worker.run(`chrome.tabs.query({}).then((tabs) => Promise.any(tabs.map((tab) =>
    chrome.tabs.sendMessage(tab.id, { type: "look-up-selection" }, { frameId: 0 })))).catch(() => {})`);
  await check("right-click lookup, after its menu item is clicked", async () => {
    await close();
    await page.run(`getSelection().selectAllChildren(document.querySelector("#lock2"))`);
    await menuMessage();
    assert.ok((await waitForPopup()).includes("castle"));
    await close();
    await page.run(`getSelection().setBaseAndExtent(document.querySelector("#welcome1"), 0,
      document.querySelector("#welcome").childNodes[1], 11)`);
    await menuMessage();
    assert.ok((await waitForPopup()).includes("welcome!"));
    await close();
    await page.run(`getSelection().selectAllChildren(document.querySelector("#english"))`);
    await menuMessage();
    assert.ok((await waitForPopup()).includes("Select a Russian word"));
  });
  await check("toolbar button: marks the page, and a second click restores it exactly", async () => {
    await close();
    const click = () => worker.run(`(async () => {
      // The extension may not read addresses, so find the tab that answers.
      for (const tab of await chrome.tabs.query({})) {
        const state = await chrome.tabs.sendMessage(tab.id, { type: "is-page-stressed" }, { frameId: 0 }).catch(() => null);
        if (state !== null) chrome.action.onClicked.dispatch(tab);
      }
    })()`);
    const content = () => page.run("document.body.innerHTML");
    const text = (selector) => page.run(`document.querySelector("${selector}").textContent`);
    const until = async (condition) => {
      for (let i = 0; i < 150 && !(await page.run(condition)); i++) await sleep(20);
      assert.ok(await page.run(condition), condition);
    };
    const original = await content();
    await click();
    await until(`document.querySelector("#reads").textContent === "чита́ю"`);
    assert.equal(await text("#went"), "шёл");
    assert.equal(await text("#lock2"), "замок"); // ambiguous, and no clue
    assert.equal(await text("#hands"), "руки́"); // ambiguous, but "без" decides
    const underlined = (name) => page.run(`[...CSS.highlights.get("russian-reader-${name}")].map(String)`);
    assert.ok((await underlined("tied")).includes("замок"));
    assert.ok((await underlined("likely")).includes("руки́"));
    assert.ok(!(await underlined("tied")).includes("руки́"));
    assert.equal(await text("#unknown"), "абракадабрище");
    assert.equal(await text("#code"), "книга");
    assert.equal(await text("#ukrainian"), "книга");
    assert.equal(await page.run(`document.querySelector("#box").value`), "книга");
    await until(`document.querySelector("iframe").contentDocument.querySelector("#framed").textContent === "деньги" ||
      document.querySelector("iframe").contentDocument.querySelector("#framed").textContent === "де́ньги"`);
    await until(`CSS.highlights.get("russian-reader-likely")?.size > 2`);
    await page.run("scrollTo(0, 0)");
    await screenshot("page");

    // Looking up words still works, and text added later is marked too.
    await expectText("#reads", "чита́ю", "to read");
    await close();
    await page.run(`document.querySelector("#later").textContent = "новая книга"`);
    await until(`document.querySelector("#later").textContent === "но́вая кни́га"`);
    await page.run(`document.querySelector("#later").textContent = ""`);
    await sleep(400);

    await click();
    await until(`document.querySelector("#reads").textContent === "читаю"`);
    assert.equal(await content(), original);
  });
  await check("speed", async () => {
    const times = [];
    for (const selector of ["#lock", "#all", "#corner", "#participle", "#went"]) {
      // Measured in the page, from the double-click to the popup being added.
      await page.run(`window.took = new Promise((resolve) => {
        document.querySelector("${selector}").addEventListener("mouseup", function second(event) {
          if (event.detail !== 2) return;
          this.removeEventListener("mouseup", second);
          const start = performance.now();
          new MutationObserver((_, o) => { if (${POPUP}) { o.disconnect(); resolve(performance.now() - start); } })
            .observe(document.documentElement, { childList: true });
        }); }); 0`);
      await doubleClick(selector);
      times.push(await page.run("window.took"));
    }
    console.log(`  popup after ${times.map((t) => t.toFixed(0)).join(", ")} ms`);
    assert.ok(Math.max(...times) < 200);
  });
} catch (error) {
  process.exitCode = 1;
  console.log(`✖ ${error.message}`);
} finally {
  const exited = new Promise((resolve) => browser.once("exit", resolve));
  await send("Browser.close").catch(() => browser.kill());
  await Promise.race([exited, sleep(5000)]);
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
