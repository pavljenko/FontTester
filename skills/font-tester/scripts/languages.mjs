import {analyzeLanguageCoverage,formatCodepoint} from "./lib/src/languages/coverage.js";
import {languageRows} from "./lib/fontlab/views.mjs";

function character(cp) {
  const ch = String.fromCodePoint(cp);
  return {code: formatCodepoint(cp), char: (/^\p{M}$/u.test(ch) ? "◌" : "") + ch};
}
function parseCode(value) {
  if (!/^U\+[a-f0-9]{4,6}$/i.test(value)) throw Error("Expected U+XXXX");
  const cp = parseInt(value.slice(2),16);
  if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) throw Error("Invalid scalar value");
  return cp;
}
function supported(rows) {
  return new Set(rows.filter(r=>!r.missing.length).map(r=>r.language));
}

// Count language IDs and language–script pairs separately, including when filtered.
// Recompute the marginal benefit after every choice instead of adding independent totals.
export function plan(rows, selected, limit, budget) {
  const done = supported(rows);
  const world = new Set(done);
  const names = new Map(rows.map(r=>[r.language,r.title]));
  const present = new Set();
  const candidates = selected.filter(r=>r.missing.length > 0 && r.missing.length <= budget);
  const options = [];
  const steps = [];
  while (present.size < budget) {
    const groups = new Map();
    for (const row of candidates) {
      const need = row.missing.filter(cp=>!present.has(cp));
      if (need.length + present.size > budget || !need.length) continue;
      groups.set(need.join(","), need);
    }
    const scored = [];
    for (const need of groups.values()) {
      // Include groups such as uppercase/lowercase pairs as candidates.
      const unlocked = candidates.filter(r=>r.missing.some(cp=>!present.has(cp)) &&
        r.missing.every(cp=>present.has(cp) || need.includes(cp)));
      const ids = [...new Set(unlocked.map(r=>r.language))].filter(id=>!done.has(id));
      scored.push({need, ids, unlocked});
    }
    scored.sort((a,b)=> b.ids.length * a.need.length - a.ids.length * b.need.length ||
      b.ids.length - a.ids.length || a.need.length - b.need.length ||
      b.unlocked.length-a.unlocked.length || a.need[0]-b.need[0]);
    const describe = ({need, ids, unlocked})=>{
      const forecast = new Set(world);
      for (const row of rows) {
        if (row.missing.length && row.missing.every(cp=>present.has(cp) || need.includes(cp)))
          forecast.add(row.language);
      }
      return {add: need.map(character), gain: ids.length, globalGain:forecast.size-world.size,
        totalLanguages:forecast.size, languages: ids.map(id=>({id, name:names.get(id)})),
        orthographies: unlocked.map(r=>r.id)};
    };
    if (!present.size) options.push(...scored.filter(x=>x.need.length===1).slice(0,limit).map(describe));
    const pick = scored[0];
    if (!pick || !pick.ids.length) break;
    steps.push(describe(pick));
    for (const cp of pick.need) present.add(cp);
    for (const id of pick.ids) done.add(id);
    for (const row of rows) if (row.missing.every(cp=>present.has(cp))) world.add(row.language);
  }
  return {singleAdditions:options, greedyPlan:steps};
}

export function languageReport(model, opts) {
  const mode = opts.strict ? "strict" : "relaxed";
  const coverage = analyzeLanguageCoverage(model,{mode});
  const base = {mode,status:coverage.status,dataset:coverage.dataset.commit,
    filter:{language:opts.language??null,script:opts.script??null},budget:opts.budget};
  if (coverage.status !== "ready") return {...base, languages:null, orthographies:null};
  const titles = new Map(languageRows(coverage).rows.map(r=>[r.id,r]));
  const all = coverage.rows.map(r=>({...r, title:titles.get(r.id).title, writing:titles.get(r.id).writing}));
  const codes = supported(all);
  const match = r => (!opts.script || r.script.toLowerCase()===opts.script.toLowerCase()) &&
    (!opts.language || [r.language,r.id,r.title,r.name].some(v=>v?.toLowerCase()===opts.language.toLowerCase()));
  const selected = all.filter(match);
  if (!selected.length) throw Error("No matching language or script in the repertoire");
  const describe = r=>({id:r.id,language:r.language,name:r.title,script:r.script,writing:r.writing,
    status:r.status, hits:r.hits,total:r.codepoints.length,missingCount:r.missing.length,
    missing:r.missing.slice(0,opts.full?Infinity:48).map(character),truncated:!opts.full && r.missing.length>48});
  const nearest = selected.filter(r=>r.hits && r.missing.length)
    .sort((a,b)=>a.missing.length-b.missing.length || b.population-a.population);
  const result = {...base,languages:codes.size,orthographies:coverage.counts,
    selectedRows:selected.length,selectedLanguages:supported(selected).size,
    nearest:nearest.slice(0,opts.limit).map(describe),
    ...plan(all,selected,opts.limit,opts.budget)};
  if (!opts.full) for (const step of [...result.singleAdditions,...result.greedyPlan]) {
    step.orthographyCount = step.orthographies.length;
    step.orthographies = step.orthographies.slice(0,opts.limit);
    step.languages = step.languages.slice(0,opts.limit);
  }
  if ((opts.full && opts.includeRows!==false) || opts.language) result.rows = selected.map(describe);
  if (opts.add) {
    const add = new Set(opts.add.split(",").map(parseCode));
    const newly = all.filter(r=>r.missing.length && r.missing.every(cp=>add.has(cp)));
    const ids = [...new Set(newly.map(r=>r.language))].filter(id=>!codes.has(id));
    result.simulation = {add:[...add].map(character), gain:ids.length, languages:ids,
      orthographies:newly.map(r=>r.id),totalLanguages:codes.size+ids.length};
  }
  return result;
}
