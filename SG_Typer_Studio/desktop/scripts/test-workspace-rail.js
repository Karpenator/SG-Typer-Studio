const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "..");
const source = fs.readFileSync(path.join(root, "web/workspace.js"), "utf8");
const colorSource = fs.readFileSync(path.join(root, "web/color.js"), "utf8");

class Classes {
  constructor() { this.values = new Set(); }
  add(...names) { names.forEach((name) => this.values.add(name)); }
  remove(...names) { names.forEach((name) => this.values.delete(name)); }
  contains(name) { return this.values.has(name); }
  toggle(name, force) {
    const on = force === undefined ? !this.values.has(name) : Boolean(force);
    if (on) this.values.add(name); else this.values.delete(name);
    return on;
  }
}
class Element {
  constructor(tag = "div", id = "") {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.style = {};
    this.dataset = {};
    this.classList = new Classes();
    this.children = [];
    this.parentNode = null;
    this.listeners = {};
    this.attributes = {};
    this.hidden = false;
    this._text = "";
    this.clientWidth = id === "work" ? 1400 : 0;
    this.clientHeight = id === "work" ? 900 : 0;
    this.offsetWidth = 300;
    this.offsetHeight = 250;
  }
  // As in the DOM, an emptied text node takes the children with it: the rail is rebuilt that way
  get textContent() { return this._text; }
  set textContent(value) { this._text = String(value); if (value === "") this.children = []; }
  set className(value) { this.classList = new Classes(); value.split(/\s+/).filter(Boolean).forEach((name) => this.classList.add(name)); }
  get className() { return [...this.classList.values].join(" "); }
  get firstChild() { return this.children[0] || null; }
  append(...items) { items.forEach((item) => this.appendChild(item)); }
  appendChild(item) {
    if (item.parentNode) item.parentNode.children = item.parentNode.children.filter((child) => child !== item);
    item.parentNode = this;
    if (this.id === "workspace-rail") item.offsetTop = this.children.length * 35 + 5;
    this.children.push(item);
    return item;
  }
  insertBefore(item) { return this.appendChild(item); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((child) => child !== this); }
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  removeEventListener(type, listener) { this.listeners[type] = (this.listeners[type] || []).filter((item) => item !== listener); }
  setAttribute(name, value) { this.attributes[name] = value; }
  matches(selector) {
    if (selector.startsWith(".")) return selector.slice(1).split(".").every((name) => this.classList.contains(name));
    if (selector.startsWith("[")) {
      const match = selector.match(/^\[data-panel="([^"]+)"\]$/);
      return Boolean(match && this.dataset.panel === match[1]);
    }
    return false;
  }
  closest(selector) {
    for (let item = this; item; item = item.parentNode) if (selector.split(", ").some((part) => item.matches(part))) return item;
    return null;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  querySelectorAll(selector) {
    const out = [];
    const match = (item) => {
      if (selector === ".dock__head > span") return item.tagName === "SPAN" && item.parentNode && item.parentNode.classList.contains("dock__head");
      if (selector.includes(", ")) return selector.split(", ").some((part) => match.call({ }, part));
      return item.matches(selector);
    };
    const visit = (item) => {
      for (const child of item.children) {
        if (selector.includes(", ") ? selector.split(", ").some((part) => child.matches(part)) : match(child)) out.push(child);
        visit(child);
      }
    };
    visit(this);
    return out;
  }
  getBoundingClientRect() {
    if (this.id === "work") return { left: 0, top: 0, width: 1400, height: 900 };
    return { left: parseFloat(this.style.left) || 0, top: parseFloat(this.style.top) || 0, width: parseFloat(this.style.width) || this.offsetWidth, height: parseFloat(this.style.height) || this.offsetHeight };
  }
  fire(type, event = {}) { for (const listener of this.listeners[type] || []) listener(event); }
}

function workspace(saved) {
  const ids = ["work", "tools", "dock-typer", "pane-navigator", "pane-color", "pane-styles", "pane-brushes", "pane-actions", "pane-layers", "pane-character", "pane-sfx", "breaks", "pane-history"];
  const elements = Object.fromEntries(ids.map((id) => [id, new Element("section", id)]));
  for (const id of ids.filter((id) => id !== "work")) {
    const head = new Element("div");
    head.className = "dock__head";
    const title = new Element("span");
    title.textContent = id;
    head.appendChild(title);
    elements[id].appendChild(head);
  }
  const docs = new Element("div", "docs");
  elements.work.appendChild(docs);
  elements.work.querySelector = (selector) => selector === ".docs" ? docs : Element.prototype.querySelector.call(elements.work, selector);
  const listeners = {};
  const storage = new Map();
  if (saved) storage.set("typer.web.layout", JSON.stringify(saved));
  const window = {
    TypeRShell: { touch: false, onChange() {} },
    TypeRPhotoshop: { announce() {} },
    localStorage: { getItem: (key) => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) },
    addEventListener: (type, listener) => { (listeners[type] ||= []).push(listener); },
    removeEventListener: (type, listener) => { listeners[type] = (listeners[type] || []).filter((item) => item !== listener); },
  };
  const document = { getElementById: (id) => elements[id] || null, createElement: (tag) => new Element(tag), elementFromPoint: () => null };
  window.document = document;
  const context = {
    window, document, console,
    ResizeObserver: class { observe() {} },
    setTimeout: (fn) => { fn(); return 1; },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    TypeRShell: { touch: false, onChange() {} },
    TypeRPhotoshop: { announce() {} },
  };
  vm.runInNewContext(source, context);
  window.TypeRWorkspace.init((text) => text);
  return {
    window, elements, listeners, document,
    saved: () => JSON.parse(storage.get("typer.web.layout")),
    clickRail(id) {
      const rail = elements.work.children.find((item) => item.id === "workspace-rail");
      const target = rail.children.find((item) => item.dataset.panel === id);
      assert.ok(target, `missing rail button ${id}`);
      target.fire("click");
    },
  };
}

