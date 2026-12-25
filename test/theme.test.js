const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const THEME_SRC = fs.readFileSync(path.join(ROOT, "theme.js"), "utf8");
const INDEX_HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const CHAIN_SRC = fs.readFileSync(path.join(ROOT, "chain.js"), "utf8");

function loadTheme({ href = "https://refinedpix.com/", stored = null } = {}) {
  const store = new Map();
  if (stored != null) store.set("qf.theme", stored);
  const url = new URL(href);
  const html = {
    attrs: {},
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return this.attrs[name] ?? null; },
    removeAttribute(name) { delete this.attrs[name]; },
  };
  const listeners = { click: [], keydown: [], DOMContentLoaded: [] };
  const document = {
    documentElement: html,
    readyState: "complete",
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
  };
  const location = {
    get href() { return url.href; },
    get search() { return url.search; },
  };
  const history = {
    replaceState(_state, _title, next) {
      const parsed = new URL(next, url);
      url.href = parsed.href;
    },
  };
  const localStorage = {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, String(value)); },
    removeItem(key) { store.delete(key); },
  };
  const window = { parent: null, qfTheme: null };
  window.parent = window;
  const context = {
    window,
    document,
    location,
    history,
    localStorage,
    URL,
    URLSearchParams,
    console,
  };
  context.globalThis = context;
  vm.runInNewContext(THEME_SRC, context);
  return { window, document, location, localStorage, store, url };
}

test("the theme menu lists only Black, White, and Art", () => {
  const menu = INDEX_HTML.match(/<div id="themeMenu"[\s\S]*?<\/div>/);
  assert.ok(menu);
  const labels = [...menu[0].matchAll(/>(Black|White|Art|Square #[^<]+)</g)].map((part) => part[1]);
  assert.deepEqual(labels, ["Black", "White", "Art"]);
  assert.equal(INDEX_HTML.includes("square-theme.js"), false);
  assert.equal(fs.existsSync(path.join(ROOT, "square-theme.js")), false);
});

test("connecting a wallet no longer reads Generative Square tokens for themes", () => {
  assert.equal(CHAIN_SRC.includes("readSquareHoldings"), false);
  assert.equal(CHAIN_SRC.includes("squareScript"), false);
  assert.equal(CHAIN_SRC.includes("0xebe9eb9f"), false);
  assert.equal(CHAIN_SRC.includes("0x82829f74"), false);
});

test("Black, White, and Art stay available through ?theme= and localStorage", () => {
  const fromUrl = loadTheme({ href: "https://refinedpix.com/?theme=white" });
  assert.equal(fromUrl.document.documentElement.getAttribute("data-theme"), "wit");
  assert.equal(fromUrl.window.qfTheme.get(), "wit");
  assert.equal(fromUrl.localStorage.getItem("qf.theme"), null);
  assert.equal(new URL(fromUrl.location.href).searchParams.get("theme"), "wit");

  fromUrl.window.qfTheme.set("art");
  assert.equal(fromUrl.document.documentElement.getAttribute("data-theme"), "kunstobject");
  assert.equal(fromUrl.localStorage.getItem("qf.theme"), "kunstobject");
  assert.equal(new URL(fromUrl.location.href).searchParams.get("theme"), "kunstobject");

  const fromStore = loadTheme({ stored: "wit" });
  assert.equal(fromStore.document.documentElement.getAttribute("data-theme"), "wit");
  assert.equal(fromStore.window.qfTheme.get(), "wit");

  const black = loadTheme({ href: "https://refinedpix.com/?theme=black" });
  assert.equal(black.document.documentElement.getAttribute("data-theme"), "zwart");
  assert.equal(new URL(black.location.href).searchParams.has("theme"), false);
});

test("a saved or linked Square theme falls back to Black", () => {
  const fromUrl = loadTheme({
    href: "https://refinedpix.com/?theme=square:9",
    stored: "wit",
  });
  assert.equal(fromUrl.document.documentElement.getAttribute("data-theme"), "zwart");
  assert.equal(fromUrl.window.qfTheme.get(), "zwart");
  assert.equal(fromUrl.localStorage.getItem("qf.theme"), "zwart");
  assert.equal(new URL(fromUrl.location.href).searchParams.has("theme"), false);

  const fromStore = loadTheme({ stored: "square:13" });
  assert.equal(fromStore.document.documentElement.getAttribute("data-theme"), "zwart");
  assert.equal(fromStore.window.qfTheme.get(), "zwart");
  assert.equal(fromStore.localStorage.getItem("qf.theme"), "zwart");

  fromStore.window.qfTheme.set("square:11");
  assert.equal(fromStore.document.documentElement.getAttribute("data-theme"), "zwart");
  assert.equal(fromStore.localStorage.getItem("qf.theme"), "zwart");
});
