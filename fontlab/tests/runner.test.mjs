import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build, startEngine, wasm } from "../engine.mjs";
import { published } from "../update.mjs";

const runner = fileURLToPath(new URL("../run.mjs", import.meta.url));

test("headless ready event comes from the actual local engine", () => {
  const cmd = spawnSync(process.execPath, [runner, "--serve", "--lang", "en"], {
    encoding: "utf8", timeout: 10000, input: [
      { v: 1, job: 1, op: "list", section: "catalog" },
      { v: 1, job: 1, op: "check", file: 2, profile: "universal" },
      { v: 1, job: 2, op: "detail", file: 2, profile: "universal", section: "text", index: 0 },
    ].map(row => JSON.stringify(row) + "\n").join(""),
  });
  assert.equal(cmd.status, 0, cmd.stderr);
  const [ready, list, absent, stale] = cmd.stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.equal(ready.build, build);
  assert.equal(ready.method, "1.0");
  assert.equal(ready.version, "1.6.0");
  assert.equal(ready.language, "en");
  assert.equal(ready.profiles.length, 11);
  assert.equal(list.items.length, 275);
  assert.equal(absent.message, "Unknown snapshot");
  assert.equal(stale.message, "Unknown report");
});

test("reject corrupt worker and corrupt WASM before creating the worker", async t => {
  const dir = await mkdtemp(join(tmpdir(), "ft-qa-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = new URL("../engine/", import.meta.url);
  const { pathToFileURL } = await import("node:url");
  const folder = pathToFileURL(dir + "/");
  for (const name of ["worker.js", "engine.wasm"]) {
    const bytes = await readFile(new URL(name, root));
    await writeFile(new URL(name, folder), bytes);
  }
  for (const name of ["worker.js", "engine.wasm"]) {
    await writeFile(new URL(name, folder), "broken");
    await assert.rejects(startEngine(folder), /SHA-256/);
    await writeFile(new URL(name, folder), await readFile(new URL(name, root)));
  }
});

test("update probe recognizes rebuilds without running downloaded code", async () => {
  const origin = "https://fonttools.github.io";
  const index = "/fontspector/assets/index-test.js";
  const pages = new Map([
    [origin + "/fontspector/", '<script type="module" src="' + index + '">'],
    [origin + index, build],
    [origin + build, await readFile(new URL("../engine/worker.js", import.meta.url))],
    [origin + wasm, await readFile(new URL("../engine/engine.wasm", import.meta.url))],
  ]);
  const request = async (url, opts) => {
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    assert.ok(pages.has(url));
    return new Response(pages.get(url));
  };
  assert.deepEqual(await published(request), { same: true, build });
  pages.set(origin + wasm, "different binary, same URL");
  assert.equal((await published(request)).same, false);
  pages.set(origin + build, 'throw Error("never execute");' + wasm);
  assert.equal((await published(request)).same, false);
  pages.set(origin + index, "https://example.invalid/unknown.js");
  await assert.rejects(published(request), /Unexpected/);
  await assert.rejects(published(async () => new Response("", { status: 503 })), /503/);
});

test("bad input is reported as JSON, never as a score", () => {
  const cmd = spawnSync(process.execPath, [runner, runner], { encoding: "utf8", timeout: 10000 });
  assert.equal(cmd.status, 1);
  const error = JSON.parse(cmd.stdout);
  assert.equal(error.type, "error");
  assert.equal(error.score, undefined);
});
