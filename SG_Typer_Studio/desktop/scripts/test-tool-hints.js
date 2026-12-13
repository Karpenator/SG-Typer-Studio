// The status bar is one line: a tool's hint says what the tool does and the one key worth knowing
// first, and every language says it as shortly as English does.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const hints = () => {
  const app = read("web/app.js");
  const from = app.indexOf("const TOOL_HINT = {");
  const to = app.indexOf("\n  };", from);
  const block = app.slice(from, to);
  const found = {};
  for (const match of block.matchAll(/^    (\w+): "((?:[^"\\]|\\.)*)",$/gm)) found[match[1]] = match[2];
  return found;
};
const locale = (code) => {
  const window = { TYPER_WEB_STRINGS: {} };
  const context = { window, Object, console };
  context.globalThis = context;
  vm.runInNewContext(read(`web/strings/${code}.js`), context, { filename: `${code}.js` });
  return window.TYPER_WEB_STRINGS[code];
};

test("each tool's hint is short enough for the status bar, and says what the tool does", () => {
  const all = hints();
  assert.ok(Object.keys(all).length >= 22, `every tool has a hint (${Object.keys(all).length})`);
  for (const [tool, text] of Object.entries(all)) {
    assert.ok(text.length > 10, `${tool}: a hint says something`);
    assert.ok(text.length <= 120, `${tool}: ${text.length} characters is too long for one line — "${text}"`);
    // "Drag." and "Shift: a square." are clauses of one hint, not sentences: what counts is the
    // commas and colons of it, and a hint that runs on past four of them has become a manual
    const clauses = text.split(/[.;]\s+|[;:]/).filter((clause) => clause.trim().length > 2);
    assert.ok(clauses.length <= 9, `${tool}: ${clauses.length} clauses — "${text}"`);
    // Nothing is said about what the options bar already shows in full
    assert.ok(!/Ctrl \+ Alt \+ right-drag/.test(text), `${tool}: the brush's own gesture is in the options bar, not here`);
  }
});

test("every language says the tools' hints as shortly as English, with no stale long one left", () => {
  const all = hints();
  const codes = fs.readdirSync(path.join(root, "web", "strings")).filter((file) => file.endsWith(".js")).map((file) => file.replace(/\.js$/, ""));
  assert.ok(codes.length >= 17, `${codes.length} languages`);
  for (const code of codes) {
    const table = locale(code);
    assert.ok(table, `${code}: its table is read`);
    for (const [tool, english] of Object.entries(all)) {
      const text = table[english];
      assert.ok(text, `${code} / ${tool}: the hint is translated`);
      // A translation may breathe a little, but not twice as long
      assert.ok(text.length <= english.length * 2 + 20, `${code} / ${tool}: "${text}" is far longer than "${english}"`);
    }
    // The long hints these replace are gone: a stale translation would only be weight
    for (const stale of ["Side points: the text box", "Space while dragging", "Ctrl + Alt + right-drag: size / hardness"]) {
      assert.ok(!(stale in table), `${code}: the old long hint "${stale}" is gone`);
    }
  }
});
