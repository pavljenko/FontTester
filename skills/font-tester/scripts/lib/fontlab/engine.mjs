// The worker and the WASM must come from the same audited Fontspector build.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Worker } from "node:worker_threads";

export const build = "/fontspector/assets/webworker-B4UjTKmn.js";
export const wasm = "/fontspector/assets/fontspector_web_bg-BWez6Dx_.wasm";
export const wasmHash = "5d62af03abd81437e7551c1c4e4b8862ce2fdde1c3ab6526e17257994093abf5";
export const workerHash = "f6b7b5152e8ffa94e6036539be4ed2914ccad11be54a097c6314fecb7da71b6c";
export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

async function asset(directory, file, digest) {
  const bytes = await readFile(new URL(file, directory));
  if (sha256(bytes) !== digest) throw new Error("Fontspector SHA-256: " + file);
  return bytes;
}

// No HTTP server, browser, remote requests or script fetched at runtime.
const bridge = [
  'import { parentPort, workerData } from "node:worker_threads";',
  'globalThis.self = globalThis;',
  'globalThis.postMessage = value => parentPort.postMessage(value);',
  'globalThis.fetch = async path => {',
  '  if (String(path) !== workerData.wasm) throw Error("Unexpected resource");',
  '  return new Response(workerData.binary, {headers: {"Content-Type":"application/wasm"}});',
  '};',
  'parentPort.on("message", data => self.onmessage({data}));',
].join("\n");

function receive(worker, type, command) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => fail(new Error("Fontspector timeout")), 120000);
    const fail = err => finish(reject, err);
    const exit = () => fail(new Error("Fontspector stopped"));
    function message(row) {
      if (row.id === type) finish(resolve, row);
      else if (row.id === "error" || row.error) fail(new Error(row.error || "Fontspector error"));
    }
    function finish(callback, result) {
      clearTimeout(timeout);
      worker.off("message", message).off("error", fail).off("exit", exit);
      callback(result);
    }
    worker.on("message", message).once("error", fail).once("exit", exit);
    if (command) {
      try { worker.postMessage(command); } catch (error) { fail(error); }
    }
  });
}

export const included = Object.freeze({ build, wasm, workerHash, wasmHash, version: "1.6.0", sequence: 1 });
export const original = new URL("./engine/", import.meta.url);

export async function startEngine(directory = original, release = included) {
  const { build, wasm, workerHash, wasmHash } = release;
  const [source, binary] = await Promise.all([
    asset(directory, "worker.js", workerHash),
    asset(directory, "engine.wasm", wasmHash),
  ]);
  const script = Buffer.from(bridge + "\n" + source.toString("utf8")).toString("base64");
  const worker = new Worker(new URL("data:text/javascript;base64," + script), {
    workerData: { binary, wasm }, stdout: true, stderr: true,
  });
  // Keep the JSON protocol separate from upstream logging.
  worker.stdout.resume();
  worker.stderr.resume();
  try {
    const { checks, version } = await receive(worker, "ready");
    if (version !== release.version) throw Error("Unexpected Fontspector version");
    return {
      checks, version, build,
      restart: () => startEngine(directory, release),
      async check(inputs, profile) {
        const list = Array.isArray(inputs) ? inputs : [inputs];
        const files = Object.fromEntries(list.map(({ name, bytes }) => [name, new Uint8Array(bytes)]));
        const response = await receive(worker, "check_result", {
          id: "run_checks", profile, files,
          fulllists: true, loglevels: "",
        });
        return response.results;
      },
      close: () => worker.terminate(),
    };
  } catch (error) {
    await worker.terminate();
    throw error;
  }
}
