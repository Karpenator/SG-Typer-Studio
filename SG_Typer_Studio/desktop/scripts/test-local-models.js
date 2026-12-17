// The local models' folder: a choice kept across starts, and models found again after a rename
// or a lost choice. And the engine's answer: a frame of one colour is no fill.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const zlib = require("node:zlib");

// local-ai.js kept whole, with the window it expects: the app's paths, and nothing that runs
const load = (profile) => {
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "local-ai.js"), "utf8");
  const app = {
    on() {},
    whenReady: () => Promise.resolve(),
    getPath: (name) => (name === "userData" ? profile.userData : name === "appData" ? profile.appData : profile.userData),
  };
  const module = { exports: {} };
  const context = {
    require(id) {
      if (id === "electron") return { app };
      return require(id);
    },
    module,
    exports: module.exports,
    __dirname: path.join(__dirname, "..", "src"),
    __filename: path.join(__dirname, "..", "src", "local-ai.js"),
    process,
    console,
    Buffer,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    fetch,
    URL,
    AbortController,
    DOMException,
  };
  vm.runInNewContext(source, context, { filename: "local-ai.js" });
  return module.exports;
};

const fixture = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sg-local-ai-"));
  return { root, userData: path.join(root, "SG Typer Studio"), appData: path.join(root, "AppData") };
};
const modelFile = (folder, name = "flux-2-klein-4b-Q5_K_M.gguf") => {
  fs.mkdirSync(path.join(folder, "models"), { recursive: true });
  fs.writeFileSync(path.join(folder, "models", name), "weights");
  return folder;
};

