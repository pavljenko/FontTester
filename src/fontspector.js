import { tr, english } from "./locale.js";
import { isAuditedWorker, prepareCheckCatalog } from "./check-catalog.js";
import { checkProfiles } from "./check-profiles.js";

const upstream = new URL("https://fonttools.github.io/fontspector/");
const entryPattern = /^\/fontspector\/assets\/index-[\w-]+\.js$/;
const workerPattern = /\/fontspector\/assets\/webworker-[\w-]+\.js\b/g;
const wasmPattern = /\/fontspector\/assets\/fontspector_web_bg-[\w-]+\.wasm\b/g;
let current;
let starting;

function requestFailed(message) {
  return new Error(message || tr("Сбой браузерного движка Fontspector.", "The Fontspector browser engine failed."));
}

function assetIn(source, pattern) {
  const paths = [...new Set(source.match(pattern))];
  if (paths.length !== 1) throw requestFailed(tr("Изменилась структура браузерной сборки Fontspector.", "The Fontspector browser build structure has changed."));
  return paths[0];
}

async function fetchUpstream(path, read, cache = "force-cache") {
  const url = new URL(path, upstream);
  try {
    const response = await fetch(url, {
      cache,
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(45_000),
    });
    if (response.ok) return await response[read]();
  } catch {
    // Surface the unavailable asset so the user can retry a first download.
  }
  throw requestFailed((english ? `Could not download the Fontspector file (${url.pathname}).` : `Не удалось скачать файл Fontspector (${url.pathname}).`));
}

async function latestWorkerPath() {
  const html = await fetchUpstream(upstream, "text", "no-cache");
  const page = new DOMParser().parseFromString(html, "text/html");
  const entry = Array.from(page.querySelectorAll('script[type="module"][src]'), node => node.getAttribute("src"))
    .find(path => entryPattern.test(path));
  if (!entry) throw requestFailed(tr("На сайте Fontspector не найден загрузчик движка.", "Could not find the engine loader on the Fontspector site."));
  return assetIn(await fetchUpstream(entry, "text"), workerPattern);
}

async function downloadBundle(path) {
  const source = await fetchUpstream(path, "text");
  const wasmPath = assetIn(source, wasmPattern);
  const binary = await fetchUpstream(wasmPath, "arrayBuffer");
  return { path, source, wasmPath, binary };
}

// Keep the worker and decoded Wasm bytes together. A single transaction replaces the previous working build.
function withBundleCache(mode, operation) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open("font-tester-fontspector", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("bundles");
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const database = opening.result;
      const transaction = database.transaction("bundles", mode);
      const request = operation(transaction.objectStore("bundles"));
      transaction.oncomplete = () => {
        database.close();
        resolve(request.result);
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    };
  });
}

function waitForWorker(worker, messageId, timeout, send) {
  return new Promise((resolve, reject) => {
    function finish(error, message) {
      clearTimeout(timer);
      worker.removeEventListener("message", receive);
      worker.removeEventListener("error", failure);
      worker.removeEventListener("messageerror", failure);
      if (error) reject(error);
      else resolve(message);
    }
    function receive({ data }) {
      if (data?.id === messageId) finish(null, data);
      else if (data?.id === "error" || data?.error) finish(requestFailed(data.error));
    }
    function failure(event) {
      event.preventDefault();
      finish(requestFailed(event.message));
    }
    const timer = setTimeout(() => finish(requestFailed(tr("Fontspector не ответил вовремя.", "Fontspector did not respond in time."))), timeout);
    worker.addEventListener("message", receive);
    worker.addEventListener("error", failure);
    worker.addEventListener("messageerror", failure);
    try {
      send?.();
    } catch (error) {
      finish(error);
    }
  });
}

