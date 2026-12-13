// Every command the app asks its engine for exists. A method lost from web/photoshop.js — by a
// splice that took more than it meant to, as one did — leaves the app calling nothing at the
// moment a person uses that tool, and no other test in this suite would say a word about it.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

// The engine's own commands: what the `ops` object holds, found by its braces
const scanner = require("./lib/braces");

// A command is either a method or a shorthand entry, written or declared async, a getter or a setter
const MEMBER = /^    (?:(?:async|get|set)\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/gm;
const SHORTHAND = /^    ([a-zA-Z_][a-zA-Z0-9_]*),\s*$/gm;

const engineOps = () => {
  const source = read("web/photoshop.js");
  const at = source.indexOf("  const ops = {");
  assert.ok(at > 0, "the ops object is in the engine");
  const end = scanner.braceEnd(source, at);
  assert.ok(end > at, "the ops object closes");
  const body = source.slice(at, end + 1);
  const names = new Set();
  for (const match of body.matchAll(MEMBER)) names.add(match[1]);
  for (const match of body.matchAll(SHORTHAND)) names.add(match[1]);
  return names;
};

test("the engine still has the size it had: a splice that takes more than it means is the danger", () => {
  const source = read("web/photoshop.js");
  const lines = source.split("\n").length;
  // The engine has been over eleven thousand lines for a long time; a thousand gone is a splice
  assert.ok(lines > 11000, `photoshop.js is ${lines} lines — a thousand fewer than it should be`);
  for (const name of ["newText", "setText", "setTextStyle", "setLineBreaks", "convertText", "addMask", "addVectorMask", "mergeVisible", "flatten", "undo", "redo", "jump"]) {
    assert.ok(source.includes(`    ${name}(`) || source.includes(`    ${name} (`), `${name} is still there`);
  }
});

test("every command the app calls on the engine is one the engine has", () => {
  const ops = engineOps();
  assert.ok(ops.size > 90, `${ops.size} commands in the engine`);
  const app = read("web/app.js");
  const called = new Set(Array.from(app.matchAll(/\bops\.([a-zA-Z_][a-zA-Z0-9_]*)/g), (match) => match[1]));
  const missing = Array.from(called).filter((name) => !ops.has(name) && name !== "then" && name !== "catch");
  assert.deepEqual(missing, [], `the app calls commands the engine does not have: ${missing.join(", ")}`);
});
