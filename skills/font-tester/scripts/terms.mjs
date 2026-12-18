import { catalogLicense } from "./lib/src/catalog-license.js";
import { bundledOfl, licenseCaption, scopeNote } from "./lib/src/license.js";
import { tr } from "./lib/src/locale.js";
import { ofl } from "./lib/src/pdf/faces.js";

// Never turn data from a name table into a network request.
export function localTerms(model) {
  if (bundledOfl(model.license)) return {
    note: tr("Стандартная копия SIL OFL 1.1. Сверьте её с комплектом шрифта.",
             "Standard copy of SIL OFL 1.1. Compare it with the supplied license."),
    text: ofl, bundled: true
  };
  return catalogLicense(model);
}

export function terms(model, full) {
  const {license} = model;
  const external = localTerms(model);
  const { text, ...hint } = external ?? {};
  return {
    caption: licenseCaption(license), embedding: license.embedding, scope: scopeNote,
    classification: external ? hint : null,
    ...(full ? {records: license.records, originalText: license.text, url: license.url, bundledText: text} : {})
  };
}
