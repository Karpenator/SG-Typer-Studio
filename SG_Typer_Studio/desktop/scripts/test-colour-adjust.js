// Image > Brightness/Contrast and Image > Hue/Saturation: the maths of the adjustment, taken from
// the engine itself, and the menu and the panel that run it.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

// The engine's own function, evaluated as it stands in photoshop.js
const engine = read("web/photoshop.js");
const start = engine.indexOf("  const colourShift = ");
const end = engine.indexOf("  // Levels / Curves / Colour adjustments on the selected part");
assert.ok(start > 0 && end > start, "colourShift stays its own function in the engine");
const colourShift = vm.runInNewContext(`${engine.slice(start, end)}; colourShift;`);

test("brightness moves every channel by the same amount", () => {
  const [r, g, b] = colourShift({ brightness: 20 })(100, 120, 140);
  assert.deepEqual([r, g, b], [120, 140, 160]);
  const [nr, ng, nb] = colourShift({ brightness: -120 })(100, 120, 140);
  assert.deepEqual([nr, ng, nb], [-20, 0, 20], "the canvas clamps, the maths does not");
});

test("contrast turns around the middle grey, and leaves it where it is", () => {
  const [r, g, b] = colourShift({ contrast: 1.5 })(128, 64, 192);
  assert.deepEqual([r, g, b], [128, 32, 224]);
  const [flat] = colourShift({ contrast: 0 })(10, 250, 77);
  assert.equal(flat, 128, "no contrast at all is one grey");
});

test("saturation goes towards the grey of a colour, and keeps it when it is 1", () => {
  const [r, g, b] = colourShift({ saturation: 0 })(255, 0, 0);
  assert.equal(r, g, b, "grey has three equal channels");
  const [dr, dg, db] = colourShift({ saturation: 1 })(255, 0, 0);
  assert.deepEqual([dr, dg, db], [255, 0, 0]);
});

test("a hue turns the colours round, and leaves greys alone", () => {
  const [r, g, b] = colourShift({ hue: 120 })(255, 0, 0);
  // A red a third of the way round the circle is a green
  assert.ok(g > 200 && r < 60 && b < 60, `red became ${[r, g, b].join(",")}`);
  const [gr, gg, gb] = colourShift({ hue: 90 })(128, 128, 128);
  assert.deepEqual([Math.round(gr), Math.round(gg), Math.round(gb)], [128, 128, 128], "a grey stays grey");
  const [wr] = colourShift({ hue: 360 })(255, 0, 0);
  assert.ok(Math.abs(wr - 255) < 1e-6, "a whole turn changes nothing");
});

test("the Image menu offers both, under Curves, and the panel previews on the page", () => {
  const app = read("web/app.js");
  const menu = app.slice(app.indexOf('["Image", ['), app.indexOf('["Layer", ['));
  const levels = menu.indexOf('{ label: "Levels…"');
  const curves = menu.indexOf('{ label: "Curves…"');
  const brightness = menu.indexOf('{ label: "Brightness/Contrast…"');
  const hue = menu.indexOf('{ label: "Hue/Saturation…"');
  assert.ok(levels > 0 && curves > levels && brightness > curves && hue > brightness, "both sit under Curves, as in Photoshop");
  assert.ok(menu.includes('action: () => showColour("tone")') && menu.includes('action: () => showColour("colour")'));
  assert.ok(menu.includes('keys: "Cmd+U"'), "Hue/Saturation keeps Photoshop's shortcut");
  const panel = app.slice(app.indexOf("const showColour = async"), app.indexOf("/* ---- Image > Curves"));
  assert.ok(panel.includes("ops.levelsBegin()"), "the panel works on the active layer or the selection");
  assert.ok(panel.includes("ops.levelsPreview(null, changed ? PS.colourShift(settings) : null)"), "each change is previewed, by the engine's own adjustment");
  assert.ok(panel.includes("ops.levelsEnd(null,"), "the change lands when the dialog closes");
  assert.ok(engine.includes("    colourShift,\n"), "and the engine hands the adjustment to the page");
  assert.ok(panel.includes('modal--levels'), "the panel is narrow, as Levels is");
  assert.ok(panel.includes("dragModal();") && panel.includes('ui.modal.style.translate = "";'), "and moves by its title, as Levels does, so the page shows");
  assert.ok(app.includes('const dragModal = () => {') && app.slice(app.indexOf("const showLevels = async"), app.indexOf("/* ---- Image > Brightness/Contrast")).includes("dragModal();"), "Levels uses the same move");
  assert.ok(engine.includes("levelsPreview(tables, shift)") && engine.includes("levelsEnd(tables, label = \"Levels\", shift)"), "the engine takes the shift");
  assert.ok(read("web/app.css").includes(".colour-adjust__row"), "the panel has its own rows");
});

test("both adjustments are said in every language the interface has", () => {
  const folder = path.join(root, "web", "strings");
  for (const file of fs.readdirSync(folder).filter((name) => name.endsWith(".js"))) {
    const strings = read(path.join("web", "strings", file));
    for (const key of ["Brightness/Contrast…", "Hue/Saturation…", "Brightness/Contrast", "Hue/Saturation", "Brightness", "Contrast", "Saturation"]) {
      assert.ok(strings.includes(`"${key}":`), `${file}: missing ${key}`);
    }
    assert.ok(strings.includes('"Hue":'), `${file}: missing Hue`);
  }
});
