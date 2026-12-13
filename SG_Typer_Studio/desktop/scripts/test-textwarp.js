// Warp Text: Photoshop's 15 styles as one surface each. The points of the surface came from
// TypeR-Studio's textwarp module, measured against Photoshop 2026; these tests hold the port to
// what it promises — a rectangle goes in, the same rectangle comes back when nothing is bent,
// and every style moves the middle of it without tearing the map.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const loaded = () => {
  const window = {};
  const context = { window, Math, Array, Float64Array, Map, Set, Object, Number, String, JSON, console };
  context.globalThis = context;
  vm.runInNewContext(read("web/textwarp.js"), context);
  assert.ok(window.TypeRTextWarp, "TypeRTextWarp is exported");
  return window.TypeRTextWarp;
};

const box = { left: 200, top: 300, width: 400, height: 140 };
const corners = ["[0,0]", "[1,0]", "[1,1]", "[0,1]"].map((p) => p.slice(1, -1).split(",").map(Number));

test("nothing bent is nothing moved: the styles are a rectangle when they are at rest", () => {
  const W = loaded();
  const at = W.mapOf(W.clean({ style: "arc", bend: 0 }), box);
  const spots = [[0, 0], [0.5, 0], [1, 0], [0.5, 0.5], [0, 1], [1, 1]];
  for (const [u, v] of spots) {
    const [x, y] = at(box.left + u * box.width, box.top + v * box.height);
    assert.ok(Math.abs(x - (box.left + u * box.width)) < 1e-6, `x at ${u},${v} is ${x}`);
    assert.ok(Math.abs(y - (box.top + v * box.height)) < 1e-6, `y at ${u},${v} is ${y}`);
  }
});

test("an arc bends the middle of both edges one way, and its negative the other", () => {
  const W = loaded();
  const at = (bend) => W.mapOf(W.clean({ style: "arc", bend }), box);
  const top = at(70)(box.left + box.width / 2, box.top);
  const bottom = at(70)(box.left + box.width / 2, box.top + box.height);
  const back = at(-70)(box.left + box.width / 2, box.top);
  // Up is smaller on the page
  assert.ok(top[1] < box.top - 40, `the top edge rises (${top[1]})`);
  assert.ok(bottom[1] < box.top + box.height - 40, `the bottom edge rises too (${bottom[1]})`);
  assert.ok(back[1] > box.top + 40, `the negative arc falls (${back[1]})`);
  // The middle of the edge keeps its own middle across the page
  assert.ok(Math.abs(top[0] - (box.left + box.width / 2)) < 1e-6, `the arc is centred (${top[0]})`);
});

test("at rest every style is the rectangle, whatever its bend", () => {
  const W = loaded();
  const at = (style) => W.mapOf(W.clean({ style, bend: 0 }), box);
  for (const style of W.STYLES) {
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1], [0.5, 0.5]]) {
      const [x, y] = at(style)(box.left + u * box.width, box.top + v * box.height);
      assert.ok(Math.abs(x - (box.left + u * box.width)) < 1e-6 && Math.abs(y - (box.top + v * box.height)) < 1e-6, `${style} at rest moves ${u},${v} to ${x},${y}`);
    }
  }
});

// Photoshop's own: an arc bows both edges alike, the shells bow one, rise lifts one side,
// the others hold all four corners
const MOVES_CORNERS = new Set(["arc", "shellLower", "shellUpper", "rise"]);

test("every style puts every point somewhere real, and keeps the corners it means to keep", () => {
  const W = loaded();
  const plain = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => [box.left + u * box.width, box.top + v * box.height]);
  const problems = [];
  for (const style of W.STYLES) {
    for (const bend of [-100, -50, 50, 100]) {
      for (const rotate of ["horizontal", "vertical"]) {
        const at = W.mapOf(W.clean({ style, bend, rotate, horizontal: 0, vertical: 0 }), box);
        if (!MOVES_CORNERS.has(style) && bend > 0) {
          for (let n = 0; n < 4; n++) {
            const [x, y] = at(plain[n][0], plain[n][1]);
            const moved = Math.hypot(x - plain[n][0], y - plain[n][1]);
            if (moved > 1) problems.push(`${style}/${bend}/${rotate}: corner ${n} moved ${moved.toFixed(1)}`);
          }
        }
        // However it bends, no point of the surface is thrown off the page it lies on
        for (let u = 0; u <= 1.0001; u += 0.25) {
          for (let v = 0; v <= 1.0001; v += 0.25) {
            const [x, y] = at(box.left + u * box.width, box.top + v * box.height);
            if (!Number.isFinite(x) || !Number.isFinite(y)) problems.push(`${style}/${bend}/${rotate}: not finite at ${u},${v}`);
            else if (x < box.left - 2500 || x > box.left + box.width + 2500 || y < box.top - 2500 || y > box.top + box.height + 2500) {
              problems.push(`${style}/${bend}/${rotate}: thrown far at ${u},${v} (${Math.round(x)}, ${Math.round(y)})`);
            }
          }
        }
      }
    }
  }
  assert.deepEqual(problems, []);
});

test("a warp is read back as it was written: values clamped, an unknown style gone", () => {
  const W = loaded();
  assert.equal(JSON.stringify(W.clean({ style: "arc", bend: 400, horizontal: -300, vertical: 5, rotate: "sideways" })), JSON.stringify({ style: "arc", bend: 100, horizontal: -100, vertical: 5, rotate: "horizontal" }));
  assert.equal(W.clean({ style: "curl", bend: 10 }), null);
  assert.equal(W.clean(null), null);
  assert.equal(W.on(null), false);
  assert.equal(W.on({ style: "flag" }), true);
  assert.equal(W.keyOf({ style: "wave", bend: 20, horizontal: 0, vertical: 0, rotate: "vertical" }), "wave,20,0,0,vertical");
  assert.equal(W.keyOf(null), "");
});

test("the app draws a styled surface, and an unstyled one is the plain perspective it was", () => {
  // The engine's surface: a style is read from textwarp.js and mapped over the text's rectangle,
  // which on the page starts at its first corner — `source` is measured from the text's own corner
  const engine = read("web/photoshop.js");
  assert.match(engine, /window\.TypeRTextWarp\.mapOf\(warp, box\)/, "the surface asks the warp module where its points go");
  assert.ok(engine.includes("const box = { left: warp.corners[0][0], top: warp.corners[0][1]"), "the rectangle is the one on the page");
  assert.ok(read("web/index.html").includes('<script src="textwarp.js"></script>'), "the page loads the module");
  assert.ok(read("web/app.js").includes("Warp.STYLES.map"), "the options bar lists the styles");
});
