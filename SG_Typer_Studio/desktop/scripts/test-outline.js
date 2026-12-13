// Convert to Shape: a text's letters traced from their pixels into a path a letterer can pull
// at, as Photoshop's Type > Convert to Shape does. The trace came from TypeR-Studio's outline
// module whole; these tests hold it to what it says, and the app to wiring it to a real text.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

// The module as the browser gets it: a window, and no more of a DOM than it asks for
const loaded = () => {
  const window = {};
  const context = { window, Math, Array, Float32Array, Float64Array, Int32Array, Uint8Array, Map, Set, Object, Number, String, JSON, console };
  context.globalThis = context;
  vm.runInNewContext(read("web/outline.js"), context);
  assert.ok(window.TypeROutline, "TypeROutline is exported");
  return window.TypeROutline;
};

// A square of opaque pixels in a transparent page
const square = (w, h, inset) => {
  const alpha = new Uint8Array(w * h);
  for (let y = inset; y < h - inset; y++) for (let x = inset; x < w - inset; x++) alpha[y * w + x] = 255;
  return alpha;
};

test("the edges of a square are one closed loop, a pixel apart from its sides", () => {
  const Outline = loaded();
  const w = 20;
  const h = 20;
  const loops = Outline.traceEdges(square(w, h, 5), w, h);
  assert.equal(loops.length, 1, "a square has one edge");
  const xs = loops[0].filter((_, i) => i % 2 === 0);
  const ys = loops[0].filter((_, i) => i % 2 === 1);
  // The edge lies where the letters' alpha crosses halfway, which on a hard edge is within a
  // hair of the last opaque pixel
  const near = (value, wanted, what) => assert.ok(Math.abs(value - wanted) < 0.01, `${what}: ${value} is not ${wanted}`);
  near(Math.min(...xs), 5, "its left side");
  near(Math.max(...xs), 15, "and its right");
  near(Math.min(...ys), 5, "its top");
  near(Math.max(...ys), 15, "and its bottom");
});

test("a square fits to four corners, and its path draws those four sides", () => {
  const Outline = loaded();
  const w = 20;
  const h = 20;
  const contours = Outline.trace(square(w, h, 5), w, h);
  assert.equal(contours.length, 1, "one contour");
  // Corners, not the forty points traced: a square is four lines
  assert.ok(contours[0].length <= 8, `four corners at most (${contours[0].length})`);
  assert.ok(contours[0].length >= 3, "and a shape, not a line");
  const svg = Outline.svgPath(contours);
  assert.match(svg, /^M[\d.]+,[\d.]+/, "a path that starts somewhere");
  assert.equal((svg.match(/C/g) || []).length, contours[0].length, "a curve to every corner, the last closing the shape");
  assert.match(svg, /Z$/, "and closes it");
});

test("a hole in a letter is its own contour, wound against the outer one", () => {
  const Outline = loaded();
  const w = 30;
  const h = 30;
  // A ring: opaque everywhere but a square in its middle
  const alpha = square(w, h, 4);
  for (let y = 12; y < 18; y++) for (let x = 12; x < 18; x++) alpha[y * w + x] = 0;
  const contours = Outline.trace(alpha, w, h);
  assert.equal(contours.length, 2, "the outside and the hole");
  // Which way round each runs: opposite, so that they fill as a letter does (nonzero)
  const area = (contour) => {
    let sum = 0;
    for (let i = 0; i < contour.length; i++) {
      const a = contour[i];
      const b = contour[(i + 1) % contour.length];
      sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum / 2;
  };
  const [a, b] = contours.map(area);
  assert.ok(a * b < 0, `the two run opposite ways (${a.toFixed(1)}, ${b.toFixed(1)})`);
});

test("the app gives a text its letters as a vector path, and keeps the page as it was", () => {
  const photoshop = read("web/photoshop.js");
  assert.ok(photoshop.includes("textToShape(id)"), "the engine has the command");
  // Its letters drawn once, their alpha traced, the trace made a vector mask
  for (const use of ["textVisual(layer, doc)", "Outline.trace(alpha, width, height)", "shaped.vectorMask = { paths", "newRaster(layer.name"]) {
    assert.ok(photoshop.includes(use), `the command uses ${use}`);
  }
  // The knots come in the app's own order: a handle in, the anchor, a handle out
  assert.match(photoshop, /points: \[ix \+ visual\.x, iy \+ visual\.y, x \+ visual\.x, y \+ visual\.y, ox \+ visual\.x, oy \+ visual\.y\]/, "knots are handles first");
  // It is one step in the history, named as Photoshop names it
  assert.ok(photoshop.includes('commitState(doc, "Convert to Shape"'), "one step");
  const html = read("web/index.html");
  assert.ok(html.includes('<script src="outline.js"></script>'), "the module is loaded");
  const app = read("web/app.js");
  const type = app.slice(app.indexOf('["Type", ['), app.indexOf('["Select", ['));
  assert.ok(type.includes('label: "Convert to Shape"'), "Type > Convert to Shape");
  for (const file of fs.readdirSync(path.join(root, "web", "strings")).filter((name) => name.endsWith(".js"))) {
    assert.ok(fs.readFileSync(path.join(root, "web", "strings", file), "utf8").includes('"Convert to Shape":'), `${file}: missing Convert to Shape`);
  }
});
