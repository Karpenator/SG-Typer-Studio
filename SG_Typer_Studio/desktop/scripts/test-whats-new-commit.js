// The note taken from the repository's latest commit: its subject and body, without the lines that
// belong to the tools, and without a merge, which says nothing about the work.

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

// whats-new.js kept whole, its window answering the note's first question: the page's language
const load = () => {
  const store = new Map();
  const window = {
    TypeRApp: { T: (text) => text, fill: (text) => text },
    TYPER_I18N: { lang: "en" },
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    // Nothing is drawn here: what the file reads from the repository is what this test asks
    document: { documentElement: { lang: "en" } },
    fetch: () => Promise.reject(new Error("no network in this test")),
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
  };
  const context = { window, document: window.document, console, setTimeout, clearTimeout, fetch: window.fetch, Intl, URL, Promise, JSON, Math, Date, Object, Array, String, Number, Boolean, Error, RegExp, Map, Set };
  context.globalThis = context;
  vm.runInNewContext(read("web/whats-new.js"), context, { filename: "whats-new.js" });
  return window.TypeRWhatsNew;
};

test("a commit's note leaves out the tools' lines, and a merge makes no note", () => {
  const api = load();
  assert.equal(typeof api.commitNote, "function", "the rule is kept beside the file's other readers");
  // A subject and a body: the note keeps both, and drops the trailers and the merge lines
  const note = api.commitNote({
    sha: "0123456789abcdef0123456789abcdef01234567",
    html_url: "https://github.com/o/r/commit/0123456",
    commit: {
      message: "fix(web): Line Breaks shows text at its actual scale\n\nNote-fr: Retours à la ligne respecte l'échelle\nCo-authored-by: arena <bot@example.com>\nThe panel now measures the real width.\n",
      committer: { date: "2026-12-13T13:30:00Z" },
    },
  });
  assert.equal(note.kind, "fix", "a fix's note goes under the bug fixes");
  assert.equal(note.lang, "en", "and it says it is English, untranslated");
  assert.ok(note.text.startsWith("fix(web): Line Breaks shows text at its actual scale"));
  assert.ok(note.text.includes("The panel now measures the real width."), "the body under the subject is kept");
  assert.ok(!/Co-authored-by|Note-fr/.test(note.text), "the tools' lines are left out");
  assert.equal(note.id, "github-0123456789abcdef0123456789abcdef01234567");
  // A merge says nothing about the work: no note from it
  assert.equal(api.commitNote({ sha: "abc", html_url: "u", commit: { message: "Merge branch 'main' of https://github.com/x/y", committer: { date: "2026-12-13T13:30:00Z" } } }), null);
  assert.equal(api.commitNote({ sha: "abc", html_url: "u", commit: { message: "Merge pull request #4 from x/y", committer: { date: "2026-12-13T13:30:00Z" } } }), null);
  // A subject alone is the note; nothing at all is no note
  assert.equal(api.commitNote({ sha: "abc", html_url: "u", commit: { message: "feat(web): a New document on the start screen", committer: { date: "2026-12-13T13:30:00Z" } } }).kind, "feat");
  assert.equal(api.commitNote(null), null);
  assert.equal(api.commitNote({ sha: "abc" }), null);
});
