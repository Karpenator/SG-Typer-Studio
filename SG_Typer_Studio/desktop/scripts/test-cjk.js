// Japanese and Chinese set without spaces: a line may break between characters, but not
// anywhere. The module is TypeR-Studio's cjk.js whole — kinsoku (what may not start or end a
// line), Vertical_Orientation from UAX #50, and the pairs set side by side in a vertical line.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const loaded = () => {
  const window = {};
  const context = { window, Math, Array, String, Object, Map, Set, Number, Boolean, JSON, console };
  context.globalThis = context;
  vm.runInNewContext(read("web/cjk.js"), context);
  assert.ok(window.TypeRCJK, "TypeRCJK is exported");
  return window.TypeRCJK;
};

test("only a text with an ideograph or kana in it is set that way", () => {
  const C = loaded();
  assert.equal(C.has("今日はとても良い天気ですね。"), true);
  assert.equal(C.has("ひらがな"), true);
  assert.equal(C.has("カタカナ"), true);
  assert.equal(C.has("漢字"), true);
  assert.equal(C.has("Hello, world."), false);
  // Wide punctuation is wide: a text of brackets alone is set as one of those scripts
  assert.equal(C.has("「」『』"), true);
  assert.equal(C.has("——"), false);
});

test("a line never starts with a full stop, a closing bracket or a small kana", () => {
  const C = loaded();
  const text = "今日はとても良い天気ですね。";
  const breaks = Array.from(C.breaksOf(text) || []);
  assert.ok(breaks.length > 5, "the places are found at all");
  for (const at of breaks) {
    const next = text[at];
    assert.ok(!C.NO_START.has(next), `a line may not start with ${next}`);
    assert.ok(!C.NO_END.has(text[at - 1]), `a line may not end with ${text[at - 1]}`);
  }
  // Every place between two kanji or kana is one
  for (let at = 1; at < text.length; at++) {
    if (C.NO_START.has(text[at]) || C.NO_END.has(text[at - 1])) continue;
    assert.ok(breaks.includes(at), `the line can break before ${text[at]}`);
  }
});

test("brackets keep what they hold, and a doubled mark stays doubled", () => {
  const C = loaded();
  // Inside 「」 a line may break, but never right after the opening one
  assert.equal(C.breaksBetween("「", "あ"), false);
  // A closing bracket may not start a line, its opening one may not end it
  assert.equal(C.breaksBetween("あ", "」"), false);
  assert.equal(C.breaksBetween("あ", "、"), false);
  // Two of the same wide dash stay together on the line ("——" is one long dash)
  assert.equal(C.breaksBetween("—", "—"), false);
  // A space breaks nothing by the rules: the wrapping already breaks there
  assert.equal(C.breaksBetween("あ", " "), false);
  assert.equal(C.breaksBetween(" ", "あ"), false);
});

test("Latin letters in a Japanese text are not broken between themselves", () => {
  const C = loaded();
  const text = "PhotoshopのWarpは面白いですね。";
  const breaks = Array.from(C.breaksOf(text) || []);
  assert.ok(breaks.includes(9), "after the word and its particle");
  for (let at = 1; at < 8; at++) assert.ok(!breaks.includes(at), `not inside "Photoshop" (at ${at})`);
  for (let at = 11; at < 14; at++) assert.ok(!breaks.includes(at), `not inside "Warp" (at ${at})`);
});

test("a character stands upright, lies on its side or is turned, as UAX #50 says", () => {
  const C = loaded();
  assert.equal(C.orientationOf("あ"), "U", "kana stand upright");
  assert.equal(C.orientationOf("漢"), "U", "kanji stand upright");
  assert.equal(C.orientationOf("、"), "Tu", "a comma is turned without a vertical font");
  assert.equal(C.orientationOf("「"), "Tr", "a corner bracket is turned in a vertical line, one step");
  assert.equal(C.orientationOf("　"), "U", "an ideographic space stands upright");
  assert.equal(C.orientationOf("A"), "R", "Latin letters lie on their side");
});

test("two digits, or two of ! and ?, take the room of one character", () => {
  const C = loaded();
  assert.equal(JSON.stringify(C.pairsOf("12")), JSON.stringify([[0, 2]]));
  assert.equal(JSON.stringify(C.pairsOf("!?")), JSON.stringify([[0, 2]]));
  assert.equal(C.pairsOf("2026"), null, "a longer number is not a pair");
  assert.equal(C.pairsOf("3.5"), null, "a decimal is not a pair");
  assert.equal(C.pairsOf("no digits"), null);
});

test("the engine breaks a boxed text by those places, and the page loads the module", () => {
  const engine = read("web/photoshop.js");
  assert.ok(engine.includes("window.TypeRCJK.breaksOf(text)"), "the wrapping asks for the places");
  assert.ok(engine.includes("while (stop > lineStart + 1 && !breaks.has(stop)) stop--;"), "a line stops at a place it may");
  assert.ok(read("web/index.html").includes('<script src="cjk.js"></script>'), "the page loads the module");
});

test("the engine sets a vertical text in columns from the right, its characters upright", () => {
  const engine = read("web/photoshop.js");
  // The reading is the horizontal one, in a frame as wide as the box is tall
  assert.ok(engine.includes("const frame = shape ? (vertical ? Object.assign({}, shape.box, { width: shape.box.height, height: shape.box.autoHeight ? 1e6 : shape.box.width }) : shape.box) : null;"), "a vertical text wraps in a frame turned");
  assert.ok(engine.includes("const mapped = vertical ? mapLayout(result, lt, shape.box.width, shape.box.height) : result;"), "what it read is mapped across");
  // Across, the lines stand where their baselines did; down, they start at the frame's top
  assert.ok(engine.includes("const x = line.baseline;") && engine.includes("const y = line.x;"), "the column is the line, its place the baseline");
  // Each character is placed and turned on its own
  assert.ok(engine.includes("pieces.push({ ch, at: along, w, angle: turnedOf(ch) });"), "characters are placed one by one");
  assert.ok(engine.includes("if (line.vertical) return placeVertical(g, line, item, draw);"), "the drawing goes down the column");
  // The layout is re-read when the orientation changes, or a turned text would keep its old look
  assert.ok(engine.includes("known.orientation === orientation"), "the reading remembers which way the text ran");
  assert.ok(engine.includes("setTextOrientation(ids, orientation, coalesce)"), "the orientation can be changed");
  assert.ok(read("web/app.js").includes('ops.setTextOrientation(ids, runs.value)'), "the character panel sets it");
});
