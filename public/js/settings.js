export function initSettings({toast}){
  const input=document.querySelector("#serverUrl");
  const sameOriginDefault=["http:","https:"].includes(window.location.protocol)?window.location.origin:"";
  const saved=sessionStorage.getItem("h2v-server-url")||sameOriginDefault;
  input.value=saved;
  function getServerUrl(){return input.value.trim().replace(/\/+$/,"");}
  document.querySelector("#testServer").addEventListener("click",async()=>{
    const url=getServerUrl();if(!url){toast("Enter a backend URL first.");return;}
    const out=document.querySelector("#serverTestResult"),button=document.querySelector("#testServer");
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
    button.disabled=true;out.textContent="Checking server…";
    try{
      const response=await fetch(`${url}/api/health`,{cache:"no-store",signal:controller.signal});
      const data=await response.json();
      if(!response.ok||data.status!=="ok")throw new Error(data.error||"Server health check failed.");
      sessionStorage.setItem("h2v-server-url",url);
      out.textContent=`Connected · ${data.service} · v${data.version}`;
      document.querySelector("#statCloud").textContent="Online";
      document.querySelector("#cloudBadge").textContent="Cloud connected";
      document.querySelector("#cloudStatusText").textContent="Server health check passed";
      toast("Cloud server connected.");
    }catch(error){
      const message=error.name==="AbortError"?"Connection timed out after 10 seconds.":error.message;
      out.textContent=`Connection failed: ${message}`;
      document.querySelector("#statCloud").textContent="Offline";
      document.querySelector("#cloudBadge").textContent="Cloud not connected";
      document.querySelector("#cloudStatusText").textContent="Server unavailable";
      toast(message);
    }finally{clearTimeout(timer);button.disabled=false;}
  });
  function refreshCapabilities(){
    const mr=!!window.MediaRecorder;
    const caps=[
      ["Secure context (HTTPS / localhost)",!!window.isSecureContext],
      ["MediaRecorder",mr],
      ["Canvas captureStream",!!window.HTMLCanvasElement&&!!HTMLCanvasElement.prototype.captureStream],
      ["WebM VP8",mr&&MediaRecorder.isTypeSupported("video/webm;codecs=vp8")],
      ["WebM VP9",mr&&MediaRecorder.isTypeSupported("video/webm;codecs=vp9")],
      ["Web Audio API",!!(window.AudioContext||window.webkitAudioContext)],
      ["MediaStream",!!window.MediaStream],
      ["ZIP decompression", "DecompressionStream" in window]
    ];
    const deviceMemory=Number(navigator.deviceMemory);
    if(deviceMemory)caps.push(["Reported device memory",`${deviceMemory} GB`]);
    document.querySelector("#capabilityList").innerHTML=caps.map(([name,value])=>{
      const ok=typeof value==="boolean"?value:true;
      return `<div class="cap-row"><span>${name}</span><b style="color:${ok?"#45d6a0":"#e6b66c"}">${typeof value==="boolean"?(ok?"Available":"Not detected"):value}</b></div>`;
    }).join("");
    const url=getServerUrl();
    if(url)fetch(`${url}/api/health`,{cache:"no-store"}).then(async response=>{
      const data=await response.json();
      const online=response.ok&&data.status==="ok";
      document.querySelector("#statCloud").textContent=online?"Online":"Offline";
      document.querySelector("#cloudBadge").textContent=online?"Cloud connected":"Cloud not connected";
      document.querySelector("#cloudStatusText").textContent=online?"Server health check passed":"Server health check failed";
    }).catch(()=>{
      document.querySelector("#statCloud").textContent="Offline";
      document.querySelector("#cloudBadge").textContent="Cloud not connected";
      document.querySelector("#cloudStatusText").textContent="Server unavailable";
    });
  }
  return {getServerUrl,refreshCapabilities};
}
