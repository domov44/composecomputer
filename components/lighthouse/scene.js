import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/* cx: tower position (share of width), hy: horizon line, h and z: camera */
const PLACE = {cx:.28, hy:.72, h:.55, z:9};
/* Without a pointer the sun runs a full day: it rises on the left, sets on the right, then passes under the horizon.
   seconds: length of a day, start: angle at load (0 is sunrise), idle: ms without a pointer before the cycle resumes */
const CYCLE = {seconds:60, start:.3, idle:5000, width:.42, noon:.5, midnight:.25};

/* The camera slides with the pointer without turning, so near things move more than far ones while the horizon
   and the sun stay put. x and y: reach in scene units, copy: reach of the text in px, ease: higher is snappier */
const PARALLAX = {x:.24, y:.07, copy:8, ease:3};
/* maxPixels: about a 15" Retina screen, larger ones render at that size and upscale.
   slow: ms per frame above which the resolution drops step by step, never below half */
const QUALITY = {maxPixels:5.2e6, slow:22, step:.8, min:.5, frames:45};

/**
 * Merge meshes that never move relative to `root` into one mesh per material, to save draw calls.
 * Plain materials that only differ by colour share one material, their colour moves to the vertices.
 */
function batch(root, meshes) {
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert(), groups = new Map();
  for (const mesh of meshes) {
    const m = mesh.material;
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.children.length || Array.isArray(m) || mesh.geometry.morphAttributes.position) continue;
    const plain = m.isMeshStandardMaterial && !m.vertexColors && !m.envMap && !m.map && !m.transparent && m.emissive.getHex() === 0;
    const key = plain ? ['plain', m.flatShading, m.side, m.roughness, m.metalness].join() : m.uuid;
    if (!groups.has(key)) groups.set(key, {plain, meshes:[]});
    groups.get(key).meshes.push(mesh);
  }
  for (const {plain, meshes:group} of groups.values()) {
    if (group.length < 2) continue;
    const geometries = group.map(({geometry, material, matrixWorld}) => {
      const g = geometry.clone().applyMatrix4(toRoot.clone().multiply(matrixWorld)), n = g.attributes.position.count;
      if (!g.index) g.setIndex(Array.from({length:n}, (_, i) => i));
      if (plain) {
        g.deleteAttribute('uv'); const {r, g:green, b} = material.color;
        g.setAttribute('color', new T.BufferAttribute(Float32Array.from({length:n * 3}, (_, i) => [r, green, b][i % 3]), 3));
      }
      return g;
    });
    const merged = mergeGeometries(geometries);
    if (!merged) continue;
    const material = plain ? group[0].material.clone() : group[0].material;
    if (plain) { material.color.set(0xffffff); material.vertexColors = true; }
    const mesh = new T.Mesh(merged, material); mesh.castShadow = mesh.receiveShadow = true;
    for (const old of group) old.removeFromParent();
    root.add(mesh);
  }
}

function disposeObjects(root) {
  const resources = new Set();
  root.traverse(node => {
    if (node.geometry) resources.add(node.geometry);
    if (node.isInstancedMesh || node.isLight) resources.add(node);
    for (const material of node.material ? [node.material].flat() : []) {
      resources.add(material);
      for (const value of Object.values(material)) if (value?.isTexture && !value.isRenderTargetTexture) resources.add(value);
    }
  });
  for (const resource of resources) resource.dispose?.();
}

/**
 * @param {{canvas: HTMLCanvasElement, hero: HTMLElement, src: string, signal: AbortSignal, onError: (error: unknown) => void}} options
 */
