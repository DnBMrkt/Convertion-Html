import {spawn} from "node:child_process";
import fs from "node:fs/promises";

function volume(value,fallback=1){const n=Number(value);return Math.max(0,Math.min(2,Number.isFinite(n)?n:fallback));}

function run(command,args,{onProgress,duration}={}){
  return new Promise((resolve,reject)=>{
    const p=spawn(command,args,{stdio:["ignore","pipe","pipe"]});
    let err="",stdout="";
    p.stdout.on("data",chunk=>{
      stdout+=chunk.toString();
      const lines=stdout.split(/\r?\n/);stdout=lines.pop()||"";
      for(const line of lines){
        const [key,value]=line.split("=");
        if(key==="out_time_us"&&onProgress){
          const seconds=Number(value)/1e6;
          if(Number.isFinite(seconds)&&duration>0)onProgress(Math.min(99,seconds/duration*100));
        }
      }
    });
    p.stderr.on("data",d=>{err+=d.toString();if(err.length>12000)err=err.slice(-12000);});
    p.on("error",e=>reject(new Error(`${command} could not start: ${e.message}`)));
    p.on("close",code=>code===0?resolve(err):reject(new Error(`${command} exited with code ${code}: ${err.slice(-1600)}`)));
  });
}

export async function encodeVideo({input,output,config,audioInputs=[],startOffset=0,onProgress}){
  const fps=Math.max(1,Math.min(60,Number(config.fps)||30));
  const duration=Math.max(1,Math.min(120,Number(config.duration)||10));
  const bitrate=`${Math.max(1,Math.min(40,Number(config.bitrate)||8))}M`;
  const args=["-y","-i",input];
  if(Number(startOffset)>0.05)args.push("-vf",`trim=start=${Math.max(0,Number(startOffset))},setpts=PTS-STARTPTS`);
  for(const audio of audioInputs){
    if(!audio?.path)continue;
    args.push("-i",audio.path);
  }
  args.push("-map","0:v:0","-r",String(fps),"-t",String(duration));
  const tracks=audioInputs.filter(a=>a?.path);
  if(tracks.length===1){
    args.push("-map","1:a:0","-af",`volume=${volume(tracks[0].volume)}`);
  }else if(tracks.length>1){
    const filters=tracks.map((a,i)=>`[${i+1}:a:0]volume=${volume(a.volume)}[a${i}]`).join(";");
    args.push("-filter_complex",`${filters};${tracks.map((_,i)=>`[a${i}]`).join("")}amix=inputs=${tracks.length}:duration=longest:dropout_transition=2[aout]`,"-map","[aout]");
  }
  if(config.format==="mp4"){
    args.push("-c:v","libx264","-preset","veryfast","-pix_fmt","yuv420p","-b:v",bitrate,"-movflags","+faststart");
    if(tracks.length)args.push("-c:a","aac","-b:a","192k");
  }else if(config.format==="webm-vp9"){
    args.push("-c:v","libvpx-vp9","-deadline","realtime","-cpu-used","5","-b:v",bitrate);
    if(tracks.length)args.push("-c:a","libopus","-b:a","128k");
  }else{
    args.push("-c:v","libvpx","-deadline","realtime","-b:v",bitrate);
    if(tracks.length)args.push("-c:a","libopus","-b:a","128k");
  }
  args.push("-progress","pipe:1","-nostats",output);
  await run(process.env.FFMPEG_PATH||"ffmpeg",args,{onProgress,duration});
  const stat=await fs.stat(output);
  if(!stat.size)throw new Error("FFmpeg produced an empty output.");
  await validateVideoOutput(output,config.format);
  return stat;
}

export async function validateVideoOutput(file,format){
  const raw=await new Promise((resolve,reject)=>{
    const p=spawn(process.env.FFPROBE_PATH||"ffprobe",["-v","error","-show_entries","format=duration,size:stream=codec_type,width,height,codec_name","-of","json",file],{stdio:["ignore","pipe","pipe"]});
    let out="",err="";
    p.stdout.on("data",d=>out+=d.toString());
    p.stderr.on("data",d=>err+=d.toString());
    p.on("error",e=>reject(new Error(`ffprobe could not start: ${e.message}`)));
    p.on("close",code=>code===0?resolve(out):reject(new Error(`Video validation failed: ${err.slice(-1000)}`)));
  });
  const data=JSON.parse(raw),streams=data.streams||[],video=streams.find(s=>s.codec_type==="video");
  if(!video||!video.width||!video.height)throw new Error("Output validation failed: no decodable video stream.");
  const duration=Number(data.format?.duration);
  if(!Number.isFinite(duration)||duration<=0)throw new Error("Output validation failed: invalid video duration.");
  if(format==="mp4"&&video.codec_name!=="h264")throw new Error(`MP4 validation failed: expected H.264, received ${video.codec_name}.`);
  return {duration,width:video.width,height:video.height,videoCodec:video.codec_name,hasAudio:streams.some(s=>s.codec_type==="audio")};
}
