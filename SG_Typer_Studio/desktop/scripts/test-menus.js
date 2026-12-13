// A menu bar that fits the window: no row is out of reach, and a command is in one place only.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..", "..");
const app = fs.readFileSync(path.join(root, "web", "app.js"), "utf8");
const css = fs.readFileSync(path.join(root, "web", "app.css"), "utf8");

// The menu table, as far as it can be read without running the app
const MENUS = () => {
  const at = app.indexOf("const MENUS = [");
  const from = at < 0 ? app.indexOf("  const MENUS = [") : at;
  assert.ok(from > 0, "the menu table is found");
  let depth = 0;
  let end = from + app.slice(from).indexOf("[");
  for (let i = from + app.slice(from).indexOf("["); i < app.length; i++) {
    if (app[i] === "[") depth++;
    else if (app[i] === "]") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  // Labels of the rows, with a submenu's own rows kept apart
  const source = app.slice(from, end + 1);
  const top = [];
  const submenus = [];
  let level = 0;
  let current = null;
  for (const line of source.split("\n")) {
    const sub = line.match(/label: "([^"]+)", submenu: \[/);
    if (sub) {
      current = { label: sub[1], rows: [] };
      submenus.push(current);
      level = 1;
      continue;
    }
    const row = line.match(/^\s+\{ label: "([^"]+)"/);
    if (row && !sub) {
      if (level > 0 && current) current.rows.push(row[1]);
      else if (level === 0) top.push(row[1]);
    }
    if (level > 0 && /\] \},?$/.test(line.trimEnd())) level = 0;
  }
  return { top, submenus };
};

test("the four ordering commands are Arrange's rows, not rows of the Layer menu", () => {
  const { top, submenus } = MENUS();
  const arrange = submenus.find((sub) => sub.label === "Arrange");
  assert.ok(arrange, "Layer has an Arrange submenu");
  for (const label of ["Bring to Front", "Bring Forward", "Send Backward", "Send to Back"]) {
    assert.ok(arrange.rows.includes(label), `Arrange holds "${label}"`);
    assert.ok(!top.includes(label), `"${label}" is not also a row of the menu itself`);
  }
  assert.equal(arrange.rows.length, 4, "Arrange holds the four, and nothing else");
});

test("what only a text layer can do is in the Type menu, where Photoshop keeps it", () => {
  const type = app.slice(app.indexOf('["Type", ['), app.indexOf('["Select", ['));
  for (const label of ["Convert to Paragraph Text", "Convert to Point Text", "Hyphenate", "Perspective", "Rasterize Type"]) {
    assert.ok(type.includes(`label: "${label}"`), `Type holds "${label}"`);
  }
  const layer = app.slice(app.indexOf('["Layer", ['), app.indexOf('["TypeR", TYPER_MENU]'));
  for (const label of ["Convert to Paragraph Text", "Convert to Point Text", "Hyphenate", "Perspective", "Rasterize Type"]) {
    assert.ok(!layer.includes(`label: "${label}"`), `the Layer menu no longer holds "${label}"`);
  }
});

test("every menu is translated in every language", () => {
  const names = ["Layer", "Type", "Arrange", "Select", "View", "Window", "Help"];
  const files = fs.readdirSync(path.join(root, "web", "strings")).filter((file) => file.endsWith(".js"));
  assert.ok(files.length >= 17, `${files.length} languages`);
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, "web", "strings", file), "utf8");
    for (const name of names) assert.ok(text.includes(`"${name}":`), `${file} translates "${name}"`);
  }
});

test("a menu longer than the window scrolls: a laptop's screen cannot hold the Layer menu", () => {
  assert.match(css, /\.menu__list \{[^}]*max-height: calc\(100vh - \d+px\)/, "the menu is held to the window's height");
  assert.match(css, /\.menu__list \{[^}]*overflow-y: auto/, "and scrolls when it is taller");
  assert.match(css, /\.menu__list--sub \{[^}]*max-height/, "a submenu too");
});
