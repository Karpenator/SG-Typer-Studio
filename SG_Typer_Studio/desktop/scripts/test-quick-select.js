// The Quick Selection Tool: painting over an area and having the selection grow to its edges.
// What is the page's and what the worker's is checked where the code says it: `ops` hands the
// worker a grey page and puts what comes back into the page's own selection, and a stroke is one
// step of history. The worker itself is run here, with a page made by hand, as a worker runs.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

// The worker, in a context of its own, answering as it would to the page
const worker = () => {
  const messages = [];
  const context = {
    self: { onmessage: null, postMessage: (message) => messages.push(message) },
    Uint8Array, Uint8ClampedArray, Int32Array, Math, Array, Number, Boolean, Object, console,
  };
  vm.createContext(context);
  vm.runInContext(read("web/quick-select-worker.js"), context);
  const ask = (id, type, payload) => {
    context.self.onmessage({ data: { id, type, payload } });
    return messages[messages.length - 1];
  };
  return { ask };
};

// A page 400 by 300: a white panel from 100 to 300 across and 80 to 220 down, dark elsewhere
const panelPage = () => {
  const width = 400;
  const height = 300;
  const grey = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) grey[y * width + x] = x >= 100 && x < 300 && y >= 80 && y < 220 ? 240 : 40;
  }
  return { width, height, grey };
};

test("a stroke over a panel selects the panel, not the page", () => {
  const page = panelPage();
  const { ask } = worker();
  assert.equal(ask(1, "page", { key: "p", width: page.width, height: page.height, data: page.grey.buffer }).result.key, "p");
  const answer = ask(2, "select", { key: "p", points: Float32Array.from([200, 150, 210, 150, 220, 150]), size: 24, enhance: false });
  const mask = new Uint8Array(answer.result.mask);
  const inside = mask.reduce((sum, value) => sum + value, 0);
  assert.equal(inside, 200 * 140, "the panel's own pixels");
  // Nothing off the panel: every selected pixel is in its box
  for (let y = 0; y < page.height; y++) {
    for (let x = 0; x < page.width; x++) {
      if (!mask[y * page.width + x]) continue;
      assert.ok(x >= 100 && x < 300 && y >= 80 && y < 220, `the pixel at ${x}, ${y} is on the panel`);
    }
  }
});

test("a screentone is taken as one area, not as dots", () => {
  // A panel of dots, every other pixel, 60 and 200: the stroke takes both tones and the gaps
  const width = 120;
  const height = 80;
  const grey = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) grey[y * width + x] = (x + y) % 2 === 0 ? 60 : 200;
  }
  const { ask } = worker();
  ask(1, "page", { key: "s", width, height, data: grey.buffer });
  const answer = ask(2, "select", { key: "s", points: Float32Array.from([60, 40]), size: 10, enhance: false });
  const mask = new Uint8Array(answer.result.mask);
  // The dots of both tones are taken, and not only one tone's half
  assert.ok(mask.reduce((sum, value) => sum + value, 0) > width * height * 0.9, "nearly every pixel of the tone");
});

test("a screen too dense for a step to see its border takes its tone, and not the page", () => {
  // Dots four apart, a hundred greys apart, on a ground as flat as the screen's own bright
  // side: the page has no step between a dot and a border, so the stroke takes the tone it
  // began on — never the ground beyond the panel
  const width = 400;
  const height = 300;
  const grey = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inPanel = x >= 100 && x < 300 && y >= 80 && y < 220;
      grey[y * width + x] = inPanel ? (x % 4 < 2 && y % 4 < 2 ? 60 : 235) : 255;
    }
  }
  const { ask } = worker();
  ask(1, "page", { key: "d", width, height, data: grey.buffer });
  const mask = new Uint8Array(ask(2, "select", { key: "d", points: Float32Array.from([200, 150]), size: 24, enhance: false }).result.mask);
  let outside = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue;
      if (x < 100 || x >= 300 || y < 80 || y >= 220) outside++;
    }
  }
  assert.equal(outside, 0, "not the ground, which is the screen's own tone");
  assert.ok(mask.reduce((sum, value) => sum + value, 0) > 100 * 100, "a screen's own area, not a few dots");
});

test("a page the worker has not got, or another one, is asked for again rather than guessed", () => {
  const page = panelPage();
  const { ask } = worker();
  assert.equal(ask(1, "select", { key: "p", points: Float32Array.from([200, 150]), size: 24 }).result.stale, true);
  ask(2, "page", { key: "p", width: page.width, height: page.height, data: page.grey.buffer });
  assert.equal(ask(3, "select", { key: "other", points: Float32Array.from([200, 150]), size: 24 }).result.stale, true);
  assert.equal(ask(4, "clear", null).result, null);
  assert.equal(ask(5, "select", { key: "p", points: Float32Array.from([200, 150]), size: 24 }).result.stale, true);
});

test("the engine hands the worker a grey page, and puts what comes back in the page", () => {
  const engine = read("web/photoshop.js");
  assert.match(engine, /quickSelectSource\(everyLayer\) \{/, "the page is read by the engine");
  assert.match(engine, /0\.299 \* source\[at\] \+ 0\.587 \* source\[at \+ 1\] \+ 0\.114 \* source\[at \+ 2\]/, "as grey");
  // A view, not a buffer: the tool copies it, and a transferred buffer would leave the page empty
  assert.match(engine, /data: grey \}/, "the page is a view over its own bytes");
  assert.doesNotMatch(engine, /data: grey\.buffer/, "a buffer would be moved out from under the page");
  // One step of history per stroke, and none while the brush is still drawing
  assert.match(engine, /if \(!final\) \{[\s\S]{0,400}?emit\("selection", next\)/, "the ants follow the brush");
  assert.match(engine, /commitState\(doc, name, \{ selection: next, lastSelection: next \}\)/, "the stroke commits once");
  assert.match(engine, /combineSelections\(doc, base, stroke, how === "add" \? "add" : "subtract"\)/, "added and taken away");
});

test("the tool is in the toolbar, with a brush and options of its own", () => {
  const app = read("web/app.js");
  assert.match(app, /\["quickSelect", "Quick Selection", "Shift\+W"\]/, "W pressed once more, as in Photoshop");
  assert.match(app, /tool === "quickSelect" && window\.TypeRQuickSelect/, "its own stroke");
  assert.match(app, /const RINGED_TOOLS = new Set\(\[\.\.\.BRUSHING_TOOLS, "quickSelect"\]\)/, "its ring follows the brush");
  // The ring is placed where the pointer is for the ringed tools: it was only the paint
  // brushes' and the Quick Selection Tool had none at all
  assert.match(app, /if \(RINGED_TOOLS\.has\(tool\) && !\(event\.pointerType === "touch"/, "the ring is placed on a move");
  assert.match(app, /if \(RINGED_TOOLS\.has\(app\.tool\) && !gesture\) \{/, "and shown while none is under way");
  assert.match(app, /window\.TypeRQuickSelect\.scale\(factor\)/, "its own brush takes [ and ]");
  const tool = read("web/quick-select.js");
  assert.match(tool, /typer\.web\.quickSelect/, "its brush size and mode are kept");
  assert.match(tool, /\["new", "modeNew", T\("New selection"\)\]/, "New, Add and Subtract, as in Photoshop");
  assert.match(tool, /new Worker\("quick-select-worker\.js"\)/, "the worker is what selects");
  assert.match(read("web/index.html"), /<script src="quick-select\.js"><\/script>/, "the tool is loaded");
});
