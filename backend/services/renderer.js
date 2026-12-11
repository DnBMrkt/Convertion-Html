import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {chromium} from "playwright";
import {encodeVideo,validateVideoOutput} from "./ffmpeg.js";
import {validateAndWriteFiles,findEntry} from "./storage.js";

const DIMENSIONS={"480p":[854,480],"720p":[1280,720],"1080p":[1920,1080],"1440p":[2560,1440],"4K":[3840,2160]};
export async function renderProject({jobId,files,audio={},entry,config},job){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"h2v-"));
  let browser,context;
  try{
    await validateAndWriteFiles(dir,files);
    const entryFile=findEntry(dir,entry);
    const [w0,h0]=DIMENSIONS[config.resolution]||DIMENSIONS["1080p"];
    let width=w0,height=h0;
    if(config.aspect==="9:16"){width=Math.min(w0,h0);height=Math.max(w0,h0);}
    else if(config.aspect==="1:1")width=height=Math.min(w0,h0);
    else if(config.aspect==="4:3"){width=Math.round(h0*4/3);height=h0;}
    else if(config.aspect==="original"){
      const source=Number(config.viewport?.split("x")[0])||16, sourceH=Number(config.viewport?.split("x")[1])||9;
      const ratio=source/sourceH;
      height=h0;width=Math.round(height*ratio);
    }
    width=Math.max(2,Math.min(3840,width+(width%2)));
    height=Math.max(2,Math.min(3840,height+(height%2)));
    const recordingDir=path.join(dir,"recording");await fs.mkdir(recordingDir);
    browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--disable-sync","--no-first-run"]});
    context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,recordVideo:{dir:recordingDir,size:{width,height}},acceptDownloads:false,javaScriptEnabled:true,serviceWorkers:"block"});
    const recordingStartedAt=performance.now();
    const page=await context.newPage();
    const projectOrigin="http://127.0.0.1:4173";
    await page.route("**/*",async route=>{
      const raw=route.request().url();
      if(raw.startsWith(projectOrigin+"/")){
        try{
          const requestUrl=new URL(raw);
          const relative=decodeURIComponent(requestUrl.pathname.replace(/^\/+/, ""));
          const requested=path.resolve(dir,...relative.split("/"));
          if(requested!==path.resolve(dir)&&!requested.startsWith(path.resolve(dir)+path.sep))return route.abort();
          const body=await fs.readFile(requested);
          return route.fulfill({status:200,body,contentType:contentType(requested)});
        }catch{return route.fulfill({status:404,body:"Project resource not found."});}
      }
      if(raw.startsWith("data:")||raw.startsWith("blob:"))return route.continue();
      return route.abort();
    });
    page.on("console",msg=>{if(msg.type()==="error")console.warn("Project console:",msg.text().slice(0,300));});
    page.on("pageerror",e=>console.warn("Project runtime error:",e.message.slice(0,300)));
    await fs.access(entryFile);
    const entryUrl=projectOrigin+"/"+String(entry).split("/").map(encodeURIComponent).join("/");
    await page.goto(entryUrl,{waitUntil:"load",timeout:30000});
    await page.evaluate(async()=>{await document.fonts?.ready;});
    await page.waitForTimeout(250);
    const startOffset=Math.max(0,(performance.now()-recordingStartedAt)/1000);
    const duration=Math.max(1,Math.min(120,Number(config.duration)||10));
    const start=Date.now(),totalFrames=Math.ceil(duration*(Number(config.fps)||30));
    while(Date.now()-start<duration*1000){
      if(job.cancelled)throw new Error("Job cancelled");
      const elapsed=(Date.now()-start)/1000;
      job.progress=Math.min(90,Math.round(elapsed/duration*90));
      job.elapsed=Math.floor(elapsed);
      job.message=`Capturing Chromium viewport · frame ${Math.min(totalFrames,Math.floor(elapsed*(Number(config.fps)||30)))}/${totalFrames}`;
      await page.waitForTimeout(150);
    }
    const video=page.video();
    await context.close();context=null;
    const webmPath=await video.path();
    const audioInputs=[];
    for(const [key,track] of Object.entries(audio||{})){
      if(!track?.buffer?.length)continue;
      const ext=path.extname(track.name||"").toLowerCase();
      if(![".mp3",".wav",".m4a",".ogg"].includes(ext))continue;
      const audioPath=path.join(dir,`audio-${key}${ext}`);
      await fs.writeFile(audioPath,track.buffer);
      audioInputs.push({path:audioPath,volume:track.volume});
    }
    const out=path.join(dir,`output.${config.format==="mp4"?"mp4":"webm"}`);
    job.message="Encoding and validating video with FFmpeg";
    await encodeVideo({input:webmPath,output:out,config,audioInputs,startOffset,onProgress:percent=>{
      job.progress=90+Math.round(percent*0.09);
      job.message=`FFmpeg encoding · ${Math.round(percent)}%`;
    }});
    const validation=await validateVideoOutput(out,config.format);
    if(audioInputs.length&&!validation.hasAudio)throw new Error("Output validation failed: uploaded audio was requested but no audio stream was encoded.");
    if(validation.duration<duration*0.9)throw new Error(`Output validation failed: video duration ${validation.duration.toFixed(2)}s is shorter than requested ${duration}s.`);
    const outputPath=path.join(os.tmpdir(),`h2v-${jobId}.${config.format==="mp4"?"mp4":"webm"}`);
    await fs.copyFile(out,outputPath);
    return {outputPath,fileName:`html2video-${jobId.slice(0,8)}.${config.format==="mp4"?"mp4":"webm"}`,codec:config.format==="mp4"?"H.264":(config.format==="webm-vp9"?"VP9":"VP8"),resolution:`${validation.width}×${validation.height}`,duration:validation.duration,hasAudio:validation.hasAudio};
  }finally{
    if(context)await context.close().catch(()=>{});
    if(browser)await browser.close().catch(()=>{});
    await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});
  }
}

function contentType(file){
  const ext=path.extname(file).toLowerCase();
  return ({".html":"text/html; charset=utf-8",".htm":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".avif":"image/avif",".webp":"image/webp",".gif":"image/gif",".ico":"image/x-icon",".mp3":"audio/mpeg",".wav":"audio/wav",".m4a":"audio/mp4",".ogg":"audio/ogg",".aac":"audio/aac",".flac":"audio/flac",".mp4":"video/mp4",".webm":"video/webm",".mov":"video/quicktime",".ogv":"video/ogg",".woff":"font/woff",".woff2":"font/woff2",".ttf":"font/ttf",".otf":"font/otf"})[ext]||"application/octet-stream";
}
