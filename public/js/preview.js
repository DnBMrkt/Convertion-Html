export function initPreview({toast}){
  const frame=document.querySelector("#projectFrame"),stage=document.querySelector("#previewStage"),state=document.querySelector("#previewState");
  let project=null,urls=[],messageHandler=null,loadToken=0;
  const viewportSelect=document.querySelector("#viewportSelect");
  function applyViewport(){
    const [vw,vh]=String(viewportSelect?.value||"1280x720").split("x").map(Number);
    const rect=stage.getBoundingClientRect(),ratio=(vw||16)/(vh||9);
    let width=rect.width,height=width/ratio;
    if(height>rect.height){height=rect.height;width=height*ratio;}
    frame.style.width=`${Math.max(1,width)}px`;frame.style.height=`${Math.max(1,height)}px`;
  }
  viewportSelect?.addEventListener("change",applyViewport);
  window.addEventListener("resize",applyViewport);
  async function load(p){
    project=p;const token=++loadToken;
    urls.forEach(URL.revokeObjectURL);urls=[];
    const map=new Map();
    for(const file of p.files){const url=URL.createObjectURL(file.blob);urls.push(url);map.set(normalize(file.path),url);}
    for(const file of p.files.filter(item=>/\\.css$/i.test(item.path))){
      const key=normalize(file.path),css=await file.blob.text();
      const rewrittenCss=rewriteCss(css,dirname(key),map);
      const url=URL.createObjectURL(new Blob([rewrittenCss],{type:"text/css"}));urls.push(url);map.set(key,url);
    }
    const html=await p.entryBlob.text();
    if(token!==loadToken)return;
    const rewritten=rewriteReferences(html,dirname(p.entryPath),map);
    state.innerHTML='<i class="status-dot"></i> Loading preview';
    // Listen BEFORE assigning srcdoc. Inline scripts can throw while the iframe is
    // loading; the old order installed this listener only after onload and lost
    // precisely the errors needed to diagnose a frozen/blank animation.
    if(messageHandler)window.removeEventListener("message",messageHandler);
    messageHandler=e=>{
      if(e.source!==frame.contentWindow)return;
      if(e.data?.type==="h2v-error"){
        const w=document.querySelector("#projectWarnings");
        const message=String(e.data.message||"Unknown error").slice(0,500);
        w.textContent=`Project runtime error: ${message}`;
        state.innerHTML='<i class="status-dot muted"></i> Preview has a JavaScript error';
      }
      if(e.data?.type==="h2v-preview-ready"){
        state.innerHTML=`<i class="status-dot"></i> Preview ready · ${e.data.canvasCount} Canvas · ${e.data.audioContextCount} AudioContext`;
      }
    };
    window.addEventListener("message",messageHandler);
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error("Preview initialization timeout: HTML did not finish loading within 20 seconds.")),20000);
      frame.onload=()=>{clearTimeout(timer);state.innerHTML='<i class="status-dot"></i> Preview loaded';resolve();};
      frame.onerror=()=>{clearTimeout(timer);reject(new Error("Preview failed to load. Check the HTML entry file and its resources."));};
      frame.srcdoc=rewritten;frame.classList.remove("hidden");stage.querySelector(".preview-placeholder")?.classList.add("hidden");applyViewport();
    });
    frame.contentWindow.postMessage({type:"h2v-preview-ping"},"*");
  }
  function rewriteReferences(html,base,map){
    const doc=new DOMParser().parseFromString(html,"text/html");
    doc.querySelectorAll("*").forEach(el=>{
      for(const attr of ["src","href","poster"]){
        const value=el.getAttribute(attr);
        if(!value||/^(data:|blob:|https?:|#|\/\/|javascript:|mailto:)/i.test(value))continue;
        const clean=value.split("?")[0].split("#")[0];
        const path=normalize(join(base,clean));
        if(map.has(path))el.setAttribute(attr,map.get(path));
        else if(/\.(css|js|mjs|png|jpe?g|svg|webp|gif|mp3|wav|m4a|woff2?|ttf|otf)(\?|$)/i.test(value)){
          const warnings=document.querySelector("#projectWarnings");
          warnings.textContent=(warnings.textContent?warnings.textContent+" ":"")+`Missing local asset: ${value}.`;
        }
      }
    });
    doc.querySelectorAll("style").forEach(style=>{style.textContent=rewriteCss(style.textContent,base,map);});
    doc.querySelectorAll("[style]").forEach(el=>{el.setAttribute("style",rewriteCss(el.getAttribute("style")||"",base,map));});
    const reporter=doc.createElement("script");
    reporter.textContent=`
      (() => {
        const send=(type,extra={})=>parent.postMessage({type,...extra},"*");
        window.addEventListener("error",e=>send("h2v-error",{message:e.message||"Script or resource error"}));
        window.addEventListener("unhandledrejection",e=>send("h2v-error",{message:String(e.reason)}));
        window.__h2vAudioContexts=[];
        const NativeAC=window.AudioContext||window.webkitAudioContext;
        if(NativeAC&&!window.__h2vAudioPatched){
          try{
            class H2VAudioContext extends NativeAC{
              constructor(...args){super(...args);try{this.__h2vDestination=this.createMediaStreamDestination();window.__h2vAudioContexts.push(this)}catch{}}
            }
            window.AudioContext=H2VAudioContext;
            if(window.webkitAudioContext)window.webkitAudioContext=H2VAudioContext;
            const originalConnect=AudioNode.prototype.connect;
            AudioNode.prototype.connect=function(destination,...args){
              const result=originalConnect.call(this,destination,...args);
              if(destination===this.context.destination&&this.context.__h2vDestination){
                try{originalConnect.call(this,this.context.__h2vDestination)}catch{}
              }
              return result;
            };
            window.__h2vAudioPatched=true;
          }catch(error){send("h2v-error",{message:"Web Audio capture hook unavailable: "+error.message})}
        }
        let recorder=null,recordingStream=null,composite=null,raf=0,progressTimer=0,stopTimer=0,startedAt=0,stopped=false;
        const cleanup=()=>{
          stopped=true;if(raf)cancelAnimationFrame(raf);if(progressTimer)clearInterval(progressTimer);if(stopTimer)clearTimeout(stopTimer);
          try{recordingStream?.getTracks().forEach(t=>t.stop())}catch{}
          recordingStream=null;composite=null;
        };
        const stop=()=>{
          if(stopped)return;
          stopped=true;if(raf)cancelAnimationFrame(raf);if(progressTimer)clearInterval(progressTimer);if(stopTimer)clearTimeout(stopTimer);
          if(recorder&&recorder.state!=="inactive"){try{recorder.stop()}catch{cleanup();send("h2v-canvas-recorder-stopped")}}
          else{cleanup();send("h2v-canvas-recorder-stopped")}
        };
        window.addEventListener("message",async event=>{
          if(event.data?.type==="h2v-preview-ping"){
            const canvases=[...document.querySelectorAll("canvas")].filter(c=>c.width>0&&c.height>0);
            send("h2v-preview-ready",{canvasCount:canvases.length,audioContextCount:window.__h2vAudioContexts.length,ready:document.readyState==="complete"});
            return;
          }
          if(event.data?.type==="h2v-stop-canvas-recording"){stop();return}
          if(event.data?.type!=="h2v-start-canvas-recording")return;
          try{
            if(document.readyState!=="complete")await new Promise(resolve=>window.addEventListener("load",resolve,{once:true}));
            const canvases=[...document.querySelectorAll("canvas")].filter(c=>c.width>0&&c.height>0);
            if(!canvases.length)throw new Error("No active Canvas found. HTML/CSS-only projects require Cloud Rendering.");
            if(typeof HTMLCanvasElement.prototype.captureStream!=="function")throw new Error("Canvas captureStream() is not supported.");
            if(!window.MediaRecorder)throw new Error("MediaRecorder is not supported.");
            const width=Math.max(2,Number(event.data.width)||1280),height=Math.max(2,Number(event.data.height)||720);
            composite=document.createElement("canvas");composite.width=width;composite.height=height;
            const ctx=composite.getContext("2d",{alpha:false});
            if(!ctx)throw new Error("Unable to initialize the Canvas compositor.");
            const baseWidth=Math.max(1,window.innerWidth),baseHeight=Math.max(1,window.innerHeight);
            const draw=()=>{
              if(stopped)return;
              ctx.clearRect(0,0,width,height);
              const layers=[...document.querySelectorAll("canvas")].filter(c=>c.width>0&&c.height>0).map((canvas,index)=>{
                const rect=canvas.getBoundingClientRect(),style=getComputedStyle(canvas);
                return {canvas,index,rect,style,z:Number.parseInt(style.zIndex,10)||0};
              }).filter(x=>x.rect.width>0&&x.rect.height>0).sort((a,b)=>a.z-b.z||a.index-b.index);
              for(const layer of layers){
                const {canvas,rect,style}=layer;
                ctx.save();ctx.globalAlpha=Math.max(0,Math.min(1,Number(style.opacity)||1));
                if(style.filter&&style.filter!=="none")ctx.filter=style.filter;
                try{ctx.drawImage(canvas,rect.left/baseWidth*width,rect.top/baseHeight*height,rect.width/baseWidth*width,rect.height/baseHeight*height)}
                catch(error){ctx.restore();throw new Error("Canvas compositing failed (possibly a cross-origin/tainted Canvas): "+error.message)}
                ctx.restore();
              }
              raf=requestAnimationFrame(draw);
            };
            stopped=false;draw();
            const stream=composite.captureStream(Math.max(1,Math.min(60,Number(event.data.fps)||30)));
            if(!stream.getVideoTracks().length)throw new Error("Compositor did not produce a video track.");
            recordingStream=stream;
            const audioTracks=[];
            for(const audioContext of window.__h2vAudioContexts){
              try{
                if(audioContext.state==="suspended")await audioContext.resume();
                if(audioContext.__h2vDestination?.stream){
                  for(const track of audioContext.__h2vDestination.stream.getAudioTracks())audioTracks.push(track.clone());
                }
              }catch(error){throw new Error("AudioContext is blocked by browser autoplay policy. Tap Play inside the preview, then render again. "+error.message)}
            }
            for(const media of document.querySelectorAll("audio,video")){
              try{
                const capture=media.captureStream?.()||media.mozCaptureStream?.();
                if(capture)for(const track of capture.getAudioTracks())audioTracks.push(track.clone());
              }catch{}
            }
            for(const track of audioTracks)recordingStream.addTrack(track);
            const mime=event.data.mime||"video/webm";
            if(!MediaRecorder.isTypeSupported(mime))throw new Error("Selected codec is not supported by MediaRecorder.");
            recorder=new MediaRecorder(recordingStream,{mimeType:mime,videoBitsPerSecond:Number(event.data.bitrate)||8000000});
            recorder.addEventListener("dataavailable",e=>{if(e.data?.size)send("h2v-canvas-recorder-chunk",{blob:e.data})});
            recorder.addEventListener("error",e=>send("h2v-canvas-recorder-error",{error:e.error?.message||"MediaRecorder error"}),{once:true});
            recorder.addEventListener("stop",()=>{cleanup();recorder=null;send("h2v-canvas-recorder-stopped")},{once:true});
            const duration=Math.max(1,Math.min(300,Number(event.data.duration)||10));
            recorder.start(1000);startedAt=performance.now();
            send("h2v-canvas-recorder-started",{duration,audioTracks:audioTracks.length,canvasCount:canvases.length});
            progressTimer=setInterval(()=>{
              const elapsed=(performance.now()-startedAt)/1000;
              send("h2v-canvas-recorder-progress",{percent:Math.min(99,elapsed/duration*100),elapsed:Math.floor(elapsed),audioTracks:audioTracks.length,canvasCount:canvases.length});
              if(elapsed>=duration)stop();
            },250);
            stopTimer=setTimeout(stop,(duration+2)*1000);
          }catch(error){cleanup();send("h2v-canvas-recorder-error",{error:error.message||String(error)})}
        });
      })();`;
    if(!doc.head)doc.documentElement.insertBefore(doc.createElement("head"),doc.body||null);
    doc.head.insertBefore(reporter,doc.head.firstChild);
    return "<!doctype html>"+doc.documentElement.outerHTML;
  }
  function restart(){if(project)load(project).catch(e=>toast(e.message));else toast("Upload a project first.");}
  function fullscreen(){if(stage.requestFullscreen)stage.requestFullscreen().catch(()=>toast("Fullscreen is unavailable."));}
  function clear(){
    loadToken++;frame.srcdoc="";frame.classList.add("hidden");frame.style.width="100%";frame.style.height="100%";stage.querySelector(".preview-placeholder")?.classList.remove("hidden");
    state.innerHTML='<i class="status-dot muted"></i> Waiting for project';urls.forEach(URL.revokeObjectURL);urls=[];project=null;
    if(messageHandler)window.removeEventListener("message",messageHandler);messageHandler=null;
  }
  function frameWindow(){return frame.contentWindow;}
  return {load,restart,fullscreen,clear,frame:frameWindow};
}
function normalize(p){const a=[];for(const part of String(p).replace(/\\/g,"/").split("/")){if(!part||part===".")continue;if(part==="..")a.pop();else a.push(part)}return a.join("/")}
function dirname(p){const i=p.lastIndexOf("/");return i<0?"":p.slice(0,i)}
function join(a,b){return a?`${a}/${b}`:b}
function rewriteCss(css,base,map){
  return String(css).replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi,(match,quote,reference)=>{
    const ref=reference.trim();
    if(/^(data:|blob:|https?:|\/\/|#)/i.test(ref))return match;
    const clean=ref.split("?")[0].split("#")[0],key=normalize(join(base,clean));
    return map.has(key)?`url("${map.get(key)}")`:match;
  }).replace(/@import\s+(?:url\()?\s*(['"])([^'"]+)\1\s*\)?/gi,(match,quote,reference)=>{
    if(/^(data:|blob:|https?:|\/\/)/i.test(reference))return match;
    const key=normalize(join(base,reference.split("?")[0].split("#")[0]));
    return map.has(key)?`@import url("${map.get(key)}")`:match;
  });
}
