import { createInterface } from "node:readline";
import { parseArgs } from "node:util";

const output = data => process.stdout.write(JSON.stringify(data) + "\n");

function brief({ id, label, status, points, group }) {
  return { id, label, status, points, group };
}

function diagnostic(item, group) {
  const checks = item.checks || [item];
  const parts = [];
  if (item.group) parts.push(item.group + " · " + item.profiles.join(", "));
  for (const check of checks) {
    if (group && check.filename) parts.push(check.filename);
    parts.push(check.label + "\n" + check.id);
    if (check.explanation) parts.push(check.explanation);
    for (const row of check.messages || []) {
      if (row.text) parts.push([row.status, row.code, row.text].filter(Boolean).join(" · "));
    }
  }
  return parts.join("\n\n");
}

// Window tabs retain their immutable inputs. Ordinary v1 clients still hold a single file.
// Only one QA job can be active, but the viewer can answer requests while it runs.
async function serve(tester, snapshot) {
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  const reply = (type, payload = {}, context = {}) => output({ v: 1, type, ...context, ...payload });
  const inputs = new Map(), reports = new Map();
  let active, last, visible;
  function drop(id) {
    inputs.get(id)?.viewer?.dispose();
    inputs.delete(id);
    for (const [key, row] of reports) {
      if (key === id || row.members?.includes(id)) reports.delete(key);
    }
  }

  async function check(task, input) {
    const { context, members } = task;
    try {
      const report = await tester.run(input, context.profile, task.retain);
      if (active !== task) return;
      reports.set(context.file, { ...context, members, report });
      const { score, notice } = report;
      reply("result", { score, notice, text: report.text.map(brief), members }, context);
    } catch (error) {
      if (active === task) reply("error", { message: error.message }, context);
    } finally {
      if (active === task) active = null;
    }
  }

  let writing;
  async function archive(request, context) {
    const { file, profile, job } = context;
    const row = reports.get(file);
    if (!row?.report.sourceReport || job !== row.job || profile !== row.profile) throw Error("Unknown report");
    // Capture the exact result before any await. The user can freely switch
    // tabs, re-check or close a tab while the files are being written.
    const ids = row.members ?? [file];
    const files = ids.map(id => inputs.get(id));
    const primary = ids.indexOf(request.primary ?? ids[0]);
    if (primary < 0 || !files.every(Boolean)) throw Error("Unknown source");
    const { writeArchive } = await import("./report.mjs");
    return writeArchive(request.directory, files, row.report, { primary, licenseURL: request.licenseURL });
  }

  reply("ready", tester.info);
  for await (const line of lines) {
    let context = {};
    try {
      const request = JSON.parse(line);
      const { v, op, job, file, profile, section, index, retain, members } = request;
      if (v !== 1 || !Number.isSafeInteger(job)) throw Error("Protocol v1");
      context = { job, file, profile };
      if (op === "archive") {
        const answer = payload => reply("archive", { ...payload, token: request.token }, context);
        if (writing) answer({ message: "Report export busy" });
        else writing = archive(request, context).then(answer, error => answer({ message: error.message }))
          .finally(() => { writing = null; });
        continue;
      }
      if (op === "cancel" || op === "drop") {
        if (active && (active.context.file === file || (op === "drop" && active.members?.includes(file)))) {
          const running = active;
          if (op === "drop" || running.context.job === job) {
            active = null;
            await tester.interrupt();
            reply("cancelled", {}, running.context);
          }
        }
        if (op === "drop") drop(file);
        continue;
      }
      if (op === "check") {
        if (active) throw Error("Busy");
        reports.delete(file);
        if (request.path) {
          if (!retain && last !== undefined) drop(last);
          if (!retain) last = file;
          drop(file);
          const entry = await snapshot(request.path, retain);
          if (request.export) entry.meta = request.export;
          inputs.set(file, entry);
        }
        const input = members ? members.map(id => inputs.get(id)) : inputs.get(file);
        if (!input || (members && (input.some(x => !x) || inputs.has(file)))) throw Error("Unknown snapshot");
        if (!members) reply("summary", input.summary, context);
        const task = active = { context, members, retain };
        task.done = check(task, input);
        if (!retain) await task.done;
        continue;
      }
      if (op === "view") {
        const { serial, panel } = request;
        try {
          const viewer = inputs.get(file)?.viewer;
          if (!viewer) throw Error("Unknown snapshot");
          if (visible !== file) inputs.get(visible)?.viewer?.release();
          visible = file;
          const data = await viewer.read(panel, request);
          if (Buffer.byteLength(JSON.stringify(data)) > 1500000) throw Error("Preview too large");
          reply("view", { serial, panel, data }, context);
        } catch (error) {
          reply("view", { serial, panel, message: error.message }, context);
        }
        continue;
      }
      const catalog = section === "catalog";
      const row = reports.get(file);
      if (!catalog && (!row || job !== row.job || profile !== row.profile ||
          !["text", "release", "checks"].includes(section))) throw Error("Unknown report");
      const items = catalog ? tester.catalog : row.report[section];
      if (op === "list") reply("list", { section, items: items.map(brief) }, context);
      else if (op === "detail" && Number.isInteger(index) && items[index]) {
        const text = diagnostic(items[index], Boolean(row?.members));
        reply("detail", { section, index, text: text.length > 96000 ? text.slice(0, 96000) + "\n…" : text }, context);
      } else throw Error("Unknown request");
    } catch (error) {
      reply("error", { message: error.message }, context);
    }
  }
  await active?.done;
  await writing;
  for (const id of inputs.keys()) drop(id);
}

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      lang: { type: "string", default: "ru" },
      profile: { type: "string", default: "universal" },
      zip: { type: "string" },
      serve: { type: "boolean" }, profiles: { type: "boolean" }, full: { type: "boolean" },
    }, allowPositionals: true,
  });
  if (!["ru", "en"].includes(values.lang) ||
      (values.serve || values.profiles ? positionals.length !== 0 || values.zip !== undefined :
        !positionals.length || (!values.zip && positionals.length !== 1))) {
    throw Error("node run.mjs [--lang ru|en] [--profile universal] [--full] [--zip REPORT.zip] FILE... | --profiles | --serve");
  }
  process.env.FONT_TESTER_LANG = values.lang;
  const { createTester, snapshot } = await import("./tester.mjs");
  const tester = await createTester();
  try {
    if (values.serve) return await serve(tester, snapshot);
    if (values.profiles) return output(tester.info);
    const entries = [];
    for (const path of positionals) entries.push(await snapshot(path, Boolean(values.zip)));
    const result = await tester.run(entries.length > 1 ? entries : entries[0], values.profile, Boolean(values.zip));
    if (values.zip) {
      const { saveNewArchive } = await import("./report.mjs");
      result.archive = await saveNewArchive(values.zip, entries, result);
      delete result.sourceReport;
      for (const entry of entries) entry.viewer.dispose();
    }
    if (!values.full) {
      delete result.checks;
      result.text = result.text.map(brief);
      result.release = result.release.map(brief);
    }
    output(result);
  } finally {
    await tester.close();
  }
}

main().catch(error => {
  output({ v: 1, type: "error", message: error.message });
  process.exitCode = 1;
});
