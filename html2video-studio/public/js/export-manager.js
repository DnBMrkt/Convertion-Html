export function initExportManager({state,toast,onExport}){
  let currentUrl=null;
  const history=[];
  async function show({blob,metadata}){
    if(!(blob instanceof Blob)||blob.size<=0)throw new Error("Output validation failed: video Blob is empty or invalid.");
    if(!metadata?.name)throw new Error("Output validation failed: filename is missing.");
    const url=URL.createObjectURL(blob);
    const video=document.querySelector("#outputVideo");
    try{
      await validatePlayable(video,url);
    }catch(error){URL.revokeObjectURL(url);throw error;}
    if(currentUrl){const old=history.find(item=>item.url===currentUrl);if(!old)URL.revokeObjectURL(currentUrl);}
    currentUrl=url;state.output={blob,metadata,url};
    document.querySelector("#downloadVideo").href=url;
    document.querySelector("#downloadVideo").download=metadata.name;
    document.querySelector("#exportMeta").textContent=`${metadata.name} · ${bytes(blob.size)} · ${video.videoWidth}×${video.videoHeight} · ${metadata.fps} FPS · ${metadata.codec} · ${metadata.engine}${metadata.hasAudio?" · audio track":" · no confirmed audio track"}`;
    document.querySelector("#exportResult").classList.remove("hidden");
    history.unshift({metadata,url});renderHistory();onExport();
  }
  function clear(){
    if(currentUrl)document.querySelector("#outputVideo").pause();
    if(currentUrl&&!history.some(item=>item.url===currentUrl))URL.revokeObjectURL(currentUrl);
    document.querySelector("#outputVideo").removeAttribute("src");
    document.querySelector("#outputVideo").load();
    document.querySelector("#exportResult").classList.add("hidden");
    state.output=null;currentUrl=null;
  }
  function clearHistory(){
    const urls=new Set(history.map(item=>item.url));
    for(const url of urls){if(url!==currentUrl)URL.revokeObjectURL(url);}
    history.length=0;renderHistory();
  }
  function renderHistory(){
    const list=document.querySelector("#historyList");
    if(!history.length){list.innerHTML='<div class="panel empty-state"><div class="empty-icon">◷</div><h3>No exports yet</h3><p>Completed exports will be listed here for this session.</p></div>';return;}
    list.innerHTML=history.map(h=>`<div class="panel history-card"><span class="file-icon">VIDEO</span><div><b>${safe(h.metadata.name)}</b><small>${bytes(h.metadata.size)} · ${safe(h.metadata.resolution)} · ${h.metadata.fps} FPS</small></div><a class="secondary-btn" href="${h.url}" download="${safe(h.metadata.name)}">Download</a></div>`).join("");
  }
  return {show,clear,clearHistory};
}
function validatePlayable(video,url){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(new Error("Output validation failed: browser could not read video metadata within 15 seconds.")),15000);
    const finish=error=>{
      clearTimeout(timer);video.removeEventListener("loadedmetadata",loaded);video.removeEventListener("error",failed);
      if(error)reject(error);else resolve();
    };
    const loaded=()=>{
      if(!Number.isFinite(video.duration)||video.duration<=0||!video.videoWidth||!video.videoHeight)return finish(new Error("Output validation failed: invalid duration or video dimensions."));
      finish();
    };
    const failed=()=>finish(new Error("Output validation failed: the generated video cannot be decoded by this browser."));
    video.addEventListener("loadedmetadata",loaded,{once:true});video.addEventListener("error",failed,{once:true});
    video.src=url;video.load();
  });
}
function bytes(n){return n<1048576?`${(n/1024).toFixed(1)} KB`:`${(n/1048576).toFixed(2)} MB`;}
function safe(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
