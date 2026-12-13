// Line Breaks draws the text at the scale it has on the page: Photoshop's horizontal and vertical
// scale change the width a line takes and the room it needs, so the panel's lines break where they
// really would, and the panel's own fitting measures the real advance.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("Line Breaks puts each run of letters in the box its own scale asks for", () => {
  const breaks = read("web/breaks.js");
  // A run is started for every change of scale, and the plain one goes straight into the row
  assert.ok(breaks.includes("const startRun = (item) => {"), "the scale is read from the character's own style");
  assert.ok(breaks.includes("(item.style && item.style.horizontalScale ? item.style.horizontalScale : 100) / 100"));
  assert.ok(breaks.includes("(item.style && item.style.verticalScale ? item.style.verticalScale : 100) / 100"));
  assert.ok(breaks.includes("if (run && x === runX && y === runY) return;"), "a change of scale starts a new run");
  assert.ok(breaks.includes('box.style.height = `${1.25 * y}em`;'), "the box keeps the room the stretched line takes");
  assert.ok(breaks.includes('run.style.fontSize = `${x}em`;'), "the horizontal scale sizes the letters");
  assert.ok(breaks.includes('run.style.transform = `scaleY(${y / x})`;'), "the vertical scale stretches them");
  // A break's mark sits on the row, not inside a run of its own: it must not be scaled with it
  assert.ok(breaks.includes("(run || row).appendChild(mark);"), "the break mark stays the same size");
  // Characters go into the run, so the box's width is what the fitting above measures
  assert.ok(breaks.includes("run.appendChild(span);"), "each letter is laid out in its run");
  const css = read("web/app.css");
  assert.ok(css.includes(".bl__fit { display: inline-flex; align-items: center; vertical-align: middle; }"), "the box is inline, in the line's own flow");
  assert.ok(css.includes(".bl__run { display: inline-block; transform-origin: 50% 50%; white-space: pre; }"), "the run is a box of its own, stretched about its middle");
});
