// Optional, explicitly requested license fetch. No browser, cookies or redirects.
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { BlockList, isIP } from "node:net";
import { remoteLicenseURL } from "../src/license.js";
import { isStarPage, starSource as readStar } from "../src/catalog-license.js";
export { catalogLicense, extractStarText } from "../src/catalog-license.js";

export const starSource = (reference, requested, request = licenseRequest) =>
  readStar(reference, requested, request);

const restricted = new BlockList();
for (const [prefix, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3],
]) restricted.addSubnet(prefix, bits);

export async function resolveLicense(href, resolve = lookup, signal = AbortSignal.timeout(5500), star = false) {
  const url = star && isStarPage(href) ? new URL(href) : remoteLicenseURL(href);
  if (!url || url.href !== href || url.hash || (url.search && !star) || url.port) throw Error("License URL");
  // Only public IPv4 addresses. Reject mixed answers and pin one checked IP
  // to the TLS request. Never reconnect via an unchecked second lookup.
  signal.throwIfAborted();
  let stop;
  const cancelled = new Promise((_, reject) => {
    stop = () => reject(signal.reason);
    signal.addEventListener("abort", stop, { once: true });
  });
  const entries = await Promise.race([resolve(url.hostname, { family: 4, all: true }), cancelled])
    .finally(() => signal.removeEventListener("abort", stop));
  if (!entries.length || entries.some(({address}) => isIP(address) !== 4 || restricted.check(address))) {
    throw Error("License host");
  }
  return { url, address: entries[0].address };
}

export async function licenseRequest(href, { signal, star = false }) {
  if (star && !isStarPage(href)) throw Error("STAR URL");
  const { url, address } = await resolveLicense(href, lookup, signal, star);
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const req = get(url, { agent: false, signal, family: 4, servername: url.hostname,
      lookup: (_host, _opts, done) => done(null, address, 4),
      headers: { Accept: star ? "text/html" : "text/plain, text/markdown", "Accept-Encoding": "identity",
        "Cache-Control": "no-cache" },
    }, res => {
      const type = (res.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
      const limit = star ? 1024 * 1024 : 96 * 1024;
      function fail() { res.destroy(); reject(Error("License response")); }
      if (res.statusCode !== 200 || !(star ? type === "text/html" : ["text/plain", "text/markdown"].includes(type)) ||
          Number(res.headers["content-length"]) > limit) return fail();
      const chunks = [];
      let count = 0;
      res.on("data", chunk => {
        if ((count += chunk.length) > limit) return fail();
        chunks.push(chunk);
      });
      res.on("end", () => resolve(new Response(Buffer.concat(chunks), { headers: { "content-type": type } })));
      res.on("error", reject);
      res.on("aborted", () => reject(Error("Incomplete license response")));
    });
    req.on("error", reject);
  });
}
