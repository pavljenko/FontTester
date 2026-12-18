// Font Tester skill. One request per process. stdout is a single JSON value.
import {parseArgs} from "node:util";
import {stat, readFile, writeFile} from "node:fs/promises";
import {engineDir,prepare} from "./prepare.mjs";

const actions = ["check","profiles","catalog","prepare","languages","license","overview","features","glyphs","shape"];
const bool = ["full","strict","set","download","outlines","help"];
const str = ["profile","lang","limit","budget","language","script","add","json","zip","engine-dir","query","offset","text","tag","meta","primary"];
const only = {profile:["check","catalog"],set:["check"],zip:["check"],primary:["check"],
  download:["prepare"],"engine-dir":["prepare","check","profiles","catalog"],
  query:["glyphs","features","catalog"],offset:["glyphs"],outlines:["glyphs","shape"],
  tag:["shape"],text:["shape"],language:["languages","shape"],script:["languages"],
  strict:["languages"],add:["languages"],budget:["languages","check"]};
function number(n,defaultValue,min,max) {
  if (n === undefined) return defaultValue;
  if (!/^\d+$/.test(n) || +n < min || +n > max) throw Error("Expected integer "+min+".."+max);
  return +n;
}
function parse() {
  const {values:v,positionals:[cmd,...paths]} = parseArgs({allowPositionals:true,options:Object.fromEntries(
    [...bool,...str].map(key=>[key,{type:bool.includes(key)?"boolean":"string"}]))});
  if (!cmd || v.help) return {help:true};
  if (!actions.includes(cmd)) throw Error("Choose a command: "+actions.join(", "));
  for (const [k,vv] of Object.entries(v)) {
    if (vv==="" || only[k] && !only[k].includes(cmd)) throw Error("Invalid option --"+k+" for "+cmd);
  }
  if (!["ru","en"].includes(v.lang??"ru")) throw Error("--lang ru|en");
  if (v.set && paths.length < 2) throw Error("--set needs multiple files");
  if (v.primary && !v.set) throw Error("--primary requires --set");
  const noFile = ["prepare","profiles","catalog"].includes(cmd);
  if (noFile ? paths.length || v.meta : v.set ? v.meta : paths.length!==1)
    throw Error("Check file count. Use --set for a family, one file for individual results.");
  if (v.zip && v.profile==="all") throw Error("Choose one profile per ZIP");
  if (cmd==="shape" && (!v.text || [...v.text].length>128 || (v.tag && !/^[ -~]{4}$/.test(v.tag))))
    throw Error("Use --text (1..128 characters) and optionally --tag (4 ASCII characters)");
  return {...v,cmd,paths,limit:number(v.limit,cmd==="glyphs"?20:5,1,100),
    budget:number(v.budget,5,1,12),offset:number(v.offset,0,0,65535),
    primary:number(v.primary,1,1,paths.length)-1,dir:v["engine-dir"]};
}

