import {mkdir, writeFile, readFile} from "node:fs/promises";
import {join,resolve,sep} from "node:path";
import {pathToFileURL} from "node:url";
import {included, sha256, original} from "./lib/fontlab/engine.mjs";

export const engineDir = dir=>dir ? pathToFileURL(resolve(dir)+sep) : original;

// Never trust a replacement based on its name or version string alone.
export async function prepare(dir, download) {
  const files = [["worker.js",included.build,included.workerHash,1024*1024],
    ["engine.wasm",included.wasm,included.wasmHash,32*1024*1024]];
  if (download && !dir) throw Error("Specify a new --engine-dir for --download");
  const pair = [];
  for (const [file,path,expected,max] of files) {
    let bytes;
    if (download) {
      const url = new URL(path,"https://fonttools.github.io");
      const res = await fetch(url,{redirect:"error",credentials:"omit",signal:AbortSignal.timeout(60000)});
      if (!res.ok || !res.body) throw Error("Fontspector download: HTTP " + res.status);
      const chunks = [];
      let size = 0;
      for await (const chunk of res.body) {
        size += chunk.length;
        if (size > max) throw Error("Unexpected size for " + file);
        chunks.push(chunk);
      }
      bytes = Buffer.concat(chunks);
    } else bytes = await readFile(new URL(file,engineDir(dir)));
    if (sha256(bytes)!==expected) throw Error("Fontspector SHA-256: "+file);
    pair.push({file,bytes,sha256:expected});
  }
  if (download) {
    await mkdir(dir,{mode:0o700});
    for (const item of pair) await writeFile(join(dir,item.file),item.bytes,{mode:0o600,flag:"wx"});
  }
  return {version:included.version,files:pair.map(({file,sha256})=>({file,sha256})),downloaded:!!download};
}
