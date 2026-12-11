const MAX_LOCAL=100*1024*1024;
const ALLOWED=new Set(["html","htm","css","js","mjs","json","png","jpg","jpeg","avif","svg","webp","gif","ico","mp3","wav","m4a","ogg","aac","flac","mp4","webm","mov","ogv","woff","woff2","ttf","otf"]);
export function initUploader({onLoaded,onError}){
  const input=document.querySelector("#projectInput"),drop=document.querySelector("#dropZone");
  input.addEventListener("change",()=>{if(input.files[0])handle(input.files[0]);input.value="";});
  ["dragenter","dragover"].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.add("dragging");}));
  ["dragleave","drop"].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.remove("dragging");}));
  drop.addEventListener("drop",e=>{const f=e.dataTransfer.files[0];if(f)handle(f);});
  async function handle(file){
    try{
      if(file.size>MAX_LOCAL)throw new Error("Local upload limit is 100 MB. Use a smaller project or configure cloud rendering.");
      const ext=file.name.split(".").pop().toLowerCase();
      if(!["html","htm","zip"].includes(ext))throw new Error("Choose an .html, .htm or .zip project.");
      let files=[];
      if(ext==="zip")files=await extractZip(file);
      else files=[{path:file.name,blob:file,size:file.size,type:file.type||"text/html"}];
      const totalBytes=files.reduce((a,f)=>a+f.size,0);
      if(totalBytes>MAX_LOCAL)throw new Error("Extracted project exceeds the 100 MB local limit.");
      const htmlFiles=files.filter(f=>/\.(html|htm)$/i.test(f.path));
      if(!htmlFiles.length)throw new Error("No HTML entry point found in this project.");
      const entry=chooseEntry(htmlFiles);
      const project={name:file.name,files,totalBytes,entryPath:entry.path,entryBlob:entry.blob,sourceType:ext};
      project.fileMap=new Map(files.map(f=>[normalize(f.path),f]));
      await onLoaded(project);window.dispatchEvent(new CustomEvent("h2v-project-loaded",{detail:project}));
    }catch(e){onError(e.message);}
  }
  function clear(){document.querySelector("#projectFileRow").classList.add("hidden");document.querySelector("#analysisBox").classList.add("hidden");}
  return {clear};
}
function normalize(p){return p.replace(/\\/g,"/").replace(/^\/+/,"");}
function chooseEntry(files){return files.find(f=>normalize(f.path).toLowerCase()==="index.html")||files.find(f=>normalize(f.path).toLowerCase().endsWith("/index.html"))||files[0];}
async function extractZip(file){
  if(!("DecompressionStream" in window))throw new Error("This browser cannot extract ZIP projects locally. Upload an uncompressed HTML project or use Cloud Rendering.");
  // ZIP central directory parser. Uses browser-native deflate-raw support.
  const buf=await file.arrayBuffer(),view=new DataView(buf);let eocd=-1;
  for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-65558);i--){if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}}
  if(eocd<0)throw new Error("Invalid ZIP archive or unsupported ZIP layout.");
  const count=view.getUint16(eocd+10,true),cdOffset=view.getUint32(eocd+16,true);if(count>1000)throw new Error("ZIP contains too many entries (limit 1,000).");let pos=cdOffset,totalExpanded=0;const out=[];
  for(let n=0;n<count;n++){
    if(view.getUint32(pos,true)!==0x02014b50)throw new Error("Invalid ZIP directory.");
    const flags=view.getUint16(pos+8,true),method=view.getUint16(pos+10,true),compressed=view.getUint32(pos+20,true),size=view.getUint32(pos+24,true),nameLen=view.getUint16(pos+28,true),extraLen=view.getUint16(pos+30,true),commentLen=view.getUint16(pos+32,true),localOffset=view.getUint32(pos+42,true);
    const name=new TextDecoder().decode(new Uint8Array(buf,pos+46,nameLen));pos+=46+nameLen+extraLen+commentLen;
    if(flags&1)throw new Error("Encrypted ZIP archives are not supported.");
    if(name.endsWith("/"))continue;
    const path=normalize(name);
    if(path.startsWith("../")||path.includes("/../")||path.startsWith("/")||path.includes("\0"))throw new Error("ZIP contains an unsafe file path.");
    const ext=path.split(".").pop().toLowerCase();if(!ALLOWED.has(ext))continue;
    if(size>40*1024*1024)throw new Error(`File too large inside ZIP: ${path}`);
    totalExpanded+=size;if(totalExpanded>MAX_LOCAL)throw new Error("Expanded ZIP project exceeds the 100 MB limit.");
    const ln=view.getUint16(localOffset+26,true),le=view.getUint16(localOffset+28,true),start=localOffset+30+ln+le;
    const compressedData=new Uint8Array(buf,start,compressed);let data;
    if(method===0)data=compressedData;
    else if(method===8){const ds=new DecompressionStream("deflate-raw");data=new Uint8Array(await new Response(new Blob([compressedData]).stream().pipeThrough(ds)).arrayBuffer());}
    else throw new Error(`Unsupported ZIP compression method ${method} in ${path}.`);
    if(data.byteLength!==size)throw new Error(`ZIP size mismatch: ${path}`);
    out.push({path,blob:new Blob([data]),size:data.byteLength,type:mime(ext)});
  }
  if(!out.length)throw new Error("No supported project files were found in ZIP.");
  return out;
}
function mime(e){return ({html:"text/html",htm:"text/html",css:"text/css",js:"text/javascript",mjs:"text/javascript",json:"application/json",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",avif:"image/avif",ico:"image/x-icon",svg:"image/svg+xml",webp:"image/webp",gif:"image/gif",mp3:"audio/mpeg",wav:"audio/wav",m4a:"audio/mp4",ogg:"audio/ogg",aac:"audio/aac",flac:"audio/flac",mp4:"video/mp4",webm:"video/webm",mov:"video/quicktime",ogv:"video/ogg"})[e]||"application/octet-stream";}
