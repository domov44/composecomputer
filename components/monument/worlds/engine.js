import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { PLACES } from "./places";

function disposeObjects(root) {
  const resources = new Set();
  root.traverse(node => {
    if (node.geometry) resources.add(node.geometry);
    if (node.isInstancedMesh || node.isLight) resources.add(node);
    if (node.material) for (const material of [node.material].flat()) {
      resources.add(material);
      for (const value of Object.values(material)) {
        if (value?.isTexture && !value.isRenderTargetTexture) resources.add(value);
      }
    }
  });
  for (const resource of resources) resource.dispose?.();
}

export async function build({canvas, veil, hero, list, src, signal, initial, paused, onError}) {
  const {scene: model} = await new GLTFLoader().loadAsync(src);
  if(signal.aborted){disposeObjects(model);return;}
  let cur = initial, calm = paused;
  const targets = [];
  const R = new T.WebGLRenderer({canvas, antialias:true});
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.toneMapping = T.NeutralToneMapping;
  const phone = Math.min(innerWidth, innerHeight) < 600;
  const V = (x,y,z) => new T.Vector3(x,y,z), C = c => new T.Color(c), PI = Math.PI;
  const mix = (a,b,k) => a + (b - a) * k, step = (a,b,x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let seed = 11; const rnd = (a = 1, b) => { seed = seed * 16807 % 2147483647; const r = seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };
  const pickOf = a => a[Math.floor(rnd(a.length))];
  /* ===== reflets : un ciel de studio que le soleil fait tourner ===== */
  const pm = new T.PMREMGenerator(R);
  const envOf = (low, high, sun) => {
    const s = new T.Scene(); s.background = C(low);
    const b = (c,f,x,y,z,w,h) => { const m = new T.Mesh(new T.PlaneGeometry(w,h), new T.MeshBasicMaterial({color:C(c).multiplyScalar(f), side:T.DoubleSide})); m.position.set(x,y,z); m.lookAt(0,0,0); s.add(m); };
    b(high,1.6,0,9,2,16,12); b(sun,16,.6,2.2,7,1.1,4.6); b(sun,5,-3.6,2,6,.8,6); b(high,3,6,2,2,2,7); b(high,2,-7,1,0,2,8);
    const target = pm.fromScene(s, .025);
    targets.push(target);
    disposeObjects(s);
    return target.texture;
  };

  /* ===== ciel commun : jour, couchant, nuit ===== */
  const NOISE = `float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;
  const SKYF = `varying vec3 d; uniform vec3 hor,zen,sc,sun; uniform float night,cloud,t,vis,air; ${NOISE}
    void main(){ vec3 r=normalize(d); float h=max(r.y,0.); vec3 c=mix(hor,zen,pow(smoothstep(0.,.5,h),.5));
      float s=max(dot(r,sun),0.); c+=sc*((pow(s,7.)*.16+pow(s,80.)*.2)*air+pow(s,700.)*.7)*vis;
      vec2 q=r.xz/(h+.09); float cl=smoothstep(.5,.86,fbm(q*vec2(.55,.9)+vec2(t*.012,0.)))*smoothstep(.015,.14,h)*cloud;
      vec3 cc=mix(mix(hor,vec3(1.),.45),sc,.35*pow(s,3.)*vis+.08); cc=mix(cc,mix(zen,hor,.5)*1.5,night); c=mix(c,cc,cl*.75);
      c+=sc*smoothstep(.99935,.9996,s)*9.*vis;
      vec2 g=vec2(atan(r.x,-r.z)*160.,asin(r.y)*160.), id=floor(g); float k=h1(id); vec2 o=fract(g)-.5-(vec2(h1(id+3.),h1(id+9.))-.5)*.6;
      c+=vec3(.9,.95,1.)*step(.965,k)*smoothstep(.13,.0,length(o))*(k-.955)*34.*night*smoothstep(.0,.15,h)*(1.-cl);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;

  /* ===== atelier d'un lieu ===== */
  const std = (c, o = {}) => new T.MeshStandardMaterial({color:c, roughness:.85, ...o});
  const G = {box:new T.BoxGeometry(1,1,1), cyl:new T.CylinderGeometry(1,1,1,20), cone:new T.ConeGeometry(1,1,20), sph:new T.SphereGeometry(1,24,16), ico:new T.IcosahedronGeometry(1,1), cap:new T.CapsuleGeometry(1,2,4,8)};
  function makePlace(p, o) {
    const s = new T.Scene(), w = {s, p, tick:[], lamps:[], targets:[], o};
    const cache = new Map(), mat = (c, x) => { const k = c + JSON.stringify(x || '', (n, v) => v?.isTexture ? v.id : v); if (!cache.has(k)) cache.set(k, std(c, x)); return cache.get(k); };
    /* pose un volume : forme, couleur, position, taille, rotation */
    w.put = (g, c, pos, size, rot = [0,0,0], x, to = s) => { const m = new T.Mesh(typeof g === 'string' ? G[g] : g, c.isMaterial ? c : mat(c, x)); m.position.set(...pos); Array.isArray(size) ? m.scale.set(...size) : m.scale.setScalar(size); m.rotation.set(...rot); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
    /* lampe : éteinte le jour, allumée la nuit */
    w.lamp = (c, k = 3) => { const m = std(c, {emissive:C(c), emissiveIntensity:0}); w.lamps.push([m, k]); return m; };
    w.many = (g, m, n, f) => { const q = new T.InstancedMesh(typeof g === 'string' ? G[g] : g, m, n), M = new T.Object3D(); for (let i = 0; i < n; i++) { M.rotation.set(0,0,0); M.scale.setScalar(1); const c = f(M, i); M.updateMatrix(); q.setMatrixAt(i, M.matrix); if (c !== undefined) q.setColorAt(i, C(c)); } q.castShadow = q.receiveShadow = true; q.frustumCulled = false; s.add(q); return q; };

    /* ciel */
    w.sky = {hor:{value:C(0)}, zen:{value:C(0)}, sc:{value:C(0)}, sun:{value:V(0,1,0)}, night:{value:0}, cloud:{value:o.cloud ?? .6}, t:{value:0}, vis:{value:1}, air:{value:o.moon ? .06 : 1}};
    w.dome = new T.Mesh(new T.SphereGeometry(500,48,32), new T.ShaderMaterial({side:T.BackSide, depthWrite:false, fog:false, uniforms:w.sky, vertexShader:'varying vec3 d; void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader:SKYF})); w.dome.renderOrder = -1; s.add(w.dome);
    s.fog = new T.Fog(0xffffff, o.fog[0], o.fog[1]);

    /* lumières */
    const sun = w.sun = new T.DirectionalLight(0xffffff, 4); sun.castShadow = true; Object.assign(sun.shadow.camera, {left:-9,right:9,top:9,bottom:-7,near:1,far:60}); sun.shadow.mapSize.setScalar(phone ? 1024 : 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .015; sun.shadow.radius = o.hard ? 1 : 3; s.add(sun);
    w.glint = new T.DirectionalLight(0xffffff, 1); w.moon = new T.DirectionalLight(0x9fc0ff, 0); w.moon.position.set(-4,7,5); w.hemi = new T.HemisphereLight(0xffffff, 0xffffff, 1); s.add(w.glint, w.moon, w.hemi);
    const base = o.base || 0;
    w.inner = new T.SpotLight(o.glow, 0, 14, 1.25, .8, 1.4); w.inner.position.set(0, base + 1.3, .55); w.inner.target.position.set(0, 0, 4.2); w.inner.castShadow = true; w.inner.shadow.mapSize.setScalar(1024); w.inner.shadow.bias = -.002; w.inner.shadow.camera.near = .15; s.add(w.inner, w.inner.target);
    w.halo = [[-.9,2.2],[.9,.75]].map(([x,y]) => { const l = new T.PointLight(o.glow, 0, 7, 1.6); l.position.set(x, base + y, .7); s.add(l); return l; });

    /* la carte, debout, immobile */
    w.env = envOf(o.moon ? 0x1a1e26 : C(o.set[0]).lerp(C(0x8b97a3), .72), o.moon ? 0x6f7f96 : o.noon[0], 0xfff4e2);

    const hold = w.hold = new T.Group();
    hold.rotation.y = o.yaw ?? -.42;
    hold.position.y = base + 1.47;
    const inner = model.clone(true);
    const box = new T.Box3().setFromObject(inner,true);
    const size = box.getSize(new T.Vector3());
    if(size.x > size.y) inner.rotation.z = PI/2;
    box.setFromObject(inner,true);
    inner.position.sub(box.getCenter(new T.Vector3()));
    hold.scale.setScalar(3.1 / Math.max(.001,box.getSize(size).y));
    hold.add(inner);
    s.add(hold);
    w.fans = [];
    const materials = new Map();
    function shade(source){
      if(materials.has(source))return materials.get(source);
      const m = source.clone();
      m.envMap = w.env;
      m.roughness = Math.max(.16,source.roughness*.85);
      m.side = T.DoubleSide;
      if(["Light","Fins","Cavity"].includes(m.name)) m.emissive.set(o.glow);
      materials.set(source,m);
      return m;
    }
    inner.traverse(node=>{
      if(node.name.startsWith("Fan") && !node.parent?.name.startsWith("Fan")) w.fans.push(node);
      if(!node.isMesh)return;
      node.castShadow = node.receiveShadow = true;
      node.material = Array.isArray(node.material) ? node.material.map(shade) : shade(node.material);
    });
    w.mats = [...materials.values()];

    /* rayon qui monte de la carte, la nuit */
    w.beamU = {a:{value:0}, c:{value:C(o.glow)}};
    if (!o.noBeam) { const b = new T.Mesh(new T.CylinderGeometry(1.5,.34,14,40,1,true), new T.ShaderMaterial({uniforms:w.beamU, transparent:true, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending, vertexShader:'varying float y; varying vec3 n; varying vec3 v; void main(){y=uv.y;vec4 m=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-m.xyz;gl_Position=projectionMatrix*m;}', fragmentShader:'varying float y; varying vec3 n; varying vec3 v; uniform float a; uniform vec3 c; void main(){float f=pow(abs(dot(normalize(n),normalize(v))),2.2);gl_FragColor=vec4(c*a*f*pow(1.-y,1.7)*.42,1.);}'})); b.position.set(0, base + 3.0 + 6.9, 0); b.scale.z = .5; s.add(b); }
    w.h = o.height || (() => 0);
    return w;
  }

  /* fils de lumière : de la carte vers chacun */
  function threads(w) {
    const Q = phone ? 26 : 46, tg = w.targets.filter((_, i) => w.targets.length < 70 || i % 2 === 0), N = tg.length * Q, A = new Float32Array(N*3), B = new Float32Array(N*3), D = new Float32Array(N*2), y0 = (w.o.base || 0);
    tg.forEach((t, j) => { const sy = y0 + pickOf([.75,2.2]) + rnd(-.25,.25), sx = rnd(-.3,.3), sd = rnd(), ph = rnd(); for (let q = 0; q < Q; q++) { const i = j*Q+q; A.set([sx, sy, .25], i*3); B.set(t, i*3); D[i*2] = ph - q/Q*.42; D[i*2+1] = Math.floor(q/Q*100) + sd*.99; } });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(A,3)); g.setAttribute('b', new T.BufferAttribute(B,3)); g.setAttribute('d', new T.BufferAttribute(D,2));
    const u = w.th = {t:{value:0}, a:{value:0}, px:{value:1}, c:{value:C(w.o.glow)}};
    const m = new T.Points(g, new T.ShaderMaterial({uniforms:u, transparent:true, depthWrite:false, blending:T.AdditiveBlending, vertexShader:`attribute vec3 b; attribute vec2 d; uniform float t,px; varying float k;
      void main(){float sd=fract(d.y), tail=1.-floor(d.y)/100.; float f=fract(d.x+t*(.10+sd*.05)); vec3 p=mix(position,b,f); p.y+=sin(f*3.1416)*(.25+sd*.75); p.z+=sin(f*3.1416)*.4; k=smoothstep(0.,.12,f)*smoothstep(1.,.85,f)*tail*tail; vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=px*(.012+.026*tail*tail*tail)/-v.z;}`,
      fragmentShader:'varying float k; uniform float a; uniform vec3 c; void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(mix(c,vec3(1.),.4)*a*k*pow(max(0.,1.-r),2.)*1.6,1.);}'})); m.frustumCulled = false; w.s.add(m);
  }

  /* ===== sol : motif, reflets de miroir, rides ===== */
  function ground(w, {color, rough = 1, pat = '', mirror = '0.', ripple = 0, size = 700, geo}) {
    const g = geo || new T.PlaneGeometry(size, size).rotateX(-PI/2), m = std(color, {roughness:rough});
    w.gu = {mir:{value:null}, res:{value:new T.Vector2(1,1)}, gt:{value:0}, night:w.sky.night, glowC:{value:C(w.o.glow)}};
    m.onBeforeCompile = sh => { Object.assign(sh.uniforms, w.gu);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 gp;').replace('#include <begin_vertex>', '#include <begin_vertex>\ngp=position.xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 gp; uniform sampler2D mir; uniform vec2 res; uniform float gt,night; uniform vec3 glowC; ${NOISE}
        vec2 h2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5);}
        float crack(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);float d=length(g+h2(i+g)-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return b-a;}
        float wave(vec2 p){return ns(p*3.+vec2(gt*.35,gt*.2))+.5*ns(p*7.3-vec2(gt*.5,-gt*.3))+.25*ns(p*17.+gt*.6);}
        vec2 rip=vec2(0.); float wet=0.;`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n vec2 P=gp; float fw=fwidth(P.y); float dist=length(vViewPosition); wet=${mirror};\n${pat}\n`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n #define RP ${ripple.toFixed(3)}
          if(RP>0.){float e=.02; vec2 q=gp; float a=wave(q); rip=vec2(wave(q+vec2(e,0.))-a,wave(q+vec2(0.,e))-a)/e*RP*wet/(1.+dist*dist*.012); normal=normalize(normal+vec3(-rip.x,0.,-rip.y));}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.16,wet);`)
        .replace('#include <opaque_fragment>', `if(wet>0.01){vec2 uv=gl_FragCoord.xy/res; uv.y=1.-uv.y; uv+=vec2(rip.x*.05,-abs(rip.y)*.10); float fr=pow(1.-max(dot(normalize(vViewPosition),vec3(0.,1.,0.)),0.),2.5);
          outgoingLight=mix(outgoingLight,texture2D(mir,clamp(uv,.002,.998)).rgb*.96,wet*mix(.35,1.,fr));}\n#include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'sol-' + w.p.id;
    w.ground = new T.Mesh(g, m); w.ground.receiveShadow = true; w.s.add(w.ground); w.mirror = mirror !== '0.';
  }

  /* ===== personnages : jambes, manteau, bras, tête, cheveux, lanterne ===== */
  const COATS = [0xd9482b,0xf0a81c,0x2f6fd0,0x1f9a83,0xf3efe6,0x7a3fa0,0xe8799a,0x21364f,0x8a5a34,0x3b8fb8,0xc62f55,0x4c5a35], PANTS = [0x1f2733,0x3a4150,0x5b4a3c,0x20303f,0x8b8f98], SKIN = [0xf1c9a5,0xd9a074,0xa86b43,0x6f4329,0xe8b48c], HAIR = [0x17110d,0x3a2416,0x7a4a22,0xc99a4b,0x9a9a9a,0x5a1f14];
  function crowd(w, list, suit) {
    const n = list.length, s = w.s, I = (g, m) => { const q = new T.InstancedMesh(g, m, n); q.castShadow = true; q.receiveShadow = true; q.frustumCulled = false; s.add(q); return q; };
    const m = o => std(0xffffff, o), leg = new T.CapsuleGeometry(suit ? .085 : .056, .34, 3, 8).translate(0,-.21,0), arm = new T.CapsuleGeometry(suit ? .065 : .038, .27, 3, 8).translate(0,-.14,0);
    const part = {l1:I(leg,m()), l2:I(leg,m()), a1:I(arm,m()), a2:I(arm,m()), body:I(new T.CylinderGeometry(suit ? .17 : .105, suit ? .17 : .165, .42, 12).scale(1,1,.68),m()), head:I(new T.SphereGeometry(suit ? .15 : .088,14,12),m(suit ? {roughness:.3} : {})), hair:I(suit ? new T.SphereGeometry(.128,14,12).scale(1,.8,.7) : new T.SphereGeometry(.1,12,10).scale(1,.92,1), suit ? std(0xffb52e,{metalness:.9,roughness:.12,envMap:w.env,envMapIntensity:1.6}) : m())};
    if (suit) part.pack = I(new T.BoxGeometry(.3,.36,.16), m());
    const lm = w.lamp(0xffc46b, 5), lant = I(new T.SphereGeometry(.05,8,8), lm); lant.castShadow = false;
    list.forEach((a, i) => { a.ph = rnd(6.28); a.sz = (a.sz || 1) * .14 * rnd(.92,1.08); const coat = suit ? 0xf2f3f5 : a.c ?? pickOf(COATS), pt = suit ? 0xe6e8ec : pickOf(PANTS), sk = pickOf(SKIN);
      part.l1.setColorAt(i,C(pt)); part.l2.setColorAt(i,C(pt)); part.a1.setColorAt(i,C(coat)); part.a2.setColorAt(i,C(coat)); part.body.setColorAt(i,C(coat)); part.head.setColorAt(i,C(suit ? 0xffffff : sk)); part.hair.setColorAt(i,C(suit ? 0xffffff : pickOf(HAIR))); if (suit) part.pack.setColorAt(i,C(0xd5d8de)); });
    const root = new T.Object3D(), k = new T.Object3D(), M = new T.Matrix4();
    const set = (q, i, x, y, z, rx = 0, rz = 0) => { k.position.set(x,y,z); k.rotation.set(rx,0,rz); k.updateMatrix(); q.setMatrixAt(i, M.multiplyMatrices(root.matrix, k.matrix)); };
    const run = t => { list.forEach((a, i) => {
        let {x, z, f = 0} = a, sw = 0, lift = 0, sit = a.m === 'sit';
        if (a.to) { const L = Math.hypot(a.to[0]-x, a.to[1]-z), v = (a.v || .09) / L; let u = (a.u ?? (a.u = rnd())) + t * v; u = a.loop ? u % 1 : 1 - Math.abs(u % 2 - 1); const back = !a.loop && ((a.u + t * v) % 2) > 1; f = Math.atan2(a.to[0]-x, a.to[1]-z) + (back ? PI : 0); x = mix(x, a.to[0], u); z = mix(z, a.to[1], u); sw = Math.sin(t * (suit ? 4 : 8) + a.ph); lift = suit ? Math.max(0, Math.sin(t * 2 + a.ph)) * .5 : Math.abs(sw) * .03; if (calm) sw = Math.sin(a.ph); }
        if (a.m === 'jump') lift = Math.max(0, Math.sin(t * 5 + a.ph)) * .35;
        if (a.m === 'dance') { f += Math.sin(t * 1.4 + a.ph) * 1.2; sw = Math.sin(t * 5 + a.ph) * .7; }
        const g = a.y ?? w.h(x, z); root.position.set(x, g + (lift - (sit ? .3 : 0)) * a.sz, z); root.rotation.set(0, f, 0); root.scale.setScalar(a.sz); root.updateMatrix();
        const lg = sit ? -1.5 : 0; set(part.l1,i,-.07,.46,0,lg || sw*.55); set(part.l2,i,.07,.46,0,lg || -sw*.55);
        const up = a.m === 'raise' ? -2.7 : a.m === 'point' ? -1.75 : a.m === 'dance' ? -2.2 + sw : a.m === 'work' ? -1.25 + Math.sin(t*3+a.ph)*.25 : a.lamp ? -1.1 : 0, both = a.m === 'raise' && a.b;
        set(part.a1,i,suit?-.2:-.145,.83,0,both ? up : a.m === 'dance' || a.m === 'work' ? up : -sw*.5,-.12); set(part.a2,i,suit?.2:.145,.83,0,up || sw*.5,.12);
        set(part.body,i,0,.655,0); set(part.head,i,0,suit?1:.96,0); suit ? set(part.hair,i,0,1,.07) : set(part.hair,i,0,.985,-.018); if (suit) set(part.pack,i,0,.7,-.17);
        if (a.lamp) set(lant,i,.16,.62,.3); else { k.scale.setScalar(0); set(lant,i,0,0,0); k.scale.setScalar(1); }
      }); for (const q of [...Object.values(part), lant]) q.instanceMatrix.needsUpdate = true; };
    run(0); w.tick.push(run); list.forEach(a => w.targets.push([a.to ? mix(a.x,a.to[0],.5) : a.x, (a.y ?? w.h(a.x,a.z)) + .1, a.to ? mix(a.z,a.to[1],.5) : a.z]));
  }

  /* ===== décors réutilisables ===== */
  function birds(w, n, [cx,cy,cz], r, c = 0xffffff, size = .06) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([0,0,.35,-1,.0,-.1,0,0,-.25, 0,0,.35,0,0,-.25,1,.0,-.1]),3)); g.setAttribute('w', new T.BufferAttribute(new Float32Array([0,1,0,0,0,1]),1)); g.computeVertexNormals();
    const q = new T.InstancedMesh(g, std(c,{side:T.DoubleSide}), n), M = new T.Object3D(), B = Array.from({length:n}, () => [rnd(6.28), rnd(.7,1.3), rnd(-.5,.5), rnd(6.28), rnd(.8,1.2)]); q.frustumCulled = false; w.s.add(q);
    const run = t => { B.forEach(([a,k,y,p,v], i) => { const u = a + t * .16 * v; M.position.set(cx + Math.cos(u)*r*k, cy + y + Math.sin(t*.5+p)*.15, cz + Math.sin(u)*r*k*.6); M.rotation.set(0, -u, Math.sin(t*6*v+p)*.35); M.scale.set(size, size, size); M.rotation.order = 'YXZ'; M.updateMatrix(); q.setMatrixAt(i, M.matrix); }); q.instanceMatrix.needsUpdate = true; }; run(0); w.tick.push(run);
  }
  function trees(w, pts, cols, k = 1) {
    w.many('cyl', std(0x6b4a33), pts.length, (M,i) => { const [x,z,s] = pts[i]; M.position.set(x, w.h(x,z) + .11*s*k, z); M.scale.set(.018*s*k,.24*s*k,.018*s*k); });
    const g = new T.IcosahedronGeometry(1,2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = V(p.getX(i),p.getY(i),p.getZ(i)); v.multiplyScalar(1 + .16*Math.sin(v.x*7+v.y*5)*Math.cos(v.z*6)); p.setXYZ(i,v.x,v.y,v.z); } g.computeVertexNormals();
    for (let j = 0; j < 3; j++) w.many(g, std(0xffffff), pts.length, (M,i) => { const [x,z,s] = pts[i], r = s*k; M.position.set(x + [0,.06,-.06][j]*r, w.h(x,z) + [.34,.26,.27][j]*r, z + [0,.04,.05][j]*r); M.scale.set([.13,.1,.1][j]*r,[.15,.1,.1][j]*r,[.13,.1,.1][j]*r); M.rotation.y = i + j; return cols[(i*3+j) % cols.length]; });
  }
  function ridge(w, z, hgt, color, sd, width = 160) {
    const n = 160, P = [], ix = []; const f = x => (Math.abs(Math.sin(x*1.3+sd))*.5 + Math.abs(Math.sin(x*2.9+sd*2.3))*.3 + Math.abs(Math.sin(x*7.1+sd))*.14) * hgt;
    for (let i = 0; i <= n; i++) { const x = (i/n-.5)*width, e = f(i*.13); P.push(x,-.2,z+hgt*1.2, x,e,z+Math.sin(i*1.7)*hgt*.3, x,-.2,z-hgt); if (i < n) { const a = i*3; ix.push(a,a+3,a+1, a+1,a+3,a+4, a+1,a+4,a+2, a+2,a+4,a+5); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(P),3)); g.setIndex(ix); const m = new T.Mesh(g.toNonIndexed(), std(color,{side:T.DoubleSide})); m.geometry.computeVertexNormals(); w.s.add(m);
  }
  const noon = (a,b) => [a,b];

  /* ================= les six lieux ================= */
  const MAKE = {
    /* un désert de sel couvert d'un film d'eau : tout le monde converge */
    miroir(p) {
      const w = makePlace(p, {glow:0xffe2b0, noon:noon(0xbfe6ee,0x1f86b4), set:noon(0xffa873,0x2b5d92), night:noon(0x14304a,0x040a18), fog:[14,95], cloud:1, yaw:-.3});
      ground(w, {color:0xe9f1f4, ripple:.05, mirror:'clamp(.93-.35*smoothstep(.55,.75,fbm(P*.5+3.)),0.,1.)', pat:'float cr=crack(P*1.3); diffuseColor.rgb*=mix(1.,.82,smoothstep(.1+fw,.0,cr)*smoothstep(.4,.0,fw)); wet*=1.-.35*smoothstep(.07+fw,.0,cr)*smoothstep(.3,.0,fw);'});
      ridge(w,-62,5.5,0x6d86a8,1.3); ridge(w,-48,3,0x8a7f9c,4.1);
      const L = [];
      for (let i = 0; i < 26; i++) for (const sd of [-1,1]) { const x = sd*(.55+i*.21), z = 1.0+i*.17; L.push({x:x+rnd(-.05,.05), z:z+rnd(-.05,.05), to:[sd*.32,.75], u:0, v:.0001, lamp:i%2===0}); }
      L.forEach((a, i) => { if (i % 3) { const k = (i % 13) / 13; a.to = [a.x*.86+rnd(-.02,.02), a.z-.25]; a.v = .035; a.u = k; } else { a.f = Math.atan2(-a.x, .4-a.z); delete a.to; } });
      for (let i = 0; i < 16; i++) { const a = PI*(i+.5)/16, r = rnd(.75,1.05); L.push({x:Math.cos(a)*r*1.1, z:Math.sin(a)*r*.7+.25, f:Math.atan2(-Math.cos(a),-Math.sin(a)), m:pickOf(['raise','stand','stand','sit','point']), b:rnd()>.5}); }
      L.push({x:-1.7,z:4.4,to:[-1.35,3.8],v:.03}, {x:-1.52,z:4.42,to:[-1.17,3.82],v:.03,sz:.62}, {x:2.2,z:4.1,f:-2.6,m:'point'}, {x:2.35,z:4.2,f:-2.7});
      crowd(w, L);
      /* flamants roses */
      const pink = std(0xff8fa0), leg = std(0xd9566e), neck = new T.TubeGeometry(new T.CatmullRomCurve3([V(0,0,0),V(0,.05,.05),V(0,.1,.02),V(0,.15,.045),V(0,.145,.085)]),14,.008,6);
      const F = Array.from({length:22}, (_, i) => [i < 13 ? rnd(-4.6,-2.6) : rnd(2.9,5), rnd(-1.8,1.6), rnd(.5,.78), rnd(6.28)]), Q = (g, m, y, sc) => w.many(g, m, F.length, (M,i) => { const [x,z,s,a] = F[i]; M.position.set(x, y*s, z); M.rotation.y = a; M.scale.set(sc[0]*s, sc[1]*s, sc[2]*s); });
      Q('sph',pink,.15,[.035,.034,.062]); Q('cyl',leg,.07,[.004,.14,.004]); Q(neck,pink,.16,[1,1,1]);
      birds(w,16,[-2.5,2.6,-5],3,0xffffff,.09);
      return w;
    },

    /* une place où chacun fait autre chose : peindre, chercher, jouer, lancer */
    agora(p) {
      const w = makePlace(p, {glow:0xffd9a0, noon:noon(0xcdeee6,0x1d8f9c), set:noon(0xffb37e,0x3a5f8f), night:noon(0x1c3350,0x070c1e), fog:[16,80], cloud:.9});
      ground(w, {color:0xf1ebe4, pat:`float r=length(P*vec2(1.,1.)); float an=atan(P.y,P.x); vec3 stone=diffuseColor.rgb;
        float ring=step(.5,fract(r*1.35)); float ray=step(.5,fract(an/6.28318*24.+step(.5,fract(r*.675))*.5)); vec3 tile=mix(vec3(.93,.60,.47),vec3(.96,.91,.84),abs(ring-ray)); tile=mix(tile,vec3(.16,.42,.50),smoothstep(.03+fw,.03,abs(fract(r*.45)-.5)));
        diffuseColor.rgb=mix(tile,vec3(.36,.60,.36)*(.85+.3*ns(P*9.)),smoothstep(5.2,5.24+fw,r)); diffuseColor.rgb*=.94+.1*ns(P*14.);`});
      ridge(w,-40,3.2,0x5f9a86,2.2); ridge(w,-60,6,0x6fa3b0,5.2);
      const put = w.put, wood = 0x9a6238, white = 0xf7f5f0, L = [];
      for (let i = 0; i < 3; i++) put('cyl', 0xe4d9cc, [0,.03+i*.05,0], [1.15-i*.14,.06,.8-i*.12]);
      /* fusée */
      const rk = new T.Group(); rk.position.set(-2.9,0,-3.2); w.s.add(rk);
      put('cyl',white,[0,.75,0],[.15,.9,.15],[0,0,0],0,rk); put('cone',0xe2462d,[0,1.36,0],[.15,.34,.15],[0,0,0],0,rk); put('sph',0x2f6fd0,[0,.95,.13],[.06,.06,.04],[0,0,0],0,rk); put('cyl',0xe2462d,[0,.38,0],[.153,.06,.153],[0,0,0],0,rk);
      for (let i = 0; i < 3; i++) { const a = i*2.09+.5; put('box',0xe2462d,[Math.sin(a)*.2,.3,Math.cos(a)*.2],[.03,.34,.18],[0,a,0],0,rk); }
      const flame = put('cone', new T.MeshBasicMaterial({color:C(0xffb040).multiplyScalar(3), fog:false}), [0,.02,0],[.1,.5,.1],[PI,0,0],0,rk); flame.castShadow = false;
      put('cyl',0x8d949c,[-2.9,.03,-3.2],[.6,.06,.6]); for (let i = 0; i < 6; i++) put('box',0xc3392b,[-3.35,.12+i*.24,-3.2],[.12,.02,.12]); put('box',0xc3392b,[-3.35,.7,-3.2],[.04,1.4,.04]);
      const smoke = w.many('sph', std(0xffffff,{transparent:true,opacity:.9}), 26, M => M.scale.setScalar(0)); const sm = new T.Object3D(), S = Array.from({length:26}, () => [rnd(6.28), rnd(.2,1), rnd()]);
      w.tick.push(t => { const k = calm ? 0 : (t % 26) / 26, up = k > .45 ? Math.pow((k-.45)/.55, 2.2) * 22 : 0, on = k > .4; rk.position.y = up; rk.visible = up < 21; flame.visible = on; flame.scale.y = .5 + Math.sin(t*40)*.08; S.forEach(([a,r,q], i) => { const g = on ? step(.4,.62,k) : 0; sm.position.set(-2.9+Math.cos(a)*r*g*1.1, .1+q*.25*g, -3.2+Math.sin(a)*r*g*.7); sm.scale.setScalar(.22*g*(.6+q)*(1-step(.7,.95,k))); sm.updateMatrix(); smoke.setMatrixAt(i, sm.matrix); }); smoke.instanceMatrix.needsUpdate = true; });
      /* observatoire */
      put('cyl',white,[2.6,.22,-2.4],[.46,.44,.46]); put('sph',0x3f8fa6,[2.6,.44,-2.4],[.46,.44,.46]); put('box',0x14303a,[2.55,.7,-2.08],[.12,.36,.3],[-.7,0,0]); put('cyl',0xd8dde0,[2.52,.82,-2.0],[.06,.6,.06],[.85,0,.1]); put('box',w.lamp(0xffc98a,2.5),[2.6,.12,-1.94],[.1,.2,.02]);
      /* serre */
      put('sph',std(0xbfeee0,{transparent:true,opacity:.35,roughness:.05,metalness:.1}),[3.5,0,.2],[.62,.55,.62]).castShadow = false; for (let i = 0; i < 9; i++) put('ico',pickOf([0x3f9a4f,0x6fbf4a,0x2f7d46]),[3.5+rnd(-.35,.35),.12+rnd(.12),.2+rnd(-.3,.3)],[.1,.16,.1]); put(new T.TorusGeometry(.62,.012,6,40),white,[3.5,.01,.2],1,[PI/2,0,0]); for (let i = 0; i < 4; i++) put(new T.TorusGeometry(.62,.009,6,40,PI),white,[3.5,0,.2],[1,.887,1],[0,i*PI/4,0]);
      /* hélice d'ADN */
      for (let i = 0; i < 26; i++) { const a = i*.42, y = .1+i*.036, x = -1.75, z = -.9; put('sph',0xe2462d,[x+Math.cos(a)*.14,y,z+Math.sin(a)*.14],.032); put('sph',0x2f6fd0,[x-Math.cos(a)*.14,y,z-Math.sin(a)*.14],.032); put('cyl',white,[x,y,z],[.008,.28,.008],[PI/2,0,-a+PI/2]); } put('cyl',0xcfc4b6,[-1.75,.03,-.9],[.24,.06,.24]);
      /* peintre et sa toile géante */
      const pc = document.createElement('canvas'); pc.width = 256; pc.height = 176; const q = pc.getContext('2d'); q.fillStyle = '#f3c14b'; q.fillRect(0,0,256,176); [['#1d8f9c',60,150,110],['#e2462d',190,60,44],['#24395c',210,170,80],['#f7f5f0',70,50,24]].forEach(([c,x,y,r]) => { q.fillStyle = c; q.beginPath(); q.arc(x,y,r,0,7); q.fill(); }); const pt = new T.CanvasTexture(pc); pt.colorSpace = T.SRGBColorSpace;
      put('box',std(0xffffff,{map:pt}),[-1.5,.27,1.35],[.52,.36,.015],[-.12,.5,0]); put('box',wood,[-1.7,.2,1.42],[.02,.44,.02],[-.12,.5,0]); put('box',wood,[-1.32,.2,1.22],[.02,.44,.02],[-.12,.5,0]); L.push({x:-1.32,z:1.62,f:-2.7,m:'work',c:0x2f6fd0},{x:-1.62,z:1.78,f:-2.7,m:'point',c:0xf0a81c});
      /* piano et danse */
      put('box',0x16181d,[1.65,.13,1.75],[.3,.05,.34],[0,.5,0]); put('box',0x16181d,[1.62,.22,1.68],[.3,.015,.3],[0,.5,.55]); put('box',white,[1.75,.125,1.94],[.27,.015,.05],[0,.5,0]); for (const [a,b] of [[-.1,-.1],[.12,-.05],[0,.12]]) put('cyl',0x16181d,[1.65+a,.055,1.75+b],[.012,.11,.012]); put('box',0x16181d,[1.84,.04,2.1],[.14,.07,.08],[0,.5,0]);
      L.push({x:1.84,z:2.1,f:-2.65,m:'work',c:0x7a3fa0,y:.05},{x:2.25,z:1.5,m:'dance',c:0xc62f55},{x:2.5,z:1.65,m:'dance',c:0xf3efe6},{x:2.35,z:1.95,m:'dance',c:0xf0a81c});
      /* école en plein air */
      put('box',0x1f4a42,[-3.1,.24,.75],[.62,.32,.02],[0,.75,0]); put('box',wood,[-3.1,.07,.75],[.66,.02,.03],[0,.75,0]); for (const [a,b,c] of [[-.18,.3,.2],[.02,.26,.14],[.1,.2,.2]]) put('box',white,[-3.1+a*.73+.012,b,.75-a*.68+.012],[c,.012,.004],[0,.75,0]);
      L.push({x:-2.95,z:1.02,f:.8,m:'point',c:0x21364f}); for (let i = 0; i < 9; i++) L.push({x:-2.75+(i%3)*.17+Math.floor(i/3)*.12,z:1.5-(i%3)*.16+Math.floor(i/3)*.14,f:-2.4,m:'sit',sz:.72});
      /* bras robot qui construit une tour */
      const rb = new T.Group(), el = new T.Group(); rb.position.set(3.05,0,1.7); w.s.add(rb); put('cyl',0xf0a81c,[0,.05,0],[.1,.1,.1],[0,0,0],0,rb); put('box',0xf0a81c,[0,.24,0],[.06,.32,.06],[0,0,.2],0,rb); el.position.set(-.04,.4,0); rb.add(el); put('sph',0x20252c,[0,0,0],.045,[0,0,0],0,el); put('box',0xf0a81c,[-.14,.0,0],[.28,.05,.05],[0,0,0],0,el); put('box',0x20252c,[-.28,-.05,0],[.03,.1,.05],[0,0,0],0,el);
      w.tick.push(t => { rb.rotation.y = .3+Math.sin(t*.6)*.8; el.rotation.z = .12+Math.sin(t*1.2)*.25; }); for (let i = 0; i < 5; i++) put('box',[0xe2462d,0x2f6fd0,0x1f9a83,0xf7f5f0,0xe8799a][i],[2.7,.04+i*.08,1.95],[.09,.078,.09],[0,i*.3,0]); L.push({x:3.3,z:2.05,f:-2.2,m:'work',c:0x1f9a83});
      /* ballons, cerf-volant, éolienne */
      [[-1.9,3.1,-5,0xe2462d,0xf7f5f0],[-8.6,1.75,-15,0xf0a81c,0x1d8f9c],[3.4,3.3,-9,0x2f6fd0,0xffffff],[5.4,2.3,-7,0xe8799a,0xf7f5f0]].forEach(([x,y,z,a,b], i) => { const g = new T.Group(); g.position.set(x,y,z); w.s.add(g); for (let k = 0; k < 12; k++) put(new T.SphereGeometry(.5,6,16,k*PI/6,PI/6),k%2?a:b,[0,0,0],[1,1.12,1],[0,0,0],0,g); put('cone',b,[0,-.5,0],[.2,.24,.2],[PI,0,0],0,g); put('box',wood,[0,-.82,0],[.15,.12,.15],[0,0,0],0,g); w.tick.push(t => { g.position.y = y+Math.sin(t*.3+i*2)*.18; g.position.x = x+Math.sin(t*.07+i)*.5; }); });
      for (const [x,z,k] of [[5.6,-7,1],[7,-9,1.2],[4.6,-11,1.3]]) { put('cyl',white,[x,.7*k,z],[.03,1.4*k,.03]); const r = new T.Group(); r.position.set(x,1.4*k,z+.06); w.s.add(r); for (let i = 0; i < 3; i++) { const a = new T.Group(); a.rotation.z = i*2.094; r.add(a); put('box',white,[0,.27*k,0],[.04,.54*k,.012],[0,0,0],0,a); } w.tick.push(t => r.rotation.z = -t*.9/k); }
      const kite = put(new T.CircleGeometry(.085,4),std(0xc62f55,{side:T.DoubleSide}),[-.9,2.1,2.4],[1,1.4,1]); w.tick.push(t => { kite.position.set(-.95+Math.sin(t*.7)*.2,1.12+Math.sin(t*1.1)*.12,2.2); kite.rotation.z = Math.sin(t)*.3; }); L.push({x:-.75,z:3.1,f:-2.8,m:'raise',sz:.7,c:0xf0a81c});
      /* promeneurs */
      for (let i = 0; i < 46; i++) { const a = rnd(6.28), r = rnd(1.5,4.6), b = a+rnd(-.9,.9), R2 = rnd(1.5,4.6); L.push({x:Math.cos(a)*r,z:Math.sin(a)*r*.75+.4,to:[Math.cos(b)*R2,Math.sin(b)*R2*.75+.4],v:rnd(.05,.1),lamp:i%4===0,sz:i%7===0?.65:1}); }
      for (let i = 0; i < 9; i++) { const a = .5+i*.27; L.push({x:Math.cos(a)*1.25,z:Math.sin(a)*1.0,f:Math.atan2(-Math.cos(a),-Math.sin(a)),m:pickOf(['raise','stand','point','sit'])}); }
      L.push({x:.55,z:4.7,f:3.3,c:0xe2462d},{x:.72,z:4.75,f:2.9,m:'point',c:0x21364f});
      const tr = []; for (let i = 0; i < 60; i++) { const a = rnd(PI*1.02,PI*1.98), r = rnd(5.4,12); tr.push([Math.cos(a)*r*1.25,Math.sin(a)*r,rnd(1.2,2.6)]); } trees(w,tr,[0x3f8f57,0x57a653,0x2f7a55,0x86b84a]); crowd(w,L); birds(w,12,[-3,3.2,-6],2.6,0xffffff,.08); return w;
    },

    /* une capitale entière poussée autour d'elle */
    cite(p) {
      const w = makePlace(p, {glow:0xa8d8ff, noon:noon(0xc9e3f2,0x2f74b5), set:noon(0xff9f78,0x43508f), night:noon(0x26325c,0x070a1c), fog:[10,46], cloud:.8});
      const water = 'smoothstep(2.62,2.66,P.y)';
      ground(w, {color:0xbfc4cb, ripple:.07, mirror:water+'*.95', pat:`vec2 g=abs(fract(P/.62+.5)-.5)*.62; float road=1.-smoothstep(.07,.085+fw,min(g.x,g.y)); float pl=step(length(P*vec2(1.,1.15)),1.95); road*=(1.-pl)*step(P.y,1.55);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.11,.14),road); float t2=step(.48,max(abs(fract(P.x*5.)-.5),abs(fract(P.y*5.)-.5))); diffuseColor.rgb*=1.-.12*t2*(1.-road)*smoothstep(.1,.0,fw); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.16,.22),wet);`});
      const bm = std(0xffffff,{roughness:.32,metalness:.25,envMap:w.env,envMapIntensity:.55}); w.cityMat = bm;
      bm.onBeforeCompile = sh => { sh.uniforms.night = w.sky.night; sh.vertexShader = sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 wp; varying vec3 wn;').replace('#include <begin_vertex>','#include <begin_vertex>\nwp=(instanceMatrix*vec4(position,1.)).xyz; wn=normal;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>',`#include <common>\nvarying vec3 wp; varying vec3 wn; uniform float night; ${NOISE}`).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
          if(abs(wn.y)<.5){ float u=abs(wn.x)>.5?wp.z:wp.x; vec2 q=vec2(u*26.,wp.y*22.), id=floor(q), f=fract(q); float fwq=max(fwidth(q.x),fwidth(q.y)); float win=step(.2,f.x)*step(f.x,.8)*step(.25,f.y)*step(f.y,.8); win=mix(win,.33,smoothstep(.4,1.2,fwq)); float on=step(.46,h1(id+floor(wp.xz*1.6)*7.)); on=mix(on,.5,smoothstep(.4,1.2,fwq)); diffuseColor.rgb*=1.-.55*win; totalEmissiveRadiance+=mix(vec3(1.,.72,.36),vec3(.62,.85,1.),step(.8,h1(id*3.1)))*win*on*night*1.7; }`).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor=.3;'); };
      const B = []; for (let i = -24; i <= 24; i++) for (let j = -30; j <= 2; j++) { const x = i*.62+.31, z = j*.62+.31; const r = Math.hypot(x,z*1.15); if (r < 2.1 || z > 1.35 || (z > -.6 && Math.abs(x) < 2.4) || rnd() < .06) continue; const far = Math.min(1, Math.max(0,(r-2)/9)); let h = rnd(.18,.75)*(1.1-far*.4)+(rnd()<.13 ? rnd(.5,1.35) : 0); if (z > -.2) h = Math.min(h,.55); const k = rnd() < .35; if (k) { B.push([x-.1,z,.2,h,.42],[x+.12,z,.18,h*rnd(.5,.9),.42]); } else { B.push([x,z,.42,h,.42]); if (h > .7) B.push([x,z,.28,h+rnd(.1,.35),.28]); if (h > 1.2) B.push([x,z,.02,h+.65,.02]); } }
      w.many('box',bm,B.length,(M,i) => { const [x,z,a,h,b] = B[i]; M.position.set(x,h/2,z); M.scale.set(a,h,b); return [0xe9e4da,0x9fb6cb,0x5f86a8,0xc98f72,0x3f6484,0xf1f2f2][i % 6]; });
      /* parvis, quai, pont */
      for (let i = 0; i < 4; i++) w.put('cyl',0xe9e6e0,[0,.025+i*.045,0],[1.35-i*.15,.05,.95-i*.12]);
      w.put('box',0xd8d4cc,[0,.0,2.62],[60,.09,.08]); for (const x of [3.3,-3.6]) { for (let i = 0; i < 9; i++) { const a = i/8*PI; w.put('box',0xf1ede6,[x,.16+Math.sin(a)*.2,2.6+i*.32],[.36,.05,.34]); } w.put('box',0xc9c4ba,[x+.17,.32,3.9],[.02,.1,2.5]); w.put('box',0xc9c4ba,[x-.17,.32,3.9],[.02,.1,2.5]); }
      /* métro aérien */
      for (let i = -20; i < 21; i++) w.put('cyl',0xaab2bb,[i*.62,.17,-1.55],[.025,.34,.025]); w.put('box',0xc6ccd3,[0,.35,-1.55],[30,.04,.16]); const tr = new T.Group(); w.s.add(tr); const wl = w.lamp(0xffe0a8,3); for (let i = 0; i < 6; i++) { w.put('box',0xf4f6f8,[i*.44,.45,-1.55],[.42,.14,.12],[0,0,0],{roughness:.3},tr); w.put('box',wl,[i*.44,.47,-1.55],[.36,.05,.124],[0,0,0],0,tr); w.put('box',0xe2462d,[i*.44,.405,-1.55],[.421,.02,.123],[0,0,0],0,tr); } w.tick.push(t => tr.position.x = -5+((t*.9+2.2) % 26)-6);
      /* voitures */
      const N = 240, cs = Array.from({length:N}, () => { const v = rnd()<.5, k = Math.floor(rnd(-14,14)); return {v, k:(v ? k : Math.floor(rnd(-22,3)))*.62, o:rnd(30), d:rnd()<.5?1:-1, s:rnd(.25,.5)}; }), cm = w.many('box',std(0xffffff,{roughness:.35}),N,(M,i) => { M.scale.setScalar(0); return pickOf([0xf5f5f5,0xe2462d,0x20252c,0x2f6fd0,0xf0a81c]); }), hl = w.many('box',w.lamp(0xfff0cf,6),N,M => M.scale.setScalar(0)), O = new T.Object3D();
      const cars = t => { cs.forEach((c, i) => { const u = ((c.o+t*c.s) % 30)-15, a = c.d*u; const x = c.v ? c.k+c.d*.035 : a, z = c.v ? a*.6-7 : c.k+c.d*.035, hid = Math.hypot(x,z*1.15) < 2.05 || z > 1.5; O.position.set(x,.03,z); O.scale.set(...(hid ? [0,0,0] : c.v ? [.035,.035,.08] : [.08,.035,.035])); O.updateMatrix(); cm.setMatrixAt(i,O.matrix); O.position[c.v?'z':'x'] += c.d*.042; O.scale.set(...(hid ? [0,0,0] : [.03,.015,.03])); O.updateMatrix(); hl.setMatrixAt(i,O.matrix); }); cm.instanceMatrix.needsUpdate = hl.instanceMatrix.needsUpdate = true; }; cars(0); w.tick.push(cars);
      const L = []; for (let i = 0; i < 74; i++) { const z = rnd(1.55,2.5), x = rnd(-4.8,4.8); L.push({x,z,to:[x+rnd(-1.6,1.6),rnd(1.55,2.5)],v:rnd(.06,.12),lamp:i%6===0,sz:i%9===0?.65:1}); } for (let i = 0; i < 26; i++) { const a = rnd(.1,3.0), r = rnd(1.05,1.6); L.push({x:Math.cos(a)*r*1.1,z:Math.sin(a)*r*.85,f:Math.atan2(-Math.cos(a),-Math.sin(a)),m:pickOf(['stand','raise','point','sit','stand']),y:0}); }
      crowd(w,L); const tp = []; for (let i = -9; i < 10; i++) if (Math.abs(i) > 1) tp.push([i*.55,1.47,rnd(.8,1.1)]); trees(w,tp,[0x4f9a5b,0x79b356,0x3a8456]);
      /* barques sur le canal */
      for (let i = 0; i < 4; i++) { const g = new T.Group(); w.s.add(g); w.put('box',[0xe2462d,0xf0a81c,0xf4f6f8,0x1f9a83][i],[0,.04,0],[.42,.06,.13],[0,0,0],0,g); w.put('box',0xf4f6f8,[-.04,.1,0],[.2,.07,.1],[0,0,0],0,g); w.put('box',wl,[-.04,.105,0],[.16,.03,.104],[0,0,0],0,g); const z = 3.1+i*.38; w.tick.push(t => { g.position.set((((i*2.7+t*.12*(1+i*.2))+6) % 12)-6,Math.sin(t+i)*.008,z); }); g.position.set(i*2.7-6,0,z); }
      for (let i = 0; i < 40; i++) w.targets.push([rnd(-7,7),rnd(.3,.9),rnd(-7,-1)]); birds(w,10,[1,3.3,-3],2.4,0xffffff,.07); return w;
    },

    /* un temple envahi par les jardins */
    jardin(p) {
      const base = .84, w = makePlace(p, {base, glow:0xf0ffd2, noon:noon(0xe4f2d2,0x3a95a0), set:noon(0xffbf73,0x4a7284), night:noon(0x173c3c,0x04110f), fog:[9,52], cloud:.8,
        height:(x,z) => { const a = Math.abs(x), k = Math.max(a/2.9, Math.abs(z)/1.95); if (a < .36 && z > .5 && z < 2.5) return base*Math.max(0,Math.min(1,(2.35-z)/1.35)); if (k < 1) return base*Math.min(1,Math.ceil((1-k)*7+.001)/4.2); return .0; }});
      ground(w, {color:0x6f9d4c, ripple:.05, mirror:'step(abs(P.x),.95)*step(3.05,P.y)*.95', pat:`diffuseColor.rgb*=.75+.5*fbm(P*5.); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.76,.30),.35*smoothstep(.55,.75,fbm(P*1.3+4.))); float path=smoothstep(.5,.48,abs(P.x))*step(P.y,3.); float slab=step(.46,max(abs(fract(P.x*4.)-.5),abs(fract(P.y*3.+floor(P.x*4.)*.5)-.5)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.76,.66)*(1.-.35*slab)*(.85+.3*ns(P*20.)),path); float ed=step(abs(P.x),1.05)*step(2.95,P.y)-step(abs(P.x),.95)*step(3.05,P.y); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.79,.70),ed); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.03,.13,.12),wet);`});
      ridge(w,-30,5,0x4d8a72,3.3,110); ridge(w,-46,9,0x6aa39c,1.1,150);
      const stone = [0xd9d0b8,0xcfc5ab,0xe0d8c2,0xc7bd9f,0xd5ccb4];
      for (let i = 0; i < 5; i++) { const k = 1-i/7; w.put('box',stone[i],[0,base*(i+.5)/5,0],[2.9*2*k,base/5,1.95*2*k]); }
      for (let i = 0; i < 18; i++) w.put('box',0xeae3cf,[0,base*(i+.5)/18/1,2.33-i*.072],[.74,base/18+.002,.1+ (i?0:.05)]); for (const x of [-.42,.42]) w.put('box',0xc2b797,[x,base*.5,1.7],[.09,.1,1.62],[Math.atan2(base,1.3),0,0]);
      /* braseros */
      const fire = w.lamp(0xffa040,8); for (const [x,z] of [[-.55,2.45],[.55,2.45],[-1.05,.95],[1.05,.95]]) { const y = w.h(x,z); w.put('cyl',0x8d8468,[x,y+.1,z],[.035,.2,.035]); w.put('cone',0x6d6550,[x,y+.22,z],[.08,.08,.08],[PI,0,0]); w.put('sph',fire,[x,y+.27,z],[.045,.06,.045]); }
      /* colonnes brisées */
      for (const [x,z,h] of [[-3.3,1.6,.62],[-3.7,.6,.9],[3.3,1.7,.8],[3.8,.7,.45],[-2.5,2.9,.3],[2.4,2.7,.5]]) { w.put('cyl',0xe6dfca,[x,h/2,z],[.09,h,.09]); w.put('box',0xd3c9ae,[x,.04,z],[.26,.08,.26]); if (h > .7) w.put('box',0xd3c9ae,[x,h,z],[.24,.06,.24],[0,.2,.05]); }
      /* cascades sur les côtés */
      const fall = std(0xe6fbff,{transparent:true,opacity:.75,roughness:.1,emissive:C(0x88ccdd),emissiveIntensity:.08}); for (const x of [-1.55,1.55]) for (let i = 0; i < 4; i++) { const k = 1-i/7; w.put('box',fall,[x,base*(i+.5)/5,1.95*k+.012],[.22,base/5,.02]).castShadow = false; }
      /* végétation : jardins suspendus, lianes sur la carte */
      const leaf = new T.IcosahedronGeometry(1,0), G2 = [0x3c7d3a,0x5a9c3f,0x2d6b45,0x86b548,0xa5c95a], FL = [0xff6f91,0xffd23f,0xffffff,0xe2462d,0xb48cff], sp = [];
      for (let i = 0; i < 700; i++) { const lv = Math.floor(rnd(5)), k = 1-lv/7, y = base*(lv+1)/5; let x, z; if (rnd() < .6) { x = rnd(-2.9,2.9)*k; z = 1.95*k-.04; if (Math.abs(x) < .5 || Math.abs(Math.abs(x)-1.55) < .14) continue; } else { x = (rnd()<.5?-1:1)*(2.9*k-.05); z = rnd(-1.95,1.95)*k; } sp.push([x,y+rnd(-.09,.03),z+rnd(.05),rnd(.025,.065)]); }
      for (let i = 0; i < 2600; i++) { const x = rnd(-6,6), z = rnd(1.6,5.6); if (Math.abs(x) < 1.12) continue; sp.push([x,rnd(.012),z,rnd(.007,.022)]); }
      w.many(leaf,std(0xffffff),sp.length,(M,i) => { const [x,y,z,s] = sp[i]; M.position.set(x,y,z); M.scale.set(s,s*rnd(.8,1.5),s); M.rotation.set(rnd(3),rnd(3),0); return i % 6 ? pickOf(G2) : pickOf(FL); });
      const vy = Math.sin(-.42), vc = Math.cos(-.42), li = []; for (let v = 0; v < 9; v++) { const side = v % 2 ? 1 : -1; let x = side*rnd(.45,.62), y = -1.5, top = rnd(.4,2.3); const ph = rnd(6); for (let q = 0; q < top*42; q++) { y += .024; const X = x+Math.sin(y*4+ph)*.07, Z = .215; li.push([X*vc+Z*vy, base+1.47+y, -X*vy+Z*vc, rnd(.018,.042)*(1.1-.5*(y+1.5)/top)]); } }
      w.many(leaf,std(0xffffff),li.length,(M,i) => { const [x,y,z,s] = li[i]; M.position.set(x+rnd(-.03,.03),y,z+rnd(.02)); M.scale.set(s,s,s*.6); M.rotation.set(rnd(3),rnd(3),0); return i % 13 ? pickOf(G2) : 0xff8fb0; });
      const tr = []; for (let i = 0; i < 150; i++) { const sd = rnd()<.5?-1:1; const z = rnd(-9,2.2); tr.push([sd*(3.5+rnd(7)+Math.max(0,z)*.3),z,rnd(1.6,4.2)]); } for (let i = 0; i < 50; i++) tr.push([rnd(-9,9),rnd(-11,-3.2),rnd(2.4,4.6)]); trees(w,tr,[0x2f7a3f,0x4d9a43,0x236046,0x7fb347,0x9cbf4b]);
      const L = []; for (let i = 0; i < 26; i++) L.push({x:rnd(-.28,.28),z:3+rnd(.1),to:[rnd(-.24,.24),1.02],v:rnd(.03,.06),lamp:i%3===0}); for (let i = 0; i < 12; i++) { const a = .3+i*.22; L.push({x:Math.cos(a)*.95,z:Math.sin(a)*.62,f:Math.atan2(-Math.cos(a),-Math.sin(a)),m:pickOf(['raise','sit','stand']),b:1,y:base}); }
      for (let i = 0; i < 20; i++) { const sd = i%2?1:-1; L.push({x:sd*rnd(1.25,3.4),z:rnd(2.6,4.6),to:[sd*rnd(1.25,3.4),rnd(2.6,4.6)],v:rnd(.03,.06),lamp:i%4===0}); } for (let i = 0; i < 10; i++) L.push({x:(i%2?1:-1)*rnd(1.15,1.4),z:rnd(3.1,4.6),f:(i%2?-1:1)*1.57,m:'sit'}); crowd(w,L);
      birds(w,20,[-1,3.6,-2.5],3,0xffffff,.075); birds(w,8,[2.6,2.4,0],1.3,0xe2462d,.055); return w;
    },

    /* un phare en pleine mer : les bateaux viennent à elle */
    phare(p) {
      const base = .52, w = makePlace(p, {base, noBeam:1, glow:0xffdf9a, noon:noon(0xc4e8ea,0x1c7d9e), set:noon(0xff9a6a,0x355f92), night:noon(0x173350,0x040b1a), fog:[12,85], cloud:1.05, yaw:.42});
      ground(w, {color:0x0f5668, rough:.3, ripple:.24, mirror:'.86', pat:`float r=length(P*vec2(.8,1.05)); float foam=smoothstep(.42,.75,fbm(P*6.+vec2(gt*.12,0.)))*smoothstep(1.95,1.35,r+.25*sin(gt*.8+atan(P.y,P.x)*3.)*.3); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),foam); wet*=1.-foam*.9; float cap=smoothstep(.77,.85,fbm(P*vec2(2.2,5.)-vec2(gt*.15,gt*.05)))*smoothstep(.5,.0,fw); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),cap*.6); wet*=1.-cap*.5;`});
      const rock = (x,y,z,sx,sy,sz,c,k) => { const g = new T.IcosahedronGeometry(1,3), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const v = V(q.getX(i),q.getY(i),q.getZ(i)), n = 1+.2*Math.sin(v.x*4+k)*Math.sin(v.y*5+k*2)+.12*Math.sin(v.z*11+k)*Math.cos(v.x*9); v.multiplyScalar(n); if (k < 2 && v.y > .72) v.y = .72+(v.y-.72)*.15; q.setXYZ(i,v.x,v.y,v.z); } g.computeVertexNormals(); return w.put(g,std(c,{flatShading:true}),[x,y,z],[sx,sy,sz],[0,k,0]); };
      rock(0,-.06,0,1.55,.72,1.2,0x7d7468,1.0); rock(-1.35,-.1,.35,.6,.42,.5,0x6d655b,2.4); rock(1.25,-.16,-.1,.55,.5,.55,0x857b6d,3.1); rock(.95,-.1,.85,.42,.28,.36,0x6d655b,4.4); rock(-2.6,-.12,1.7,.3,.24,.26,0x5f584f,5.2);
      w.put('cyl',0x7fa65a,[0,.455,0],[1.12,.05,.82]); w.put('cyl',0xe9e4d8,[0,.5,0],[.86,.05,.56]);
      /* maison du gardien, jetée, escalier */
      w.put('box',0xf7f3ea,[-.92,.6,.12],[.3,.24,.24]); w.put('cone',0xd9482b,[-.92,.8,.12],[.25,.18,.22],[0,PI/4,0]); w.put('box',w.lamp(0xffc46b,5),[-.92,.61,.245],[.07,.08,.01]); w.put('box',0x6b4a33,[-.82,.56,.245],[.05,.13,.012]);
      const wood = 0x9a724c; for (let i = 0; i < 22; i++) w.put('box',wood,[.45+i*.012,.12,1.05+i*.105],[.3,.025,.09]); for (let i = 0; i < 6; i++) for (const s of [-.14,.14]) w.put('cyl',0x6b4a33,[.46+i*.055+s,.06,1.1+i*.44],[.014,.32,.014]); const lp = w.lamp(0xffd08a,7); for (let i = 0; i < 6; i++) w.put('sph',lp,[.6+i*.055,.25,1.1+i*.44],.02);
      for (let i = 0; i < 9; i++) w.put('box',0xcfc6b4,[.38,.15+i*.042,1.05-i*.055],[.28,.05,.07]);
      /* bateaux */
      const sail = (a,b,c) => { const s = new T.BufferGeometry(); s.setAttribute('position',new T.BufferAttribute(new Float32Array([...a,...b,...c]),3)); s.computeVertexNormals(); return s; }, hull = new T.SphereGeometry(1,14,8,0,PI*2,PI/2,PI/2), boats = [[-3.2,3.0,1.1,0],[2.4,2.4,1.25,1],[4.6,.6,1,2],[6.4,-2.5,1,3],[3.4,-3.2,.9,4],[-4.6,-1.4,1,5],[8.5,-6,1,0],[5.2,-7,1,1],[11,-9,1.1,2],[-8,-7,1,3],[1.8,-9,1,4],[14,-14,1.2,5],[7,-13,1.1,0]], CO = [0xffffff,0xf2683c,0xf7d774,0xffffff,0x57b0b8,0xf49bb0];
      for (const [x,z,k,c] of boats) { const g = new T.Group(); g.scale.setScalar(k); w.s.add(g); w.put(hull,pickOf([0x8a4b2c,0xf4f1ea,0x24435c]),[0,.05,0],[.1,.08,.27],[0,0,0],{side:T.DoubleSide},g); w.put('box',0xc79c6c,[0,.048,0],[.16,.01,.4],[0,0,0],0,g); w.put('cyl',0x6b4a33,[0,.38,.02],[.006,.68,.006],[0,0,0],0,g); const sm = std(CO[c],{side:T.DoubleSide,emissive:C(CO[c]),emissiveIntensity:.05}); w.put(sail([0,.7,.0],[0,.1,.0],[.07,.1,-.27]),sm,[0,0,0],1,[0,0,0],0,g); w.put(sail([0,.62,.04],[0,.1,.05],[.05,.1,.27]),sm,[0,0,0],1,[0,0,0],0,g); w.put('sph',lp,[0,.13,.2],.018,[0,0,0],0,g); w.put('sph',pickOf(COATS),[0,.1,-.1],[.022,.045,.022],[0,0,0],0,g); w.put('sph',pickOf(SKIN),[0,.16,-.1],.016,[0,0,0],0,g);
        const f = Math.atan2(-x,-z), L0 = Math.hypot(x,z), ph = rnd(6); const go = t => { const u = calm ? 1 : 1-.12*Math.sin(t*.05+ph)-.05; g.position.set(x*u,Math.sin(t*1.1+ph)*.018,z*u); g.rotation.set(Math.sin(t*.9+ph)*.05,f+Math.sin(t*.05)*.1,.07+Math.sin(t*1.2+ph)*.07); }; go(0); w.tick.push(go); w.targets.push([x,.2,z]); }
      /* baleine au large */
      const wh = new T.Group(); w.s.add(wh); w.put('sph',0x2a4458,[0,0,0],[.2,.16,.62],[0,0,0],{roughness:.3},wh); w.put('cone',0x2a4458,[0,.03,-.72],[.07,.4,.07],[PI/2+.3,0,0],{roughness:.3},wh); for (const s of [-1,1]) w.put('sph',0x2a4458,[s*.13,.17,-.92],[.15,.02,.07],[0,s*.5,0],{roughness:.3},wh); const wt = t => { const u = calm ? .25 : (t*.05) % 1, a = u*PI*2; wh.position.set(4.3,-.17+Math.sin(a)*.2,-.7+u*1.4); wh.rotation.x = -Math.cos(a)*.35; wh.rotation.y = .9; }; wt(0); w.tick.push(wt);
      /* faisceaux tournants */
      const bg = new T.Group(); bg.position.set(0,base+2.98,0); w.s.add(bg); for (const s of [0,PI]) { const g = new T.CylinderGeometry(1.1,.05,13,28,1,true).translate(0,6.5,0).rotateX(PI/2), m = new T.Mesh(g,new T.ShaderMaterial({uniforms:w.beamU,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,vertexShader:'varying float y; void main(){y=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float y; uniform float a; uniform vec3 c; void main(){gl_FragColor=vec4(c*a*pow(1.-y,1.8)*.36,1.);}'})); m.rotation.y = s; bg.add(m); } const lh = w.lamp(0xffe6b0,12); w.put('cyl',0xf4f1ea,[0,base+2.98,0],[.16,.05,.16]); w.put('cyl',lh,[0,base+3.05,0],[.08,.12,.08]); w.put('cone',0xd9482b,[0,base+3.17,0],[.13,.12,.13]);
      w.tick.push(t => bg.rotation.y = calm ? 1.9 : 1.9+t*.35);
      const L = []; for (let i = 0; i < 12; i++) L.push({x:.43+rnd(.06),z:3.1,to:[.42,1.15],v:rnd(.03,.06),lamp:i%2===0,y:.135}); for (let i = 0; i < 18; i++) { const a = rnd(.1,3.05), r = rnd(.85,1); L.push({x:Math.cos(a)*r*.95,z:Math.sin(a)*r*.62,f:rnd()<.6?Math.atan2(Math.cos(a),Math.sin(a)):Math.atan2(-Math.cos(a),-Math.sin(a)),m:pickOf(['raise','stand','point','sit']),b:1,y:.5}); } crowd(w,L);
      birds(w,26,[.4,2.7,.2],2.1,0xffffff,.075); return w;
    },

    /* la Lune : pas d'air, des ombres nettes, la Terre au loin */
    lune(p) {
      const H = (x,z) => { let y = .05*Math.sin(x*1.1+z*.7)+.035*Math.sin(x*2.3-z*1.9)+.012*Math.sin(x*7+z*5); for (const [a,b,r,d] of [[-2.6,1.7,.85,.2],[2.7,2.5,.6,.15],[-4.8,-2,1.6,.35],[4.8,-1.6,1.2,.28],[.7,4.0,.45,.1],[-1,-5,1.9,.4],[-.9,3.0,.26,.07],[1.6,1.3,.22,.05],[7.5,-6,2.4,.5],[-9,-7,2.8,.6]]) { const q = Math.hypot(x-a,z-b)/r; if (q < 1.6) y += q < 1 ? d*(q*q*1.35-1) : d*.35*Math.pow((1.6-q)/.6,2); } const e = Math.hypot(x,z); if (e < 1.7) y *= step(.8,1.7,e); if (e > 9) y += (e-9)*(e-9)*.0011*(1+Math.sin(Math.atan2(z,x)*9)*.5)+Math.max(0,e-13)*.06*Math.abs(Math.sin(x*.35)*Math.cos(z*.22)); return y; };
      const w = makePlace(p, {glow:0xbfe4ff, noon:noon(0x05070b,0x010204), set:noon(0x05070b,0x010204), night:noon(0x060b16,0x010204), fog:[60,400], cloud:0, height:H, hard:1, moon:1});
      const g = new T.PlaneGeometry(90,90,phone?260:460,phone?260:460).rotateX(-PI/2), q = g.attributes.position; for (let i = 0; i < q.count; i++) { let x = q.getX(i), z = q.getZ(i); x = Math.sign(x)*Math.pow(Math.abs(x)/45,1.9)*45; z = Math.sign(z)*Math.pow(Math.abs(z)/45,1.9)*45; q.setXYZ(i,x,H(x,z),z); } g.computeVertexNormals();
      ground(w, {color:0x9b9a98, geo:g, pat:'diffuseColor.rgb*=.72+.5*fbm(P*4.)+.22*(ns(P*38.)-.5)*smoothstep(.12,.0,fw);'});
      w.many('ico',std(0x8d8c8a,{flatShading:true}),420,M => { const x = rnd(-11,11), z = rnd(-9,6), s = Math.pow(rnd(),4)*.16+.012; M.position.set(x,H(x,z)+s*.3,z); M.scale.set(s,s*.7,s*.9); M.rotation.set(rnd(3),rnd(3),0); });
      /* la Terre */
      const eu = {sun:w.sky.sun}, earth = new T.Mesh(new T.SphereGeometry(5.2,64,48),new T.ShaderMaterial({uniforms:{...eu,t:w.sky.t},fog:false,vertexShader:'varying vec3 n,o; void main(){n=normalize(mat3(modelMatrix)*normal);o=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`varying vec3 n,o; uniform vec3 sun; uniform float t; ${NOISE}
        void main(){ vec3 q=normalize(o); vec2 u=vec2(atan(q.x,q.z)*1.6+.6+t*.004,q.y*2.4); float land=smoothstep(.5,.56,fbm(u*1.5+2.)); vec3 c=mix(vec3(.015,.12,.38),mix(vec3(.09,.27,.09),vec3(.48,.36,.18),fbm(u*3.)),land); c=mix(c,vec3(.95),smoothstep(.78,.92,abs(q.y)+.12*fbm(u*4.))); c=mix(c,vec3(1.),smoothstep(.5,.78,fbm(u*vec2(2.2,3.6)+vec2(t*.01,9.)))*.92);
          vec3 L=normalize(vec3(sun.x,sun.y+.2,.75)); float d=max(dot(normalize(n),L),0.); vec3 v=c*(.012+d*1.7); float r=pow(1.-max(normalize(n).z,0.),2.6); v+=vec3(.25,.55,1.)*r*(.08+d*1.5); float city=step(.83,ns(u*42.))*land*smoothstep(.16,.0,d); v+=vec3(1.,.7,.3)*city*.9; gl_FragColor=vec4(v,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`})); earth.position.set(-11.5,14.6,-52); earth.rotation.z = .4; w.s.add(earth); w.tick.push(t => earth.rotation.y = t*.01);
      /* module, rover, dômes, antenne */
      const put = w.put, gold = {metalness:.9,roughness:.3,envMap:w.env,envMapIntensity:.8}, lit = w.lamp(0xffd79a,4), white = 0xf0f1f3;
      const lm = new T.Group(); lm.position.set(-2.95,H(-2.95,-.9)+.02,-.9); w.s.add(lm); put('cyl',0xe0a63a,[0,.3,0],[.3,.2,.3],[0,.3,0],gold,lm); put('ico',white,[0,.52,0],[.23,.2,.23],[0,0,0],0,lm); put('box',lit,[.03,.54,.2],[.1,.06,.03],[0,0,0],0,lm); put('cyl',white,[.1,.75,0],[.01,.2,.01],[0,0,0],0,lm); for (let i = 0; i < 4; i++) { const a = i*PI/2+.7; put('cyl',0xe0a63a,[Math.cos(a)*.32,.15,Math.sin(a)*.32],[.012,.42,.012],[Math.sin(a)*.5,0,-Math.cos(a)*.5],gold,lm); put('cyl',0xb9bcc2,[Math.cos(a)*.42,.0,Math.sin(a)*.42],[.06,.015,.06],[0,0,0],0,lm); }
      const dome = (x,z,r) => { const y = H(x,z); put('sph',white,[x,y,z],[r,r*.8,r]); put('cyl',lit,[x,y+r*.24,z],[r*.985,r*.12,r*.985]); put('cyl',white,[x,y+.06,z+r*.95],[.07,.3,.07],[PI/2,0,0]); }; dome(2.5,-1.7,.42); dome(3.35,-1.45,.3); dome(3.0,-2.5,.34); put('cyl',white,[2.95,H(2.95,-1.6)+.08,-1.6],[.06,.6,.06],[0,0,PI/2]);
      put('cyl',0xb9bcc2,[1.7,.25,-2.2],[.015,.6,.015]); put(new T.SphereGeometry(.24,20,10,0,PI*2,0,PI*.35),std(white,{side:T.DoubleSide}),[1.7,.72,-2.2],1,[2.4,.3,0]);
      for (let i = 0; i < 5; i++) { const x = 4.2+i*.36, z = .1-i*.2, y = H(x,z); put('box',0x17306b,[x,y+.2,z],[.32,.01,.24],[.7,-.2,0],{metalness:.5,roughness:.2,envMap:w.env}); put('cyl',0xb9bcc2,[x,y+.09,z],[.008,.2,.008]); }
      const rv = new T.Group(); w.s.add(rv); put('box',white,[0,.1,0],[.2,.05,.34],[0,0,0],0,rv); put('box',0xe0a63a,[0,.15,-.1],[.18,.06,.1],[0,0,0],gold,rv); put('cyl',0xb9bcc2,[.05,.24,.12],[.006,.2,.006],[0,0,0],0,rv); put('sph',lit,[-.07,.11,.18],.018,[0,0,0],0,rv); put('sph',lit,[.07,.11,.18],.018,[0,0,0],0,rv); for (const x of [-.12,.12]) for (const z of [-.12,0,.12]) put('cyl',0x3a3d42,[x,.045,z],[.045,.03,.045],[0,0,PI/2],0,rv);
      const drive = t => { const u = t*.05+.9, x = Math.cos(u)*2.1, z = 1.9+Math.sin(u)*.75; rv.position.set(x,H(x,z)+.005,z); rv.rotation.y = Math.atan2(-Math.sin(u)*2.1,Math.cos(u)*.75); }; drive(0); w.tick.push(drive);
      const L = []; for (let i = 0; i < 9; i++) { const a = .35+i*.3; L.push({x:Math.cos(a)*1.25,z:Math.sin(a)*.95,f:Math.atan2(-Math.cos(a),-Math.sin(a)),m:pickOf(['stand','raise','point']),b:i%2,sz:1.15}); } for (let i = 0; i < 13; i++) { const x = rnd(-3.6,3.6), z = rnd(.9,4.2); L.push({x,z,to:[x+rnd(-1,1),z+rnd(-.7,.7)],v:.05,sz:1.15}); } L.push({x:-.55,z:4.9,to:[-.35,4.3],v:.03,sz:1.15},{x:.15,z:5.0,f:2.9,m:'point',sz:1.15}); crowd(w,L,true);
      put('cyl',0xd0d3d8,[-1.5,.24,.9],[.006,.5,.006]); put('box',std(0xf0a81c),[-1.38,.42,.9],[.24,.14,.006]);
      return w;
    },
  };

  /* ================= moteur ================= */
  let W = 1, H = 1, time = 0; const live = {};
  const place = p => { if (!live[p.id]) { seed = 11 + PLACES.indexOf(p) * 97; live[p.id] = MAKE[p.id](p); threads(live[p.id]); } return live[p.id]; };
  const cam = new T.PerspectiveCamera(34, 1, .05, 900), cam2 = cam.clone();
  const rt = new T.WebGLRenderTarget(4, 4, {type:T.HalfFloatType, samples:phone ? 0 : 2});
  const flare = new T.Sprite(new T.ShaderMaterial({transparent:true, depthTest:false, depthWrite:false, blending:T.AdditiveBlending, uniforms:{a:{value:0}, c:{value:C(0)}}, vertexShader:'varying vec2 q; void main(){q=uv*2.-1.;vec4 v=modelViewMatrix*vec4(0.,0.,0.,1.);v.xy+=position.xy*2.*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*v;}', fragmentShader:'varying vec2 q; uniform float a; uniform vec3 c; void main(){float r=length(q);float g=pow(max(0.,1.-r),3.2)*.55; float s=pow(max(0.,1.-abs(q.y)*26.),2.)*pow(max(0.,1.-abs(q.x)),3.)*.25; gl_FragColor=vec4(c*(g+s)*a,1.);}'}));
  const sun = {x:.4, y:.4, tx:.4, ty:.4, live:false}, A = C(0), B = C(0);
  const lerp3 = (out, n, d, s, k, ng) => out.set(s).lerp(A.set(d), k).lerp(B.set(n), ng);

  /* distance du soleil au texte ; rend 1 quand il est derrière */
  function backlit(day) {
    const b = hero.getBoundingClientRect(), x = b.left + sun.x * W, y = b.top + sun.y * H; let near = 0;
    for (const q of hero.querySelectorAll('h1, p[data-description]')) { const c = q.getBoundingClientRect(), d = Math.hypot(Math.max(c.left - x, 0, x - c.right), Math.max(c.top - y, 0, y - c.bottom)) / H, on = d < .13 && day > .5; q.toggleAttribute('data-backlit',on); if (on) near = Math.max(near, 1 - d / .13); }
    return near;
  }
  function draw(p, thumb) {
    const w = place(p), o = w.o, small = W <= 800, cx = small ? .5 : p.cx, hy = small ? .8 : p.hy, z = small ? p.z * 1.32 : p.z, t = time;
    /* caméra fixe */
    const vis = 2 * z * Math.tan(17 * PI / 180); cam.aspect = W / H; cam.position.set(0, p.h, z); cam.rotation.set(0,0,0); cam.setViewOffset(W, H, (.5 - cx) * W, (.5 - hy) * H, W, H); cam.updateMatrixWorld(); w.dome.position.copy(cam.position);
    /* soleil : exactement sous la souris */
    const sx = thumb ? p.sun[0] : sun.x, sy = thumb ? p.sun[1] : sun.y, dx = (sx - cx) * vis * W / H / z, dy = (hy - sy) * vis / z, e = (hy - sy) / hy;
    const lune = o.moon, k = step(.02,.62,e), night = 1 - step(-.13,.03,e), day = 1 - night, dir = V(dx,dy,-1).normalize();
    const S = w.sky; S.sun.value.copy(dir); S.t.value = t; S.night.value = lune ? Math.max(.75,night) : night; S.vis.value = 1 - step(-.0,-.1,e);
    lerp3(S.hor.value, o.night[0], o.noon[0], o.set[0], k, night); lerp3(S.zen.value, o.night[1], o.noon[1], o.set[1], k, night); S.sc.value.set(lune ? 0xffffff : 0xff8a45).lerp(A.set(0xfff3dc), k); w.s.fog.color.copy(S.hor.value);
    /* ombres : le soleil est derrière, elles viennent vers nous et tournent avec lui */
    w.sun.position.set(dx * 1.25, Math.max(dy, .015) * 1.75 + .07, lune ? -.55 : -.8).normalize().multiplyScalar(24); w.sun.color.copy(S.sc.value); w.sun.intensity = (lune ? 5.5 : mix(6.2, 4.6, k)) * day;
    w.glint.position.set(dx * 2.6, .25 + dy * 1.6, 1.15); w.glint.color.copy(S.sc.value).lerp(A.set(0xf4f8ff), .35 + k * .4); w.glint.intensity = (lune ? .95 : mix(.8, 1.1, k)) * day; w.moon.intensity = (lune ? .5 : .75) * night;
    w.hemi.color.copy(S.zen.value).lerp(A.set(0xffffff), lune ? .05 : .35 * day); w.hemi.groundColor.copy(S.hor.value); w.hemi.intensity = lune ? .5 + night * .8 : mix(1.35, 1.75, k) * day + night * 1.1;
    /* reflets de la carte : le studio tourne avec le soleil */
    const breathe = .9 + (calm ? 0 : Math.sin(t * 1.3) * .1);
    for (const m of w.mats) { m.envMapRotation.set(-.35 + e * .9, dx * 2.1, 0); m.envMapIntensity = lune ? mix(1.9,.5,night) : mix(mix(.95, 1.25, k), .28, night); if (m.name === 'Light') m.emissiveIntensity = .6 + night * 7; if (m.name === 'Fins') m.emissiveIntensity = night * 1.5 * breathe; if (m.name === 'Cavity') m.emissiveIntensity = night * .55 * breathe; }
    if (w.cityMat) w.cityMat.envMapIntensity = mix(.6, .12, night);
    w.inner.intensity = night * 46 * breathe; w.inner.castShadow = night > .02; for (const l of w.halo) l.intensity = night * 3.2 * breathe;
    w.beamU.a.value = night * breathe; for (const [m, x] of w.lamps) m.emissiveIntensity = night * x;
    w.th.a.value = night; w.th.t.value = calm ? 0 : t; w.th.px.value = H * R.getPixelRatio() / (2 * Math.tan(17 * PI / 180));
    if (!calm) w.fans.forEach(f => f.rotation.z = -t * (.5 + night * 1.6)); for (const f of w.tick) f(calm ? 0 : t);
    /* éclat dans l'œil, caché quand le soleil passe derrière la carte */
    const X = dx * z, Y = p.h + dy * z, top = (o.base || 0) + 3, hid = step(.95,.6,Math.abs(X)) * step(top + .15, top - .15, Y); w.s.add(flare); flare.position.set(X, Y, 0); flare.scale.setScalar(vis * .62); const near = thumb ? 0 : backlit(day); flare.material.uniforms.a.value = (1 - near * (lune ? .8 : .3)) * S.vis.value * (1 - hid * .93) * (lune ? .75 : mix(.7,.32,k)); flare.material.uniforms.c.value.copy(S.sc.value);
    /* miroir : même vue, depuis sous la surface */
    if (w.mirror) { const d = R.getDrawingBufferSize(new T.Vector2()), q = phone ? .5 : .75, a = Math.round(d.x*q), b = Math.round(d.y*q); if (rt.width !== a || rt.height !== b) rt.setSize(a, b);
      cam2.fov = cam.fov; cam2.aspect = W / H; cam2.position.set(0, -p.h, z); cam2.setViewOffset(W, H, (.5 - cx) * W, -(.5 - hy) * H, W, H); cam2.updateMatrixWorld(); w.gu.mir.value = null; w.ground.visible = false; R.setRenderTarget(rt); R.clear(); R.render(w.s, cam2); R.setRenderTarget(null); w.ground.visible = true; w.gu.mir.value = rt.texture; w.gu.res.value.copy(d); }
    w.gu.gt.value = calm ? 0 : t; R.render(w.s, cam);
  }

  const size = () => {
    W=hero.clientWidth||1; H=hero.clientHeight||1;
    R.setPixelRatio(Math.min(devicePixelRatio,phone?1.5:2));
    R.setSize(W,H,false);
  };
  function thumb(p){
    const c=list.querySelector('[data-id="'+p.id+'"] canvas')?.getContext('2d');
    if(!c)return;
    const width=W,height=H,ratio=R.getPixelRatio();
    W=240;H=100;R.setPixelRatio(1);R.setSize(W,H,false);
    draw(p,true);
    c.drawImage(canvas,0,0);
    W=width;H=height;R.setPixelRatio(ratio);R.setSize(W,H,false);
    draw(cur);
  }
  const aim=e=>{
    const b=hero.getBoundingClientRect();
    sun.tx=(e.clientX-b.left)/W;
    sun.ty=Math.min(1,(e.clientY-b.top)/H);
    sun.live=true;
    wake();
  };
  let frame=0,last=performance.now(),disposed=false;
  function wake(){
    if(!frame && !disposed && !document.hidden) frame=requestAnimationFrame(loop);
  }
  function loop(now){
    frame=0;
    const dt=Math.min((now-last)/1000,.05);
    last=now;
    if(!calm)time+=dt;
    if(!sun.live&&!calm){
      sun.tx=cur.sun[0]+Math.sin(time*.1)*.16;
      sun.ty=cur.sun[1]-Math.sin(time*.08)*.08;
    }
    const k=calm?1:1-Math.exp(-dt*7);
    sun.x+=(sun.tx-sun.x)*k;sun.y+=(sun.ty-sun.y)*k;
    try{draw(cur);}catch(error){onError(error);return}
    if(!calm)wake();
  }
  function enter(place){
    if(cur!==place&&!calm){
      draw(cur);
      veil.width=canvas.width;veil.height=canvas.height;
      veil.getContext("2d").drawImage(canvas,0,0);
      veil.removeAttribute("data-active");void veil.offsetWidth;veil.setAttribute("data-active","");
    }
    cur=place;
    if(!sun.live){sun.x=sun.tx=cur.sun[0];sun.y=sun.ty=cur.sun[1];}
    wake();
  }
  const watch=new ResizeObserver(()=>{size();wake()});
  const timers=[];
  function dispose(){
    if(disposed)return;
    disposed=true;
    cancelAnimationFrame(frame);
    timers.forEach(clearTimeout);
    watch.disconnect();
    for(const w of Object.values(live))disposeObjects(w.s);
    disposeObjects(model);
    for(const target of targets)target.dispose();
    rt.dispose();pm.dispose();R.dispose();
  }
  signal.addEventListener("abort",dispose,{once:true});
  hero.addEventListener('pointermove',aim,{signal});
  hero.addEventListener('pointerdown',aim,{signal});
  document.addEventListener('visibilitychange',wake,{signal});
  watch.observe(hero);
  size();enter(cur);
  PLACES.forEach((p,i)=>timers.push(setTimeout(()=>{
    try{thumb(p)}catch(error){console.error(error);size();wake()}
  },850+i*550)));
  return {enter,setPaused(value){calm=value;wake()}};
}
