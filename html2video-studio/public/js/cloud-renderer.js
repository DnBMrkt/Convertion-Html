export class CloudRenderer{
  constructor({getBaseUrl,onProgress,onComplete,onError}){this.getBaseUrl=getBaseUrl;this.onProgress=onProgress;this.onComplete=onComplete;this.onError=onError;this.controller=null;this.jobId=null;}
  async render({project,config}){
    const base=this.getBaseUrl();if(!base)throw new Error("Cloud server URL is not configured.");
    this.controller=new AbortController();this.jobId=null;
    try{
      const form=new FormData();
      for(const f of project.files)form.append("files",f.blob,f.path);
      form.append("entry",project.entryPath);
      form.append("config",JSON.stringify({...config,audioVolumes:config.audioVolumes||{narration:1,music:0.35}}));
      if(config.audio?.narration)form.append("narration",config.audio.narration,config.audio.narration.name);
      if(config.audio?.music)form.append("music",config.audio.music,config.audio.music.name);
      this.onProgress({percent:null,message:"Uploading project and selected audio to your rendering server…"});
      const response=await fetch(`${base}/api/render`,{method:"POST",body:form,signal:this.controller.signal});
      const created=await parseResponse(response);
      if(!response.ok)throw new Error(created.error||`Cloud upload failed (${response.status}).`);
      if(!created.jobId)throw new Error("Cloud server returned no job ID.");
      this.jobId=created.jobId;
      while(true){
        if(this.controller.signal.aborted)throw new Error("Rendering cancelled.");
        await delay(1100);
        const statusResponse=await fetch(`${base}/api/jobs/${encodeURIComponent(this.jobId)}`,{signal:this.controller.signal,cache:"no-store"});
        const status=await parseResponse(statusResponse);
        if(!statusResponse.ok)throw new Error(status.error||"Unable to read cloud job status.");
        this.onProgress({percent:status.progress??null,elapsed:status.elapsed,message:status.message||status.status});
        if(status.status==="failed")throw new Error(status.error||"Cloud rendering failed.");
        if(status.status==="cancelled")throw new Error("Cloud job was cancelled.");
        if(status.status!=="completed")continue;
        const videoResponse=await fetch(`${base}/api/jobs/${encodeURIComponent(this.jobId)}/download`,{signal:this.controller.signal});
        if(!videoResponse.ok)throw new Error("Cloud server completed the job but video download failed.");
        const blob=await videoResponse.blob();
        if(!blob.size)throw new Error("Cloud server returned an empty video file.");
        const extension=config.format==="mp4"?"mp4":"webm";
        const metadata={name:status.fileName||`html2video-export.${extension}`,size:blob.size,mime:blob.type||`video/${extension}`,codec:status.codec||"Unknown",fps:config.fps,resolution:status.resolution||config.resolution,bitrate:config.bitrate,duration:status.duration||config.duration,hasAudio:!!status.hasAudio,engine:"Cloud Chromium + FFmpeg"};
        await this.onComplete({blob,metadata});
        window.dispatchEvent(new Event("h2v-render-complete"));
        return;
      }
    }catch(e){if(e.name!=="AbortError")this.onError(e.message||String(e));}
  }
  async cancel(){
    this.controller?.abort();
    if(this.jobId){try{await fetch(`${this.getBaseUrl()}/api/jobs/${encodeURIComponent(this.jobId)}`,{method:"DELETE"});}catch{}}
    this.jobId=null;
  }
}
async function parseResponse(r){try{return await r.json()}catch{return{}}}
function delay(ms){return new Promise(r=>setTimeout(r,ms))}
