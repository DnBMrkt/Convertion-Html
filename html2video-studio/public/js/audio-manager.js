export function initAudioManager({toast}){
  const tracks={narration:null,music:null};
  for(const [key,id,nameId] of [["narration","narrationInput","narrationName"],["music","musicInput","musicName"]]){
    const input=document.getElementById(id);
    input.addEventListener("change",()=>{const f=input.files[0];if(!f)return;if(f.size>30*1024*1024){toast("Audio file limit is 30 MB.");input.value="";return;}tracks[key]=f;document.getElementById(nameId).textContent=f.name;});
  }
  return {getFiles:()=>tracks,volumes:()=>({narration:Number(document.querySelector("#narrationVolume").value)/100,music:Number(document.querySelector("#musicVolume").value)/100})};
}
