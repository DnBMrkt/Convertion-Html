import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {encodeVideo,validateVideoOutput} from "../services/ffmpeg.js";

const available=spawnSync("ffmpeg",["-version"],{stdio:"ignore"}).status===0&&spawnSync("ffprobe",["-version"],{stdio:"ignore"}).status===0;

test("FFmpeg encodes valid MP4/WebM outputs and mixes uploaded audio", {skip:!available&&"FFmpeg/FFprobe not installed"}, async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"h2v-test-"));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const input=path.join(dir,"source.mp4"),audio=path.join(dir,"tone.wav");
  const source=spawnSync("ffmpeg",["-y","-v","error","-f","lavfi","-i","testsrc2=size=320x240:rate=30","-t","2","-c:v","libx264","-pix_fmt","yuv420p",input]);
  assert.equal(source.status,0,"test video source should be generated");
  const tone=spawnSync("ffmpeg",["-y","-v","error","-f","lavfi","-i","sine=frequency=440:duration=2","-c:a","pcm_s16le",audio]);
  assert.equal(tone.status,0,"test audio source should be generated");
  for(const format of ["mp4","webm","webm-vp9"]){
    const output=path.join(dir,`output-${format}.${format==="mp4"?"mp4":"webm"}`);
    await encodeVideo({input,output,config:{fps:30,duration:2,bitrate:2,format},audioInputs:[{path:audio,volume:0.6}]});
    const result=await validateVideoOutput(output,format);
    assert.ok(result.width>0&&result.height>0);
    assert.ok(result.duration>0);
    assert.equal(result.hasAudio,true);
    if(format==="mp4")assert.equal(result.videoCodec,"h264");
    if(format==="webm")assert.equal(result.videoCodec,"vp8");
    if(format==="webm-vp9")assert.equal(result.videoCodec,"vp9");
  }
});
