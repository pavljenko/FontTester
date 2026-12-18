// Sign only after the offline profile, report and licensing checks for this exact pair.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { sign } from "node:crypto";
import { resolve, dirname, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { startEngine, sha256 } from "../engine.mjs";
import { authenticate, inspectEngine, contract } from "../channels.mjs";

const [folder, version, sequence, worker, wasm, privateFile, target] = process.argv.slice(2);
if (!target) throw Error("folder version sequence worker-name wasm-name signing-key target");
const dir = pathToFileURL(resolve(folder) + sep);
const release = {
  product: "FontTester.FontLab9", method: "1.0", sequence: Number(sequence), version, contract,
  build: "/fontspector/assets/" + worker, wasm: "/fontspector/assets/" + wasm,
  workerHash: sha256(await readFile(new URL("worker.js", dir))),
  wasmHash: sha256(await readFile(new URL("engine.wasm", dir))),
};
const engine = await startEngine(dir, release);
try { release.sample = await inspectEngine(engine); } finally { await engine.close(); }
const payload = JSON.stringify(release);
const envelope = { payload, signature: sign(null, Buffer.from(payload), await readFile(privateFile)).toString("base64") };
authenticate(envelope);
await mkdir(dirname(target), { recursive: true });
await writeFile(target, JSON.stringify(envelope, null, 2) + "\n", { flag: "wx" });
console.log("Signed", version, sequence, sha256(payload));
