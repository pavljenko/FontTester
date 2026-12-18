// The only executable inputs are the pinned pair and publisher-approved pairs.
import { createPublicKey, verify, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, rename, rm, mkdtemp } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, sep } from "node:path";
import { startEngine, included, original, sha256 } from "./engine.mjs";
import { probe } from "./probe.mjs";

const publisher = createPublicKey({ type: "spki", format: "der",
  key: Buffer.from("MCowBQYDK2VwAyEA72PS0PrEGBN/dMR/355sCZu0BEErST9oj/bsb3S3tAE=", "base64") });
export const channel = "https://raw.githubusercontent.com/pavljenko/FontTester/main/updates/v1.json";
export const storage = fileURLToPath(new URL("./updates/", import.meta.url));
export const contract = "532b608d4a17889474b82c5ebc01f74df6c751f2f03ede55fc491e5cdfc1b4e6";
const digest = value => /^[a-f0-9]{64}$/.test(value);

export function authenticate(envelope, key = publisher) {
  const { payload, signature } = envelope;
  if (typeof payload !== "string" || payload.length > 4096 ||
      !verify(null, Buffer.from(payload), key, Buffer.from(signature, "base64"))) throw Error("Signature");
  const release = JSON.parse(payload);
  if (release.product !== "FontTester.FontLab9" || release.method !== "1.0" ||
      release.contract !== contract || !Number.isSafeInteger(release.sequence) ||
      release.sequence < included.sequence || !/^\d+\.\d+\.\d+$/.test(release.version) ||
      !/^\/fontspector\/assets\/webworker-[\w-]+\.js$/.test(release.build) ||
      !/^\/fontspector\/assets\/fontspector_web_bg-[\w-]+\.wasm$/.test(release.wasm) ||
      ![release.workerHash, release.wasmHash, release.sample].every(digest)) throw Error("Compatibility");
  return release;
}

export async function inspectEngine(engine) {
  const catalog = Object.entries(engine.checks).map(([id, c]) => [id, [...c.profiles].sort()]).sort();
  if (sha256(JSON.stringify(catalog)) !== contract) throw Error("Profiles");
  const result = await engine.check({ name: "Probe-Regular.ttf", bytes: probe() }, "universal");
  if (result.length < 100 || !result.some(c => c.worst_status === "PASS")) throw Error("Protocol");
  return sha256(JSON.stringify(result.map(c => [c.check_id, c.worst_status]).sort()));
}

async function current(root) {
  try {
    return JSON.parse(await readFile(join(root, "active.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

function resolve(entry, root, key) {
  if (entry == null) return { release: included, path: original };
  const release = authenticate(entry.envelope, key);
  if (!/^engine-[A-Za-z0-9]{6}$/.test(entry.folder) || release.sequence <= included.sequence)
    throw Error("Invalid engine slot");
  return { release, path: pathToFileURL(join(root, entry.folder) + sep) };
}

async function switchTo(root, next) {
  const pending = join(root, randomUUID() + ".tmp");
  try {
    await writeFile(pending, JSON.stringify(next), { flag: "wx", flush: true });
    await rename(pending, join(root, "active.json"));
  } finally {
    await rm(pending, { force: true }).catch(() => {});
  }
}

export async function installedEngine(root = storage, key = publisher) {
  let state;
  try { state = await current(root); } catch { state = {}; }
  for (const slot of [state.active, state.previous]) {
    if (!slot) continue;
    try {
      const { release, path } = resolve(slot, root, key);
      const engine = await startEngine(path, release);
      try {
        if (await inspectEngine(engine) !== release.sample) throw Error("Self-test");
        return engine;
      } catch (error) { await engine.close(); }
    } catch { /* try the previous signed pair, then the original */ }
  }
  return startEngine();
}

export async function activeRelease(root = storage, key = publisher) {
  const state = await current(root);
  return resolve(state.active, root, key).release;
}

export async function restore(root = storage, key = publisher) {
  const state = await current(root);
  if (!state.active) throw Error("Nothing to restore");
  const prior = resolve(state.previous, root, key);
  const engine = await startEngine(prior.path, prior.release);
  try {
    const sample = await inspectEngine(engine);
    if (state.previous && sample !== prior.release.sample) throw Error("Self-test");
  } finally { await engine.close(); }
  await switchTo(root, { active: state.previous ?? null });
  return prior.release;
}

export async function install(envelope, download, root = storage, key = publisher) {
  const release = authenticate(envelope, key);
  const state = await current(root);
  if (release.sequence <= resolve(state.active, root, key).release.sequence) throw Error("Old release");
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(join(root, "engine-"));
  try {
    for (const [file, url, hash, limit] of [
      ["worker.js", release.build, release.workerHash, 4 << 20],
      ["engine.wasm", release.wasm, release.wasmHash, 24 << 20],
    ]) {
      const bytes = await download(url, limit);
      if (sha256(bytes) !== hash) throw Error("SHA-256");
      await writeFile(join(dir, file), bytes, { flag: "wx", flush: true });
    }
    const engine = await startEngine(pathToFileURL(dir + sep), release);
    try {
      if (await inspectEngine(engine) !== release.sample) throw Error("Self-test");
    } finally { await engine.close(); }
    if (JSON.stringify(await current(root)) !== JSON.stringify(state)) throw Error("Update conflict");
    await switchTo(root, { active: { folder: dir.split(sep).pop(), envelope }, previous: state.active ?? null });
    return release;
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
