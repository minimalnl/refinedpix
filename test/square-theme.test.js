const test = require("node:test");
const assert = require("node:assert/strict");
const theme = require("../square-theme.js");

// The two palettes from the on-chain Generative Square script().
const SCRIPT = `
const ACHTERGRONDEN = ['#fcfaf6', '#f7f3ea', '#faf8f2'];
const VIERKANT_KLEUREN = [
  '#9b9980ff',
  '#9b8d80ff',
  '#9b7980ff'
];
`;

test("the Square script yields three backgrounds and three square colours", () => {
  const palette = theme.paletteFromScript(SCRIPT);
  assert.deepEqual(palette.backgrounds, ["#fcfaf6", "#f7f3ea", "#faf8f2"]);
  assert.deepEqual(palette.squares, ["#9b9980", "#9b8d80", "#9b7980"]);
  assert.equal(theme.paletteFromScript("no colours here"), null);
});

test("a Square theme rotates backgrounds and uses the sketch's square colour", () => {
  const palette = theme.paletteFromScript(SCRIPT);
  assert.equal(theme.squareColorIndex(1, 3), 1);
  assert.equal(theme.squareColorIndex(99, 3), 0);
  const first = theme.themeVars(palette, 1);
  assert.equal(first.vars["--sq-bg"], "#f7f3ea");
  assert.equal(first.vars["--sq-surface"], "#faf8f2");
  assert.equal(first.vars["--sq-border"], "#fcfaf6");
  assert.equal(first.vars["--sq-accent"], "#9b8d80");
  assert.equal(first.vars["--sq-badge"], "#9b7980");
  assert.equal(first.vars["--sq-highlight"], "#9b9980");
  assert.equal(first.vars["--sq-text"], "#1a1a1a");
  assert.equal(first.scheme, "light");
  const other = theme.themeVars(palette, 99);
  assert.equal(other.vars["--sq-bg"], "#fcfaf6");
  assert.equal(other.vars["--sq-accent"], "#9b9980");
});

test("text flips to light on a dark page", () => {
  assert.equal(theme.contrastText("#111111"), "#f6f6f2");
  assert.equal(theme.contrastText("#fcfaf6"), "#1a1a1a");
});

test("square theme ids stay inside the collection", () => {
  assert.equal(theme.squareNumber("square:12"), 12);
  assert.equal(theme.squareNumber("Square:4"), 4);
  assert.equal(theme.squareNumber("square:0"), null);
  assert.equal(theme.squareNumber("square:1001"), null);
  assert.equal(theme.squareNumber("zwart"), null);
});
