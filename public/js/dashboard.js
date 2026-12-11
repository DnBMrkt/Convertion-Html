export function initDashboard({state}){
  const recent=document.querySelector("#recentProjects");
  document.querySelectorAll(".nav-item").forEach(()=>{});
  window.addEventListener("h2v-project-loaded",e=>{
    const p=e.detail;
    recent.className="panel history-card";
    recent.innerHTML=`<span class="file-icon">HTML</span><div><b>${safe(p.name)}</b><small>Loaded in current session · ${p.files.length} files</small></div>`;
  });
}
function safe(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
