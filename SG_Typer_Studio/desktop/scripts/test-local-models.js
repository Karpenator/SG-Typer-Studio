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
const load = (profile, request = fetch) => {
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
    fetch: request,
    AbortSignal,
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

test("the catalog's models are the app's, and a file put in the folder by hand is not one", async (t) => {
  const profile = fixture();
  const app = load(profile);
  t.after(() => fs.rmSync(profile.root, { recursive: true, force: true }));
  const folder = modelFile(profile.root, "my-model-20steps.gguf");
  fs.writeFileSync(path.join(folder, "models", "flux-2-klein-4b-Q5_K_M.gguf"), "weights");
  fs.writeFileSync(path.join(folder, "models", "notes.txt"), "not a model");
  await app.setFolder(folder);
  // The list is the app's to fill: the models the window downloads, by the names it knows
  const listed = app.status().models;
  assert.deepEqual(Object.keys(listed).sort(), ["flux2-klein-4b", "flux3-klein", "ideogram-4.6", "qwen-image", "z-image-turbo"], "the catalog's engine models");
  assert.equal(app.status().custom, undefined, "the folder is not where models come from");
  assert.equal(app.test.modelSpec("flux2-klein-4b").steps, 4, "FLUX 2 Klein is made for 4 steps");
  assert.equal(app.test.modelSpec("flux3-klein").llm, "qwen3vl", "FLUX 3 Klein draws with the 4B encoder");
  const zed = app.test.modelSpec("z-image-turbo");
  assert.equal(zed.diffusion, "zimage", "Z-Image draws from its own file");
  assert.equal(zed.llm, "qwen3instruct", "made for Qwen3-4B-Instruct-2507, not the plain Qwen3-4B");
  assert.equal(zed.vae, "flux1vae", "and for the FLUX VAE");
  assert.equal(zed.steps, 8, "Turbo is made for 8 steps");
  const qwen = app.test.modelSpec("qwen-image");
  assert.equal(qwen.llm, "qwen25vl", "Qwen Image draws with Qwen2.5-VL");
  assert.equal(qwen.vae, "qwenimagevae", "and decodes with its own VAE");
  assert.equal(qwen.steps, 20);
  assert.equal(qwen.cfg, 2.5, "made for a stronger guidance than the FLUX models");
  assert.ok(listed["qwen-image"].download >= 13065746976, "its own file, about 13 GB, counts");
  // A file in the folder is not a model: no name, no steps, no path to it
  assert.equal(app.test.modelSpec("my-model-20steps.gguf"), null, "a file put in by hand");
  assert.equal(app.test.modelSpec("klein-2-turbo.gguf"), null, "a name of a file that is not here");
  assert.equal(app.test.modelSpec("../escape.gguf"), null, "a name is not a path");
  // Nothing is installed until the window says so: the engine and every file are still to come
  Object.entries(listed).forEach(([id, one]) => {
    assert.equal(one.installed, false, id);
    assert.ok(one.download > 0, id);
    assert.ok(one.size > 0, id);
  });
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

// Ideogram 4.6 in the catalog: the encoder it was made for, its steps, and what it takes
test("Ideogram 4.6 is a model of its own, drawn with the encoder it was made for", async (t) => {
  const profile = fixture();
  const app = load(profile);
  t.after(() => fs.rmSync(profile.root, { recursive: true, force: true }));
  const folder = modelFile(profile.root, "some-model.gguf");
  await app.setFolder(folder);
  const spec = app.test.modelSpec("ideogram-4.6");
  assert.equal(spec.diffusion, "ideogram46", "its own weights, one file");
  assert.equal(spec.llm, "qwen3vl8b", "Qwen3-VL-8B, not the shared 4B");
  assert.equal(spec.vae, "vae", "the shared FLUX.2 VAE is the one it wants");
  assert.equal(spec.steps, 12, "made for 12 steps");
  // A file with a similar name in the folder is not the model
  assert.equal(app.test.modelSpec("ideogram_4.6-Q8_0.gguf"), null, "the folder does not make a model");
  const here = app.status().models["ideogram-4.6"];
  assert.equal(here.installed, false, "the engine and its files are still to come");
  assert.ok(here.download >= 10140666976, "its own file, about 10 GB, counts");
  assert.ok(here.size >= 10140666976 + 5027785568, "with the 8B encoder and the VAE");
});


test("live catalog filters gated repos, unsafe files and duplicate pinned weights", async () => {
  const profile = fixture();
  const sha = "a".repeat(40);
  const request = async (url) => {
    const u = new URL(url);
    let data = [];
    if (u.pathname === "/api/models" && u.searchParams.get("search") === "Z-Image-Turbo-GGUF") data = [{ id: "test/Z-Image-Turbo-GGUF" }, { id: "locked/Z-Image-Turbo-GGUF" }, { id: "test/Z-Image-Turbo-Edit-GGUF" }];
    else if (u.pathname.includes("/tree/")) data = [
      { path: "z-image-turbo-Q4_K_M.gguf", size: 42, lfs: { oid: "b".repeat(64) } },
      { path: "z-image-turbo-Q4_K.gguf", size: 42, lfs: { oid: "14b375ab4f226bc5378f68f37e899ef3c2242b8541e61e2bc1aff40976086fbd" } },
      { path: "z-image-turbo-Q4_K_M-00001-of-00002.gguf", size: 42, lfs: { oid: "c".repeat(64) } },
    ];
    else if (u.pathname.startsWith("/api/models/")) data = { sha, gated: u.pathname.includes("locked/") };
    return { ok: true, json: async () => data };
  };
  const app = load(profile, request);
  const rows = await app.catalog();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, "hf:test/Z-Image-Turbo-GGUF:z-image-turbo-Q4_K_M.gguf");
  fs.mkdirSync(path.join(profile.userData, "local-ai", "models"), { recursive: true });
  fs.writeFileSync(path.join(profile.userData, "local-ai", "models", "live.json"), JSON.stringify([rows[0], { ...rows[0], id: "hf:bad", file: "../evil.gguf" }]));
  const restarted = load(profile);
  assert.equal(restarted.status().live.length, 1);
  assert.equal(restarted.test.modelSpec(rows[0].id).steps, 8);
  assert.equal(restarted.status().models["hf:bad"], undefined);
});
