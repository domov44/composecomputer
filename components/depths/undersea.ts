import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { LENS, POSTS, ROCKS, link, rockShape } from "../lighthouse/link";
import { createLibrary, dispose } from "../configurator/models";
import { lightFans } from "../part/gallery";

/* Same units as the hero (`lighthouse/link.js`). LEDGE is the height of the rock that carries the card. */
const LEDGE = -9.4;
/** Width of the card, in scene units. */
const CARD = 3.05;
/** Most pixels to draw, then ms per frame above which the picture gets less of them. */
const QUALITY = { pixels: 3.6e6, slow: 24, least: 0.5 };
const WARM = 0xffdf9a, COLD = 0x8fe4ff, CORALS = [0xe8799a, 0xf0813c, 0xd9486b, 0xf0b84a];

/** What the page tells the scene: how far down the visitor is, and if the Internet is off. */
export type Dive = {
  /** Where the surface of the water is in the window, from its top, in shares of its height. */ line: number;
  /** Heights of the window that the visitor scrolls during the dive. */ length: number;
  /** From 0, under the surface, to 1, in front of the card. */ depth: number; offline: boolean };

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (from: number, to: number, x: number) => { const k = clamp((x - from) / (to - from)); return k * k * (3 - 2 * k); };

/** The same numbers on each visit, so the rock never changes. */
function createDice(seed: number) {
  return (from = 0, to = 1) => {
    seed = (seed * 16807) % 2147483647;
    return from + (seed / 2147483647) * (to - from);
  };
}

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5); }
  /* the net of light that waves draw */
  float caustics(vec2 p, float t) {
    p += .35 * vec2(noise(p * 1.3 + t * .3), noise(p * 1.3 - t * .27));
    vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y), o = .5 + .45 * sin(t * .8 + 6.28 * hash2(i + g));
      float d = length(g + o - f);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return pow(1. - smoothstep(0., .32, b - a), 2.);
  }`;

/** The water that the visitor dives into, under the hero: the foot of its island with a graphics card, and the city of the cloud. */
export async function createUndersea({ canvas, dive, card, signal }: {
  canvas: HTMLCanvasElement;
  dive: Dive;
  /** Address of its 3D model. */
  card: string | null;
  signal: AbortSignal;
}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(LENS.fov, 1, 0.1, 300), dice = createDice(7), library = lightFans(createLibrary());
  const fog = scene.fog = new T.Fog(0, 7, 40), object = new T.Object3D();
  const time = { value: 0 }, off = { value: 0 }, day = { value: 1 }, water = { value: new T.Color() }, shown = { value: 0 };

  /** A material with the light of the waves on it. */
  function matt(color: T.ColorRepresentation, options: T.MeshStandardMaterialParameters = {}) {
    const material = new T.MeshStandardMaterial({ color, roughness: 0.9, ...options });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uTime: time, uDay: day });
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld;").replace("#include <project_vertex>", `#include <project_vertex>
        { vec4 world = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            world = instanceMatrix * world;
          #endif
          vWorld = (modelMatrix * world).xyz; }`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vWorld; uniform float uTime, uDay; ${NOISE}`).replace("#include <opaque_fragment>", `
        { vec3 facing = inverseTransformDirection(normal, viewMatrix);
          outgoingLight += diffuseColor.rgb * vec3(.75, 1., .95) * caustics(vWorld.xz * 1.1 + vWorld.y * .45, uTime)
            * smoothstep(-.1, .8, facing.y + facing.z * .35) * uDay * (.25 + 1.1 * exp(vWorld.y * .16)); }
        #include <opaque_fragment>`);
    };
    return material;
  }
  const shapes = {
    box: new T.BoxGeometry(), tube: new T.CylinderGeometry(1, 1, 1, 12), ball: new T.SphereGeometry(1, 20, 14), cone: new T.ConeGeometry(1, 1, 16),
    hull: new T.SphereGeometry(1, 16, 10, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2),
  };
  const paints = new Map<number, T.Material>();
  const paint = (color: number) => paints.get(color) ?? paints.set(color, matt(color)).get(color)!;
  function put(shape: keyof typeof shapes | T.BufferGeometry, look: number | T.Material, at: number[], size: number[], turn = [0, 0, 0], to: T.Object3D = scene) {
    const mesh = new T.Mesh(typeof shape === "string" ? shapes[shape] : shape, typeof look === "number" ? paint(look) : look);
    mesh.position.fromArray(at);
    mesh.scale.fromArray(size);
    mesh.rotation.set(turn[0], turn[1], turn[2]);
    mesh.castShadow = mesh.receiveShadow = true;
    to.add(mesh);
    return mesh;
  }
  /** Something that only adds light. */
  const glowing = (uniforms: Record<string, T.IUniform>, vertexShader: string, fragmentShader: string) =>
    new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending });

  /* ---- the water, its surface seen from below, and the light ---- */
  const around = new T.Mesh(new T.SphereGeometry(200, 32, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: { water, day },
    vertexShader: "varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec3 vAt; uniform vec3 water; uniform float day;
      void main() {
        float up = normalize(vAt).y;
        gl_FragColor = vec4(max(water * (1. + max(up, -.24) * 2.2) + vec3(.075, .165, .165) * smoothstep(0., .45, up) * day, 0.), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  const surface = new T.Mesh(new T.PlaneGeometry(160, 160).rotateX(Math.PI / 2), new T.ShaderMaterial({
    side: T.DoubleSide, transparent: true, uniforms: { water, time, day, shown },
    vertexShader: "varying vec3 vAt; void main() { vAt = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.); }",
    fragmentShader: `varying vec3 vAt; uniform float time, day, shown; uniform vec3 water; ${NOISE}
      void main() {
        float away = length(vAt - cameraPosition), net = caustics(vAt.xz * vec2(.55, .8), time) * .8 + caustics(vAt.xz * 1.7, time * 1.2) * .35;
        vec3 color = mix(water * 1.5, vec3(.42, .78, .82) * mix(.18, 1., day), .25 + .45 * noise(vAt.xz * .8 + time * .2)) + net * vec3(.52, .71, .71) * day;
        gl_FragColor = vec4(mix(color, water * 1.25, smoothstep(3., 34., away)), shown * (1. - smoothstep(20., 44., away)));
        #include <colorspace_fragment>
      }`,
  }));
  const sky = new T.HemisphereLight(0xbfeef0, 0x1c4a5c), sun = new T.DirectionalLight(0xdff8f2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 12, top: 12, bottom: -12, near: 0.1, far: 50 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(around, surface, sky, sun, sun.target);

  const rays = Array.from({ length: 9 }, (_, index) => {
    const strength = { value: 0 };
    const ray = new T.Mesh(new T.PlaneGeometry(1, 16).translate(0, -8, 0), glowing({ strength },
      "varying vec2 vAt; void main() { vAt = uv; vec3 p = position; p.x *= 1. + (1. - uv.y) * 1.8; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }",
      "varying vec2 vAt; uniform float strength; void main() { gl_FragColor = vec4(vec3(.6, .95, .95) * strength * pow(sin(vAt.x * 3.1416), 2.) * pow(vAt.y, 1.3), 1.); }"));
    ray.position.set(-5 + index * 2.1 + dice(-0.5, 0.5), 0.5, dice(-7, -1));
    ray.rotation.z = dice(-0.33, -0.23);
    ray.scale.x = dice(0.5, 1.6);
    scene.add(ray);
    return { strength, phase: dice(0, 6) };
  });

  /* ---- the foot of the island: a neck over a ledge ---- */
  const island = new T.Group();
  scene.add(island);
  {
    /* the outline of the rocks of the hero at the surface goes down, and a little up, behind the waves */
    const stones = ROCKS.map(([x, y, z, sx, sy, sz, color, shape]) => put(rockShape(shape), color, [x, y, z], [sx, sy, sz], [0, shape, 0], island));
    island.updateMatrixWorld(true);
    const sides = 40, outline = Array.from({ length: sides }, (_, side) => {
      const angle = (side / sides) * 2 * Math.PI, out = new T.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const [hit] = new T.Raycaster(out.clone().multiplyScalar(6).setY(-0.03), out.clone().negate()).intersectObjects(stones, false);
      return hit ? 6 - hit.distance : 1.3;
    });
    for (const stone of stones) {
      stone.removeFromParent();
      stone.geometry.dispose();
    }
    const radius = (y: number) => mix(mix(2, 1, 1 - smooth(-7.2, -5, y)), 2.75 - 0.09 * Math.max(0, LEDGE - y) ** 1.4, 1 - smooth(LEDGE - 0.02, LEDGE + 0.22, y));
    const rows: number[] = [0.5], points: number[] = [], index: number[] = [];
    for (let y = -0.03; y > LEDGE + 0.35; y -= y > -0.5 ? 0.3 : 0.62) rows.push(y);
    rows.push(LEDGE + 0.2, LEDGE, LEDGE - 0.35);
    for (let y = LEDGE - 0.95; y > -18; y -= 0.8) rows.push(y);
    rows.forEach((y, row) => {
      const flat = y === LEDGE, back = y > LEDGE && y < -5 ? 0.75 * (1 - smooth(-7, -5, y)) : 0, aside = y <= LEDGE ? 0 : -0.35 * (1 - smooth(-7, -4, y));
      const sunk = 1 - smooth(-3.2, -0.1, y);
      for (let side = 0; side < sides; side++) {
        const angle = (side / sides) * 2 * Math.PI;
        const wave = (flat ? 0.05 : 0.17) * (0.6 * Math.sin(angle * 3 + y * 1.1) + 0.4 * Math.sin(angle * 7 - y * 2.3));
        const reach = mix(outline[side] * (1 - 0.06 * Math.min(0, y)), radius(y), sunk) * (1 + sunk * wave + (flat || row < 2 ? 0 : dice(-0.07, 0.07)));
        points.push(Math.cos(angle) * reach + aside, y + (flat || row < 2 ? 0 : dice(-0.12, 0.12)), Math.sin(angle) * reach * mix(1, 0.82, sunk) - back);
        if (row === rows.length - 1) continue;
        const a = row * sides + side, b = row * sides + ((side + 1) % sides);
        index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    });
    const folded = new T.BufferGeometry();
    folded.setAttribute("position", new T.Float32BufferAttribute(points, 3)).setIndex(index);
    const rock = folded.toNonIndexed();
    folded.dispose();
    rock.computeVertexNormals();
    const { position, normal } = rock.attributes, colors: number[] = [], color = new T.Color(), moss = new T.Color(0x3f7f72), deep = new T.Color(0x35606a);
    for (let corner = 0; corner < position.count; corner += 3) {
      const y = position.getY(corner);
      color.set([0x7d7468, 0x6d655b, 0x857b6d, 0x746d66][Math.floor(dice(0, 4))]).lerp(moss, 0.75 * clamp(1.1 * normal.getY(corner)) * clamp(-y)).lerp(deep, 0.55 * clamp(-y / 16));
      for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
    }
    rock.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    put(rock, matt(0xffffff, { vertexColors: true, flatShading: true, side: T.DoubleSide }), [0, 0, 0], [1, 1, 1], undefined, island);
  }
  const weeds = Array.from({ length: 26 }, (_, index) => {
    const angle = dice(-0.3, Math.PI + 0.3), reach = dice(1.9, 2.45), x = Math.cos(angle) * reach, z = Math.sin(angle) * reach * 0.8, tall = dice(0.5, 1.5);
    /* not in front of the card */
    if (z > 0.35 && Math.abs(x) < 1.75) return null;
    const blade = new T.PlaneGeometry(0.13, tall, 1, 8).translate(0, tall / 2, 0);
    const mesh = put(blade, matt([0x3f9a62, 0x62b04f, 0x2f7f6a][index % 3], { side: T.DoubleSide }), [x, LEDGE - 0.03, z], [1, 1, 1], [0, dice(0, 3), 0], island);
    return { mesh, covers: z > 0.35 && x < 2.7, position: blade.attributes.position, rest: blade.attributes.position.array.slice(), tall, phase: dice(0, 6) };
  }).filter((weed) => weed !== null);
  [[-2.1, 0.9, 0.3], [1.95, 1.15, 0.26], [2.25, 0.5, 0.34], [-1.8, 1.35, 0.2]].forEach(([x, z, tall], coral) => {
    for (let arm = 0; arm < 7; arm++) {
      const angle = arm * 0.9, side = Math.cos(angle), front = Math.sin(angle);
      put("tube", CORALS[coral], [x + side * 0.27 * tall, LEDGE + tall * 0.55, z + front * 0.21 * tall], [0.035, tall * dice(0.9, 1.5), 0.035], [front * 0.45, 0, -side * 0.45], island);
    }
  });

  /* ---- the crab: it is happy when the card works alone ---- */
  const crab = new T.Group(), shell = matt(0xe2603c, { flatShading: true }), body = new T.IcosahedronGeometry(1, 1);
  crab.position.set(1.55, LEDGE + 0.13, 1.62);
  crab.scale.setScalar(0.24);
  island.add(crab);
  put(body, shell, [0, 0.1, 0], [0.62, 0.34, 0.42], undefined, crab);
  const claws = [-1, 1].map((side) => {
    for (let leg = 0; leg < 3; leg++) put("tube", shell, [side * (0.62 + leg * 0.03), -0.15, leg * 0.25 - 0.25], [0.05, 0.6, 0.05], [0, 0, side * 0.9], crab);
    put("tube", 0xffffff, [side * 0.2, 0.5, 0.3], [0.04, 0.3, 0.04], undefined, crab);
    put("ball", 0xffffff, [side * 0.2, 0.7, 0.3], [0.11, 0.11, 0.11], undefined, crab);
    put("ball", 0x0d2233, [side * 0.2, 0.7, 0.39], [0.06, 0.06, 0.06], undefined, crab);
    const claw = new T.Group();
    claw.position.set(side * 0.6, 0.15, 0.35);
    crab.add(claw);
    put("tube", shell, [side * 0.2, 0.15, 0], [0.06, 0.5, 0.06], [0, 0, -side * 0.8], claw);
    put("cone", shell, [side * 0.38, 0.55, 0], [0.2, 0.5, 0.13], [0, 0, side * 0.25], claw);
    put("cone", shell, [side * 0.58, 0.5, 0], [0.12, 0.42, 0.1], [0, 0, -side * 0.35], claw);
    return { claw, side };
  });

  /* ---- what floats on the hero: its pier and its boats ---- */
  const shoal = put(rockShape(3.1), matt(0x6d655b, { flatShading: true }), [0.55, -1.75, 2], [0.75, 0.85, 2], [0, 0, 0]);
  shoal.updateMatrixWorld();
  for (const [x, z] of POSTS) {
    /* down to the rock */
    const [floor] = new T.Raycaster(new T.Vector3(x, 1, z), new T.Vector3(0, -1, 0)).intersectObject(shoal), foot = (floor?.point.y ?? -1.2) - 0.05;
    put("tube", 0x6b4a33, [x, (foot + 0.3) / 2, z], [0.014, 0.3 - foot, 0.014]);
  }
  /* the boats sail in the hero: this only draws what is under them, with a pointed bow, a keel and a rudder */
  const bottom = new T.SphereGeometry(1, 20, 10, 0, 2 * Math.PI, Math.PI / 2, Math.PI / 2), { position: skin } = bottom.attributes;
  for (let point = 0; point < skin.count; point++) skin.setX(point, skin.getX(point) * (1 - 0.55 * Math.max(0, skin.getZ(point)) ** 2));
  bottom.computeVertexNormals();
  /** A blade under a boat: z and y of its corners. */
  const blade = (corners: number[][]) =>
    new T.ExtrudeGeometry(new T.Shape(corners.map(([z, y]) => new T.Vector2(z, y))), { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006).rotateY(-Math.PI / 2);
  const keel = blade([[0.09, -0.04], [0.02, -0.2], [-0.08, -0.2], [-0.1, -0.04]]), rudder = blade([[-0.2, 0], [-0.22, -0.13], [-0.27, -0.13], [-0.262, 0.04]]);
  const boats: { hull: T.Group; boat: T.Object3D }[] = [];
  function launch() {
    for (const { hull } of boats) hull.removeFromParent();
    boats.length = 0;
    for (const { boat, color, sails } of link.hulls) {
      const hull = new T.Group();
      hull.rotation.order = boat.rotation.order;
      scene.add(hull);
      put(bottom, color, [0, 0.05, 0], [0.1, 0.12, 0.27], undefined, hull);
      if (sails) {
        put(keel, 0x24435c, [0, 0, 0], [1, 1, 1], undefined, hull);
        put(rudder, 0x24435c, [0, 0, 0], [1, 1, 1], undefined, hull);
      }
      boats.push({ hull, boat });
    }
  }

  /* ---- the cloud: a city under glass, on its own rock ---- */
  const city = new T.Group(), TOWERS = 70;
  scene.add(city);
  {
    const block = new T.BoxGeometry().translate(0, 0.5, 0), seeds = new Float32Array(TOWERS * 2), walls = matt(0x1d3d54), waves = walls.onBeforeCompile;
    /* towers go dark one after the other */
    walls.onBeforeCompile = (shader, owner) => {
      waves.call(walls, shader, owner);
      shader.uniforms.uOff = off;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 seed; varying vec2 vSeed; varying vec3 vAt, vFace, vSize;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSeed = seed; vAt = position; vFace = normal; vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vSeed; varying vec3 vAt, vFace, vSize; uniform float uOff;")
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          { float side = step(.5, abs(vFace.x));
            vec2 grid = vec2((mix(vAt.x, vAt.z, side) + .5) * max(2., floor(mix(vSize.x, vSize.z, side) / .1)), vAt.y * floor(vSize.y / .105)), id = floor(grid), at = fract(grid);
            float on = step(.3, hash(id + vSeed.x * 91.)) * step(.2, at.x) * step(at.x, .8) * step(.25, at.y) * step(at.y, .75) * step(abs(vFace.y), .5);
            on *= 1. - .7 * step(.95, hash(id + floor(uTime * .7 + vSeed.x * 9.)));
            float end = .08 + vSeed.y * .8;
            on *= step(uOff, end) * mix(1., step(.5, fract(uTime * 9. + vSeed.x * 7.)), step(end - .07, uOff));
            totalEmissiveRadiance += mix(vec3(.35, .78, 1.), vec3(.85, .97, 1.), hash(id + 3.)) * on * 1.25; }`);
    };
    walls.customProgramCacheKey = () => "towers";
    const towers = new T.InstancedMesh(block, walls, TOWERS);
    for (let tower = 0; tower < TOWERS; tower++) {
      const angle = dice(0, 2 * Math.PI), away = Math.sqrt(dice()) * 2.1;
      object.position.set(Math.cos(angle) * away, 0, Math.sin(angle) * away);
      object.scale.set(dice(0.25, 0.48), 0.3 + dice(0.5, 2) * Math.exp(-away * away * 0.35), dice(0.25, 0.45));
      object.updateMatrix();
      towers.setMatrixAt(tower, object.matrix);
      seeds.set([dice(), dice()], tower * 2);
    }
    block.setAttribute("seed", new T.InstancedBufferAttribute(seeds, 2));
    towers.castShadow = towers.receiveShadow = true;
    const glass = new T.Mesh(new T.SphereGeometry(2.6, 48, 24, 0, 2 * Math.PI, 0, Math.PI / 2), glowing({ off },
      "varying vec3 vFace, vEye; void main() { vFace = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vEye = -p.xyz; gl_Position = projectionMatrix * p; }",
      "varying vec3 vFace, vEye; uniform float off; void main() { float rim = pow(1. - abs(dot(normalize(vFace), normalize(vEye))), 2.6); gl_FragColor = vec4(vec3(.35, .8, 1.) * (rim * .85 + .05) * (1. - .82 * off), 1.); }"));
    city.add(towers, glass);
    const stone = matt(0x56726f, { flatShading: true });
    const foot = new T.CylinderGeometry(2.75, 4.4, 7, 15, 7);
    const { position } = foot.attributes, moved = new Map<string, number>();
    /* the same bump for the corners that share a place */
    for (let corner = 0; corner < position.count; corner++) {
      const x = position.getX(corner), y = position.getY(corner), z = position.getZ(corner), key = [x, y, z].map((value) => value.toFixed(2)).join();
      if (y > 3.4) continue;
      const bump = moved.get(key) ?? moved.set(key, dice(0.82, 1.08)).get(key)!;
      position.setXYZ(corner, x * bump, y + (bump - 0.95) * 1.6, z * bump);
    }
    foot.computeVertexNormals();
    put(foot, stone, [0, -3.52, 0], [1, 1, 1], undefined, city);
  }

  /* ---- the lantern of the lighthouse, on the card ---- */
  const home = new T.Group(), lantern = new T.Group(), beams = new T.Group(), flame = new T.MeshBasicMaterial({ color: new T.Color(0xffeec0).multiplyScalar(1.5) });
  home.position.set(0, LEDGE + 0.02, 1.15);
  home.rotation.y = 0.36;
  lantern.scale.setScalar(1.45);
  scene.add(home.add(lantern), beams);
  put("tube", 0xf4f1ea, [0, 0.025, 0], [0.17, 0.05, 0.17], undefined, lantern);
  put("tube", flame, [0, 0.13, 0], [0.09, 0.17, 0.09], undefined, lantern).castShadow = false;
  put("cone", 0xd9482b, [0, 0.29, 0], [0.17, 0.16, 0.17], undefined, lantern);
  const lamp = new T.PointLight(0xffcf7e, 0, 11, 1.5), near = new T.PointLight(0xffd894, 0, 6, 1.5);
  const beam = { value: 0 }, halo = { value: 0 }, light = new T.Color(WARM);
  for (const way of [0, Math.PI]) {
    const cone = new T.Mesh(new T.CylinderGeometry(1.25, 0.06, 13, 32, 1, true).translate(0, 6.5, 0).rotateX(Math.PI / 2), glowing({ strength: beam, color: { value: light } },
      "varying float vFar; void main() { vFar = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      "varying float vFar; uniform float strength; uniform vec3 color; void main() { gl_FragColor = vec4(color * strength * pow(1. - vFar, 1.8) * .36, 1.); }"));
    cone.rotation.y = way;
    beams.add(cone);
  }
  const glow = new T.Mesh(new T.PlaneGeometry(2, 2), glowing({ strength: halo, color: { value: new T.Color(0xffc873) } },
    "varying vec2 vAt; void main() { vAt = uv * 2. - 1.; vec4 p = modelViewMatrix * vec4(0., 0., 0., 1.); p.xy += position.xy * length(modelMatrix[0].xyz); gl_Position = projectionMatrix * p; }",
    "varying vec2 vAt; uniform float strength; uniform vec3 color; void main() { gl_FragColor = vec4(color * strength * pow(max(0., 1. - length(vAt)), 2.2), 1.); }"));
  scene.add(lamp, near, glow);

  /* ---- questions go to the city, answers come back ---- */
  const MESSAGES = 8, TAIL = 60, bead = new T.MeshBasicMaterial({ fog: false, toneMapped: false }), messages = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), bead, MESSAGES * TAIL);
  for (let index = 0; index < MESSAGES * TAIL; index++) messages.setColorAt(index, light.set(Math.floor(index / TAIL) % 2 ? COLD : 0xffd480));
  light.set(WARM);
  messages.frustumCulled = false;

  /* ---- dust, bubbles, jellyfish ---- */
  const specks = new T.BufferGeometry().setAttribute("position", new T.Float32BufferAttribute(Array.from({ length: 420 }, () => [dice(-6, 13), dice(-14, 0), dice(-9, 6)]).flat(), 3));
  const dust = new T.Points(specks, new T.PointsMaterial({ color: 0xd6f4ee, size: 0.035, transparent: true, depthWrite: false }));
  const air = Array.from({ length: 70 }, (_, index) => ({ beside: index < 35, x: index < 35 ? dice(1.2, 2) : dice(-4, 11), y: dice(0, 14), speed: dice(0.25, 0.6), size: dice(0.015, 0.05), phase: dice(0, 6) }));
  const bubbles = new T.InstancedMesh(new T.SphereGeometry(1, 10, 8), new T.MeshStandardMaterial({ color: 0xe8ffff, transparent: true, opacity: 0.55, roughness: 0.3 }), air.length);
  bubbles.frustumCulled = false;
  scene.add(messages, dust, bubbles);
  const jellies = [[-2.6, -5, -3, 0.34], [5.2, -2.5, -3, 0.42], [8.8, -2.2, -5, 0.55], [2.7, -3.1, -2, 0.32]].map(([x, y, z, size], index) => {
    const jelly = new T.Group(), skin = new T.MeshStandardMaterial({
      color: index % 2 ? 0xffb3c8 : 0xaeeaff, emissive: index % 2 ? 0xb04a78 : 0x2a7fa8, emissiveIntensity: 0.7, transparent: true, opacity: 0.72, side: T.DoubleSide, flatShading: true,
    });
    jelly.position.set(x, y, z);
    jelly.scale.setScalar(size);
    scene.add(jelly);
    const bell = new T.Mesh(new T.SphereGeometry(1, 12, 6, 0, 2 * Math.PI, 0, Math.PI * 0.55), skin), ribbon = new T.PlaneGeometry(0.12, 2.2, 1, 6).translate(0, -1.1, 0);
    jelly.add(bell);
    const arms = Array.from({ length: 6 }, (_, arm) => {
      const mesh = new T.Mesh(ribbon, skin);
      mesh.position.set(Math.cos(arm) * 0.5, 0, Math.sin(arm) * 0.5);
      mesh.rotation.y = arm;
      jelly.add(mesh);
      return mesh;
    });
    return { jelly, bell, arms, y, phase: index * 1.7 };
  });

  /* ---- drawing ---- */
  let width = 1, height = 1, quality = 1, clock = 0, last = 0, frame = 0, visible = false, slow = 0, drawn = 0;
  let fans: T.Object3D[] = [];
  const head = new T.Vector3(), from = new T.Vector3(), to = new T.Vector3(), SHALLOW = new T.Color(0x326a7f), DEEP = new T.Color(0x16506a), NIGHT = new T.Color(0x0a2940), DARK = new T.Color(0x051826);

  function draw(dt: number) {
    clock += dt;
    /* three seconds for the city to go dark, and as much to come back */
    off.value = clamp(off.value + (dive.offline ? dt : -dt) / 3);
    const t = clock, dark = off.value, small = width <= 800, share = small ? 0.5 : LENS.cx, half = Math.tan((LENS.fov / 2) * (Math.PI / 180));
    const end = LEDGE + (small ? 1.9 : 1.55), start = LENS.z * (small ? LENS.narrow : 1);
    /*
     * At first the camera is the one of the hero, at the height of the surface: whatever floats goes on right under the
     * line of the water. Then the surface leaves at the speed of the page, and the camera slows down in front of the card.
     */
    const pace = Math.max(1, dive.length / (-end / (2 * start * half) - 0.5 + dive.line)), p = 1 - (1 - dive.depth) ** pace;
    const last = small ? 13.5 : 10.5, far = mix(start, last, p), y = end * p, wide = (2 * last * half * width) / height;
    const night = link.night * mix(1, 0.6, p);
    camera.aspect = width / height;
    camera.position.set(link.x * (1 - p), y, far);
    camera.setViewOffset(width, height, (0.5 - share) * width, (0.5 - mix(dive.line, 0.5, p)) * height, width, height);
    around.position.copy(camera.position);
    /* seen from its edge, the surface is only a line */
    shown.value = clamp(-y * 1.5);

    time.value = t;
    day.value = mix(1, 0.12, dark) * mix(1, 0.75, p) * (1 - 0.88 * night);
    fog.color.copy(water.value.copy(SHALLOW).lerp(DEEP, p).lerp(NIGHT, 0.9 * night).lerp(DARK, 0.93 * dark));
    sky.intensity = mix(mix(1.7, 1.15, p) * (1 - 0.6 * night), 0.16, dark);
    sun.intensity = mix(mix(2.6, 1.7, p) * (1 - 0.85 * night), 0.1, dark);
    sun.target.position.set(2, y, 0);
    sun.position.set(7, y + 15, 9);
    for (const { strength, phase } of rays) strength.value = (0.13 + 0.07 * Math.sin(t * 0.5 + phase)) * mix(1, 0.55, p) * (1 - dark) * (1 - 0.85 * night);

    /* on a phone the neck leaves room for the city */
    island.position.x = small ? -0.9 * p : 0;
    if (boats.length !== link.hulls.length || boats[0]?.boat !== link.hulls[0]?.boat) launch();
    /*
     * The hero looks down on the sea, and shows the whole boats: from there nobody can see under them. Their hulls come
     * out of the surface once the camera is below it, and the hero out of the window.
     */
    const under = smooth(0.25, 0.9, -y);
    for (const { hull, boat } of boats) {
      hull.visible = under > 0;
      hull.position.copy(boat.position);
      hull.rotation.copy(boat.rotation);
      hull.scale.copy(boat.scale);
      hull.scale.y *= Math.max(under, 0.001);
    }
    for (const { mesh, covers, position, rest, tall: length, phase } of weeds) {
      /* there the card is further on the right of the rock */
      mesh.visible = !small || !covers;
      for (let point = 0; point < position.count; point++) {
        const k = rest[point * 3 + 1] / length;
        position.setX(point, rest[point * 3] * (1 - k * 0.75) + 0.2 * k * k * Math.sin(t * 1.2 + phase + k * 2.5));
        position.setZ(point, 0.14 * k * k * Math.cos(t * 0.9 + phase + k * 2));
      }
      position.needsUpdate = true;
    }
    const happy = smooth(0.25, 0.4, dark);
    for (const { claw, side } of claws) claw.rotation.z = side * mix(0.14 * Math.sin(t * 2.2 + side), 0.25 + 0.35 * Math.sin(t * 9), happy);
    crab.position.y = LEDGE + 0.13 + 0.05 * happy * Math.abs(Math.sin(t * 6));

    home.scale.setScalar(small ? 0.92 : 1);
    for (const fan of fans) fan.rotateZ(-dt * mix(3, 7, dark));
    home.updateMatrixWorld();
    lantern.getWorldPosition(head).y += 0.2;
    lamp.position.set(head.x + 0.1, head.y + 0.25, head.z + 1.9);
    lamp.intensity = mix(6, 15, dark);
    near.position.set(head.x - 1.6, head.y - 0.2, 2.6);
    near.intensity = mix(2, 7, dark);
    glow.position.copy(head);
    glow.scale.setScalar(mix(2.6, 4.6, dark));
    halo.value = mix(0.5, 0.95, dark) * (1 + 0.05 * Math.sin(t * 2));
    beams.position.copy(head);
    beams.rotation.y = 1.9 + t * 0.35;
    beam.value = mix(0.55, 1.15, dark);

    /* the city stays in its share of the width, whatever the screen */
    const size = small ? 0.42 : Math.min(1, wide / 10.3) * 0.93;
    /* it comes up late: a lens this wide would bend it at the edge of the window */
    city.scale.setScalar(size);
    city.position.set((((small ? 0.73 : 0.76) - share) * wide * (last + 4)) / last, end + (small ? 0.75 : -1.05) - 4 * (1 - smooth(0.35, 0.95, p)), -4);
    from.copy(head).y += 0.1;
    to.copy(city.position).add(object.position.set(-0.2, 2.1, 0).multiplyScalar(size));
    const alive = smooth(0.55, 0.9, dive.depth) * clamp(1 - dark * 6), arc = small ? 0.3 : 0.45;
    for (let index = 0; index < MESSAGES * TAIL; index++) {
      const message = Math.floor(index / TAIL), behind = index % TAIL, back = message % 2;
      const along = clamp(((t * 0.14 + message / MESSAGES) % 1) - behind * 0.0019), k = back ? 1 - along : along;
      object.position.lerpVectors(from, to, k);
      object.position.y += Math.sin(Math.PI * k) * arc * (back ? 0.3 : 1) + 0.04 * Math.sin(k * 9 + t);
      object.scale.setScalar(Math.max(1e-5, 0.0032 * (far - object.position.z) * (1 - behind / TAIL) * alive * Math.min(1, along * 14, (1 - along) * 14)));
      object.updateMatrix();
      messages.setMatrixAt(index, object.matrix);
    }
    messages.instanceMatrix.needsUpdate = true;

    dust.position.set(0.3 * Math.sin(t * 0.1), 0.3 * Math.sin(t * 0.07), 0);
    dust.material.opacity = mix(0.5, 0.35, dark);
    air.forEach(({ beside, x, y: start, speed, size: round, phase }, index) => {
      object.position.set(x + 0.06 * Math.sin(t * 2 + phase), -14 + ((start + t * speed) % 14), beside ? 1.8 : phase / 2 - 2);
      object.scale.setScalar(round);
      object.updateMatrix();
      bubbles.setMatrixAt(index, object.matrix);
    });
    bubbles.instanceMatrix.needsUpdate = true;
    for (const { jelly, bell, arms, y: rest, phase } of jellies) {
      const beat = Math.sin(t * 1.5 + phase);
      jelly.position.y = rest + 0.12 * Math.sin(t * 1.5 + phase - 0.8);
      bell.scale.set(1 + 0.12 * beat, 0.85 - 0.15 * beat, 1 + 0.12 * beat);
      arms.forEach((arm, index) => { arm.rotation.x = 0.18 * Math.sin(t * 1.4 + index + phase); });
    }
    /* shadows move slowly: every other frame is enough */
    renderer.shadowMap.needsUpdate = drawn++ % 2 === 0;
    renderer.render(scene, camera);
  }

  function resize() {
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(devicePixelRatio, width <= 800 ? 1.5 : 2, Math.sqrt(QUALITY.pixels / (width * height))) * quality);
    renderer.setSize(width, height, false);
    drawn = 0;
  }
  function loop(now: number) {
    frame = 0;
    const ms = now - last;
    last = now;
    /* a slow machine gets fewer pixels */
    if (ms < 250) slow = mix(slow, ms, 0.04);
    if (slow > QUALITY.slow && quality > QUALITY.least) { quality = Math.max(QUALITY.least, quality * 0.8); slow = 0; resize(); }
    draw(Math.min(ms / 1000, 0.05));
    wake();
  }
  function wake() {
    if (!frame && visible && !signal.aborted) frame = requestAnimationFrame(loop);
  }

  const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible && !frame) last = performance.now(); wake(); });
  const sizes = new ResizeObserver(() => { resize(); draw(0); });
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    visibility.disconnect();
    sizes.disconnect();
    dispose(scene);
    for (const shape of Object.values(shapes)) shape.dispose();
    messages.dispose();
    bubbles.dispose();
    sun.shadow.dispose();
    renderer.dispose();
  }, { once: true });
  resize();
  sizes.observe(canvas);
  visibility.observe(canvas);

  if (!card) return;
  const { scene: model, box, fans: turning = [] } = await library.acquire(card);
  if (signal.aborted) { library.release(card); return; }
  const size = box.getSize(new T.Vector3()), scale = CARD / size.x, hold = new T.Group();
  hold.scale.setScalar(scale);
  /* only the card is made of metal: it is the only one that reflects a room */
  const room = new RoomEnvironment(), filter = new T.PMREMGenerator(renderer), reflections = filter.fromScene(room, 0.03);
  room.dispose();
  filter.dispose();
  signal.addEventListener("abort", () => reflections.dispose(), { once: true });
  model.traverse((node) => {
    if (node instanceof T.Mesh && node.material instanceof T.MeshStandardMaterial) Object.assign(node.material, { envMap: reflections.texture, envMapIntensity: 0.7 });
  });
  model.position.sub(box.getCenter(new T.Vector3()));
  hold.position.y = (size.y * scale) / 2;
  home.add(hold.add(model));
  /* on the card itself: its bracket can be higher */
  home.updateWorldMatrix(true, true);
  const top = home.localToWorld(new T.Vector3(0, 9, 0)), [roof] = new T.Raycaster(top, new T.Vector3(0, -1, 0)).intersectObject(model, true);
  lantern.position.y = (roof ? home.worldToLocal(roof.point).y : size.y * scale) - 0.01;
  fans = turning;
}
