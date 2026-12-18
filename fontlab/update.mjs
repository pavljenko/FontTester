// Discover official builds. Install only after confirmation and signature verification.
import { pathToFileURL } from "node:url";
import { included, sha256 } from "./engine.mjs";
import { channel, authenticate, install, restore, activeRelease } from "./channels.mjs";

const origin = "https://fonttools.github.io";

function one(source, regex) {
  const values = new Set(Array.from(source.matchAll(regex), m => m[1]));
  if (values.size !== 1) throw Error("Unexpected Fontspector manifest");
  return values.values().next().value;
}

async function fetchBounded(request, url, limit, timeout = 14000) {
    const signal = AbortSignal.timeout(timeout);
    const response = await request(url, { signal, redirect: "error", credentials: "omit" });
    if (!response.ok) throw Error("HTTP " + response.status);
    let bytes = 0;
    const chunks = [];
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > limit) throw Error("Asset too large");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

export async function published(request = fetch, release = included) {
  const { build, wasm, workerHash, wasmHash } = release;
  const asset = (path, limit = 4 << 20) => fetchBounded(request, origin + path, limit);
  const text = async path => (await asset(path)).toString("utf8");
  const html = await text("/fontspector/");
  const entry = one(html, /<script\b[^>]*\bsrc=["'](\/fontspector\/assets\/index-[\w-]+\.js)["']/g);
  const remote = one(await text(entry), /(\/fontspector\/assets\/webworker-[\w-]+\.js)\b/g);
  const script = await text(remote);
  const binary = one(script, /(\/fontspector\/assets\/fontspector_web_bg-[\w-]+\.wasm)\b/g);
  const same = remote === build && binary === wasm && sha256(script) === workerHash &&
    sha256(await asset(binary, 24 * 1024 * 1024)) === wasmHash;
  return { build: remote, same };
}

export async function update(action, request = fetch, root, key) {
  if (action === "--restore") return { type: "restored", version: (await restore(root, key)).version };
  const local = await activeRelease(root, key);
  const remote = await published(request, local);
  if (!action && remote.same) return { type: "published", ...remote, version: local.version };
  const bytes = await fetchBounded(request, channel, 8192);
  const envelope = JSON.parse(bytes.toString("utf8"));
  const candidate = authenticate(envelope, key);
  const token = sha256(envelope.payload);
  if (candidate.sequence <= local.sequence || candidate.build !== remote.build)
    return { type: "unavailable" };
  if (!action) return { type: "available", token, version: candidate.version, build: candidate.build,
    current: local.version, from: local.build };
  if (action !== "--install=" + token) throw Error("Confirmation expired");
  await install(envelope, (path, limit) => fetchBounded(request, origin + path, limit, 45000), root, key);
  return { type: "installed", version: candidate.version, build: candidate.build };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    console.log(JSON.stringify({ v: 1, ...await update(process.argv[2]) }));
  } catch (error) {
    const reason = process.argv[2] === "--restore" ? "restore" :
      error.name === "TimeoutError" || error.cause?.code || /^HTTP /.test(error.message) ? "network" : "verification";
    console.log(JSON.stringify({ v: 1, type: "error", reason, message: "Update check failed" }));
    process.exitCode = 1;
  }
}
