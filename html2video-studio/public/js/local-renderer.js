export class LocalRenderer {
  constructor({onProgress,onComplete,onError}){
    this.onProgress=onProgress;this.onComplete=onComplete;this.onError=onError;
    this.cancelled=false;this.frame=null;this.chunks=[];this.timer=null;this.timeout=null;this.onMessage=null;
    this.startResolve=null;this.startReject=null;this.completeResolve=null;this.completeReject=null;
  }
  async render({project,config,frame}){
    this.cancelled=false;this.chunks=[];this.frame=frame;
    try{
      if(!window.MediaRecorder)throw new Error("MediaRecorder is not supported in this browser.");
      if(!frame||typeof frame.postMessage!=="function")throw new Error("Preview is not ready. Reload the preview and try again.");
      if(!HTMLCanvasElement.prototype.captureStream)throw new Error("Canvas captureStream() is not supported by this browser.");
      if(config.format==="mp4")throw new Error("Local MP4 encoding is unavailable. Choose WebM or use the Cloud renderer.");
      const mime=chooseMime(config.format);
      if(!mime)throw new Error("No supported WebM codec was found by MediaRecorder.isTypeSupported().");
      const duration=Math.max(1,Math.min(300,Number(config.duration)||10));
      const fps=Math.max(1,Math.min(60,Number(config.fps)||30));
      const {width,height}=outputSize(config);
      let previewInfo=null,started=false,stopped=false,audioTrackCount=0;
      this.onMessage=event=>{
        if(event.source!==frame)return;
        const d=event.data||{};
        if(d.type==="h2v-preview-ready")previewInfo=d;
        if(d.type==="h2v-canvas-recorder-chunk"&&d.blob instanceof Blob&&d.blob.size)this.chunks.push(d.blob);
        if(d.type==="h2v-canvas-recorder-started"){started=true;audioTrackCount=Number(d.audioTracks)||0;this.startResolve?.();}
        if(d.type==="h2v-canvas-recorder-error"){
          const err=new Error(d.error||"Preview recorder failed.");
          this.startReject?.(err);this.completeReject?.(err);
        }
        if(d.type==="h2v-canvas-recorder-progress")this.onProgress({percent:Math.min(99,d.percent||0),elapsed:d.elapsed||0,message:`Recording ${d.canvasCount||0} Canvas layer(s) · audio ${d.audioTracks?"captured":"not detected"}`});
        if(d.type==="h2v-canvas-recorder-stopped"){stopped=true;this.completeResolve?.();}
      };
      window.addEventListener("message",this.onMessage);
      this.onProgress({percent:0,message:"Checking preview and browser capabilities…"});
      const until=performance.now()+20000;
      while(!previewInfo&&performance.now()<until){
        if(this.cancelled)throw new Error("Rendering cancelled.");
        frame.postMessage({type:"h2v-preview-ping"},"*");
        await delay(300);
      }
      if(!previewInfo)throw new Error("Preview initialization timeout: the iframe did not answer the handshake.");
      if(!previewInfo.canvasCount)throw new Error("No HTML Canvas was detected. Local mode records Canvas layers only; use Cloud Rendering for DOM/CSS-only projects.");
      const startedWait=new Promise((resolve,reject)=>{
        this.startResolve=resolve;this.startReject=reject;
        this.startTimeout=setTimeout(()=>reject(new Error("Encoder initialization timeout. Check Canvas captureStream and MediaRecorder support.")),20000);
      });
      const completed=new Promise((resolve,reject)=>{
        this.completeResolve=resolve;this.completeReject=reject;
        this.timeout=setTimeout(()=>reject(new Error("Rendering interrupted or timed out. Keep Chrome in the foreground and reduce duration/resolution.")),(duration+45)*1000);
      });
      completed.catch(()=>{});
      frame.postMessage({type:"h2v-start-canvas-recording",fps,mime,bitrate:Math.max(500000,Number(config.bitrate||8)*1000000),duration,width,height},"*");
      await startedWait;clearTimeout(this.startTimeout);
      if(!started)throw new Error("MediaRecorder did not confirm that recording started.");
      const start=performance.now();
      this.timer=setInterval(()=>{
        const elapsed=(performance.now()-start)/1000;
        this.onProgress({percent:Math.min(99,elapsed/duration*100),elapsed:Math.floor(elapsed),message:"Recording Canvas composition and available internal audio…"});
      },500);
      await completed;
      if(this.cancelled)throw new Error("Rendering cancelled.");
      const blob=new Blob(this.chunks,{type:mime});
      if(!blob.size)throw new Error("Invalid output Blob: recorder returned an empty file.");
      const baseName=String(project.name||"project").replace(/\.(zip|html?)$/i,"").replace(/[^\w.-]+/g,"-");
      const metadata={name:`${baseName}-export.webm`,size:blob.size,mime,codec:mime.includes("vp9")?"VP9":"VP8",fps,resolution:`${width}×${height}`,bitrate:config.bitrate,duration,hasAudio:audioTrackCount>0,engine:"Local multi-Canvas compositor + MediaRecorder"};
      await this.onComplete({blob,metadata});
      window.dispatchEvent(new Event("h2v-render-complete"));
    }catch(error){this.onError(error?.message||String(error));}
    finally{this.cleanup();}
  }
  stop(){try{this.frame?.postMessage({type:"h2v-stop-canvas-recording"},"*");}catch{}}
  cancel(){this.cancelled=true;this.stop();this.completeReject?.(new Error("Rendering cancelled."));this.startReject?.(new Error("Rendering cancelled."));}
  cleanup(){
    if(this.timer)clearInterval(this.timer);if(this.timeout)clearTimeout(this.timeout);if(this.startTimeout)clearTimeout(this.startTimeout);
    if(this.onMessage)window.removeEventListener("message",this.onMessage);
    this.timer=this.timeout=this.startTimeout=this.onMessage=null;this.frame=null;this.chunks=[];
    this.startResolve=this.startReject=this.completeResolve=this.completeReject=null;
  }
}
function chooseMime(format){
  const list=format==="webm-vp9"?["video/webm;codecs=vp9,opus","video/webm;codecs=vp9","video/webm;codecs=vp8,opus","video/webm"]:["video/webm;codecs=vp8,opus","video/webm;codecs=vp8","video/webm;codecs=vp9","video/webm"];
  return list.find(t=>MediaRecorder.isTypeSupported(t))||"";
}
function outputSize(c){
  const sizes={"480p":[854,480],"720p":[1280,720],"1080p":[1920,1080],"1440p":[2560,1440],"4K":[3840,2160]};
  let [w,h]=sizes[c.resolution]||sizes["1080p"];
  if(c.aspect==="9:16"){[w,h]=[Math.min(w,h),Math.max(w,h)];}
  else if(c.aspect==="1:1")w=h=Math.min(w,h);
  else if(c.aspect==="4:3")w=Math.round(h*4/3);
  else if(c.aspect==="original"){const [vw,vh]=String(c.viewport||"16x9").split("x").map(Number);w=Math.round(h*(vw||16)/(vh||9));}
  return {width:Math.min(3840,w+(w%2)),height:Math.min(3840,h+(h%2))};
}
function delay(ms){return new Promise(r=>setTimeout(r,ms));}
