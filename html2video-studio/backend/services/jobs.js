import fs from "node:fs/promises";
import {renderProject} from "./renderer.js";
const jobs=new Map();
export function createRenderJob(input){
  const job={id:input.jobId,status:"queued",progress:0,message:"Queued",created:Date.now(),startedAt:Date.now(),cancelled:false,outputPath:null,fileName:null,error:null,elapsed:0,public(){return {jobId:this.id,status:this.status,progress:this.progress,message:this.message,error:this.error,elapsed:this.status==="rendering"?Math.max(this.elapsed,Math.floor((Date.now()-this.startedAt)/1000)):this.elapsed,fileName:this.fileName,resolution:this.resolution,codec:this.codec,duration:this.duration,hasAudio:this.hasAudio};}};
  jobs.set(job.id,job);
  (async()=>{
    const started=Date.now();
    try{
      job.status="rendering";job.message="Preparing isolated browser context";
      const result=await renderProject(input,job);
      if(job.cancelled){if(result.outputPath)await fs.rm(result.outputPath,{force:true}).catch(()=>{});return;}
      job.outputPath=result.outputPath;job.fileName=result.fileName;job.codec=result.codec;job.resolution=result.resolution;job.duration=result.duration;job.hasAudio=result.hasAudio;
      job.progress=100;job.status="completed";job.message="Video encoded and validated";
    }catch(e){
      job.status=job.cancelled?"cancelled":"failed";
      job.error=job.cancelled?"Job cancelled":e.message;
      job.message=job.error;console.error("Render job failed",job.id,e);
    }finally{job.elapsed=Math.round((Date.now()-started)/1000);}
  })();
  return job;
}
export function getJob(id){return jobs.get(id);}
export function cancelJob(id){const j=jobs.get(id);if(!j||["completed","failed","cancelled"].includes(j.status))return false;j.cancelled=true;j.status="cancelled";j.message="Cancellation requested";return true;}
export async function cleanupJobs(){
  const cutoff=Date.now()-Number(process.env.JOB_TTL_MS||3600000);
  for(const [id,j] of jobs){if(j.created<cutoff){if(j.outputPath)await fs.rm(j.outputPath,{force:true}).catch(()=>{});jobs.delete(id);}}
}
