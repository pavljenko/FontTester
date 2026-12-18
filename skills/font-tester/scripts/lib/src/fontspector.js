import {tr} from "./locale.js";
import {isAuditedWorker} from "./check-catalog.js";
function requestFailed(message) {
  return new Error(message || tr("Сбой браузерного движка Fontspector.", "The Fontspector browser engine failed."));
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

