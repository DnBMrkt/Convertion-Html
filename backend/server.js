import express from "express";
import helmet from "helmet";
import cors from "cors";
import multer from "multer";
import path from "node:path";
import fs from "node:fs/promises";
import {spawn} from "node:child_process";
import {chromium} from "playwright";
import {fileURLToPath} from "node:url";
import {v4 as uuid} from "uuid";
import {createRenderJob,getJob,cancelJob,cleanupJobs} from "./services/jobs.js";

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const app=express();
const PORT=Number(process.env.PORT||3000);
const MAX_UPLOAD=Number(process.env.MAX_UPLOAD_BYTES||50*1024*1024);
const upload=multer({storage:multer.memoryStorage(),preservePath:true,limits:{fileSize:MAX_UPLOAD,files:502,fields:10}});
app.disable("x-powered-by");
app.use(helmet({contentSecurityPolicy:false,crossOriginEmbedderPolicy:false}));
const origins=(process.env.ALLOWED_ORIGINS||"").split(",").map(s=>s.trim()).filter(Boolean);
app.use(cors({origin:origins.length?origins:false,methods:["GET","POST","DELETE"]}));
app.use(express.json({limit:"1mb"}));
app.use(express.static(path.join(__dirname,"../public"),{fallthrough:true}));

app.get("/api/health",async(req,res)=>{
  const [ffmpeg,ffprobe,browser]=await Promise.all([
    commandAvailable(process.env.FFMPEG_PATH||"ffmpeg"),
    commandAvailable(process.env.FFPROBE_PATH||"ffprobe"),
    fs.access(chromium.executablePath()).then(()=>true).catch(()=>false)
  ]);
  const ok=ffmpeg&&ffprobe&&browser;
  res.status(ok?200:503).json({service:"HTML2VIDEO STUDIO Renderer",version:"1.1.0",status:ok?"ok":"degraded",capabilities:{ffmpeg,ffprobe,playwrightChromium:browser}});
});
app.post("/api/render",upload.fields([{name:"files",maxCount:500},{name:"narration",maxCount:1},{name:"music",maxCount:1}]),async(req,res)=>{
  try{
    const projectFiles=req.files?.files||[];
    if(!projectFiles.length)return res.status(400).json({error:"No project files received."});
    const totalBytes=projectFiles.reduce((sum,f)=>sum+f.size,0)+["narration","music"].reduce((sum,key)=>sum+(req.files?.[key]?.[0]?.size||0),0);
    if(totalBytes>MAX_UPLOAD)throw new Error(`Upload exceeds the ${Math.round(MAX_UPLOAD/1048576)} MB server limit.`);
    const entry=String(req.body.entry||"");
    const config=JSON.parse(req.body.config||"{}");
    validateConfig(config);
    const files=projectFiles.map(f=>({name:f.originalname,buffer:f.buffer}));
    const audio={};
    for(const key of ["narration","music"]){
      const f=req.files?.[key]?.[0];
      if(f){
        const ext=path.extname(f.originalname).toLowerCase();
        if(![".mp3",".wav",".m4a",".ogg"].includes(ext))throw new Error(`Unsupported ${key} audio type.`);
        audio[key]={name:f.originalname,buffer:f.buffer,volume:Number(config.audioVolumes?.[key]??(key==="music"?0.35:1))};
      }
    }
    const jobId=uuid();
    const job=createRenderJob({jobId,files,entry,config,audio});
    res.status(202).json({jobId,status:job.status});
  }catch(e){res.status(400).json({error:e.message||"Invalid upload."});}
});
app.get("/api/jobs/:id",(req,res)=>{const job=getJob(req.params.id);if(!job)return res.status(404).json({error:"Job not found."});res.json(job.public());});
app.get("/api/jobs/:id/download",async(req,res)=>{
  const job=getJob(req.params.id);
  if(!job||job.status!=="completed"||!job.outputPath)return res.status(404).json({error:"Completed output not found."});
  res.download(job.outputPath,job.fileName);
});
app.delete("/api/jobs/:id",(req,res)=>{const ok=cancelJob(req.params.id);res.json({cancelled:ok});});
app.use((err,req,res,next)=>{
  if(err instanceof multer.MulterError)return res.status(413).json({error:`Upload rejected: ${err.message}`});
  console.error(err);res.status(500).json({error:"Internal server error."});
});
app.listen(PORT,"0.0.0.0",()=>console.log(`HTML2VIDEO STUDIO listening on ${PORT}`));
setInterval(()=>cleanupJobs(),60_000).unref();

function commandAvailable(command){
  return new Promise(resolve=>{
    const child=spawn(command,["-version"],{stdio:"ignore"});
    child.once("error",()=>resolve(false));child.once("close",code=>resolve(code===0));
  });
}
function validateConfig(c){
  if(![24,30,48,60].includes(Number(c.fps)))throw new Error("FPS must be 24, 30, 48 or 60.");
  if(!Number.isFinite(Number(c.duration))||c.duration<1||c.duration>120)throw new Error("Cloud duration must be 1–120 seconds.");
  if(!["480p","720p","1080p","1440p","4K"].includes(c.resolution))throw new Error("Unsupported resolution.");
  if(!["mp4","webm","webm-vp9"].includes(c.format))throw new Error("Unsupported output format.");
  if(!["original","16:9","9:16","1:1","4:3"].includes(c.aspect||"16:9"))throw new Error("Unsupported aspect ratio.");
  if(!Number.isFinite(Number(c.bitrate))||Number(c.bitrate)<1||Number(c.bitrate)>40)throw new Error("Bitrate must be 1–40 Mbps.");
}
