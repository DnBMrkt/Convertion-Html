export function analyzeProject(project){
  const names=project.files.map(f=>f.path.toLowerCase()),html=project.files.find(f=>f.path===project.entryPath);
  const textFiles=project.files.filter(f=>/\.(html|htm|js|mjs|css)$/i.test(f.path));
  const tech=new Set(),warnings=[];
  const inspect=async()=>{};
  const contentPromise=Promise.all(textFiles.slice(0,40).map(async f=>{try{return await f.blob.text()}catch{return""}}));
  // Initial synchronous classification uses file names; deeper scan is completed by the async enrichment below.
  if(names.some(n=>n.endsWith(".css")))tech.add("CSS");
  if(names.some(n=>n.endsWith(".js")||n.endsWith(".mjs")))tech.add("JavaScript");
  if(names.some(n=>/\.(png|jpe?g|svg|webp)$/.test(n)))tech.add("Image assets");
  if(names.some(n=>/\.(mp3|wav|m4a)$/.test(n)))tech.add("Audio assets");
  const promise=contentPromise.then(contents=>{
    const all=contents.join("\n");
    if(/<canvas/i.test(all))tech.add("Canvas 2D");
    if(/three(\.min)?\.js|THREE\.|WebGLRenderer/i.test(all))tech.add("Three.js / WebGL");
    if(/getContext\s*\(\s*["']webgl2?["']/i.test(all))tech.add("WebGL");
    if(/@keyframes|animation\s*:/i.test(all))tech.add("CSS animation");
    if(/<svg|animateTransform|requestAnimationFrame/i.test(all))tech.add(/requestAnimationFrame/.test(all)?"JavaScript animation loop":"SVG");
    if(/<audio|new Audio|AudioContext/i.test(all))tech.add("Web Audio / HTML audio");
    if(/<video|<canvas|<svg|<body/i.test(all))tech.add("HTML DOM");
    if(/https?:\/\//i.test(all))warnings.push("Project references external URLs. Offline preview may not load them; cloud jobs are network-restricted by default.");
    if(!tech.size)tech.add("HTML DOM");
    const canvas=tech.has("Canvas 2D"),webgl=tech.has("WebGL")||tech.has("Three.js / WebGL");
    const code=canvas&&!webgl?"local":(webgl?"local":"cloud");
    const classification=canvas&&!webgl?"LOCAL COMPATIBLE":(webgl?"LOCAL COMPATIBLE · VERIFY GPU":"CLOUD RECOMMENDED");
    return {technologies:[...tech],classification,recommendationCode:code,recommendation:canvas?"Canvas detected. Local mode will try recording the largest canvas directly; DOM/CSS overlays may not appear in the video.":"This project has no detected canvas. Use Cloud Rendering; Android browser screen capture is not required or used.",summary:`Detected ${tech.size} technology group(s). Detection is heuristic and does not guarantee compatibility.`,warnings};
  });
  // Provide an immediate conservative result; app refreshes when async scan resolves.
  const result={technologies:[...tech],classification:"ANALYZING PROJECT",recommendationCode:"cloud",recommendation:"Analyzing project content…",summary:"Scanning project files.",warnings};
  promise.then(r=>Object.assign(result,r));
  // The caller reads this object immediately; a lightweight fallback classification is retained.
  result.ready=promise;
  return result;
}
