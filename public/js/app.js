import { initDashboard } from "./dashboard.js";
import { initUploader } from "./uploader.js";
import { initPreview } from "./preview.js";
import { analyzeProject } from "./analyzer.js";
import { LocalRenderer } from "./local-renderer.js";
import { CloudRenderer } from "./cloud-renderer.js";
import { initAudioManager } from "./audio-manager.js";
import { initExportManager } from "./export-manager.js";
import { initSettings } from "./settings.js";

const $ = (s) => document.querySelector(s);
const state = { project:null, analysis:null, output:null, exportCount:0, projectsLoaded:0, audio:null, activeJob:null };
const toast = (message) => { const el=$("#toast"); el.textContent=message; el.classList.add("show"); clearTimeout(toast.timer); toast.timer=setTimeout(()=>el.classList.remove("show"),2600); };
window.addEventListener("error", e => console.error("Studio error:", e.message));

function navigate(view) {
  document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id===`view-${view}`));
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
  $("#pageTitle").textContent=({dashboard:"Dashboard",converter:"Converter",queue:"Rendering Queue",history:"Export History",settings:"Settings"})[view]||"Dashboard";
  $("#sidebar").classList.remove("open");
}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.view)));
document.querySelectorAll("[data-goto]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.goto)));
$("#menuBtn").addEventListener("click",()=>$("#sidebar").classList.toggle("open"));
$("#newProjectBtn").addEventListener("click",()=>navigate("converter"));
$("#heroStart").addEventListener("click",()=>navigate("converter"));

const preview = initPreview({toast});
const uploader = initUploader({
  onLoaded: async project => {
    state.project=project; state.projectsLoaded++;
    state.analysis=analyzeProject(project);
    await state.analysis.ready;
    $("#statProjects").textContent=state.projectsLoaded;
    $("#projectName").textContent=project.name;
    $("#projectMeta").textContent=`${project.files.length} file(s) · ${formatBytes(project.totalBytes)}`;
    $("#projectFileRow").classList.remove("hidden");
    $("#renderBtn").disabled=false;
    $("#analysisBox").classList.remove("hidden");
    $("#analysisBox").innerHTML=`<strong>${state.analysis.classification}</strong><div>${state.analysis.summary}</div><div class="analysis-tags">${state.analysis.technologies.map(t=>`<span>${escapeHtml(t)}</span>`).join("")}</div>`;
    $("#engineHint").textContent=state.analysis.recommendation;
    $("#projectWarnings").textContent=state.analysis.warnings.join(" · ");
    await preview.load(project);
    toast("Project imported and analyzed.");
  },
  onError: toast
});
$("#removeProject").addEventListener("click",()=>{uploader.clear();state.project=null;state.analysis=null;$("#projectFileRow").classList.add("hidden");$("#analysisBox").classList.add("hidden");$("#renderBtn").disabled=true;preview.clear();});

const audioManager=initAudioManager({toast});
const settings=initSettings({toast});
const exportManager=initExportManager({state,toast,onExport:()=>{state.exportCount++;$("#statExports").textContent=state.exportCount;}});
const localRenderer=new LocalRenderer({onProgress:updateProgress,onComplete:exportManager.show,onError:failRender});
const cloudRenderer=new CloudRenderer({getBaseUrl:settings.getServerUrl,onProgress:updateProgress,onComplete:exportManager.show,onError:failRender});

$("#previewRestart").addEventListener("click",()=>preview.restart());
$("#previewFullscreen").addEventListener("click",()=>preview.fullscreen());
$("#renderBtn").addEventListener("click",startRender);
$("#cancelRender").addEventListener("click",()=>{localRenderer.cancel();cloudRenderer.cancel();setStatus("Cancelling","Stopping the active renderer…");});

async function startRender(){
  if(!state.project)return;
  const config={resolution:$("#resolution").value,fps:Number($("#fps").value),aspect:$("#aspect").value,format:$("#format").value,duration:Math.max(1,Math.min(300,Number($("#duration").value)||10)),bitrate:Number($("#bitrate").value),viewport:$("#viewportSelect").value,audio:audioManager.getFiles(),audioVolumes:audioManager.volumes()};
  const chosen=document.querySelector('input[name="engine"]:checked').value;
  let engine=chosen;
  if(engine==="auto")engine=state.analysis.recommendationCode;
  if(engine==="cloud"&&!settings.getServerUrl()){toast("Configure a cloud server in Settings first.");return;}
  if(engine==="cloud"&&config.duration>120){toast("Cloud Rendering currently supports up to 120 seconds per job. Reduce duration or use Local Canvas mode.");return;}
  if(engine==="local"&&config.format==="mp4"){toast("MP4 encoding requires Cloud Rendering. Choose WebM for Local.");return;}
  $("#exportResult").classList.add("hidden");$("#renderBtn").disabled=true;$("#cancelRender").classList.remove("hidden");setStatus("Preparing",`Starting ${engine} renderer…`);
  state.activeJob=engine;
  try{
    if(engine==="local")await localRenderer.render({project:state.project,config,frame:preview.frame()});
    else await cloudRenderer.render({project:state.project,config});
  }catch(e){failRender(e.message||String(e));}
}
function updateProgress(p){$("#renderPercent").textContent=p.percent==null?"Working":`${Math.round(p.percent)}%`;if(p.percent!=null)$("#progressBar").style.width=`${p.percent}%`;$("#renderElapsed").textContent=p.elapsed?`Elapsed ${p.elapsed}s`:"";if(p.message)$("#renderMessage").textContent=p.message;}
function setStatus(status,message){const complete=status==="Completed";$("#renderStatus").textContent=status;$("#renderMessage").textContent=message;$("#renderPercent").textContent=complete?"100%":"0%";$("#progressBar").style.width=complete?"100%":"0%";$("#renderEngine").textContent=`Engine ${state.activeJob||"—"}`;}
function failRender(message){$("#renderBtn").disabled=!state.project;$("#cancelRender").classList.add("hidden");const cancelled=/cancel/i.test(message);setStatus(cancelled?"Cancelled":"Failed",message);state.activeJob=null;toast(message);}
window.addEventListener("h2v-render-complete",()=>{$("#renderBtn").disabled=false;$("#cancelRender").classList.add("hidden");setStatus("Completed","Video encoded, decoded and validated successfully.");state.activeJob=null;});
$("#clearExport").addEventListener("click",exportManager.clear);
$("#clearHistory").addEventListener("click",exportManager.clearHistory);
initDashboard({state});
settings.refreshCapabilities();
function formatBytes(n){if(n<1024)return `${n} B`;if(n<1048576)return `${(n/1024).toFixed(1)} KB`;return `${(n/1048576).toFixed(1)} MB`;}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