const oldLayout = () => ({
  version: 1,
  tools: "left",
  columns: { left: { width: 250, panels: [] }, middle: { width: 360, panels: ["typer"] }, right: { width: 250, panels: ["navigator", "styles", "layers"] } },
  heights: { typer: 500, navigator: 200, styles: 250, layers: 250, brushes: 300, actions: 220, character: 220, sfx: 300, breaks: 250, history: 180 },
  hidden: {}, floating: {}, tabs: {}, order: [], dockOf: {}, sideShown: null,
});

test("Color conversions preserve primaries, greyscale and arbitrary RGB values", () => {
  const context = { window: {} };
  vm.runInNewContext(colorSource, context);
  const api = context.window.TypeRColor;
  const rgb = (h, s, v) => ({ ...api.hsbToRgb(h, s, v) });
  assert.deepEqual(rgb(0, 100, 100), { r: 255, g: 0, b: 0 });
  assert.deepEqual(rgb(120, 100, 100), { r: 0, g: 255, b: 0 });
  assert.deepEqual(rgb(240, 100, 100), { r: 0, g: 0, b: 255 });
  assert.deepEqual(rgb(42, 0, 50), { r: 128, g: 128, b: 128 });
  for (const rgb of [{ r: 18, g: 203, b: 91 }, { r: 255, g: 255, b: 255 }, { r: 0, g: 0, b: 0 }, { r: 126, g: 48, b: 210 }]) {
    const hsb = api.rgbToHsb(rgb.r, rgb.g, rgb.b);
    assert.deepEqual({ ...api.hsbToRgb(hsb.h, hsb.s, hsb.v) }, rgb);
  }
  assert.equal(api.hex({ r: 0, g: 170, b: 255 }), "#00aaff");
});

test("Version 1 docks migrate without losing or duplicating panels", () => {
  const run = workspace(oldLayout());
  run.window.TypeRWorkspace.setVisible("history", true);
  const saved = run.saved();
  assert.equal(saved.version, 2);
  assert.deepEqual(Object.keys(saved.columns).sort(), ["left", "right"]);
  const placements = [...saved.columns.left.panels, ...saved.columns.right.panels, ...Object.keys(saved.floating), ...saved.rail];
  const tabMembers = Object.values(saved.tabs).flatMap((group) => group.panels);
  for (const id of ["typer", "navigator", "color", "styles", "brushes", "actions", "layers", "character", "sfx", "breaks", "history"]) {
    assert.equal(placements.filter((item) => item === id).length + (tabMembers.includes(id) && !placements.includes(id) ? 1 : 0), 1, id);
  }
  assert.ok(saved.columns.right.panels.includes("typer"));
  assert.ok(saved.columns.right.panels.includes("navigator"));
  assert.ok(saved.columns.right.panels.includes("color"), "new Color panel is added to an old layout");
});

