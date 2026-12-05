// Generative Square themes. The current collection (GenerativeGrid) stores no
// colour fields: each piece has 3 background colours and 3 square colours in
// its on-chain p5 script. Backgrounds become the page, surface, and border.
// Square colours become the accent, badge, and highlight. Text is light or
// dark from the page background. A later collection can sit beside
// paletteFromScript; this file does not try to map an arbitrary RGB list.
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RefinedPixSquareTheme = api;
  if (root && root.document && root.RefinedPixChain && root.qfTheme) install(api, root);
})(typeof globalThis !== "undefined" ? globalThis : null, function () {
  const PAINT_KEY = "refinedpix.square.paint";
  // p5.js 1.9 randomSeed / random(). The sketch discards the first draw.
  const LCG_A = 1664525;
  const LCG_C = 1013904223;
  const LCG_M = 4294967296;

  function squareNumber(value) {
    const match = /^square:(\d{1,4})$/.exec(String(value || "").trim().toLowerCase());
    if (!match) return null;
    const n = Number(match[1]);
    return n >= 1 && n <= 1000 ? n : null;
  }

  function hexes(source, name) {
    const match = String(source || "").match(new RegExp(name + "\\s*=\\s*\\[([^\\]]+)\\]"));
    if (!match) return [];
    return [...match[1].matchAll(/#([0-9a-fA-F]{6})/g)].map((part) => "#" + part[1].toLowerCase());
  }

  function paletteFromScript(source) {
    const backgrounds = hexes(source, "ACHTERGRONDEN");
    const squares = hexes(source, "VIERKANT_KLEUREN");
    if (backgrounds.length < 3 || squares.length < 3) return null;
    return { backgrounds: backgrounds.slice(0, 3), squares: squares.slice(0, 3) };
  }

  function channel(hex, index) {
    return parseInt(String(hex).replace("#", "").slice(index * 2, index * 2 + 2), 16);
  }

  function mix(a, b, t) {
    const n = (index) => Math.round(channel(a, index) * (1 - t) + channel(b, index) * t);
    return "#" + [0, 1, 2].map((index) => n(index).toString(16).padStart(2, "0")).join("");
  }

  function luminance(hex) {
    const lin = (c) => {
      const x = c / 255;
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(channel(hex, 0)) + 0.7152 * lin(channel(hex, 1)) + 0.0722 * lin(channel(hex, 2));
  }

  function contrastText(bg) {
    const L = luminance(bg);
    const onWhite = 1.05 / (L + 0.05);
    const onBlack = (L + 0.05) / 0.05;
    return onWhite > onBlack ? "#f6f6f2" : "#1a1a1a";
  }

  // Same pick as the sketch: background is seed % 3, square colour is the
  // second p5 random() after randomSeed(seed).
  function squareColorIndex(seed, length) {
    let state = Number(seed) >>> 0;
    const next = () => {
      state = (LCG_A * state + LCG_C) % LCG_M;
      return state / LCG_M;
    };
    next();
    return Math.floor(next() * length);
  }

  function themeVars(palette, seed) {
    const backgrounds = palette.backgrounds;
    const squares = palette.squares;
    const bgAt = (Number(seed) >>> 0) % backgrounds.length;
    const sqAt = squareColorIndex(seed, squares.length);
    const bg = backgrounds[bgAt];
    const surface = backgrounds[(bgAt + 1) % backgrounds.length];
    const border = backgrounds[(bgAt + 2) % backgrounds.length];
    const accent = squares[sqAt];
    const badge = squares[(sqAt + 1) % squares.length];
    const highlight = squares[(sqAt + 2) % squares.length];
    const text = contrastText(bg);
    return {
      scheme: luminance(bg) < 0.4 ? "dark" : "light",
      vars: {
        "--sq-bg": bg,
        "--sq-surface": surface,
        "--sq-border": border,
        "--sq-accent": accent,
        "--sq-badge": badge,
        "--sq-highlight": highlight,
        "--sq-text": text,
        "--sq-muted": mix(text, bg, 0.45),
        "--sq-on-accent": contrastText(accent),
      },
    };
  }

  function writePaint(number, paint) {
    try {
      localStorage.setItem(PAINT_KEY, JSON.stringify({
        number,
        scheme: paint.scheme,
        vars: paint.vars,
      }));
    } catch (e) {}
  }

  return {
    PAINT_KEY,
    squareNumber,
    paletteFromScript,
    contrastText,
    squareColorIndex,
    themeVars,
    writePaint,
  };
});

function install(api, root) {
  const chain = root.RefinedPixChain;
  const themes = root.qfTheme;
  let holdings = [];
  let palette = null;
  let loadedKey = "";
  let generation = 0;

  function renderMenu() {
    const menu = document.getElementById("themeMenu");
    if (!menu) return;
    menu.querySelectorAll(".theme-square").forEach((node) => node.remove());
    if (!palette) return;
    for (const piece of holdings) {
      const paint = api.themeVars(palette, piece.seed);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "theme-square";
      btn.dataset.theme = "square:" + piece.number;
      btn.setAttribute("aria-label", "Square #" + piece.number);
      const swatch = document.createElement("span");
      swatch.className = "theme-square-swatch";
      swatch.style.background = paint.vars["--sq-bg"];
      const inner = document.createElement("span");
      inner.style.background = paint.vars["--sq-accent"];
      swatch.appendChild(inner);
      btn.appendChild(swatch);
      btn.appendChild(document.createTextNode("Square #" + piece.number));
      menu.appendChild(btn);
    }
  }

  function select(themeId) {
    const number = api.squareNumber(themeId);
    const piece = holdings.find((row) => row.number === number);
    if (!piece || !palette) return false;
    const paint = api.themeVars(palette, piece.seed);
    api.writePaint(piece.number, paint);
    themes.set("square:" + piece.number);
    return true;
  }

  function show(owned, script) {
    palette = api.paletteFromScript(script);
    holdings = palette ? owned.slice().sort((a, b) => a.number - b.number) : [];
    renderMenu();
    const saved = api.squareNumber(themes.get());
    const piece = saved && holdings.find((row) => row.number === saved);
    if (piece) select("square:" + piece.number);
    else if (saved) themes.set("zwart");
    else themes.refresh();
  }

  async function sync(snap) {
    const gen = ++generation;
    if (!snap.account) {
      if (snap.busy) return;
      loadedKey = "";
      holdings = [];
      palette = null;
      renderMenu();
      themes.suspendSquare();
      return;
    }
    const key = snap.account.toLowerCase() + ":" + (snap.gsBalance == null ? "x" : snap.gsBalance);
    if (key === loadedKey && palette) return;
    try {
      const [script, owned] = await Promise.all([
        chain.squareScript(),
        chain.readSquareHoldings(snap.account),
      ]);
      if (gen !== generation) return;
      loadedKey = key;
      show(owned, script);
    } catch (e) {
      if (gen !== generation) return;
    }
  }

  root.qfSquare = { select, show };
  chain.onChange(sync);
}
