import { tr } from "./locale.js";
import { needsReleaseFiles } from "./check-catalog.js";
import { causesForMessage, defaultCause, misplacedMarks } from "./check-causes.js";
import { getCheckProfile } from "./check-profiles.js";

export const scoreMethod = "1.0";
export const statusOrder = ["FATAL", "ERROR", "FAIL", "WARN", "INFO", "PASS", "SKIP"];
const severity = new Map(statusOrder.map((status, index) => [status, index]));
const isoCriteria = new Set([
  "iso15008/intercharacter_spacing", "iso15008/interline_spacing", "iso15008/interword_spacing",
  "iso15008/proportions", "iso15008/stem_width",
]);
const ordinaryPenalty = { FAIL: 4, WARN: 0.5 };
const priorityPenalty = { FAIL: 6, WARN: 1 };
const secondaryPenalty = { FAIL: 2, WARN: 0.5 };
const isoPenalty = { FAIL: 20, WARN: 10 };
const passing = new Set(["PASS", "WARN", "FAIL"]);

function causeWeight(profileId, cause) {
  if (cause.track === "release") return { penalty: null, reason: tr("Требование к релизу", "Release requirement") };
  if (profileId === "iso15008") {
    return isoCriteria.has(cause.id) ? { penalty: isoPenalty, reason: tr("Измерение ISO 15008", "ISO 15008 measurement") } : { penalty: null };
  }
  const { focus, secondary } = getCheckProfile(profileId);
  if (focus.includes(cause.group)) return { penalty: priorityPenalty, reason: tr("Приоритет профиля", "Profile priority") };
  if (secondary?.includes(cause.group)) return { penalty: secondaryPenalty, reason: tr("Дополнительное правило", "Additional rule") };
  return { penalty: ordinaryPenalty, reason: tr("Стандартный вес", "Standard weight") };
}

export function checkWeight(profile, id) {
  return causeWeight(profile, defaultCause(id));
}

export function countStatuses(checks) {
  const counts = Object.fromEntries(statusOrder.map(status => [status, 0]));
  for (const { status } of checks) counts[status] = (counts[status] ?? 0) + 1;
  return counts;
}

export function calculateProfileScore(report) {
  const iso = report.profile === "iso15008";
  const evaluated = new Set();
  const measured = new Map(iso ? report.filenames.map(name => [name, new Set()]) : []);
  const causes = new Map();
  const marks = misplacedMarks(report.checks);
  for (const check of report.checks) {
    const { penalty } = checkWeight(report.profile, check.id);
    if (penalty && passing.has(check.status)) {
      evaluated.add(check.id);
      measured.get(check.filename)?.add(check.id);
    }
    if (check.status === "INFO") {
      // An informational check is a finding in its own right, never a penalty
      // or evidence that upgrades/downgrades another grouped cause.
      const { track, group } = defaultCause(check.id);
      const key = "info:" + check.id;
      const entry = causes.get(key) ?? { id: check.id, label: check.title, track, group,
        status: "INFO", points: 0, evidence: new Map() };
      entry.evidence.set(check, check.messages?.filter(message => message.status === "INFO") || []);
      causes.set(key, entry);
      continue;
    }
    if (!["FAIL", "WARN", "FATAL", "ERROR"].includes(check.status)) continue;
    const details = check.messages?.filter(message => ["FAIL", "WARN", "FATAL", "ERROR"].includes(message.status));
    const messages = details?.some(message => message.status === check.status) ? details :
      [...(details ?? []), { status: check.status }];
    for (const message of messages) {
      for (const reason of causesForMessage(check, message, marks)) {
        const entry = causes.get(reason.id) ?? { ...reason, status: message.status, points: 0, evidence: new Map() };
        if (severity.get(message.status) < severity.get(entry.status)) entry.status = message.status;
        const weight = causeWeight(report.profile, reason).penalty;
        entry.points = Math.max(entry.points, weight?.[message.status] ?? 0);
        const related = entry.evidence.get(check) ?? [];
        related.push(message);
        entry.evidence.set(check, related);
        causes.set(reason.id, entry);
      }
    }
  }
  const text = [];
  const release = [];
  for (const { evidence, ...entry } of causes.values()) {
    const checks = Array.from(evidence, ([check, messages]) => {
      const status = messages.reduce((worst, message) =>
        severity.get(message.status) < severity.get(worst) ? message.status : worst, messages[0]?.status ?? check.status);
      return { ...check, status, messages };
    });
    (entry.track === "text" ? text : release).push({ ...entry, checks });
  }
  for (const track of [text, release]) track.sort((a, b) => severity.get(a.status) - severity.get(b.status) || b.points - a.points);
  const errors = text.filter(entry => entry.status === "ERROR").length;
  const fatal = text.some(entry => entry.status === "FATAL");
  const loss = text.reduce((sum, entry) => sum + entry.points, 0);
  const expected = iso ? isoCriteria.size * measured.size : null;
  const completed = iso ? [...measured.values()].reduce((sum, ids) => sum + ids.size, 0) : evaluated.size;
  const incomplete = errors > 0 || (iso && completed < expected);
  const unavailable = report.unreportedFiles.length > 0 || fatal || evaluated.size === 0;
  return {
    value: unavailable ? null : Math.max(0, 100 - loss),
    incomplete,
    fatal,
    errors,
    evaluated: completed,
    expected,
    counts: countStatuses(report.checks),
    text,
    release,
    loss,
  };
}