test("Rail sits between the document and right dock; its icon toggles one persistent flyout", () => {
  const run = workspace();
  const rail = run.elements.work.children.find((item) => item.id === "workspace-rail");
  const railRight = parseFloat(rail.style.left) + parseFloat(rail.style.width);
  assert.ok(railRight <= parseFloat(run.elements["dock-typer"].style.left), "rail is left of the full right-hand window dock");
  const docs = run.elements.work.children.find((item) => item.id === "docs");
  assert.ok(parseFloat(docs.style.left) + parseFloat(docs.style.width) <= parseFloat(rail.style.left), "document remains left of the rail");
  run.clickRail("styles");
  assert.equal(run.elements["pane-styles"].hidden, false);
  assert.ok(run.elements["pane-styles"].classList.contains("is-rail-flyout"));
  assert.ok(parseFloat(run.elements["pane-styles"].style.left) + parseFloat(run.elements["pane-styles"].style.width) < parseFloat(rail.style.left));
  let saved = run.saved();
  assert.equal(saved.railOpen, "styles");
  assert.ok(saved.rail.includes("styles"));
  assert.ok(!saved.columns.right.panels.includes("styles"));
  run.clickRail("styles");
  assert.equal(run.elements["pane-styles"].hidden, true);
  assert.equal(run.saved().railOpen, null);
  run.clickRail("brushes");
  assert.equal(run.saved().railOpen, "brushes");
  assert.equal(run.elements["pane-styles"].hidden, true);
});

test("Dragging a docked Color panel to the rail removes its old dock and opens its flyout", () => {
  const run = workspace();
  const panel = run.elements["pane-color"];
  const head = panel.querySelector(".dock__head");
  const box = panel.getBoundingClientRect();
  const event = { button: 0, clientX: box.left + 30, clientY: box.top + 10, target: head, preventDefault() {} };
  head.fire("pointerdown", event);
  const rail = run.elements.work.children.find((item) => item.id === "workspace-rail");
  const railX = parseFloat(rail.style.left) + 20;
  for (const listener of run.listeners.pointermove || []) listener({ clientX: railX, clientY: 80 });
  for (const listener of run.listeners.pointerup || []) listener({ clientX: railX, clientY: 80 });
  const saved = run.saved();
  assert.ok(saved.rail.includes("color"));
  assert.equal(saved.railOpen, "color");
  assert.ok(!saved.columns.right.panels.includes("color"));
  assert.ok(!saved.floating.color);
  assert.ok(panel.classList.contains("is-rail-flyout"));
  assert.equal(panel.hidden, false);
});

test("Rail buttons are dragged up and down to arrange them, and that order is saved", () => {
  const run = workspace();
  const rail = run.elements.work.children.find((item) => item.id === "workspace-rail");
  const buttons = rail.children;
  assert.deepEqual(buttons.map((item) => item.dataset.panel), ["styles", "brushes", "actions", "sfx", "breaks", "history"]);
  const from = buttons.find((item) => item.dataset.panel === "breaks");
  const to = buttons.find((item) => item.dataset.panel === "styles");
  // The rail button under the pointer is what a drop lands on
  run.window.document.elementFromPoint = () => to;
  from.fire("pointerdown", { button: 0, clientX: 1400, clientY: from.offsetTop + 5, preventDefault() {} });
  for (const listener of run.listeners.pointermove || []) listener({ clientX: 1400, clientY: to.offsetTop + 5, preventDefault() {} });
  for (const listener of run.listeners.pointerup || []) listener({ clientX: 1400, clientY: to.offsetTop + 5 });
  const saved = run.saved();
  assert.deepEqual(saved.rail, ["breaks", "styles", "brushes", "actions", "sfx", "history"]);
  assert.equal(saved.railOpen, null, "arranging the rail opens no panel");
  assert.deepEqual(rail.children.map((item) => item.dataset.panel), saved.rail, "the buttons follow the saved order");
});

