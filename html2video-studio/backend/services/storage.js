import fs from "node:fs/promises";
import path from "node:path";
const ALLOWED=/\.(html?|css|js|mjs|json|png|jpe?g|avif|svg|webp|gif|ico|mp3|wav|m4a|ogg|aac|flac|mp4|webm|mov|ogv|woff2?|ttf|otf)$/i;
export async function validateAndWriteFiles(root,files){
  let total=0;
  for(const f of files){
    const raw=String(f.name||"").replace(/\\/g,"/");
    if(raw.startsWith("/")||raw.includes("\0"))throw new Error("Unsafe file path.");
    const parts=raw.split("/");
    if(parts.some(p=>p===".."||p==="."||!p))throw new Error("ZIP path traversal rejected.");
    if(!ALLOWED.test(raw))continue;
    total+=f.buffer.length;if(total>100*1024*1024)throw new Error("Extracted project exceeds server limit.");
    const target=path.resolve(root,...parts);
    if(!target.startsWith(path.resolve(root)+path.sep))throw new Error("Invalid project path.");
    await fs.mkdir(path.dirname(target),{recursive:true});
    await fs.writeFile(target,f.buffer,{flag:"wx"});
  }
}
export function findEntry(root,entry){
  const clean=String(entry).replace(/\\/g,"/");
  if(clean.startsWith("/")||clean.split("/").some(p=>p===".."||p==="."||!p))throw new Error("Invalid HTML entry path.");
  const target=path.resolve(root,...clean.split("/"));
  if(!target.startsWith(path.resolve(root)+path.sep))throw new Error("Invalid entry path.");
  return target;
}