// A PNG of one colour, or of two, as the engine sends it: 8-bit RGB, filter 0 on every row
const png = (width, height, [r, g, b], accent) => {
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      const colour = accent && y === Math.floor(height / 2) && x === Math.floor(width / 2) ? accent : [r, g, b];
      row[1 + x * 3] = colour[0];
      row[2 + x * 3] = colour[1];
      row[3 + x * 3] = colour[2];
    }
    rows.push(row);
  }
  const chunk = (kind, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(kind, 4, "latin1");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(kind, "latin1"), data])) >>> 0, 0);
    return Buffer.concat([head, data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};
const crc32 = (buffer) => {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
};

test("a chosen folder is kept in the profile, and read again at the next start", (t) => {
  const profile = fixture();
  const app = load(profile);
  t.after(() => fs.rmSync(profile.root, { recursive: true, force: true }));
  const models = path.join(profile.root, "D", "AI");
  modelFile(models);
  return app.setFolder(models).then(() => {
    assert.equal(app.folder(), models);
    assert.equal(JSON.parse(fs.readFileSync(app.settingsFile(), "utf8")).folder, models);
    // The next start: a new copy of the app, the same profile
    const again = load(profile);
    assert.equal(again.folder(), models, "the folder chosen last time is the one used now");
    assert.equal(again.status().folderSet, true);
  });
});

test("a directory where the settings belong is replaced, not written into", async (t) => {
  // An older version made a directory of local-ai.json: every write then failed with EISDIR
  const profile = fixture();
  const app = load(profile);
  t.after(() => fs.rmSync(profile.root, { recursive: true, force: true }));
  fs.mkdirSync(profile.userData, { recursive: true });
  fs.mkdirSync(app.settingsFile());
  const models = path.join(profile.root, "E", "Models");
  fs.mkdirSync(models, { recursive: true });
  await app.setFolder(models);
  assert.equal(fs.statSync(app.settingsFile()).isFile(), true, "the settings are a file again");
  assert.equal(load(profile).folder(), models);
});

test("models in an earlier profile are found instead of downloaded again", (t) => {
  const profile = fixture();
  const legacy = modelFile(path.join(profile.appData, "SG_Typer_Studio", "local-ai"));
  const app = load(profile);
  t.after(() => fs.rmSync(profile.root, { recursive: true, force: true }));
  assert.equal(app.folder(), legacy, "the folder of the earlier profile is used");
  // Nothing is written: the settings stay empty, and the folder is found again at the next start
  const again = load(profile);
  assert.equal(again.folder(), legacy);
  assert.equal(fs.existsSync(again.settingsFile()), false, "a found folder is not taken for a choice");
});

test("a folder chosen for a drive that is away is kept, not replaced by another", (t) => {
  const profile = fixture();
  const legacy = modelFile(path.join(profile.appData, "TypeR Studio", "local-ai"));
  const app = load(profile);
  t.after(() => fs.rmSync(profile.root, { recursive: true, force: true }));
  fs.mkdirSync(profile.userData, { recursive: true });
  fs.writeFileSync(app.settingsFile(), JSON.stringify({ folder: path.join(profile.root, "Z", "AI") }));
  assert.equal(load(profile).folder(), legacy, "the models it can reach are used while the drive is away");
  assert.equal(JSON.parse(fs.readFileSync(app.settingsFile(), "utf8")).folder, path.join(profile.root, "Z", "AI"), "the choice itself is not overwritten");
});

test("a picture of one colour is no fill, and any other picture is", (t) => {
  const profile = fixture();
  const { test: helpers } = load(profile);
  t.after(() => fs.rmSync(profile.root, { recursive: true, force: true }));
  assert.equal(helpers.blankPicture(png(16, 16, [255, 255, 255])), true, "white");
  assert.equal(helpers.blankPicture(png(16, 16, [0, 0, 0])), true, "black");
  assert.equal(helpers.blankPicture(png(16, 16, [128, 128, 128])), true, "grey");
  assert.equal(helpers.blankPicture(png(16, 16, [255, 255, 255], [0, 0, 0])), false, "one drawn pixel is a drawing");
  assert.equal(helpers.blankPicture(Buffer.from("not a png")), false, "what can't be read is taken as a picture");
  // A big one: the rows are read whole, and a picture of one colour is still one colour
  assert.equal(helpers.blankPicture(png(300, 200, [250, 250, 250])), true);
});

test("models put in the folder by hand are found, drawn with the app's encoder and VAE", async (t) => {
  const profile = fixture();
  const app = load(profile);
  t.after(() => fs.rmSync(profile.root, { recursive: true, force: true }));
  const folder = modelFile(profile.root, "my-model-20steps.gguf");
  fs.writeFileSync(path.join(folder, "models", "flux-2-klein-4b-Q5_K_M.gguf"), "weights");
  fs.writeFileSync(path.join(folder, "models", "notes.txt"), "not a model");
  await app.setFolder(folder);
  // The app's own file is not offered again as one put there by hand
  assert.deepEqual(app.test.foundModels().map((one) => one.name), ["my-model-20steps.gguf"], "only files the app did not download");
  const spec = app.test.modelSpec("my-model-20steps.gguf");
  assert.equal(spec.steps, 20, "the steps in the name are used");
  assert.equal(spec.llm, "qwen3vl");
  assert.equal(spec.vae, "vae");
  assert.equal(spec.custom, path.join(folder, "models", "my-model-20steps.gguf"), "the file itself draws");
  assert.equal(app.test.modelSpec("klein-2-turbo.gguf"), null, "a name of a file that is not here is no model");
  const listed = app.status().custom;
  assert.equal(listed.length, 1);
  assert.equal(listed[0].steps, 20);
  assert.equal(listed[0].ready, false, "the engine and the shared files are still to come");
  assert.ok(listed[0].download > 0, "and the settings say how much");
  // FLUX 2 Klein is made for 4 steps, and a name that says nothing gets 8
  fs.writeFileSync(path.join(folder, "models", "flux2-klein-distilled.gguf"), "weights");
  fs.writeFileSync(path.join(folder, "models", "some-model.gguf"), "weights");
  assert.equal(app.test.modelSpec("flux2-klein-distilled.gguf").steps, 4);
  assert.equal(app.test.modelSpec("some-model.gguf").steps, 8);
  assert.equal(app.test.modelSpec("../escape.gguf"), null, "a name is not a path");
});

test("a folder found in an earlier profile is said to be found, not chosen here", (t) => {
  const profile = fixture();
  modelFile(path.join(profile.appData, "SG_Typer_Studio", "local-ai"));
  const app = load(profile);
  t.after(() => fs.rmSync(profile.root, { recursive: true, force: true }));
  const now = app.status();
  assert.equal(now.folderSet, false, "nothing was chosen in the settings");
  assert.equal(now.folderFound, true, "the folder was found");
  // Once chosen, the empty answer means the app's own place, and the found one is not adopted
  return app.setFolder("").then(() => {
    const again = load(profile).status();
    assert.equal(again.folder, path.join(profile.userData, "local-ai"), "an empty choice is the app's own folder");
    assert.equal(again.folderSet, true);
  });
});

// An Ideogram file put in the folder by hand: the encoder it was made for, and its own steps
test("an Ideogram model is drawn with the encoder it was made for", async (t) => {
  const profile = fixture();
  const app = load(profile);
  t.after(() => fs.rmSync(profile.root, { recursive: true, force: true }));
  const folder = modelFile(profile.root, "ideogram_4.6-Q8_0.gguf");
  await app.setFolder(folder);
  const spec = app.test.modelSpec("ideogram_4.6-Q8_0.gguf");
  assert.equal(spec.llm, "qwen3vl8b", "Qwen3-VL-8B, not the shared 4B");
  assert.equal(spec.vae, "vae", "the shared FLUX.2 VAE is the one it wants");
  assert.equal(spec.steps, 12, "made for 12 steps");
  // Ideogram 4 without the .6 keeps the engine's own default, and a name that says otherwise wins
  fs.writeFileSync(path.join(folder, "models", "ideogram4-Q8_0.gguf"), "weights");
  assert.equal(app.test.modelSpec("ideogram4-Q8_0.gguf").steps, 20);
  assert.equal(app.test.modelSpec("ideogram4-Q8_0.gguf").llm, "qwen3vl8b");
  fs.writeFileSync(path.join(folder, "models", "ideogram_4.6-20steps.gguf"), "weights");
  assert.equal(app.test.modelSpec("ideogram_4.6-20steps.gguf").steps, 20, "steps in the name win");
  // What the settings say is still to download counts the bigger encoder
  const listed = app.status().custom.find((one) => one.name === "ideogram_4.6-Q8_0.gguf");
  assert.equal(listed.ready, false, "the engine and the shared files are still to come");
  assert.ok(listed.download >= 5027785568, "the encoder Ideogram needs is about 5 GB");
});