test("A closed rail panel is not visible, so Window > Line Breaks opens it again", () => {
  const run = workspace();
  const pane = run.elements["breaks"];
  const work = run.elements.work;
  // Fresh, the panel is on the rail with its flyout closed: nothing of it shows
  assert.equal(pane.hidden, true, "a railed panel starts closed");
  assert.equal(run.window.TypeRWorkspace.isVisible("breaks"), false, "and is not visible");
  // What Window > Line Breaks does: `if (check()) toggle()`. Ticked with nothing on the page, the
  // click only closed the tick and the panel never came.
  run.window.TypeRWorkspace.toggle("breaks");
  assert.equal(pane.hidden, false, "one click on the menu shows the panel");
  assert.equal(run.window.TypeRWorkspace.isVisible("breaks"), true, "and it is visible");
  // Its own x closes it: the menu must open it again, at the same place
  const place = [pane.style.left, pane.style.top, pane.style.width];
  run.elements["breaks"].querySelectorAll(".tab__close")[0].fire("click");
  assert.equal(pane.hidden, true, "the x closes it");
  assert.equal(run.window.TypeRWorkspace.isVisible("breaks"), false, "and it is not visible");
  run.window.TypeRWorkspace.toggle("breaks");
  assert.equal(pane.hidden, false, "the menu opens it again");
  assert.deepEqual([pane.style.left, pane.style.top, pane.style.width], place, "where it stood before");
  // Tab puts every panel away and brings them back as they were
  run.window.TypeRWorkspace.toggleSide();
  assert.equal(pane.hidden, true, "Tab hides the panels");
  run.window.TypeRWorkspace.toggleSide();
  assert.equal(pane.hidden, false, "and Tab brings them back");
  // A docked panel, closed and reopened, keeps its place as well
  const layers = run.elements["pane-layers"];
  const layersAt = [layers.style.left, layers.style.top, layers.style.height];
  layers.querySelectorAll(".tab__close")[0].fire("click");
  assert.equal(layers.hidden, true, "a docked panel closes");
  run.window.TypeRWorkspace.setVisible("layers", true);
  assert.equal(layers.hidden, false, "and opens again");
  assert.deepEqual([layers.style.left, layers.style.top, layers.style.height], layersAt, "in its own place");
});

test("A panel whose saved height collapsed still opens, with room to show itself", () => {
  // The user's Line Breaks panel could not be opened at all: a layout saved with no height for
  // it (a shorter window, or a column dragged together) laid it out 0 px tall. The Window menu
  // then ticked a panel that showed nothing, and the next click only unticked it.
  const layout = {
    version: 2, tools: "left",
    columns: { left: { width: 250, panels: [] }, right: { width: 310, panels: ["typer", "navigator", "color", "layers", "character", "breaks", "history"] } },
    heights: { typer: 400, navigator: 200, color: 240, layers: 260, character: 200, breaks: 0, history: 120 },
    hidden: {}, floating: {}, rail: ["styles", "brushes", "actions", "sfx"], railOpen: null, railRects: {}, tabs: {}, order: [], dockOf: {}, sideShown: null,
  };
  const run = workspace(layout);
  const pane = run.elements["breaks"];
  assert.ok(parseFloat(pane.style.height) >= 120, `a collapsed panel is given its height back (${pane.style.height})`);
  // Closed on the page and opened from the menu: room is made for it
  const shut = { ...layout, hidden: { breaks: true } };
  const second = workspace(shut);
  const again = second.elements["breaks"];
  assert.equal(again.hidden, true);
  second.window.TypeRWorkspace.toggle("breaks");
  assert.equal(again.hidden, false);
  assert.ok(parseFloat(again.style.height) >= 120, "opened by the menu, it has room to show itself");
  assert.equal(second.window.TypeRWorkspace.isVisible("breaks"), true);
});

