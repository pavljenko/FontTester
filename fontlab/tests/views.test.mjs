import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, rm, unlink } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { createTester, snapshot } from "../tester.mjs";
import { generationHints, languageRows } from "../views.mjs";
import { analyzeLanguageCoverage } from "../../src/languages/coverage.js";

const samples = fileURLToPath(new URL("../../шрифты/ДАТАСЕТ/Google Fonts/", import.meta.url));
const alef = join(samples, "alef", "Alef-Regular.ttf");
const karla = join(samples, "karla", "Karla[wght].ttf");
const local = { skip: !existsSync(alef) || !existsSync(karla), timeout: 30000 };

test("FontLab hints require all inputs and an absent tag in a complete export", () => {
  const names = ["a", "a.ss01", "a.ss21", "a.alt20", "a.alt", "b.ss09", "a.sc", "A", "A.sc",
    "f", "i", "f_i", "f_i.dlig", "f_l.hlig", "a.smcp", "a.smcp..ss04", "a.unknown", "x_y", "a.case"];
  const model = { glyphs: names.map(name => ({ name })), features: { entries: [{ tag: "case" }] } };
  const hints = generationHints(model);
  assert.deepEqual([...hints.keys()].sort(), ["c2sc", "dlig", "liga", "salt", "smcp", "ss01", "ss04", "ss20"]);
  assert.deepEqual(hints.get("ss04"), ["a.smcp → a.smcp..ss04"]);
  assert.deepEqual(hints.get("dlig"), ["f + i → f_i.dlig"]);
  assert.deepEqual(hints.get("liga"), ["f + i → f_i"]);
  assert.equal(generationHints({ ...model, layoutIncomplete: true }).size, 0);
  model.features.incomplete = true;
  assert.equal(generationHints(model).size, 0);
});

test("glyph IDs, contours, actual GSUB input, and HarfBuzz feature switch", local, async t => {
  const { viewer, summary } = await snapshot(alef, true);
  t.after(() => viewer.dispose());
  const view = (panel, data = {}) => viewer.read(panel, data);
  assert.equal(summary.glyphs, 424);
  assert.ok((await view("overview")).samples.some(([, s]) => s === "Handgloves"));
  const [a] = (await view("glyphs", { query: "U+0041" })).rows;
  const page = await view("glyphs", { target: a.gid, limit: 6 });
  assert.equal(page.rows.find(r => r.gid === a.gid).name, "A");
  assert.equal((await view("glyphs", { query: "GID 0" })).rows[0].gid, 0);
  const proof = await view("proof", { text: "H|O", gid: a.gid });
  assert.equal(proof.paths[a.gid], a.outline.d);
  assert.deepEqual(proof.positions.filter(p => p[3]).map(p => p[0]), [a.gid]);
  const { rows } = await view("features");
  assert.equal(rows.length, 12);
  assert.ok(rows.find(r => r.tag === "liga").examples.includes("fi"));
  assert.ok(rows.find(r => r.tag === "zz08").examples.includes("fi"));
  const catalog = await view("features", { catalog: true });
  assert.equal(catalog.rows.length, 243);
  assert.ok(!catalog.rows.some(r => r.tag === "zz08"));
  const liga = enabled => view("proof", { text: "fi", tag: "liga", enabled });
  for (const enabled of [false, true]) {
    assert.deepEqual((await liga(enabled)).comparison, { off: 2, on: 1, effect: "substitution" });
  }
  assert.equal((await view("proof", { text: "AV", tag: "liga", enabled: true })).comparison.effect, "same");
  assert.equal((await liga(true)).positions.length, 1);
  viewer.release();
  assert.equal((await liga(false)).positions.length, 2);
  assert.equal((await view("proof", { text: "\u{10ffff}" })).missing, 1);
});

test("distinguish positioning, possible name pairs and registered tags", local, async t => {
  const { viewer } = await snapshot(karla, true);
  t.after(() => viewer.dispose());
  const { rows, hints, registryCount, presentCount } = await viewer.read("features", {});
  assert.equal(rows.length, presentCount);
  assert.equal(registryCount, 243);
  assert.ok(!rows.some(r => r.tag === "salt"));
  const salt = hints.find(r => r.tag === "salt");
  assert.equal(salt.presence, "absent");
  assert.ok(salt.evidence.includes("uni030C → uni030C.alt"));
  assert.equal((await viewer.read("proof", { tag: "kern", enabled: false, text: "AV" })).comparison.effect, "position");
});

test("one-character suggestions exclude longer gaps and mark additional scripts", () => {
  const row = (language, script, missing) => ({ language, id: language + "_" + script, script,
    codepoints: [65, 66, 67], hits: 3 - missing.length, status: missing.length ? "PARTIAL" : "SUPPORTED", missing });
  const rows = [row("sr", "Cyrl", []), row("sr", "Latn", [66]), row("en", "Latn", [66]),
    row("de", "Latn", [66, 67]), row("fr", "Latn", [0x303])];
  const result = languageRows({ status: "ready", rows }).rows;
  assert.deepEqual(result.map(r => r.lastGap?.newLanguage), [undefined, false, true, undefined, true]);
  assert.equal(result[4].lastGap.character, "◌\u0303");
  assert.ok(languageRows({ status: "partial-cmap", rows }).rows.every(r => !r.lastGap));
});

