// Harmonize Text Sizes: the fitting, on plain numbers, and the way the app reads a page for it.
// The fitting came from TypeR-Studio; these tests hold it to what it says — a text goes in its
// bubble, a font's texts come out at one size, one under it only for the small bubbles — so that
// a change here cannot quietly make it set every bubble at its own size again.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const Core = require(path.join(root, "web", "harmonize.js"));

// A bubble of rows: `half(iy)` is how far its wall is from the middle of row iy
const bubbleOf = (rows, halfWidth, half) => {
  const runs = [];
  for (let iy = 0; iy < rows; iy++) runs.push(new Float32Array([halfWidth - half(iy), halfWidth + half(iy)]));
  return { left: 0, top: 0, width: halfWidth * 2, height: rows, runs };
};
const round = (text) => ({
  words: text.split(" ").map((word, i, all) => ({ w: word.length * 10, gap: i === all.length - 1 ? 0 : 5, hy: false })),
  hyphen: 6,
  lead: 24,
  asc: 16,
  desc: 6,
});

test("the fitting is geometry: a line that fits is clear of the wall, one that does not is -1", () => {
  const square = bubbleOf(100, 100, () => 100);
  const room = Core.roomAt(square, 100, 50);
  const fits = { words: [{ w: 150, gap: 0, hy: false }], hyphen: 6, lead: 24, asc: 16, desc: 6 };
  assert.ok(Core.bestAt(fits, room, 1).clear > 0, "150 in a 200-wide bubble has room");
  const tooWide = { words: [{ w: 260, gap: 0, hy: false }], hyphen: 6, lead: 24, asc: 16, desc: 6 };
  assert.equal(Core.bestAt(tooWide, room, 1).clear, -1, "260 in a 200-wide bubble does not go in");
});

test("its walls are measured where the lines are: a round bubble is narrow at its crown", () => {
  const round = bubbleOf(100, 200, (iy) => Math.round(40 + 160 * Math.sin((Math.PI * iy) / 99)));
  const room = Core.roomAt(round, 200, 50);
  assert.equal(Core.narrowest(room, 48, 52), 200, "wide across its middle");
  assert.equal(Core.narrowest(room, 0, 2), 40, "and narrow at its top");
});

test("the share of room asked for sets the wall, and a square wall is not a bubble", () => {
  assert.equal(Core.rulesOf({}).tight, 0.3, "as measured");
  assert.equal(Core.rulesOf({ air: 0.5 }).tight, 0.15, "half the room asked: a tighter wall");
  assert.ok(Core.rulesOf({ air: 2 }).tight > Core.rulesOf({}).tight, "more room asked: a looser one");
  const room = { half: new Float32Array(10).fill(100), cy: 5, top: 0, height: 10 };
  assert.equal(Core.narrowest(room, 100, 110), -1, "a line past the bubble's bottom does not fit");
});

// The sizes: one font's texts out of disorder. Nine texts of one font, one bubble each: eight
// that hold a line of a hundred pixels with room, one small one that does not.
const page = (sizes) => sizes.map((size, i) => ({
  id: `t${i}`,
  page: 0,
  group: "Font",
  bubble: i,
  size,
  step: 1,
  fit: (ask) => {
    const wide = i === 8 ? 0.62 : 1;
    return (wide * 40) / ask - 0.45;
  },
}));

test("a font's texts come out at one size, and one under it only where a bubble is too small", () => {
  // Sizes in disorder around 40: what a page lettered by several hands looks like
  const items = page([38, 40, 41, 42, 39, 40, 37, 43, 40]);
  const found = Core.sizesFor(items, {});
  const counts = new Map();
  found.sizes.forEach(({ size }) => counts.set(size, (counts.get(size) || 0) + 1));
  assert.ok(found.sizes.size >= 7, `most texts are set (${found.sizes.size} of 9)`);
  assert.ok(counts.size <= 3, `two sizes, three at most, not nine: ${Array.from(counts.entries()).map(([size, count]) => `${size}×${count}`).join(", ")}`);
  const usual = found.bases.get("Font").size;
  assert.ok(usual > 30 && usual <= 44, `the size kept is near the one they had (${usual})`);
  assert.equal(counts.get(usual), 8, "eight of the nine at the one size");
  // The small one takes the size under the others, not one of its own choosing
  const small = found.sizes.get("t8");
  assert.ok(!small || small.size <= usual, "the small bubble is set at no more than the others");
});

test("a font set at every size on purpose is left as it is", () => {
  // Shouts and whispers: five texts, each its own size, none of them near the others
  const items = [10, 17, 26, 38, 55].map((size, i) => ({ id: `s${i}`, page: 0, group: "Shout", bubble: i, size, step: 1, fit: (ask) => 900 / ask - 0.4 }));
  const found = Core.sizesFor(items, {});
  assert.equal(found.sizes.size, 0, "nothing is set: they were set by eye");
});

test("the app reads a page through its own text engine, and asks the Core for the sizes", () => {
  const source = read("web/harmonize.js");
  // The page half: the app's line model and line widths, the bubble its own wand finds
  for (const use of ["PS.lineModel(", "PS.lineWidth(", "PS.layoutLayer(", "PS.boxOf(", "PS.probeBubble("]) {
    assert.ok(source.includes(use), `the page half uses ${use}`);
  }
  assert.ok(/const plan = \(doc, options\)/.test(source), "a page is planned in one call");
  assert.ok(source.includes("window.TypeRHarmonize = { core: Core, read, plan, forget }"), "the page half is exported");
  // And the browser is given the module, after the app it reads pages with
  const html = read("web/index.html");
  assert.ok(html.includes('<script src="harmonize.js"></script>'), "the module is loaded");
  assert.ok(html.indexOf('<script src="harmonize.js"></script>') > html.indexOf('<script src="photoshop.js"></script>') || html.indexOf('<script src="app.js"></script>') < html.indexOf('<script src="harmonize.js"></script>'), "and after the app");
  // The command is in the Type menu, where a typesetter looks for sizes
  const app = read("web/app.js");
  const type = app.slice(app.indexOf('["Type", ['), app.indexOf('["Select", ['));
  assert.ok(type.includes('label: "Harmonize Text Sizes…"'), "Type > Harmonize Text Sizes…");
  assert.ok(app.includes("const harmonizeText = async () =>"), "its dialog is there");
  // The preview comes first, and one step of the history takes it all
  assert.ok(app.includes("previewSizes(doc, planned.sizes)"), "the sizes show on the page before they are taken");
  assert.ok(app.includes('ops.setTextStyle(group, { size, leading: null }, null, "harmonize")'), "they are taken as one step");
  // Every language says it
  for (const file of fs.readdirSync(path.join(root, "web", "strings")).filter((name) => name.endsWith(".js"))) {
    const table = fs.readFileSync(path.join(root, "web", "strings", file), "utf8");
    for (const key of ["Harmonize Text Sizes…", "Harmonize Text Sizes", "As measured", "A step more air", "Set These Sizes"]) {
      assert.ok(table.includes(`"${key}":`), `${file}: missing ${key}`);
    }
  }
});