test("A floating panel off the page, or under the rail, comes back with one click on the menu", () => {
  // The user's report: a panel dragged out of its rail vanished, and Window > the panel did not
  // bring it back — the tick went on and off, and nothing appeared. A panel can be kept where the
  // page does not show it: past the window's right edge, or under the rail, which is drawn over
  // every panel and takes the click. The tick has to say what the page shows, and one click has
  // to put such a panel back where it can be seen.
  const base = {
    version: 2, tools: "left",
    columns: { left: { width: 250, panels: [] }, right: { width: 310, panels: ["typer", "navigator", "color", "layers", "character"] } },
    heights: { typer: 400, navigator: 200, color: 240, layers: 260, character: 200, styles: 250, history: 120 },
    hidden: {}, rail: ["styles", "brushes", "actions", "sfx", "breaks"], railOpen: null, railRects: {}, tabs: {}, order: [], dockOf: {}, sideShown: null,
  };
  // Saved past the right edge, or under the rail: what is drawn is out of reach, so not visible
  const cases = {
    "past the right edge": { x: 1900, y: 300, w: 225, h: 180 },
    "under the rail": { x: 1200, y: 120, w: 225, h: 180 },
  };
  for (const [label, rect] of Object.entries(cases)) {
    const layout = Object.assign({}, base, { floating: { history: rect }, order: ["history"] });
    const run = workspace(layout);
    const pane = run.elements["pane-history"];
    assert.equal(run.window.TypeRWorkspace.isVisible("history"), false, `${label}: the menu does not tick what the page does not show`);
    // One click, as on the menu's row: the panel is put in the middle of the page, at its size
    run.window.TypeRWorkspace.toggle("history");
    assert.equal(pane.hidden, false, `${label}: it is shown`);
    assert.equal(run.window.TypeRWorkspace.isVisible("history"), true, `${label}: and is visible`);
    const x = parseFloat(pane.style.left);
    const y = parseFloat(pane.style.top);
    const w = parseFloat(pane.style.width);
    assert.ok(x + w <= 1400 - 42 + 8, `${label}: its title row is clear of the rail (x ${x}, w ${w})`);
    assert.ok(x + w > 40 && x < 1360, `${label}: and across the page`);
    assert.ok(y >= 0 && y < 900 - 8, `${label}: within the page's height (y ${y})`);
    // A second click puts it away, the way the menu's tick reads
    run.window.TypeRWorkspace.toggle("history");
    assert.equal(pane.hidden, true, `${label}: and the next click hides it`);
  }
  // Saved past the bottom edge: the panel is put back up on the page as it is drawn, so it can be
  // taken hold of, and the menu ticks it — there is something there to click
  const low = workspace(Object.assign({}, base, { floating: { history: { x: 400, y: 2000, w: 225, h: 180 } }, order: ["history"] }));
  const lowPane = low.elements["pane-history"];
  assert.equal(low.window.TypeRWorkspace.isVisible("history"), true, "a panel drawn on the page is visible");
  const lowTop = parseFloat(lowPane.style.top);
  // Its title row is 26 px tall: a panel let go past the bottom edge is drawn with that row whole
  assert.ok(lowTop >= 0 && lowTop + 26 <= 900, `its title row is on the page (top ${lowTop})`);
});

test("Shift+L belongs to the Line Breaks panel, and to no tool", () => {
  const app = fs.readFileSync(path.join(root, "web/app.js"), "utf8");
  // The Window menu shows Shift+L for Line Breaks: a tool holding the same keys would act instead
  const breaks = app.match(/\{ label: "Line Breaks", keys: "([^"]+)"/);
  assert.ok(breaks, "the menu names the panel's keys");
  assert.equal(breaks[1], "Shift+L", "which are Shift+L");
  assert.ok(!app.includes('["polygon", "Polygonal Lasso", "Shift+L"]'), "the Polygonal Lasso no longer holds them");
  assert.ok(app.includes('["polygon", "Polygonal Lasso", "Shift+Y"]'), "it has Shift+Y, which nothing else uses");
  // Its own cycling is L with the Lasso, and that pair is kept: a key may only mean one thing
  assert.ok(app.includes('["lasso", "polygon", "L"]'), "L still cycles between the two lassos");
  const keys = [...app.matchAll(/keys: "([^"]+)"/g)].map((found) => found[1]);
  const menuKeys = keys.filter((key) => key && /^[A-Za-z]$/.test(key.replace(/^Shift\+|^Alt\+|^Cmd\+/g, "")));
  assert.ok(menuKeys.includes("Shift+L"), "the panel's keys are among the menu's");
});