export async function mountLighthouse({canvas, hero, src, signal, onError}) {
  const {scene: model} = await new GLTFLoader().loadAsync(src);
  if (signal.aborted) { disposeObjects(model); return; }
  const targets = [], ink = hero.querySelectorAll('[data-ink]');
  const R = new T.WebGLRenderer({canvas, antialias:true});
  R.shadowMap.enabled = true; R.shadowMap.autoUpdate = false; R.shadowMap.type = T.PCFSoftShadowMap; R.toneMapping = T.NeutralToneMapping;
  const phone = Math.min(innerWidth, innerHeight) < 600;
  const V = (x,y,z) => new T.Vector3(x,y,z), C = c => new T.Color(c), PI = Math.PI;
  const mix = (a,b,k) => a + (b - a) * k, step = (a,b,x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let seed = 11; const rnd = (a = 1, b) => { seed = seed * 16807 % 2147483647; const r = seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };
  const pickOf = a => a[Math.floor(rnd(a.length))];
  /* ===== reflections: a studio sky the sun rotates ===== */
  const pm = new T.PMREMGenerator(R);
  const envOf = (low, high, sun) => {
    const s = new T.Scene(); s.background = C(low);
    const b = (c,f,x,y,z,w,h) => { const m = new T.Mesh(new T.PlaneGeometry(w,h), new T.MeshBasicMaterial({color:C(c).multiplyScalar(f), side:T.DoubleSide})); m.position.set(x,y,z); m.lookAt(0,0,0); s.add(m); };
    b(high,1.6,0,9,2,16,12); b(sun,16,.6,2.2,7,1.1,4.6); b(sun,5,-3.6,2,6,.8,6); b(high,3,6,2,2,2,7); b(high,2,-7,1,0,2,8);
    const target = pm.fromScene(s, .025); targets.push(target); disposeObjects(s); return target.texture;
  };

  /* ===== sky: day, sunset, night ===== */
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

  /* ===== scene toolkit ===== */
  const std = (c, o = {}) => new T.MeshStandardMaterial({color:c, roughness:.85, ...o});
  const G = {box:new T.BoxGeometry(1,1,1), cyl:new T.CylinderGeometry(1,1,1,20), cone:new T.ConeGeometry(1,1,20), sph:new T.SphereGeometry(1,24,16), ico:new T.IcosahedronGeometry(1,1), cap:new T.CapsuleGeometry(1,2,4,8)};
  function makePlace(o) {
    const s = new T.Scene(), w = {s, tick:[], lamps:[], o};
    const cache = new Map(), mat = (c, x) => { const k = c + JSON.stringify(x || '', (n, v) => v?.isTexture ? v.id : v); if (!cache.has(k)) cache.set(k, std(c, x)); return cache.get(k); };
    /* place a mesh: shape, colour, position, size, rotation */
    w.put = (g, c, pos, size, rot = [0,0,0], x, to = s) => { const m = new T.Mesh(typeof g === 'string' ? G[g] : g, c.isMaterial ? c : mat(c, x)); m.position.set(...pos); m.scale.set(...[size].flat().length === 3 ? size : [size,size,size]); m.rotation.set(...rot); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
    /* lamp: off by day, on at night */
    w.lamp = (c, k = 3) => { const m = std(c, {emissive:C(c), emissiveIntensity:0}); w.lamps.push([m, k]); return m; };
    w.many = (g, m, n, f) => { const q = new T.InstancedMesh(typeof g === 'string' ? G[g] : g, m, n), M = new T.Object3D(); for (let i = 0; i < n; i++) { M.rotation.set(0,0,0); M.scale.setScalar(1); const c = f(M, i); M.updateMatrix(); q.setMatrixAt(i, M.matrix); if (c !== undefined) q.setColorAt(i, C(c)); } q.castShadow = q.receiveShadow = true; q.frustumCulled = false; s.add(q); return q; };

    /* sky */
    w.sky = {hor:{value:C(0)}, zen:{value:C(0)}, sc:{value:C(0)}, sun:{value:V(0,1,0)}, night:{value:0}, cloud:{value:o.cloud}, t:{value:0}, vis:{value:1}, air:{value:1}};
    w.dome = new T.Mesh(new T.SphereGeometry(500,48,32), new T.ShaderMaterial({side:T.BackSide, depthWrite:false, fog:false, uniforms:w.sky, vertexShader:'varying vec3 d; void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader:SKYF})); w.dome.renderOrder = -1; s.add(w.dome);
    s.fog = new T.Fog(0xffffff, o.fog[0], o.fog[1]);

    /* lights */
    const sun = w.sun = new T.DirectionalLight(0xffffff, 4); sun.castShadow = true; Object.assign(sun.shadow.camera, {left:-12,right:25,top:21,bottom:-9,near:1,far:100}); sun.shadow.mapSize.setScalar(phone ? 2048 : 4096); sun.shadow.bias = -.0005; sun.shadow.normalBias = .015; sun.shadow.radius = 3; s.add(sun);
    w.glint = new T.DirectionalLight(0xffffff, 1); w.moon = new T.DirectionalLight(0x9fc0ff, 0); w.moon.position.set(-4,7,5); w.hemi = new T.HemisphereLight(0xffffff, 0xffffff, 1); s.add(w.glint, w.moon, w.hemi);
    const base = o.base;
    w.inner = new T.SpotLight(o.glow, 0, 14, 1.25, .8, 1.4); w.inner.position.set(0, base + 1.3, .55); w.inner.target.position.set(0, 0, 4.2); w.inner.castShadow = true; w.inner.shadow.mapSize.setScalar(1024); w.inner.shadow.bias = -.002; w.inner.shadow.camera.near = .15; s.add(w.inner, w.inner.target);
    w.halo = [[-.9,2.2],[.9,.75]].map(([x,y]) => { const l = new T.PointLight(o.glow, 0, 7, 1.6); l.position.set(x, base + y, .7); s.add(l); return l; });

    /* the WordPress model, standing upright and fitted to the tower */
    w.env = envOf(C(o.set[0]).lerp(C(0x8b97a3), .72), o.noon[0], 0xfff4e2);
    const hold = new T.Group(), size = new T.Vector3(), box = new T.Box3().setFromObject(model, true);
    if (box.getSize(size).x > size.y) model.rotation.z = PI / 2;
    box.setFromObject(model, true); box.getSize(size); const middle = box.getCenter(new T.Vector3());
    /* keep a sensible origin (the RTX is authored around its body, not its bracket), recentre anything else */
    if (middle.length() > size.length() * .1) model.position.sub(middle);
    hold.scale.setScalar(3.1 / Math.max(.001, size.y)); hold.position.set(0, base + 1.47, 0); hold.rotation.y = o.yaw; hold.add(model); s.add(hold);
    w.fans = []; w.mats = new Set();
    model.traverse(node => {
      if (node.name.startsWith('Fan') && !node.parent?.name.startsWith('Fan')) w.fans.push([node, node.quaternion.clone()]);
      if (!node.isMesh) return;
      node.castShadow = node.receiveShadow = true;
      for (const m of [node.material].flat()) {
        if (w.mats.has(m) || !m.isMeshStandardMaterial) continue;
        w.mats.add(m); m.envMap = w.env; m.roughness = Math.max(.16, m.roughness * .85); m.side = T.DoubleSide;
        if (['Light', 'Fins', 'Cavity'].includes(m.name)) m.emissive.set(o.glow);
      }
    });
    const fixed = []; model.traverse(node => { for (let q = node; q; q = q.parent) if (w.fans.some(([fan]) => fan === q)) return; fixed.push(node); });
    batch(model, fixed); for (const [fan] of w.fans) batch(fan, [...fan.children]);
    w.beamU = {a:{value:0}, c:{value:C(o.glow)}};
    return w;
  }

  /* ===== sea: pattern, mirror reflections, ripples ===== */
  function ground(w, {color, rough = 1, pat = '', mirror = '0.', ripple = 0, size = 700, geo}) {
    const g = geo || new T.PlaneGeometry(size, size).rotateX(-PI/2), m = std(color, {roughness:rough});
    w.gu = {mir:{value:null}, res:{value:new T.Vector2(1,1)}, gt:{value:0}, night:w.sky.night, sunU:{value:new T.Vector2()}, sunC:{value:C(0)}, mask:{value:null}, sunY:{value:.5}};
    m.onBeforeCompile = sh => { Object.assign(sh.uniforms, w.gu);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 gp;').replace('#include <begin_vertex>', '#include <begin_vertex>\ngp=position.xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>').replace('#include <common>', `#include <common>
        uniform sampler2D mask; uniform float sunY; varying vec2 gp; uniform sampler2D mir; uniform vec2 res,sunU; uniform vec3 sunC; uniform float gt,night; ${NOISE}
        vec3 soft(vec2 u,float b){vec3 c=vec3(0.);for(int i=-2;i<=2;i++)c+=texture2D(mir,clamp(u+vec2(0.,float(i)*b),.002,.998)).rgb;return c*.192;}
        vec2 h2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5);}
        float crack(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);float d=length(g+h2(i+g)-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return b-a;}
        float wave(vec2 p){return ns(p*3.+vec2(gt*.35,gt*.2))+.5*ns(p*7.3-vec2(gt*.5,-gt*.3))+.25*ns(p*17.+gt*.6);}
        vec2 rip=vec2(0.); float wet=0.;`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n vec2 P=gp; float fw=fwidth(P.y); float dist=length(vViewPosition); wet=${mirror};\n${pat}\n`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n #define RP ${ripple.toFixed(3)}
          if(RP>0.){float e=.02; vec2 q=gp; float a=wave(q); rip=vec2(wave(q+vec2(e,0.))-a,wave(q+vec2(0.,e))-a)/e*RP*wet/(1.+dist*dist*.012); normal=normalize(normal+vec3(-rip.x,0.,-rip.y));}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,.16,wet);`)
        /* the glitter path below already draws the sun on the water: drop the specular of the sun and glint lights
           (directional lights 0 and 1), otherwise a second, offset reflection shows up as the sun touches the horizon */
        .replace('#include <lights_fragment_begin>', 'vec3 lampSpecular;\n' + T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `
          #if UNROLLED_LOOP_INDEX == 0
            lampSpecular = reflectedLight.directSpecular;
          #elif UNROLLED_LOOP_INDEX == 2
            reflectedLight.directSpecular = lampSpecular;
          #endif
          $&`))
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directSpecular*=night;')
        .replace('#include <opaque_fragment>', `if(wet>0.01){vec2 uv=gl_FragCoord.xy/res; uv.y=1.-uv.y; uv+=vec2(rip.x*.05,-abs(rip.y)*.10); float fr=pow(1.-max(dot(normalize(vViewPosition),vec3(0.,1.,0.)),0.),2.5);
          outgoingLight=mix(outgoingLight,soft(uv,RP*.045),wet*mix(.35,1.,fr));
          if(RP>0.){ outgoingLight*=mix(1.,.60+.40*getShadowMask(),wet*(1.-night)); float sx=gl_FragCoord.x/res.x, open=0.; for(int i=-1;i<=1;i++) open+=texture2D(mask,vec2(sx,sunY+float(i)*.022)).r/3.; float gx=(gl_FragCoord.x/res.x-sunU.x)*res.x/res.y, wd=.035+.35/(dist+2.); float sp=mix(smoothstep(.56,.80,ns(vec2(P.x*7.+gt*.3,P.y*15.-gt*.5))),.28,smoothstep(.05,.4,fw*8.)); outgoingLight+=sunC*exp(-gx*gx/(wd*wd))*sp*sunU.y*wet*open; }}\n#include <opaque_fragment>`); };
    w.ground = new T.Mesh(g, m); w.ground.receiveShadow = true; w.s.add(w.ground);
  }

  const COATS = [0xd9482b,0xf0a81c,0x2f6fd0,0x1f9a83,0xf3efe6,0x7a3fa0,0xe8799a,0x21364f,0x8a5a34,0x3b8fb8,0xc62f55,0x4c5a35], SKIN = [0xf1c9a5,0xd9a074,0xa86b43,0x6f4329,0xe8b48c];
  const YXZ = o => (o.rotation.order = 'YXZ', o);
  const HULL = new T.SphereGeometry(1,14,8,0,PI*2,PI/2,PI/2);
  const sail = (a,b,c) => { const s = new T.BufferGeometry(); s.setAttribute('position',new T.BufferAttribute(new Float32Array([...a,...b,...c]),3)); s.computeVertexNormals(); return s; };
  function sailboat(w, k, c, hc = 0x8a4b2c) {
    const g = YXZ(new T.Group()); g.scale.setScalar(k); w.s.add(g); const P = (...a) => w.put(...a), m = std(c,{side:T.DoubleSide,emissive:C(c),emissiveIntensity:.05});
    P(HULL,hc,[0,.05,0],[.1,.08,.27],[0,0,0],{side:T.DoubleSide},g); P('box',0xc79c6c,[0,.048,0],[.16,.01,.4],[0,0,0],0,g); P('cyl',0x6b4a33,[0,.38,.02],[.006,.68,.006],[0,0,0],0,g);
    P(sail([0,.7,0],[0,.1,0],[.07,.1,-.27]),m,[0,0,0],1,[0,0,0],0,g); P(sail([0,.62,.04],[0,.1,.05],[.05,.1,.27]),m,[0,0,0],1,[0,0,0],0,g);
    P('sph',w.lampB ||= w.lamp(0xffd08a,7),[0,.13,.2],.018,[0,0,0],0,g); P('sph',pickOf(COATS),[0,.1,-.1],[.022,.045,.022],[0,0,0],0,g); P('sph',pickOf(SKIN),[0,.16,-.1],.016,[0,0,0],0,g); batch(g, [...g.children]); return g;
  }
  const life = w => { const D2 = {side:T.DoubleSide};
      const wakeM = () => new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{a:{value:0},t:w.sky.t,n:w.sky.night},vertexShader:'varying vec2 q; void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`varying vec2 q; uniform float a,t,n; ${NOISE} void main(){ float d=1.-q.y, x=abs(q.x-.5)*2., e=.12+d*.85; float arm=smoothstep(.16,.0,abs(x-e)), mid=smoothstep(.30,.0,x)*(1.-d); float f=(arm*.9+mid*.8)*pow(1.-d,1.3)*(.45+.75*ns(vec2(q.x*16.,d*18.+t*2.))); gl_FragColor=vec4(vec3(1.,.98,.95)*(1.-n*.55),f*a); }`});
      /* follow a path; u(t) returns progress from 0 to 1, the wake follows speed */
      const sailTo = (g,pts,u,heel=0,len=1.3) => { const cv = new T.CatmullRomCurve3(pts.map(([x,z]) => V(x,0,z)),false,'centripetal'), wk = new T.Mesh(new T.PlaneGeometry(.62,len).rotateX(-PI/2).translate(0,0,-len/2),wakeM()); wk.rotation.order = 'YXZ'; w.s.add(wk); cv.arcLengthDivisions = 400; const L = cv.getLength(), q = rnd(6);
        const go = t => { const a = Math.min(.999,Math.max(.001,u(t))), b = Math.min(.999,Math.max(.001,u(t+.1))), c = cv.getPointAt(a), d = cv.getTangentAt(a), sp = Math.min(1,Math.abs(b-a)*L*22), f = Math.atan2(d.x,d.z); g.position.set(c.x,Math.sin(t*1.2+q)*.012,c.z); g.rotation.set(Math.sin(t+q)*.03-sp*.03,f,heel+Math.sin(t*1.3+q)*.03); wk.position.set(c.x+Math.sin(f)*.1,.022,c.z+Math.cos(f)*.1); wk.rotation.y = f; wk.material.uniforms.a.value = sp; }; go(0); w.tick.push(go); };
      const wing = new T.BufferGeometry(); wing.setAttribute('position',new T.BufferAttribute(new Float32Array([0,0,.2, 0,0,-.16, .55,.06,.06, .55,.06,.06, 0,0,-.16, 1.1,0,-.14]),3)); wing.computeVertexNormals(); const wingL = wing.clone().scale(-1,1,1);
      const flock = (list,col,tip) => { const n = list.length, mk = (g,c) => { const q = new T.InstancedMesh(g,std(c,D2),n); q.castShadow = true; q.frustumCulled = false; w.s.add(q); return q; }, bd = mk(new T.SphereGeometry(1,10,8).scale(.13,.12,.34),col), hd = mk(new T.SphereGeometry(1,8,6).scale(.085,.08,.1).translate(0,.1,.32),col), bk = mk(new T.ConeGeometry(.03,.13,5).rotateX(PI/2).translate(0,.08,.46),0xf39a1e), a = mk(wing,tip), b = mk(wingL,tip), o = new T.Object3D(), k = new T.Object3D(), M = new T.Matrix4(); o.rotation.order = 'YXZ';
        const run = t => { list.forEach((f,i) => { const s = f(t); o.position.set(s.x,s.y,s.z); o.rotation.set(s.pitch||0,s.yaw,s.roll||0); o.scale.setScalar(s.size); o.updateMatrix(); for (const q of [bd,hd,bk]) q.setMatrixAt(i,o.matrix); for (const [q,d] of [[a,1],[b,-1]]) { k.position.set(d*.06,.05,0); k.rotation.set(0,s.fold ? d*1.35 : 0,d*(s.fold ? -.12 : s.flap)); k.scale.setScalar(s.fold ? .45 : 1); k.updateMatrix(); q.setMatrixAt(i,M.multiplyMatrices(o.matrix,k.matrix)); } }); for (const q of [bd,hd,bk,a,b]) q.instanceMatrix.needsUpdate = true; }; run(0); w.tick.push(run); };
    return {sailTo, flock}; };
  /* ===== island: grass hugging the rock, stone terrace ===== */
  const clamp01 = v => Math.max(0,Math.min(1,v));
  function island(w, rocks) {
    const ray = new T.Raycaster(), down = V(0,-1,0), o = V(0,0,0); rocks.forEach(r => r.updateMatrixWorld(true));
    const rh = (x,z) => { const h = ray.set(o.set(x,3,z), down) || ray.intersectObjects(rocks,false)[0]; return h ? h.point.y : -1; }, top = h => Math.max(h+.012, Math.min(.487, h+.05));
    const N = 120, J = 9, ez = .8, no = (a,s) => Math.sin(a*3+s)*.5+Math.sin(a*7+s*2.1)*.3+Math.sin(a*17+s)*.2; let E = [];
    for (let i = 0; i < N; i++) { const a = i/N*PI*2; let r = .5; while (r < 1.4 && rh(Math.cos(a)*(r+.03),Math.sin(a)*(r+.03)*ez) > .33) r += .03; E.push(r); }
    E = E.map((_,i) => Math.min(...[-2,-1,0,1,2].map(d => E[(i+d+N)%N]))); E = E.map((r,i) => (E[(i+N-1)%N]+r*2+E[(i+1)%N])/4*(.965+.035*no(i/N*PI*2,1.3)));
    const P = [], K = [], ix = [], g1 = C(0x6f9f4e), g2 = C(0x8fb75f), g3 = C(0x587f43), dry = C(0xa9a066), c = C(0);
    for (let j = 0; j <= J; j++) for (let i = 0; i < N; i++) { const a = i/N*PI*2, r = E[i]*Math.pow(j/J,.8), x = Math.cos(a)*r, z = Math.sin(a)*r*ez, h = rh(x,z), q = no(x*4+z*3,2)+no(z*5-x*2,4); P.push(x, j === J ? h-.03 : top(h), z); c.copy(g1).lerp(q > 0 ? g2 : g3, Math.min(1,Math.abs(q)*.8)); if (j >= J-1) c.lerp(dry,.45); K.push(c.r,c.g,c.b); }
    for (let j = 0; j < J; j++) for (let i = 0; i < N; i++) { const a = j*N+i, b = j*N+(i+1)%N, d = a+N, e = b+N; ix.push(a,b,d, b,e,d); }
    const g = new T.BufferGeometry(); g.setAttribute('position',new T.BufferAttribute(new Float32Array(P),3)); g.setAttribute('color',new T.BufferAttribute(new Float32Array(K),3)); g.setIndex(ix); g.computeVertexNormals(); const m = new T.Mesh(g,std(0xffffff,{vertexColors:true,side:T.DoubleSide,roughness:1})); m.castShadow = m.receiveShadow = true; w.s.add(m);
    /* terrace on a real wall */
    w.put('cyl',0xb9ae9a,[0,.38,0],[.76,.26,.52]); w.put('cyl',0xe4ddce,[0,.512,0],[.78,.022,.54]); w.put('cyl',0xd3cab8,[0,.518,0],[.68,.014,.45]);
    /* height grid for footsteps */
    const G = 56, H = []; for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) H.push(top(rh(-1.5+3*i/G,-1.2+2.4*j/G)));
    const terrace = (x,z) => (x/.78)**2+(z/.54)**2 < 1, inGrass = (x,z,k = .9) => { const a = (Math.atan2(z/ez,x)/PI/2+1)%1*N; return Math.hypot(x,z/ez) < E[Math.floor(a)%N]*k; };
    /* stone stairs, placed in front of the rock */
    const SX = .43, S0 = .62; let S1 = .95; for (; S1 < 1.6; S1 += .02) { let ok = true; for (let i = 1; i < 14 && ok; i++) for (const e of [-.11,0,.11]) if (rh(SX+e,mix(S0,S1,i/14)) > mix(.5,.134,i/14)+.005) ok = false; if (ok) break; } w.stairEnd = [SX+.02,S1+.03];
    for (let i = 0; i < 11; i++) { const Y = mix(.5,.15,i/10.5), dz = (S1-S0)/11; w.put('box',i%2 ? 0xb3a995 : 0xc2b8a4,[SX,Y/2-.05,S0+(i+.5)*dz],[.25,Y+.1,dz*1.02]); }
    const stairs = (x,z) => z > S0 && z <= S1 && Math.abs(x-SX) < .17;
    const y = (x,z) => { if (z > S1) return .134; if (stairs(x,z)) return mix(.5,.15,(z-S0)/(S1-S0)); if (terrace(x,z)) return .526; const u = clamp01((x+1.5)/3)*G, v = clamp01((z+1.2)/2.4)*G, i = Math.min(G-1,u|0), j = Math.min(G-1,v|0), n = j*(G+1)+i; return mix(mix(H[n],H[n+1],u-i),mix(H[n+G+1],H[n+G+2],u-i),v-j); };
    /* stepping stones, tufts, flowers, bushes */
    const path = [[-.82,.33],[-.78,.42],[-.71,.5],[-.62,.56],[-.51,.6],[-.4,.625],[-.28,.64],[-.16,.645],[-.04,.645],[.08,.64],[.2,.63],[.31,.61]], near = (x,z) => path.some(p => Math.hypot(p[0]-x,p[1]-z) < .075);
    w.many('cyl',std(0xd8cfbd),path.length,(M,i) => { const [x,z] = path[i]; M.position.set(x,y(x,z)+.002,z); M.rotation.y = i*1.7; M.scale.set(.046,.012,.034); });
    const spot = k => { for (let i = 0; i < 80; i++) { const a = rnd(6.28), r = Math.sqrt(rnd())*1.4, x = Math.cos(a)*r, z = Math.sin(a)*r*ez; if (inGrass(x,z,k) && !terrace(x*.96,z*.96) && !near(x,z) && !stairs(x,z+.05) && !(Math.abs(x+.92) < .19 && Math.abs(z-.12) < .16)) return [x,z]; } return [-.6,-.6]; };
    const GR = [0x7fae55,0x6a9a49,0x96bd66,0x5d8a45]; w.many(new T.ConeGeometry(1,1,4).translate(0,.5,0),std(0xffffff),520,(M,i) => { const [x,z] = spot(.9); M.position.set(x,y(x,z)-.004,z); M.rotation.set(rnd(-.35,.35),rnd(3),rnd(-.35,.35)); const s = rnd(.6,1.25); M.scale.set(.008*s,.026*s,.008*s); return GR[i%4]; });
    w.many('sph',std(0xffffff),46,(M,i) => { const [x,z] = spot(.9); M.position.set(x,y(x,z)+.026,z); M.scale.setScalar(rnd(.007,.011)); return [0xffffff,0xf6cf4a,0xe9809a,0xffffff][i%4]; });
    const B = [[-1.08,-.12,.075],[-1.0,-.2,.055],[.86,.2,.06],[.8,-.34,.08],[-.66,-.5,.07]].filter(b => inGrass(b[0],b[1],1)); w.many(new T.IcosahedronGeometry(1,1),std(0xffffff,{flatShading:true}),B.length,(M,i) => { const [x,z,r] = B[i]; M.position.set(x,y(x,z)+r*.55,z); M.rotation.y = i; M.scale.set(r,r*.85,r); return [0x4f7f45,0x5f9150][i%2]; });
    return y;
  }

  /* ===== characters: each has a routine, steps follow the distance walked ===== */
  /* steps: {to:[x,z],v} walks; {hold:s,face,pose} stops */
  function journey(x, z, steps) {
    let t = 0, d = 0; const S = steps.map(q => { if (q.to) { const [X,Z] = q.to, L = Math.hypot(X-x,Z-z), T0 = L/(q.v||.17), r = {t,d,T:T0,x,z,X,Z,L,f:Math.atan2(X-x,Z-z),q}; t += T0; d += L; x = X; z = Z; return r; } const r = {t,d,T:q.hold,x,z,X:x,Z:z,L:0,f:q.face ?? 0,q}; t += q.hold; return r; });
    const f = u => { u = ((u%t)+t)%t; let s = S[0]; for (const k of S) if (k.t <= u) s = k; const e = s.T ? (u-s.t)/s.T : 0; return {x:mix(s.x,s.X,e),z:mix(s.z,s.Z,e),f:s.f,d:s.d+s.L*e,go:s.L>0,run:(s.q.v||0)>.25,s:u-s.t,T:s.T,...(s.q.pose||{}),act:s.q.act,vis:s.q.vis??1}; }; f.T = t; return f;
  }
  function folk(w, list) {
    const n = list.length, I = g => { const q = new T.InstancedMesh(g,std(0xffffff),n); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; w.s.add(q); return q; };
    const leg = new T.CapsuleGeometry(.054,.34,3,8).translate(0,-.21,0), arm = new T.CapsuleGeometry(.037,.27,3,8).translate(0,-.14,0);
    const part = {l1:I(leg),l2:I(leg),a1:I(arm),a2:I(arm),body:I(new T.CylinderGeometry(.1,.155,.42,12).scale(1,1,.7).translate(0,.2,0)),head:I(new T.SphereGeometry(.088,14,12)),hair:I(new T.SphereGeometry(.1,12,10).scale(1,.92,1)),hat:I(new T.CylinderGeometry(.075,.16,.09,14))};
    list.forEach((a,i) => { for (const q of ['a1','a2','body']) part[q].setColorAt(i,C(a.coat)); for (const q of ['l1','l2']) part[q].setColorAt(i,C(a.pants)); part.head.setColorAt(i,C(a.skin||0xe8b48c)); part.hair.setColorAt(i,C(a.hair||0x3a2618)); part.hat.setColorAt(i,C(a.hat||0xffffff)); });
    const root = new T.Object3D(), up = new T.Object3D(), k = new T.Object3D(), M = new T.Matrix4(); let last = null;
    const set = (q,i,P,x,y,z,rx=0,rz=0,s=1) => { k.position.set(x,y,z); k.rotation.set(rx,0,rz); k.scale.setScalar(s); k.updateMatrix(); q.setMatrixAt(i,M.multiplyMatrices(P,k.matrix)); };
    const run = t => { const dt = last === null ? 9 : Math.min(.1,Math.abs(t-last)), e = 1-Math.exp(-dt*9); last = t;
      list.forEach((a,i) => { const P = a.at(t), q = a.q ||= {f:P.f,w:0,l:0,r:0,sit:0,bend:0,y:P.y ?? w.h(P.x,P.z),vis:P.vis}; let df = (P.f-q.f)%(PI*2); if (df > PI) df -= PI*2; if (df < -PI) df += PI*2; q.f += df*e;
        q.w = mix(q.w,P.go ? (P.run ? 1.35 : 1) : 0,e); for (const c of ['l','r','sit','bend']) q[c] = mix(q[c],P[c]||0,e); q.vis = mix(q.vis,P.vis ?? 1,e); q.y = P.y !== undefined ? P.y : mix(q.y,w.h(P.x,P.z),Math.min(1,e*1.6));
        const z = (a.size||1)*.166, ph = P.d/z*6.1, sw = Math.sin(ph)*q.w, lift = Math.abs(Math.cos(ph))*.035*q.w + (P.hop||0), idle = Math.sin(t*1.7+i*2)*.03*(1-q.w);
        root.position.set(P.x,q.y+(lift-q.sit*.4)*z,P.z); root.rotation.set(0,q.f,0); root.scale.setScalar(Math.max(.0001,z*q.vis)); root.updateMatrix();
        up.position.set(0,.455,0); up.rotation.set(q.bend+.07*q.w,sw*.12,0); up.updateMatrix(); const U = up.matrix.clone().premultiply(root.matrix);
        set(part.l1,i,root.matrix,-.066,.46,0,sw*.58-q.sit*1.45); set(part.l2,i,root.matrix,.066,.46,0,-sw*.58-q.sit*1.45+q.sit*Math.sin(t*1.5+i)*.12);
        set(part.body,i,U,0,0,0); set(part.a1,i,U,-.138,.375,0,q.l || 0 ? q.l+idle-sw*.1 : -sw*.55+idle,-.12); set(part.a2,i,U,.138,.375,0,q.r ? q.r+idle+sw*.1 : sw*.55+idle,.12);
        set(part.head,i,U,0,.505,.005,idle*2); set(part.hair,i,U,0,.53,-.018); set(part.hat,i,U,0,a.hat ? .6 : .5,0,0,0,a.hat ? 1 : .001);
        a.after?.(t,P,q,V(P.x+Math.sin(q.f)*.045*z/.152,q.y+(.68-q.sit*.4)*z,P.z+Math.cos(q.f)*.045*z/.152)); });
      for (const q of Object.values(part)) q.instanceMatrix.needsUpdate = true; };
    run(0); w.tick.push(run);
  }
  const UP = new T.Vector3(0,1,0);
  /* fishing rod: cast, wait, bite, catch */
  function rod(w) {
    const pole = w.put('cyl',0x8a5a34,[0,0,0],[.0045,1,.0045]), bob = w.put('sph',0xe2432f,[0,0,0],.016), fish = w.put('sph',0x9fb8c6,[0,0,0],[.011,.032,.017]), tail = w.put('cone',0x86a3b4,[0,0,0],[.016,.021,.007]), pos = new Float32Array(30), lg = new T.BufferGeometry(); lg.setAttribute('position',new T.BufferAttribute(pos,3)); const line = new T.Line(lg,new T.LineBasicMaterial({color:0xf2efe6,transparent:true,opacity:.75})); line.frustumCulled = false; w.s.add(line); const L = .46, C0 = 17, dir = V(0,0,0), tip = V(0,0,0), end = V(0,0,0);
    const f = (t,P,q,hand) => { const on = P.act === 'fish', c = P.s%C0, F = V(Math.sin(q.f),0,Math.cos(q.f)); pole.visible = on || P.act === 'carry'; bob.visible = line.visible = on; fish.visible = tail.visible = false; if (!pole.visible) return;
      let e = 1.15; if (on) e = c < 1.1 ? mix(2.2,.35,step(.35,.85,c)) : c < 1.9 ? mix(.35,.6,step(1.1,1.9,c)) : c < 12 ? .6+Math.sin(t*1.2)*.02-(c > 10.4 ? Math.max(0,Math.sin((c-10.4)*11))*.16 : 0) : c < 14.5 ? mix(.6,1.3,step(12,12.8,c)) : mix(1.3,2.2,step(15.6,17,c));
      f.e = q.e = e; dir.copy(F).multiplyScalar(Math.cos(e)); dir.y = Math.sin(e); pole.quaternion.setFromUnitVectors(UP,dir); pole.position.copy(hand).addScaledVector(dir,L*.42); pole.scale.y = L; tip.copy(hand).addScaledVector(dir,L*.92); if (!on) return;
      const wx = V(P.x,0.012,P.z).addScaledVector(F,.78), hang = tip.clone(); hang.y -= .2; let sag = .05;
      if (c < .6) end.copy(tip).y -= .07; else if (c < 1.5) { const u = step(.6,1.5,c); end.copy(tip).lerp(wx,u); end.y += Math.sin(u*PI)*.14; } else if (c < 12) { end.copy(wx); end.y += Math.sin(t*2.1)*.004-(c > 10.4 ? Math.max(0,Math.sin((c-10.4)*11))*.022 : 0); sag = .07; } else { const u = step(12,13,c); end.copy(wx).lerp(hang,u); end.y += Math.sin(u*PI)*.07; sag = .005; if (c < 15.8) { const wig = Math.sin(t*19)*.35*(1-step(13,15.6,c)*.7); fish.visible = tail.visible = true; fish.position.copy(end).y -= .05; fish.rotation.set(0,q.f,wig); tail.position.copy(end); tail.position.y -= .083; tail.position.x += wig*.03; } }
      bob.position.copy(end); for (let i = 0; i < 10; i++) { const u = i/9; pos[i*3] = mix(tip.x,end.x,u); pos[i*3+1] = mix(tip.y,end.y,u)-Math.sin(u*PI)*sag; pos[i*3+2] = mix(tip.z,end.z,u); } lg.attributes.position.needsUpdate = true; };
    return f;
  }
  const fishArms = P => { const c = P.s%17, a = c < .8 ? -2.3 : c < 12 ? -1.05 : c < 15.6 ? -1.75 : -2.1; return {l:a,r:a-.1,bend:c > 12 && c < 13.6 ? -.14 : .04}; };
  function people(w) {
    const HOME = [-.82,.3], TOP = [.43,.62], LOW = w.stairEnd, pier = (z,o = 0) => [.45+(z-1.05)/.105*.012+o,z], walkOut = [{to:[-.72,.5]},{to:[-.5,.6]},{to:[0,.645]},{to:[.3,.62]},{to:TOP},{to:LOW}], walkIn = [{to:LOW},{to:TOP},{to:[.3,.62]},{to:[0,.645]},{to:[-.5,.6]},{to:[-.72,.5]},{to:HOME}];
    const carry = q => ({...q,act:'carry',pose:{r:-.9}}), L = [], look = 2.95;
    /* the keeper leaves home, fishes, then returns */
    { const r = rod(w), [x,z] = pier(1.96,-.085), J = journey(...HOME,[...walkOut.map(carry),carry({to:pier(1.5)}),carry({to:[x,z]}),{hold:34,face:-PI/2,act:'fish'},carry({to:pier(1.5)}),...walkIn.map(carry),{hold:9,face:PI,vis:0}]); L.push({coat:0x2f5f8f,pants:0x39424c,hat:0x24435c,hair:0xd9d4cc,at:t => { const P = J(t+24); return P.act === 'fish' ? {...P,...fishArms(P)} : P; },after:r}); }
    /* a visitor rows in, looks at the card, leaves */
    { const g = YXZ(new T.Group()); g.scale.setScalar(.95); w.s.add(g); w.put(HULL,0x3f8f86,[0,.055,0],[.1,.075,.27],[0,0,0],{side:T.DoubleSide},g); w.put('box',0xd6ab78,[0,.03,0],[.13,.01,.4],[0,0,0],0,g); w.put('box',0xf4f1ea,[0,.052,.02],[.18,.012,.05],[0,0,0],0,g); w.put('sph',w.lamp(0xffd08a,7),[0,.1,.25],.016,[0,0,0],0,g);
      batch(g, [...g.children]);
      const oars = [-1,1].map(s => { const o = YXZ(new T.Group()); o.position.set(s*.095,.07,-.03); g.add(o); w.put('cyl',0xc79c6c,[s*.1,0,0],[.005,.27,.005],[0,0,PI/2],0,o); w.put('box',0xf4f1ea,[s*.235,0,0],[.06,.006,.026],[0,0,0],0,o); return [o,s]; });
      const In = new T.CatmullRomCurve3([V(7,0,1.0),V(4.4,0,1.25),V(2.2,0,1.15),V(1.5,0,1.42),V(1.03,0,1.86)]), Out = new T.CatmullRomCurve3([V(1.03,0,1.86),V(1.5,0,1.45),V(2.2,0,1.12),V(3.2,0,1.05),V(4.8,0,.9),V(7.4,0,1.1)]), A = 24, B = 24, dock = pier(1.86,.07);
      const J = journey(...dock,[{to:pier(1.5)},{to:LOW},{to:TOP},{to:[.3,.72]},{to:[.1,.74]},{hold:3.5,face:look,pose:{r:-1.9}},{hold:4,face:look,pose:{l:-1.5,r:-1.5}},{to:[-.18,.73]},{hold:3,face:.3,pose:{l:-2.7}},{to:[.1,.74]},{to:[.3,.72]},{to:TOP},{to:LOW},{to:pier(1.5)},{to:dock},{hold:.4,face:PI/2}]), T3 = A+J.T+B+10; let hd = null, was = 0;
      const boat = u => { const go = u < A ? 1 : u > A+J.T ? 2 : 0, c = go === 2 ? Out : In, s = go === 1 ? 1-Math.pow(1-u/A,1.7) : go === 2 ? Math.pow(Math.min(1,(u-A-J.T)/B),1.7) : 1, p = c.getPointAt(s), v = go === 2 ? c.getTangentAt(Math.min(1,s+.02)) : c.getTangentAt(s); return {p,h:Math.atan2(v.x,v.z),go,sp:go === 1 ? 1-u/A : go === 2 ? .7 : 0}; };
      L.push({coat:0xd8503f,pants:0xe8e0d0,hair:0x6b4423,at:t => { const u = (t+A+15)%T3, b = boat(u), dt = Math.min(.1,Math.abs(t-was)); was = t; if (hd === null || u < .3) hd = b.h; let df = (b.h-hd)%(PI*2); if (df > PI) df -= PI*2; if (df < -PI) df += PI*2; hd += df*(1-Math.exp(-dt*1.1));
        g.position.set(b.p.x,Math.sin(t*1.3)*.008,b.p.z); g.rotation.set(Math.sin(t*1.1)*.03,hd,Math.sin(t*1.5)*.045); const ph = t*2.6, on = b.go ? 1 : 0; for (const [o,s] of oars) { o.rotation.y = s*(on ? Math.sin(ph)*.5 : 1.2); o.rotation.z = s*(on ? -.32+Math.max(0,Math.cos(ph))*.3 : .02); }
        const aboard = {x:b.p.x,z:b.p.z,f:hd+PI,d:0,go:false,y:g.position.y+.062,sit:1,l:-1.25+Math.sin(ph)*.35,r:-1.25+Math.sin(ph)*.35,bend:-Math.sin(ph)*.22,vis:1,s:0}; if (b.go) return aboard;
        const P = J(u-A), a = u-A, z = J.T-a, k = Math.min(1,a/.9,z/.9); if (k < 1) { const e = step(0,1,k); return {...P,x:mix(b.p.x,P.x,e),z:mix(b.p.z,P.z,e),y:mix(.062,.134,e)+Math.sin(e*PI)*.05,sit:e < .4 ? 1 : 0}; } return P; }}); }
    /* a child and a dog play fetch */
    { const S = .72, K1 = [-.52,.7], K2 = [.55,.36], J = journey(...K1,[{hold:18,face:1.35,act:'L'},{to:[0,.69],v:.34},{to:K2,v:.34},{hold:9,face:-1.35,act:'R'},{to:[0,.69],v:.34},{to:K1,v:.34}]), dog = YXZ(new T.Group()), fur = 0xb9783f, ball = w.put('sph',0xe2432f,[0,0,0],.014); dog.scale.setScalar(.13); w.s.add(dog);
      w.put('box',fur,[0,.42,0],[.2,.2,.55],[0,0,0],0,dog); w.put('box',fur,[0,.62,.34],[.19,.2,.2],[0,0,0],0,dog); w.put('box',0x8a5530,[0,.58,.48],[.1,.1,.14],[0,0,0],0,dog); for (const s of [-1,1]) w.put('box',0x7a4a28,[s*.09,.72,.3],[.05,.13,.08],[0,0,s*.3],0,dog); const legs = [[-.07,.2],[.07,.2],[-.07,-.2],[.07,-.2]].map(([x,z]) => { const q = new T.Group(); q.position.set(x,.36,z); dog.add(q); w.put('box',fur,[0,-.17,0],[.06,.36,.07],[0,0,0],0,q); return q; }), tl = new T.Group(); tl.position.set(0,.5,-.27); dog.add(tl); w.put('box',fur,[0,.1,-.06],[.05,.24,.05],[-.6,0,0],0,tl);
      let dx = null, dz = 0, dd = 0, df = 0, sp = 0, pt = 0;
      L.push({size:S,coat:0x57b0b8,pants:0xc85a3a,hair:0x2a1c14,at:t => { const P = J(t+3); if (!P.act) return P; const c = P.s%9; return {...P,r:c < .5 ? 1.1 : c < .95 ? -2.6 : 0,l:c > 3.4 && c < 5.2 ? -2.5 : 0,...(c > 3.4 && c < 5.2 ? {r:-2.5,hop:Math.abs(Math.sin(c*7))*.16} : {}),bend:c > 5.6 && c < 7 ? .55 : 0}; },
        after:(t,P,q,hand) => { const right = P.act === 'L', goal = right ? [.47,.41] : [-.55,.66], sd = right ? 1 : -1, c = P.act ? P.s%9 : 8, by = [P.x+sd*.12,P.z+.03]; let tx,tz; if (!P.act) { tx = P.x-Math.sin(q.f)*.17; tz = P.z-Math.cos(q.f)*.17; } else if (c < .8 || c > 5) { [tx,tz] = by; } else { const e = c < 2.9 ? step(.8,2.6,c) : 1-step(3,5,c); tx = mix(by[0],goal[0],e); tz = mix(by[1],goal[1],e)+Math.sin(e*PI)*.05; }
          const dt = Math.min(.1,Math.abs(t-pt)); pt = t; if (dx === null) { dx = tx; dz = tz; df = -PI/2; } const e = 1-Math.exp(-dt*7), mx = (tx-dx)*e, mz = (tz-dz)*e, m = Math.hypot(mx,mz); dx += mx; dz += mz; dd += m; const v = dt ? m/dt : 0; sp = mix(sp,Math.min(1,v/.25),e); const want = v > .05 ? Math.atan2(mx,mz) : Math.atan2(P.x-dx,P.z-dz); let a = (want-df)%(PI*2); if (a > PI) a -= PI*2; if (a < -PI) a += PI*2; df += a*e;
          const sit = P.act && (c > 5.8) ? 1 : 0; dog.position.set(dx,w.h(dx,dz)+Math.abs(Math.sin(dd*32))*.02*sp,dz); dog.rotation.set(sp*Math.sin(dd*32)*.12-sit*.3*(1-sp),df,0); legs.forEach((l,i) => l.rotation.x = Math.sin(dd*32+(i > 1 ? 2.4 : 0)+(i%2)*.5)*.8*sp); tl.rotation.z = Math.sin(t*13)*.5; tl.rotation.x = -.2;
          if (P.act && c > .75 && c < 2.7) { const u = clamp01((c-.75)/.95), gx = goal[0], gz = goal[1], u2 = clamp01((c-1.7)/.5); ball.position.set(mix(hand.x,gx,u),mix(hand.y+.06,w.h(gx,gz)+.014,u)+Math.sin(u*PI)*.3+(u === 1 ? Math.abs(Math.sin(u2*PI*2))*.05*(1-u2) : 0),mix(hand.z,gz,u)); } else if (P.act && c >= 2.7 && c < 5.8) ball.position.set(dx+Math.sin(df)*.075,dog.position.y+.075,dz+Math.cos(df)*.075); else ball.position.set(hand.x+Math.sin(q.f)*.02,hand.y-.03,hand.z); }}); }
    /* a couple walks around and takes photos */
    { const tour = () => [{to:[.73,-.42]},{to:[.755,-.08]},{to:[.73,.18]},{to:[.6,.38]}], back = [{to:[-.55,.52]},{to:[-.71,.3]},{to:[-.72,-.2]},{to:[-.5,-.6]},{to:[.1,-.68]},{to:[.6,-.6]}], J1 = journey(.6,-.6,[...tour(),{to:[.3,.5]},{to:[.24,.72]},{hold:11,face:look+.15,pose:{l:-1.5,r:-1.5}},{to:[.1,.52]},...back]), J2 = journey(.6,-.6,[...tour(),{to:[.3,.5]},{to:[.06,.47]},{hold:4,face:.3,pose:{r:-2.75}},{hold:4,face:.3,pose:{l:-2.6,r:-2.6}},{hold:3.4,face:.3,pose:{r:-.7,l:-.7}},...back]), TT = Math.max(J1.T,J2.T), cat = J => t => { const u = (t%TT+TT)%TT; return J(Math.min(u,J.T-.001)); };
      const t0 = 14; L.push({coat:0x7a4f86,pants:0x2c3440,hair:0x1f1712,skin:0xb97a50,at:t => cat(J1)(t+t0)}); L.push({coat:0xf3ece0,pants:0xb5534a,hair:0x8a4a22,at:t => cat(J2)(t+t0-.9)}); }
    folk(w,L);
  }

  /* ===== the lighthouse ===== */
  const buildLighthouse = () => {
      const base = .52, w = makePlace({base, glow:0xffdf9a, noon:[0xc4e8ea,0x1c7d9e], set:[0xff9a6a,0x355f92], night:[0x173350,0x040b1a], fog:[12,85], cloud:1.05, yaw:.42});
      ground(w, {color:0x0f5668, rough:.3, ripple:.15, mirror:'.86', pat:`float r=length(P*vec2(.8,1.05)); float foam=smoothstep(.42,.75,fbm(P*6.+vec2(gt*.12,0.)))*smoothstep(1.95,1.35,r+.25*sin(gt*.8+atan(P.y,P.x)*3.)*.3); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),foam); wet*=1.-foam*.9; float cap=smoothstep(.77,.85,fbm(P*vec2(2.2,5.)-vec2(gt*.15,gt*.05)))*smoothstep(.5,.0,fw); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),cap*.6); wet*=1.-cap*.5;`});
      const rocks = [], rock = (x,y,z,sx,sy,sz,c,k) => { const g = new T.IcosahedronGeometry(1,3), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const v = V(q.getX(i),q.getY(i),q.getZ(i)), n = 1+.2*Math.sin(v.x*4+k)*Math.sin(v.y*5+k*2)+.12*Math.sin(v.z*11+k)*Math.cos(v.x*9); v.multiplyScalar(n); if (k < 2 && v.y > .72) v.y = .72+(v.y-.72)*.15; q.setXYZ(i,v.x,v.y,v.z); } g.computeVertexNormals(); const m = w.put(g,std(c,{flatShading:true}),[x,y,z],[sx,sy,sz],[0,k,0]); rocks.push(m); return m; };
      rock(0,-.06,0,1.55,.72,1.2,0x7d7468,1.0); rock(-1.35,-.1,.35,.6,.42,.5,0x6d655b,2.4); rock(1.25,-.16,-.1,.55,.5,.55,0x857b6d,3.1); rock(.95,-.1,.85,.42,.28,.36,0x6d655b,4.4);
      w.h = island(w,rocks);
      /* keeper's house and pier */
      w.put('box',0xf7f3ea,[-.92,.6,.12],[.3,.24,.24]); w.put('cone',0xd9482b,[-.92,.8,.12],[.25,.18,.22],[0,PI/4,0]); w.put('box',w.lamp(0xffc46b,5),[-.92,.61,.245],[.07,.08,.01]); w.put('box',0x6b4a33,[-.82,.56,.245],[.05,.13,.012]);
      const wood = 0x9a724c; for (let i = 0; i < 22; i++) w.put('box',wood,[.45+i*.012,.12,1.05+i*.105],[.3,.025,.09]); for (let i = 0; i < 6; i++) for (const s of [-.14,.14]) w.put('cyl',0x6b4a33,[.46+i*.055+s,.06,1.1+i*.44],[.014,.32,.014]); const lp = w.lamp(0xffd08a,7); for (let i = 0; i < 6; i++) w.put('sph',lp,[.6+i*.055,.25,1.1+i*.44],.02);
      /* boats */
      const boats = [[-3.2,3.0,1.1,0],[2.6,2.5,1.25,1],[4.6,.6,1,2],[6.4,-2.5,1,3],[3.4,-3.2,.9,4],[-4.6,-1.4,1,5],[8.5,-6,1,0],[5.2,-7,1,1],[11,-9,1.1,2],[-8,-7,1,3],[1.8,-9,1,4],[14,-14,1.2,5],[7,-13,1.1,0]], CO = [0xffffff,0xf2683c,0xf7d774,0xffffff,0x57b0b8,0xf49bb0];
      for (const [x,z,k,c] of boats) { const g = new T.Group(); g.scale.setScalar(k); w.s.add(g); w.put(HULL,pickOf([0x8a4b2c,0xf4f1ea,0x24435c]),[0,.05,0],[.1,.08,.27],[0,0,0],{side:T.DoubleSide},g); w.put('box',0xc79c6c,[0,.048,0],[.16,.01,.4],[0,0,0],0,g); w.put('cyl',0x6b4a33,[0,.38,.02],[.006,.68,.006],[0,0,0],0,g); const sm = std(CO[c],{side:T.DoubleSide,emissive:C(CO[c]),emissiveIntensity:.05}); w.put(sail([0,.7,.0],[0,.1,.0],[.07,.1,-.27]),sm,[0,0,0],1,[0,0,0],0,g); w.put(sail([0,.62,.04],[0,.1,.05],[.05,.1,.27]),sm,[0,0,0],1,[0,0,0],0,g); w.put('sph',lp,[0,.13,.2],.018,[0,0,0],0,g); w.put('sph',pickOf(COATS),[0,.1,-.1],[.022,.045,.022],[0,0,0],0,g); w.put('sph',pickOf(SKIN),[0,.16,-.1],.016,[0,0,0],0,g);
        batch(g, [...g.children]);
        const f = Math.atan2(-x,-z), ph = rnd(6); const go = t => { const u = 1-.12*Math.sin(t*.05+ph)-.05; g.position.set(x*u,Math.sin(t*1.1+ph)*.018,z*u); g.rotation.set(Math.sin(t*.9+ph)*.05,f+Math.sin(t*.05)*.1,.07+Math.sin(t*1.2+ph)*.07); }; go(0); w.tick.push(go); }
      /* rotating beams */
      const bg = w.beam = new T.Group(); bg.position.set(0,base+2.98,0); w.s.add(bg); for (const s of [0,PI]) { const g = new T.CylinderGeometry(1.1,.05,13,28,1,true).translate(0,6.5,0).rotateX(PI/2), m = new T.Mesh(g,new T.ShaderMaterial({uniforms:w.beamU,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,vertexShader:'varying float y; void main(){y=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float y; uniform float a; uniform vec3 c; void main(){gl_FragColor=vec4(c*a*pow(max(0.,1.-y),1.8)*.36,1.);}'})); m.rotation.y = s; bg.add(m); } const lh = w.lamp(0xffe6b0,12); w.put('cyl',0xf4f1ea,[0,base+2.98,0],[.16,.05,.16]); w.put('cyl',lh,[0,base+3.05,0],[.08,.12,.08]); w.put('cone',0xd9482b,[0,base+3.17,0],[.13,.12,.13]);
      w.tick.push(t => bg.rotation.y = 1.9+t*.35);
      batch(w.s, w.s.children.filter(q => q !== w.dome && q !== w.ground));
      people(w);
      const {flock} = life(w); flock(Array.from({length:17}, () => { const a = rnd(6.28), r = rnd(1.3,2.4), y = rnd(1.4,3.7), v = rnd(.2,.32), q = rnd(6); return t => { const u = a+t*v; return {x:Math.cos(u)*r,y:y+Math.sin(t*.4+q)*.18,z:Math.sin(u)*r*.65+.2,yaw:-u,roll:-.35,flap:Math.sin(t*9+q)*.6*(.35+.65*step(-.3,.4,Math.sin(t*.7+q)))+.12,size:.115}; }; }),0xffffff,0xe6ebee);
      traffic(w, [[1.1,0xf4f1ea,0x24435c,[[-9,-5],[2,-5.4],[14,-5]],95,.55,.07]]); return w;
  };

  /* boats sailing past */
  const traffic = (w, list) => { const {sailTo} = life(w); for (const [k,c,h,pts,T0,ph,heel] of list) sailTo(sailboat(w,k,c,h),pts,t => { const u = (t/T0+ph)%1; return u; },heel,1.1); };

  /* ================= engine ================= */
  let W = 1, H = 1, time = 0, tick = 0, stale = true;
  const spin = new T.Quaternion(), AXIS = V(0,0,1);
  const cam = new T.PerspectiveCamera(34, 1, .05, 900), cam2 = cam.clone();
  /* no antialiasing: the ripples blur the reflection anyway */
  const rt = new T.WebGLRenderTarget(4, 4, {type:T.HalfFloatType});
  /* the mirror only sees what is above the water */
  function aboveWater(c, h) { const P = c.projectionMatrix.elements, q = [P[8]/P[0], (1+P[9])/P[5], -1, (1+P[10])/P[14]], k = 2/(q[1] - h*q[3]); P[2] = 0; P[6] = k; P[10] = 1 - .0005; P[14] = -h*k; }
  /* mask: white sky, everything else black; then rays cast from the sun */
  const maskRT = new T.WebGLRenderTarget(4, 4, {samples:4}), black = new T.MeshBasicMaterial({color:0, fog:false, side:T.DoubleSide});
  const rayU = {mask:{value:maskRT.texture}, sun:{value:new T.Vector2()}, asp:{value:1}, a:{value:0}, h:{value:0}, c:{value:C(0)}}, rayS = new T.Scene(), rayC = new T.OrthographicCamera(-1,1,1,-1,0,1);
  { const q = new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial({uniforms:rayU, transparent:true, depthTest:false, depthWrite:false, blending:T.CustomBlending, blendSrc:T.OneFactor, blendDst:T.OneMinusSrcColorFactor, vertexShader:'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader:`varying vec2 u; uniform sampler2D mask; uniform vec2 sun; uniform float asp,a,h; uniform vec3 c;
      void main(){ vec2 d=sun-u; float j=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))), s=0.; for(int i=0;i<56;i++){ float f=(float(i)+j)/56.; vec2 p=u+d*f, q=(p-sun)*vec2(asp,1.); s+=texture2D(mask,p).r*exp(-dot(q,q)*55.)*(.35+.65*f); }
        float l=length(d*vec2(asp,1.)); vec3 o=c*a*(s/56.)*exp(-l*1.25)*(1.55+h*.5);
        if(h>.01){ float b=0.; for(int i=0;i<64;i++){ float r=sqrt((float(i)+.5)/64.), t=float(i)*2.39996+j*.5; b+=texture2D(mask,u+vec2(cos(t)/asp,sin(t))*r*.085).r/64.; }
          vec3 warm=mix(c,vec3(1.,.97,.9),exp(-l*5.)); o+=warm*h*(b*(exp(-l*l*13.)*.95+exp(-l*2.9)*.42)+exp(-l*l*24.)*.11); }
        gl_FragColor=vec4(1.-exp(-o),0.); }`})); q.frustumCulled = false; rayS.add(q); }
  /* the rays are soft: a third of the resolution, like their mask, looks the same for a ninth of the cost */
  const rayRT = new T.WebGLRenderTarget(4, 4, {type:T.HalfFloatType, depthBuffer:false}), rayOut = new T.Scene();
  { const q = new T.Mesh(new T.PlaneGeometry(2,2), new T.ShaderMaterial({uniforms:{rays:{value:rayRT.texture}}, transparent:true, depthTest:false, depthWrite:false, blending:T.CustomBlending, blendSrc:T.OneFactor, blendDst:T.OneMinusSrcColorFactor, vertexShader:'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader:'varying vec2 u; uniform sampler2D rays; void main(){gl_FragColor=vec4(texture2D(rays,u).rgb,0.);}'})); q.frustumCulled = false; rayOut.add(q); }
  function castRays() {
    const d = R.getDrawingBufferSize(new T.Vector2()).divideScalar(3).ceil(); if (rayRT.width !== d.x || rayRT.height !== d.y) rayRT.setSize(d.x, d.y);
    R.setRenderTarget(rayRT); R.clear(); R.render(rayS, rayC); R.setRenderTarget(null);
    R.autoClear = false; R.render(rayOut, rayC); R.autoClear = true;
  }
  function castMask(w) { const a = Math.max(2,Math.round(W*R.getPixelRatio()/3)), b = Math.max(2,Math.round(H*R.getPixelRatio()/3)); if (maskRT.width !== a || maskRT.height !== b) maskRT.setSize(a,b);
    const hide = [w.dome, w.ground, w.beam, flare], was = hide.map(o => o.visible); hide.forEach(o => o.visible = false); w.gu.mask.value = null; w.s.overrideMaterial = black; R.setClearColor(0xffffff,1); R.setRenderTarget(maskRT); R.clear(); R.render(w.s, cam); R.setRenderTarget(null); R.setClearColor(0,0); w.s.overrideMaterial = null; hide.forEach((o,i) => o.visible = was[i]); w.gu.mask.value = maskRT.texture; }
  const flare = new T.Sprite(new T.ShaderMaterial({transparent:true, depthTest:false, depthWrite:false, blending:T.AdditiveBlending, uniforms:{a:{value:0}, c:{value:C(0)}}, vertexShader:'varying vec2 q; void main(){q=uv*2.-1.;vec4 v=modelViewMatrix*vec4(0.,0.,0.,1.);v.xy+=position.xy*2.*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*v;}', fragmentShader:'varying vec2 q; uniform float a; uniform vec3 c; void main(){float r=length(q);float g=pow(max(0.,1.-r),3.2)*.55; float s=pow(max(0.,1.-abs(q.y)*26.),2.)*pow(max(0.,1.-abs(q.x)),3.)*.25; gl_FragColor=vec4(c*(g+s)*a,1.);}'}));
  const sun = {x:0, y:0, tx:0, ty:0, angle:CYCLE.start, live:false, moved:0}, A = C(0), B = C(0);
  const lerp3 = (out, n, d, s, k, ng) => out.set(s).lerp(A.set(d), k).lerp(B.set(n), ng);

  /* distance from sun to text; 1 when it is right behind */
  function backlit(day) {
    const b = hero.getBoundingClientRect(), x = b.left + sun.x * W, y = b.top + sun.y * H; let near = 0;
    for (const q of ink) { const c = q.getBoundingClientRect(), d = Math.hypot(Math.max(c.left - x, 0, x - c.right), Math.max(c.top - y, 0, y - c.bottom)) / H, on = d < .13 && day > .5; q.toggleAttribute('data-backlit', on); if (on) near = Math.max(near, 1 - d / .13); }
    return near;
  }
  const view = {x:0, y:0}, copy = ink[0]?.parentElement;
  const horizon = () => W <= 800 ? .8 : PLACE.hy;
  function draw() {
    /* shadows and the ray mask change slowly: refresh them on alternate frames */
    const even = tick++ % 2 === 0; if (even || stale) R.shadowMap.needsUpdate = true;
    const p = PLACE, o = w.o, small = W <= 800, cx = small ? .5 : p.cx, camX = view.x * PARALLAX.x, camY = p.h - view.y * PARALLAX.y, hy = horizon(), z = small ? p.z * 1.32 : p.z, t = time;
    /* fixed camera */
    const vis = 2 * z * Math.tan(17 * PI / 180); cam.aspect = W / H; cam.position.set(camX, camY, z); cam.rotation.set(0,0,0); cam.setViewOffset(W, H, (.5 - cx) * W, (.5 - hy) * H, W, H); cam.updateMatrixWorld(); w.dome.position.copy(cam.position);
    /* sun: exactly under the pointer */
    const sx = sun.x, sy = sun.y, dx = (sx - cx) * vis * W / H / z, dy = (hy - sy) * vis / z, e = (hy - sy) / hy;
    const k = step(.02,.62,e), night = 1 - step(-.13,.03,e), day = 1 - night, dir = V(dx,dy,-1).normalize();
    const S = w.sky; S.sun.value.copy(dir); S.t.value = t; S.night.value = night; S.vis.value = 1 - step(-.0,-.1,e);
    lerp3(S.hor.value, o.night[0], o.noon[0], o.set[0], k, night); lerp3(S.zen.value, o.night[1], o.noon[1], o.set[1], k, night); S.sc.value.set(0xff8a45).lerp(A.set(0xfff3dc), k); w.s.fog.color.copy(S.hor.value);
    /* shadows come towards us and turn with the sun */
    w.sun.position.set(dx * 1.25, Math.max(dy, .015) * 1.75 + .07, -.8).normalize().multiplyScalar(42); w.sun.color.copy(S.sc.value); w.sun.intensity = mix(6.2, 4.6, k) * day;
    w.glint.position.set(dx * 2.6, .25 + dy * 1.6, 1.15); w.glint.color.copy(S.sc.value).lerp(A.set(0xf4f8ff), .35 + k * .4); w.glint.intensity = mix(.8, 1.1, k) * day; w.moon.intensity = .75 * night;
    w.hemi.color.copy(S.zen.value).lerp(A.set(0xffffff), .35 * day); w.hemi.groundColor.copy(S.hor.value); w.hemi.intensity = mix(1.35, 1.75, k) * day + night * 1.1;
    /* card reflections turn with the sun */
    const breathe = .9 + Math.sin(t * 1.3) * .1;
    for (const m of w.mats) { m.envMapRotation.set(-.35 + e * .9, dx * 2.1, 0); m.envMapIntensity = mix(mix(.95, 1.25, k), .28, night); if (m.name === 'Light') m.emissiveIntensity = .6 + night * 7; if (m.name === 'Fins') m.emissiveIntensity = night * 1.5 * breathe; if (m.name === 'Cavity') m.emissiveIntensity = night * .55 * breathe; }
    w.inner.intensity = night * 46 * breathe; w.inner.castShadow = night > .02; for (const l of w.halo) l.intensity = night * 3.2 * breathe;
    w.beamU.a.value = night * breathe; for (const [m, x] of w.lamps) m.emissiveIntensity = night * x;
    spin.setFromAxisAngle(AXIS, -t * .6); for (const [fan, rest] of w.fans) fan.quaternion.copy(rest).multiply(spin); for (const f of w.tick) f(t);
    /* lens glare, hidden when the sun is behind the card */
    const X = camX + dx * z, Y = camY + dy * z, top = o.base + 3, hid = step(.95,.6,Math.abs(X)) * step(top + .15, top - .15, Y); w.s.add(flare); flare.position.set(X, Y, 0); flare.scale.setScalar(vis * .62); const near = backlit(day); flare.material.uniforms.a.value = (1 - near * .3) * S.vis.value * (1 - hid * .93) * mix(.7,.32,k) * .62; flare.material.uniforms.c.value.copy(S.sc.value);
    /* the glitter path stays right under the sun, and turns brighter and whiter as it touches the horizon */
    const low = 1 - step(0, .3, e);
    w.gu.sunU.value.set(sx, day * S.vis.value * (1 - hid) * (mix(.95, .4, k) + low * 2)); w.gu.sunC.value.copy(S.sc.value).lerp(A.set(0xffe6c4), low * .85);
    if (!even || stale) castMask(w); stale = false; w.gu.sunY.value = 1 - sy; rayU.sun.value.set(sx, 1 - sy); rayU.asp.value = W/H; rayU.h.value = hid * day * S.vis.value * mix(1, .78, k); rayU.a.value = day * S.vis.value * mix(1, mix(.28,.42,hid), k); rayU.c.value.copy(S.sc.value);
    /* mirror: same view from below the surface */
    { const d = R.getDrawingBufferSize(new T.Vector2()), q = phone ? .5 : .75, a = Math.round(d.x*q), b = Math.round(d.y*q); if (rt.width !== a || rt.height !== b) rt.setSize(a, b);
      cam2.fov = cam.fov; cam2.aspect = W / H; cam2.position.set(camX, -camY, z); cam2.setViewOffset(W, H, (.5 - cx) * W, -(.5 - hy) * H, W, H); cam2.updateMatrixWorld(); aboveWater(cam2, camY); w.gu.mir.value = null; w.ground.visible = false; R.setRenderTarget(rt); R.clear(); R.render(w.s, cam2); R.setRenderTarget(null); w.ground.visible = true; w.gu.mir.value = rt.texture; w.gu.res.value.copy(d); }
    w.gu.gt.value = t; R.render(w.s, cam);
    if (rayU.a.value > .01) castRays();
  }
  const w = buildLighthouse();
  let ratio = 1, quality = 1, pace = {};
  const resetPace = () => { quality = 1; pace = {state:'warm', frames:0, total:0, first:0}; };
  /* Lower the resolution on machines that cannot keep up. A short probe at the lowest resolution comes first:
     if it gains nothing the limit is elsewhere (CPU, capped refresh rate), so the picture stays sharp. */
  function measure(ms) {
    if (pace.state === 'off' || ms > 250) return;
    const probing = pace.state === 'probe', min = Math.min(1, Math.max(QUALITY.min, .65 / ratio));
    /* skip the first frames of a probe, they still pay for the resize */
    if (++pace.frames > (probing ? 3 : 0)) pace.total += ms;
    if (pace.frames < (probing ? 11 : QUALITY.frames)) return;
    const average = pace.total / (probing ? 8 : QUALITY.frames); pace.frames = pace.total = 0;
    if (pace.state === 'warm') { pace.state = 'watch'; return; }
    if (probing) {
      if (average > pace.first * .9) { quality = 1; pace.state = 'off'; }
      else { quality = Math.max(min, Math.min(QUALITY.step, Math.sqrt(QUALITY.slow * .75 / pace.first))); pace.state = 'adapt'; }
    } else if (average <= QUALITY.slow || quality <= min) return;
    else if (pace.state === 'watch') { pace.first = average; pace.state = 'probe'; quality = min; }
    else quality = Math.max(min, quality * QUALITY.step);
    size();
  }
  const size = () => { W = hero.clientWidth || 1; H = hero.clientHeight || 1; ratio = Math.min(devicePixelRatio, phone ? 1.5 : 2, Math.sqrt(QUALITY.maxPixels / (W * H))); R.setPixelRatio(ratio * quality); R.setSize(W, H, false); stale = true; };
  const aim = e => { const b = hero.getBoundingClientRect(); sun.tx = (e.clientX - b.left) / W; sun.ty = Math.min(1, (e.clientY - b.top) / H); sun.live = true; sun.moved = performance.now(); wake(); };
  function orbit() { const up = Math.sin(sun.angle); sun.tx = .5 - Math.cos(sun.angle) * CYCLE.width; sun.ty = horizon() - up * (up > 0 ? CYCLE.noon : CYCLE.midnight); }
  let frame = 0, last = performance.now(), visible = true;
  function wake() { if (!frame && visible && !signal.aborted) { last = performance.now(); frame = requestAnimationFrame(loop); } }
  function loop(now) {
    frame = 0; measure(now - last); const dt = Math.max(0, Math.min((now - last) / 1000, .05)); last = now;
    time += dt;
    if (sun.live && now - sun.moved > CYCLE.idle) {
      /* resume the day from wherever the pointer left the sun */
      sun.live = false; const up = horizon() - sun.y; sun.angle = Math.atan2(up / (up > 0 ? CYCLE.noon : CYCLE.midnight), (.5 - sun.x) / CYCLE.width);
    }
    if (!sun.live) { sun.angle += dt * 2 * PI / CYCLE.seconds; orbit(); }
    const k = 1 - Math.exp(-dt * (sun.live ? 7 : 1)); sun.x += (sun.tx - sun.x) * k; sun.y += (sun.ty - sun.y) * k;
    /* -1 to 1 from edge to edge, back to the centre once the day cycle takes over */
    const ease = 1 - Math.exp(-dt * PARALLAX.ease); view.x += ((sun.live ? sun.tx * 2 - 1 : 0) - view.x) * ease; view.y += ((sun.live ? sun.ty * 2 - 1 : 0) - view.y) * ease;
    if (copy) copy.style.translate = `${(-view.x * PARALLAX.copy).toFixed(2)}px ${(-view.y * PARALLAX.copy / 2).toFixed(2)}px`;
    try { draw(); } catch (error) { onError(error); return; }
    if (visible && !signal.aborted) frame = requestAnimationFrame(loop);
  }
  const resize = new ResizeObserver(() => { resetPace(); size(); draw(); wake(); });
  /* sections follow the hero on the page: stop rendering once it is scrolled away */
  const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); });
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame); resize.disconnect(); visibility.disconnect();
    w.s.add(flare); disposeObjects(w.s); disposeObjects(rayS); disposeObjects(rayOut); black.dispose();
    for (const target of [...targets, rt, maskRT, rayRT]) target.dispose();
    pm.dispose(); R.dispose();
  }, {once:true});
  hero.addEventListener('pointermove', aim, {signal}); hero.addEventListener('pointerdown', aim, {signal});
  resetPace(); size(); orbit(); sun.x = sun.tx; sun.y = sun.ty; resize.observe(hero); visibility.observe(hero);
}
