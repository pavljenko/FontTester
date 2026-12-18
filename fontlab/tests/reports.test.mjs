import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { inflateRawSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { createTester, snapshot } from "../tester.mjs";
import { makeArchive, saveNewArchive } from "../report.mjs";
import { resolveLicense, catalogLicense, extractStarText } from "../license.mjs";
import { readLicense } from "../../src/license.js";

const sample = fileURLToPath(new URL("../../шрифты/ДАТАСЕТ/Google Fonts/alef/Alef-Regular.ttf", import.meta.url));
const local = { skip: !existsSync(sample), timeout: 30000 };
const href = "https://example.com/license.txt";

function unpack({ bytes, stem }) {
  let p = 0;
  function member(extension) {
    assert.equal(bytes.readUInt32LE(p), 0x04034b50);
    const method = bytes.readUInt16LE(p + 8);
    const length = bytes.readUInt32LE(p + 18);
    const start = p + 30 + bytes.readUInt16LE(p + 26);
    assert.equal(bytes.subarray(p+30, start).toString(), stem + extension);
    const raw = bytes.subarray(start, start + length);
    p = start + length;
    return method === 8 ? inflateRawSync(raw) : raw;
  }
  const pdf = member(".pdf");
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.ok(pdf.toString("latin1").includes("%%EOF"));
  const body = member(".json").toString();
  assert.equal(bytes.readUInt32LE(p), 0x02014b50);
  assert.doesNotMatch(body, /\/Users\/|\/private\/|file:\/\//);
  return JSON.parse(body);
}

async function setup(t, profile = "universal") {
  const item = await snapshot(sample, true);
  t.after(() => item.viewer.dispose());
  const engine = await createTester();
  t.after(() => engine.close());
  const result = await engine.run(item, profile, true);
  return { item, result };
}

test("all original engine messages survive ZIP creation, including incomplete scores", local, async t => {
  const { item, result } = await setup(t, "monotype");
  const json = unpack(await makeArchive([item], result));
  assert.deepEqual(json.checks, JSON.parse(JSON.stringify(result.sourceReport.checks)));
  assert.equal(json.profile, "monotype");
  assert.equal(json.score.value, result.score.value);
  assert.equal(json.score.method, "1.0");
  assert.equal(json.engine.build, result.engine.build);
  assert.equal(json.font.sha256, item.summary.sha256);
  assert.ok(json.openType.features.every(e => e.ru && e.en));
  assert.equal(json.completedAt, new Date(result.sourceReport.completed).toISOString());
  await assert.rejects(makeArchive([{ ...item, name: "other.ttf" }], result), /состав|inputs/);
  const meta = { sha256: item.summary.sha256, source: "fontlab", document: "private-doc", version: "9.1.9829",
                 path: "/Users/secret/file", exportProfile: "OpenType TT" };
  const doc = unpack(await makeArchive([{ ...item, meta }], result));
  assert.equal(doc.source.fontlabVersion, meta.version);
  assert.equal(doc.source.exportProfile, meta.exportProfile);
  assert.ok(!("path" in doc.source) && !("document" in doc.source));
  await assert.rejects(makeArchive([{ ...item, meta: { ...meta, sha256: "wrong" } }], result), /SHA-256/);
});

test("license variants, extended Cyrillic, unsupported glyph, no unexpected request", local, async t => {
  const { item, result } = await setup(t);
  const model = item.viewer.model;
  const original = model.fullName;
  let calls = 0;
  const request = async () => { calls++; throw Error("offline"); };
  const save = async options => unpack(await makeArchive([item], result, { request, ...options }));
  model.fullName = original + " ѝ Ӹ 漢 🌐";
  model.license = readLicense(new Map(), new Map());
  assert.equal((await save()).license.external, null);
  const terms = "Copyright. Условия использования шрифта и право на публикацию. ѝ Ӹ 漢\n".repeat(90);
  model.license = readLicense(new Map([[13, terms], [14, href]]), new Map());
  item.summary.licenseURL = href;
  const long = await save();
  assert.equal(long.license.text, terms);
  assert.equal(long.font.fullName, model.fullName);
  assert.ok((await save({licenseURL: "https://other.example.com/"})).license.external.note);
  assert.equal(calls, 0);
  assert.ok((await save({licenseURL: href})).license.external.note);
  assert.equal(calls, 1);
  const fetched = await save({licenseURL: href, request: async (url, opts) => {
    assert.equal(url, href);
    assert.equal(opts.redirect, "error");
    return new Response(terms + "Copyright, 2026");
  }});
  assert.equal(fetched.license.external.text, terms + "Copyright, 2026");
  model.license = readLicense(new Map([[13, "SIL Open Font License 1.1"],
    [14, "https://openfontlicense.org/"]]), new Map());
  assert.equal((await save()).license.external.bundled, true);
  assert.equal(calls, 1);
});

const star = "https://pavljenko.ru/page/licenses";
const sp = "https://pavljenko.ru/page/sp";
function font(familyName, terms, url, author = "Sasha Pavljenko") {
  const license = readLicense(new Map([[9, author], [13, terms], [14, url]]), new Map());
  return { familyName, fullName: familyName + " Bold", license };
}
const template = text => '<nav>Menu</nav><template id="spLicenseBodySource">' +
  '<h2>STAR</h2><p>' + text.repeat(30) + '</p><p>End&nbsp;&amp; <strong>more</strong></p></template><aside>Footer</aside>';

test("catalog routing uses designer, edition and an exact site, respecting contrary data", () => {
  const original = font("Example STAR", "License: STAR", star);
  assert.equal(catalogLicense(original, "en").source, star + "?lang=en");
  assert.equal(catalogLicense(original, "ru").source, star);
  assert.equal(catalogLicense(font("Example STAR", "", star, "Someone Else")), null);
  assert.equal(catalogLicense(font("Example STAR", "", star.replace(".ru/", ".ru.example.com/"))), null);
  assert.equal(catalogLicense(font("Example STAR", "", star + "?lang=en&extra=true")), null);
  assert.equal(catalogLicense(font("Example STAR", "", sp)), null);
  assert.equal(catalogLicense(font("Example SP", "OFL", star)), null);
  assert.equal(catalogLicense(font("Example SP", "License: SP", star), "en").source, sp + "?lang=en");
  assert.equal(catalogLicense(font("Example SP", "Private", "pavljenko.ru"), "ru").source, sp);
  assert.equal(catalogLicense(font("Example", "License: SP", sp, "Coauthor, Sasha Pavljenko")).kind, "SP");
  assert.equal(catalogLicense(font("Example", "", star)), null);
});

test("only complete, inert STAR template content in the requested language is readable", () => {
  const ru = template("Лицензия на шрифт. ");
  const en = template("License for the font. ");
  for (const [page, lang] of [[ru, "ru"], [en, "en"]]) {
    const text = extractStarText(page, lang);
    assert.ok(text.endsWith("End & more"));
    assert.doesNotMatch(text, /Menu|Footer|<strong>/);
    for (const invalid of [page + page, page.split("</template>")[0], page.replace("Source", "Unknown"),
      page.replace("<h2>", "<script>bad()</script><h2>"), page.replace("</p>", "")]) {
      assert.throws(() => extractStarText(invalid, lang));
    }
  }
  assert.throws(() => extractStarText(ru, "en"));
  assert.throws(() => extractStarText(en, "ru"));
});

test("STAR warning survives offline, text requires consent and is re-read, SP stays local", local, async t => {
  const { item, result } = await setup(t);
  const model = item.viewer.model;
  Object.assign(model, font("Example STAR", "License: STAR", star));
  const ref = catalogLicense(model);
  item.summary.licenseURL = ref.source;
  let calls = 0;
  const request = async (url, opts) => {
    assert.equal(opts.redirect, "error");
    assert.equal(url, ref.source);
    const text = ref.language === "ru" ? "Лицензия на шрифт. " : "License for the font. ";
    return new Response(template(text + (++calls) + " "), { headers: { "content-type": "text/html" } });
  };
  const save = async options => unpack(await makeArchive([item], result, { request, ...options }));
  const localOnly = await save();
  assert.equal(localOnly.license.text, "License: STAR");
  assert.equal(localOnly.license.external.warning, ref.warning);
  assert.match(ref.warning, /правообладателя|rights holder/);
  assert.ok(!(await save({licenseURL: href})).license.external.text);
  assert.equal(calls, 0);
  for (const revision of [1, 2]) {
    const { license } = await save({licenseURL: ref.source});
    assert.ok(license.external.text.includes(String(revision)));
    assert.ok(license.external.fetchedAt);
    assert.equal(license.external.warning, ref.warning);
  }
  const failed = await save({licenseURL: ref.source, request: async () => { throw Error("offline"); }});
  assert.ok(!failed.license.external.text);
  assert.equal(failed.license.external.warning, ref.warning);
  Object.assign(model, font("Example SP", "License: SP", star));
  const simple = await save({licenseURL: ref.source});
  assert.equal(simple.license.external.kind, "SP");
  assert.ok(simple.license.external.source.startsWith(sp));
  assert.ok(!simple.license.external.text && !simple.license.external.warning);
  assert.equal(calls, 2);
});

test("license address validation stops private, ambiguous and timed-out lookups", async () => {
  const ip = (...ips) => async () => ips.map(address => ({ address }));
  for (const address of ["127.0.0.1", "10.0.0.1", "::1", "169.254.169.254", "192.168.10.1", "100.64.0.3"]) {
    await assert.rejects(resolveLicense(href, ip("93.184.216.34", address)), /host/);
  }
  for (const url of ["https://localhost/", "https://user:pass@example.com/", href+"?info=1",
                     "file:///test", "http://example.org/", href+"#license"]) {
    await assert.rejects(resolveLicense(url, ip("93.184.216.34")), /URL/);
  }
  assert.equal((await resolveLicense(href, ip("93.184.216.34"))).address, "93.184.216.34");
  const abort = new AbortController();
  const waiting = resolveLicense(href, () => new Promise(() => {}), abort.signal);
  abort.abort();
  await assert.rejects(waiting, /abort/i);
});

test("headless reports never replace an existing target", local, async t => {
  const { item, result } = await setup(t);
  const dir = await mkdtemp(join(tmpdir(), "ft-zip-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const out = join(dir, "Уже существует.zip");
  await writeFile(out, "preserve");
  await assert.rejects(saveNewArchive(out, [item], result), {code:"EEXIST"});
  assert.equal(await readFile(out, "utf8"), "preserve");
});
