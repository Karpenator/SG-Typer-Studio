// The history holds steps that changed something. A command that lands on the page as it
// already is — a break cut where it is already cut, a size set to the size it has, the same
// layer laid down twice — leaves no row in the History panel to undo nothing with. A stroke,
// two layers of the same name, a real change: always a step.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..", "..");
const source = fs.readFileSync(path.join(root, "web", "photoshop.js"), "utf8");

// The guard, taken out of the file and run on its own: it is plain data in, a yes or no out
const guardOf = () => {
  const from = source.indexOf("  const layerData = (layer) => JSON.stringify");
  const to = source.indexOf("  const commitState = (doc, name, change, coalesce, rect) => {");
  assert.ok(from > 0 && to > from, "the guard is in the file");
  const body = source.slice(from, to);
  return new Function(`${body}\nreturn changesState;`)();
};

test("a layer laid down as it already was is no step; a stroke or a new layer is", () => {
  const changesState = guardOf();
  const text = { id: "a", kind: "text", name: "A", params: { layerText: { textKey: "Hi", textStyleRange: [] } }, paint: [] };
  const state = { layers: [text], activeIds: ["a"] };
  // The very layer object: no change
  assert.equal(changesState(state, { layers: [text] }), false, "the same layer is the same page");
  // A copy of it, as a command builds one, is the same page too
  assert.equal(changesState(state, { layers: [JSON.parse(JSON.stringify(text))] }), false, "a copy of a layer is not a change");
  // A size set: a change
  const bigger = JSON.parse(JSON.stringify(text));
  bigger.params.layerText.textStyleRange = [{ from: 0, to: 2, textStyle: { size: 30 } }];
  assert.equal(changesState(state, { layers: [bigger] }), true, "another size is a change");
  // A stroke's paint: its pixels are not compared, but paint it did not have before counts
  const painted = Object.assign({}, text, { paint: [{ op: "brush", points: [{ x: 1, y: 1 }] }] });
  assert.equal(changesState(state, { layers: [painted] }), true, "a stroke is a change");
  // Its canvas says nothing of whether the layer changed
  const withCanvas = Object.assign({}, text, { bitmap: { not: "a canvas" }, paint: [] });
  assert.equal(changesState(state, { layers: [withCanvas] }), false, "pixels alone are not a change");
  // Another layer, fewer layers: changes
  assert.equal(changesState(state, { layers: [] }), true, "a layer gone is a change");
  assert.equal(changesState(state, { layers: [text, Object.assign({}, text, { id: "b" })] }), true, "a layer added is a change");
});

test("a step is kept where the page changed, and skipped where it did not", () => {
  const commit = source.slice(source.indexOf("  const commitState = (doc, name, change, coalesce, rect) => {"));
  const head = commit.slice(0, commit.indexOf("  };"));
  assert.ok(head.indexOf("changesState(doc.state, change)") > 0, "the guard is asked");
  assert.ok(head.indexOf("changesState(doc.state, change)") < head.indexOf("pushHistory(doc, name, coalesce)"), "before a step is pushed");
  // And the view is told even when there is no step: a preview may be the only trace of it
  assert.match(head, /if \(!changesState\(doc\.state, change\)\) \{[\s\S]*?emit\("render"/, "the view is told either way");
});

test("the Line Breaks panel asks for the same breaks twice, the second time is no step", () => {
  const breaks = fs.readFileSync(path.join(root, "web", "breaks.js"), "utf8");
  assert.match(breaks, /const same = list\.length === model\.breaks\.length && list\.every\(\(at\) => model\.breaks\.includes\(at\)\)/, "the panel knows what the text already has");
  assert.match(breaks, /if \(same\) \{[\s\S]*?return;/, "and leaves the history alone");
  const photoshop = source;
  assert.match(photoshop, /setLineBreaks\(id, model, breaks, coalesce\)/, "a break dragged across passes its gesture along");
});
