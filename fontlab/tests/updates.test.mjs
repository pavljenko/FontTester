import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { included, startEngine } from "../engine.mjs";
import { update } from "../update.mjs";
import { authenticate, inspectEngine, installedEngine, activeRelease, channel } from "../channels.mjs";
const signed = JSON.parse(await readFile(new URL("../publish/updates/v1.json", import.meta.url)).catch(error => {
  if (error.code !== "ENOENT") throw error;
  return readFile(new URL("../../updates/v1.json", import.meta.url));
}));
const base = authenticate(signed);
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
function envelope(value) {
  const payload = JSON.stringify(value);
  return { payload, signature: sign(null, Buffer.from(payload), privateKey).toString("base64") };
}

test("initial signed feed corresponds to the shipped build, profiles and synthetic smoke check", async () => {
  for (const [k,v] of Object.entries(included)) assert.equal(base[k],v);
  const engine = await startEngine();
  try { assert.equal(await inspectEngine(engine), base.sample); } finally { await engine.close(); }
  assert.throws(() => authenticate(envelope(base)), /Signature/);
  assert.throws(() => authenticate(envelope({...base,method:"2"}), publicKey), /Compatibility/);
  assert.throws(() => authenticate(envelope({...base,build:"https://other.invalid"}), publicKey), /Compatibility/);
});

test("arrow, consent, corruption, interruption, two-slot activation, fallback and rollback", async t => {
  const dir = await mkdtemp(join(tmpdir(), "Шрифт обновление "));
  t.after(() => rm(dir, {recursive:true,force:true}));
  const next = {...base, build:"/fontspector/assets/webworker-rebuilt.js", sequence:2};
  let feed = envelope(next), mode = "";
  const worker = await readFile(new URL("../engine/worker.js", import.meta.url));
  const binary = await readFile(new URL("../engine/engine.wasm", import.meta.url));
  const request = async (url, opts) => {
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    if (url === channel) return new Response(JSON.stringify(feed));
    const origin = "https://fonttools.github.io";
    assert.ok(url.startsWith(origin + "/fontspector/"));
    const path = url.slice(origin.length);
    if (path === "/fontspector/") return new Response('<script src="/fontspector/assets/index-test.js"></script>');
    if (path.endsWith("index-test.js")) return new Response(next.build);
    if (path === next.build) return new Response(worker);
    assert.equal(path, next.wasm);
    if (mode === "abort") throw Error("Cancelled");
    return new Response(mode === "corrupt" ? "bad" : binary);
  };
  const action = s => update(s,request,dir,publicKey);
  const check = await action();
  assert.equal(check.type, "available");
  const confirm = "--install=" + check.token;
  assert.equal((await activeRelease(dir,publicKey)).sequence,1);
  await assert.rejects(action("--install=bad"),/expired/);
  const good = feed;
  feed = {...good, payload:good.payload + " "};
  await assert.rejects(action(confirm), /Signature/);
  feed = envelope({...next, sequence:3});
  await assert.rejects(action(confirm), /expired/);
  feed = good;
  mode = "abort";
  await assert.rejects(action(confirm), /Cancelled/);
  mode = "corrupt";
  await assert.rejects(action(confirm), /SHA-256/);
  mode = "";
  feed = envelope({...next,sample:"0".repeat(64)});
  await assert.rejects(action("--install="+(await action()).token),/Self-test/);
  assert.equal((await activeRelease(dir,publicKey)).sequence,1);
  feed = good;
  assert.equal((await action(confirm)).type,"installed");
  assert.equal((await action()).same,true);
  assert.equal((await activeRelease(dir,publicKey)).sequence,2);
  const engine = await installedEngine(dir,publicKey);
  assert.equal(engine.build,next.build);
  await engine.close();
  const state = JSON.parse(await readFile(join(dir,"active.json")));
  await writeFile(join(dir,state.active.folder,"worker.js"), "corrupted");
  const fallback = await installedEngine(dir,publicKey);
  assert.equal(fallback.build,base.build);
  await fallback.close();
  assert.equal((await action("--restore")).type,"restored");
  assert.equal((await activeRelease(dir,publicKey)).sequence,1);
});