async function openBundle(bundle) {
  // Give the original worker its matching Wasm directly, including on an offline page.
  const bootstrap = `
const fontspectorBinary = await new Promise(resolve => self.addEventListener("message", event => resolve(event.data), { once: true }));
const fontspectorFetch = self.fetch.bind(self);
self.fetch = (url, options) => url === ${JSON.stringify(bundle.wasmPath)}
  ? Promise.resolve(new Response(fontspectorBinary, { headers: { "Content-Type": "application/wasm" } }))
  : fontspectorFetch(url, options);
`;
  const script = URL.createObjectURL(new Blob([bootstrap, bundle.source], { type: "text/javascript" }));
  let worker;
  try {
    worker = new Worker(script, { type: "module", name: "Fontspector" });
    const { version, checks } = await waitForWorker(worker, "ready", 40_000, () => worker.postMessage(bundle.binary));
    const keys = new Set(Object.values(checks).flatMap(check => check.profiles || []));
    const ordered = [...new Set([...Object.keys(checkProfiles), ...keys])].filter(key => keys.has(key));
    if (!version || !ordered.length) throw requestFailed(tr("Fontspector не вернул список профилей.", "Fontspector returned no profiles."));
    const profiles = ordered.map(id => ({ id, label: Object.hasOwn(checkProfiles, id) ? checkProfiles[id].label : id }));
    const catalog = prepareCheckCatalog(checks, bundle.path);
    return { worker, path: bundle.path, info: { version, build: bundle.path, profiles, catalog }, running: null };
  } catch (error) {
    worker?.terminate();
    throw requestFailed((english ? `Could not start Fontspector. ${error.message}` : `Не удалось запустить Fontspector. ${error.message}`));
  } finally {
    URL.revokeObjectURL(script);
  }
}

async function start() {
  let cached = await withBundleCache("readonly", store => store.get("active")).catch(() => null);
  try {
    const path = await latestWorkerPath();
    if (cached?.path === path) {
      current = await openBundle(cached).catch(() => null);
      if (current) return current.info;
      cached = null;
    }

    const bundle = await downloadBundle(path);
    current = await openBundle(bundle);
    await withBundleCache("readwrite", store => store.put(bundle, "active")).catch(() => {});
  } catch (error) {
    if (cached) current = await openBundle(cached).catch(() => null);
    if (!current) throw error;
  }
  return current.info;
}

export async function prepareFontspector() {
  if (current) return current.info;
  starting ??= start().finally(() => { starting = null; });
  return starting;
}

export function normalizeFontspectorReport(results, profile, version, filenames, build) {
  if (!Array.isArray(results)) throw requestFailed(tr("Формат отчёта Fontspector изменился.", "The Fontspector report format has changed."));
  const reported = new Set(results.map(check => check.filename));
  return {
    profile,
    version,
    build,
    filenames,
    unreportedFiles: filenames.filter(name => !reported.has(name)),
    checks: results.map(check => ({
      id: check.check_id,
      section: check.section,
      title: check.check_name,
      rationale: check.check_rationale,
      filename: check.filename,
      status: check.worst_status,
      messages: check.subresults.map(result => ({
        status: result.severity,
        code: result.code,
        text: result.message,
        metadata: result.metadata,
      })),
    })),
  };
}

// This web build can return PASS for an empty collection in ten profiles.
// Check the actual file signatures and results, never just the extension.
export function webFontNotice(report, formats) {
  if (!isAuditedWorker(report.build) || !formats.length || formats.length !== report.filenames.length ||
      report.unreportedFiles.length !== formats.length ||
      !formats.every(format => format === "WOFF" || format === "WOFF2") ||
      !report.checks.every(check => check.filename === "A collection")) return "";
  return tr("Для проверки качества нужен TTF или OTF.", "Quality checks require a TTF or OTF file.");
}

export async function runFontspector(files, profile) {
  await prepareFontspector();
  const entries = await Promise.all(files.map(async file => [file.name, new Uint8Array(await file.arrayBuffer())]));
  if (new Set(entries.map(([name]) => name)).size !== entries.length) {
    throw requestFailed(tr("В проверяемом наборе есть файлы с одинаковым именем. Переименуйте один из них.", "Some files have the same name. Rename one before checking the set."));
  }
  const active = current;
  if (!active.info.profiles.some(entry => entry.id === profile)) {
    throw requestFailed(tr("В этой версии Fontspector выбранный профиль недоступен.", "This profile is unavailable in this version of Fontspector."));
  }
  if (active.running) throw requestFailed(tr("Дождитесь окончания текущей проверки.", "Wait for the current check to finish."));
  const payload = {
    id: "run_checks",
    profile,
    files: Object.fromEntries(entries),
    loglevels: "",
    fulllists: true,
  };
  const worker = active.worker;
  active.running = waitForWorker(worker, "check_result", 180_000, () => {
    worker.postMessage(payload, entries.map(([, bytes]) => bytes.buffer));
  });
  try {
    const { results } = await active.running;
    return normalizeFontspectorReport(results, profile, active.info.version, entries.map(([name]) => name), active.info.build);
  } catch (error) {
    worker.terminate();
    if (current === active) current = null;
    throw error;
  } finally {
    active.running = null;
  }
}