test("every suggested code completes exactly the predicted languages in a fresh cmap", local, async t => {
  for (const font of [alef, karla]) {
    const { viewer } = await snapshot(font, true);
    t.after(() => viewer.dispose());
    for (const mode of ["relaxed", "strict"]) {
      const { rows } = await viewer.read("languages", { mode });
      const previous = new Set(rows.filter(r => r.status === "SUPPORTED").map(r => r.language));
      const one = rows.filter(r => r.lastGap);
      assert.equal(one.length, rows.filter(r => r.total - r.hits === 1).length);
      const codes = new Set(one.map(r => r.lastGap.cp));
      assert.ok(codes.size > 0);
      for (const cp of codes) {
        const codepointToGlyphIndex = new Map(viewer.model.codepointToGlyphIndex);
        codepointToGlyphIndex.set(cp, 1);
        const checked = analyzeLanguageCoverage({ codepointToGlyphIndex }, { mode });
        const actual = checked.rows.filter(r => r.status === "SUPPORTED" && !previous.has(r.language));
        const predicted = one.filter(r => r.lastGap.cp === cp && r.lastGap.newLanguage);
        assert.deepEqual(new Set(predicted.map(r => r.language)), new Set(actual.map(r => r.language)));
        assert.equal(checked.counts.SUPPORTED - previous.size, one.filter(r => r.lastGap.cp === cp).length);
      }
    }
  }
});

test("language modes and repertoire come from the same font", local, async t => {
  const { viewer, summary } = await snapshot(alef, true);
  t.after(() => viewer.dispose());
  for (const mode of ["relaxed", "strict"]) {
    const coverage = await viewer.read("languages", { mode });
    if (mode === "relaxed") assert.equal(coverage.counts.SUPPORTED, summary.languages);
    assert.equal(coverage.rows.length, 983);
    assert.equal(new Set(coverage.rows.map(r => r.script)).size, 46);
    for (const id of ["ru_Cyrl", "en_Latn"]) {
      const row = coverage.rows.find(r => r.id === id);
      const data = await viewer.read("repertoire", { mode, id });
      assert.equal(data.present.length, row.hits);
      assert.equal(data.missingCodes.length, row.total - row.hits);
      assert.ok(data.missingCodes.every(code => /^U\+[A-F0-9]{4,6}$/.test(code)));
      assert.equal(data.present.length + data.missing.length, row.total);
    }
  }
});

test("set check uses both inputs, rejects mixed formats and duplicate names", local, async t => {
  const tester = await createTester();
  t.after(() => tester.close());
  const [a, b] = await Promise.all([snapshot(alef), snapshot(karla)]);
  const result = await tester.run([a, b], "universal");
  assert.equal(result.score.value, 45);
  assert.deepEqual(result.files.map(r => r.name), [a.name, b.name]);
  assert.ok(result.checks.some(c => c.filename === a.name));
  assert.ok(result.checks.some(c => c.filename === b.name));
  await assert.rejects(tester.run([a, { ...b, name: a.name }], "universal"));
  await assert.rejects(tester.run([a, { ...b, summary: { format: "WOFF" } }], "universal"));
  await tester.interrupt();
  assert.equal((await tester.run(a, "universal")).score.value, 64);
});

test("a retained snapshot survives unlink and cancellation, and is released on drop", local, async t => {
  const dir = await mkdtemp(join(tmpdir(), "ft-views-"));
  const path = join(dir, "Alef-Regular.ttf");
  t.after(() => rm(dir, { recursive: true, force: true }));
  await copyFile(alef, path);
  const runner = fileURLToPath(new URL("../run.mjs", import.meta.url));
  const child = spawn(process.execPath, [runner, "--serve", "--lang", "en"]);
  t.after(() => child.kill());
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const read = async type => {
    const item = JSON.parse((await lines.next()).value);
    assert.equal(item.type, type, item.message);
    return item;
  };
  const send = (op, params = {}) => child.stdin.write(JSON.stringify({
    v: 1, job: 1, profile: "universal", file: 7, retain: true, op, ...params,
  }) + "\n");
  await read("ready");
  send("check", { path });
  const first = await read("summary");
  await unlink(path);
  await read("result");
  send("check", { job: 2 });
  send("cancel", { job: 2 });
  assert.equal((await read("summary")).sha256, first.sha256);
  await read("cancelled");
  send("view", { job: 2, serial: 1, panel: "overview" });
  assert.ok((await read("view")).data.samples.some(([name]) => name === "Latin"));
  send("check", { job: 3, profile: "opentype" });
  assert.equal((await read("summary")).sha256, first.sha256);
  await read("result");
  send("drop", { job: 3 });
  send("check", { job: 4 });
  assert.equal((await read("error")).message, "Unknown snapshot");
  child.stdin.end();
});
