// node render.mjs <port> <out.png> [views=az,el;az,el…] [focus=x,y,z,rayon_mm] [hide=regex] modele.glb
// node render.mjs <port> <out.png> … case=a.glb motherboard=b.glb cpu=c.glb ram=d.glb gpu=e.glb psu=f.glb   (assemblage par ancrages, comme scene.ts)
// count=cpu:2,ram:16,gpu:4,psu:2 remplit plusieurs emplacements ; pcie-switch=g.glb ajoute le switch PCIe d'un serveur
// az 0 = caméra en +Z, 90 = +X, -90 = -X, 180 = -Z ; el 90 = dessus. Ports : <port> (Chrome) et <port>+1000 (serveur). CHROME=chemin si Chrome est ailleurs.
import http from "node:http";import fs from "node:fs";import path from "node:path";import {spawn} from "node:child_process";import os from "node:os";
const [port,out,...args]=process.argv.slice(2);const P=+port,o={files:{},views:[[-35,20],[35,20],[145,25],[0,0],[-90,0],[0,90]]};
for(const a of args){const m=/^([\w-]+)=(.*)$/.exec(a);if(!m)o.files.model=path.resolve(a);else if(m[1]==="views")o.views=m[2].split(";").map(v=>v.split(",").map(Number));else if(m[1]==="focus")o.focus=m[2].split(",").map(Number);else if(m[1]==="hide")o.hide=m[2];else if(m[1]==="count")o.count=Object.fromEntries(m[2].split(",").map(v=>v.split(":")).map(([k,n])=>[k,+n]));else o.files[m[1]]=path.resolve(m[2]);}
const here=path.dirname(new URL(import.meta.url).pathname),three=path.join(here,"../../../../node_modules/three");
const srv=http.createServer((q,s)=>{const u=new URL(q.url,"http://x");let f=u.pathname==="/file"?u.searchParams.get("p"):u.pathname.startsWith("/three/")?path.join(three,u.pathname.slice(6)):path.join(here,"render.html");if(!fs.existsSync(f)){s.writeHead(404);return s.end()}s.writeHead(200,{"content-type":f.endsWith(".js")?"text/javascript":f.endsWith(".html")?"text/html":"application/octet-stream"});s.end(fs.readFileSync(f))}).listen(P+1000,"127.0.0.1");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"rend-"));
const ch=spawn(process.env.CHROME??"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",["--headless=new","--remote-debugging-port="+P,"--user-data-dir="+dir,"--no-first-run","--use-angle=metal","--window-size=1800,1400","about:blank"],{stdio:"ignore"});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let code=0;
try{let t;for(let i=0;i<60&&!t;i++){await sleep(250);try{t=(await(await fetch(`http://127.0.0.1:${P}/json`)).json()).find(x=>x.type==="page")}catch{}}
if(!t)throw Error("Chrome ne répond pas");const ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w=new Map;ws.onmessage=e=>{const m=JSON.parse(e.data);w.get(m.id)?.(m.result)};const send=(method,params={})=>new Promise(r=>{w.set(++id,r);ws.send(JSON.stringify({id,method,params}))});const ev=async x=>(await send("Runtime.evaluate",{expression:x,returnByValue:true})).result?.value;
await send("Page.navigate",{url:`http://127.0.0.1:${P+1000}/page.html#${encodeURIComponent(JSON.stringify(o))}`});let d;for(let i=0;i<160&&!d;i++){await sleep(250);d=await ev("window.done")}
console.log(d??"délai dépassé");if(!d?.startsWith("ok"))throw Error("rendu raté");const png=await ev("document.querySelector('canvas').toDataURL('image/png')");fs.writeFileSync(out,Buffer.from(png.split(",")[1],"base64"));console.log(path.resolve(out))}
catch(e){console.error(e.message);code=1}finally{ch.kill();srv.close();await sleep(400);fs.rmSync(dir,{recursive:true,force:true,maxRetries:5});process.exit(code)}