async function action(o) {
  if (o.help) return {actions,usage:"node test.mjs COMMAND [--lang ru|en] [--json NEW_PATH] [options] [--] FILE",manual:"SKILL.md"};
  if (Number(process.versions.node.split(".")[0])<22) throw Error("Node.js 22+ required");
  process.env.FONT_TESTER_LANG = o.lang ?? "ru";
  if (o.cmd==="prepare") return prepare(o.dir,o.download);
  const {snapshot,createTester} = await import("./lib/fontlab/tester.mjs");
  const {terms} = await import("./terms.mjs");
  const {languageReport} = await import("./languages.mjs");
  const find = row=>!o.query || JSON.stringify(row).toLowerCase().includes(o.query.toLowerCase());
  const inputs = [];
  let engine;
  try {
    if (["profiles","catalog","check"].includes(o.cmd)) engine = await createTester(engineDir(o.dir));
    if (o.cmd==="profiles") return engine.info;
    if (o.cmd==="catalog") {
      const match = engine.info.profiles.find(p=>p.id===o.profile);
      if (o.profile && !match) throw Error("Unknown profile");
      const items = engine.catalog.filter(r=>(!match || r.profiles.includes(match.label)) && find(r));
      return {total:items.length, items:o.full?items:items.map(r=>({id:r.id,label:r.label}))};
    }
    for (const path of o.paths) {
      if (!(await stat(path)).isFile()) throw Error("Expected a regular font file");
      inputs.push(await snapshot(path,true));
    }
    const primary = inputs[o.primary];
    const {viewer,summary:file} = primary;
    const model = viewer.model;
    if (o.meta) {
      const meta = JSON.parse(await readFile(o.meta,"utf8"));
      if (meta.source!=="fontlab" || meta.sha256!==file.sha256 || meta.name!==file.name)
        throw Error("FontLab export and metadata do not match");
      primary.meta = meta;
    }
    file.coverageMode = "relaxed";
    const summary = {file, ...(primary.meta ? {export:primary.meta}: {})};
    if (o.cmd==="languages") return {...summary,coverage:languageReport(model,o)};
    if (o.cmd==="license") return {...summary,license:terms(model,true)};
    if (o.cmd==="overview") return {...summary, ...await viewer.read("overview",{}), terms:terms(model,false)};
    if (o.cmd==="features") {
      const data = await viewer.read("features",{catalog:false});
      return {...summary,...data,rows:data.rows.filter(find),hints:data.hints.filter(find),
        ...(o.full?{registry:(await viewer.read("features",{catalog:true})).rows.filter(find)}:{})};
    }
    if (o.cmd==="glyphs") {
      const data = await viewer.read("glyphs",{query:o.query,offset:o.offset,limit:o.limit});
      for (const g of data.rows) {
        if (!o.outlines) delete g.outline;
        g.alternates = (await viewer.read("alternates",{gid:g.gid})).rows;
      }
      return {...summary,...data};
    }
    if (o.cmd==="shape") {
      const proof = await viewer.read("proof",{text:o.text,language:o.language,tag:o.tag,enabled:true});
      const shape = enabled=>viewer.face.shape(o.text,{language:o.language,
        ...(o.tag?{features:{[o.tag]:enabled?1:0}}:{})}).glyphs;
      if (!o.outlines) delete proof.paths;
      return {...summary, ...proof, text:o.text, language:o.language??null,
        tag:o.tag, on:shape(true), ...(o.tag?{off:shape(false)}:{})};
    }

    const analysis = inputs.map(({viewer,summary})=>({
      name:summary.name,sha256:summary.sha256,license:terms(viewer.model,!!o.full),
      coverage:languageReport(viewer.model,{limit:o.limit,budget:o.budget,full:o.full,includeRows:false})}));
    const profiles = o.profile==="all"?engine.info.profiles.map(p=>p.id):[o.profile??"universal"];
    const results=[];
    let archive;
    for (const profile of profiles) {
      const result = await engine.run(o.set?inputs:primary,profile,!!o.zip);
      if (o.zip) {
        const { saveNewArchive } = await import("./lib/fontlab/report.mjs");
        archive = await saveNewArchive(o.zip,inputs,result,{primary:o.primary,analysis});
      }
      const {method,engine:version,score,notice,text,release,checks} = result;
      const compact = rows=>rows.slice(0,o.limit).map(({id,label,status,points,checks})=>
        ({id,label,status,points,checks:checks.map(c=>c.id)}));
      results.push({profile,method,engine:version,score,notice,
        totalReasons:{text:text.length,release:release.length},
        ...(o.full?{text,release,checks}:{text:compact(text),release:compact(release)})});
    }
    return {...summary,scope:o.set?"family":"file",analysis,results,archive};
  } finally {
    for (const input of inputs) input.viewer.dispose();
    if (engine) await engine.close();
  }
}

try {
  const o = parse();
  const data = await action(o);
  const json = JSON.stringify(data,(_,v)=>typeof v==="bigint"?String(v):v);
  if (o.json) {
    await writeFile(o.json,json+"\n",{flag:"wx",mode:0o600});
    console.log(JSON.stringify({json:o.json,bytes:Buffer.byteLength(json)+1,archive:data.archive}));
  } else console.log(json);
} catch (error) {
  console.log(JSON.stringify({type:"error",message:error.message}));
  process.exitCode = 1;
}
