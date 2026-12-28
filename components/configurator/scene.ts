import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

type Vec = [number, number, number];
type Mount = {
  /** "board" follows the motherboard axes: x to the front of the case, y out of the board, z down. */
  on: "case" | "board";
  /** Where the model origin goes, one entry per slot. In metres, like the GLB files. */
  at: Vec[];
  rotate?: Vec;
  from: Vec;
};

/*
 * Case axes: Y up, +Z front, glass panel on -X, origin at the centre of the footprint.
 * Parts are joined by empty nodes in the GLB files: the `plug` of a part goes on the slot of its category, and takes
 * its direction. Numbered slots start at one. Rack GPUs can mount on the chassis instead of the motherboard.
 * The positions below are fallbacks for older models without anchors.
 */
const MOUNTS: Record<string, Mount> = {
  case: { on: "case", at: [[0, 0, 0]], from: [0, 0, 0] },
  motherboard: { on: "board", at: [[0, 0, 0]], from: [0, 0.4, 0] },
  cpu: { on: "board", at: [[0.0069, 0.0065, -0.0646]], rotate: [-Math.PI / 2, 0, 0], from: [0, 0.16, 0] },
  /* the two light slots. A single stick goes in the first one, second from the processor */
  ram: { on: "board", at: [[0.0718, 0.0067, -0.0646], [0.0888, 0.0067, -0.0646]], rotate: [0, -Math.PI / 2, 0], from: [0, 0.2, 0] },
  gpu: { on: "board", at: [[0.026, 0.0815, 0.041]], from: [0, 0.35, 0] },
  "pcie-switch": { on: "case", at: [], from: [0, 0.25, 0] },
  psu: { on: "case", at: [[0, 0.016, -0.152]], from: [0, 0, -0.35] },
};
const BOARD = new T.Vector3(0.0625, 0.297, -0.1);

/* Camera per step. look: point to frame (case axes), from: direction of the camera, radius: what must fit around it */
const VIEWS: Record<string, { look: Vec; from: Vec; radius: number }> = {
  overview: { look: [0, 0.25, 0], from: [-0.85, 0.32, 0.62], radius: 0.36 },
  /* narrow screens: lower in the frame, because the speed is written above the PC */
  complete: { look: [0, 0.35, 0], from: [-0.85, 0.24, 0.62], radius: 0.43 },
  motherboard: { look: [0.02, 0.28, -0.03], from: [-1, 0.2, 0.42], radius: 0.33 },
  cpu: { look: [0.05, 0.35, -0.08], from: [-1, 0.32, 0.5], radius: 0.12 },
  ram: { look: [0.04, 0.35, -0.04], from: [-1, 0.3, 0.62], radius: 0.14 },
  gpu: { look: [0, 0.27, -0.04], from: [-1, 0.2, 0.55], radius: 0.24 },
  psu: { look: [0, 0.14, -0.1], from: [-1, 0.3, 0.3], radius: 0.24 },
};

/* A flat rack is long, with the graphics cards at the front. A tall one is laid out like a tower on its side. */
const RACK_VIEWS: Record<"flat" | "tall", typeof VIEWS> = {
  flat: {
    overview: { look: [0, 0.02, 0], from: [-1, 1.3, 0.6], radius: 0.52 },
    complete: { look: [0, 0.17, 0], from: [-1, 1.3, 0.6], radius: 0.59 },
    motherboard: { look: [0, 0.02, -0.22], from: [-0.5, 1.6, 0.5], radius: 0.31 },
    cpu: { look: [0, 0.02, -0.14], from: [-0.2, 1.6, 0.5], radius: 0.19 },
    ram: { look: [0, 0.02, -0.14], from: [-0.5, 1.4, 0.5], radius: 0.24 },
    "pcie-switch": { look: [0, 0.02, 0.11], from: [-0.4, 1.5, 0.6], radius: 0.24 },
    gpu: { look: [0, 0.02, 0.29], from: [-0.5, 1.5, 0.5], radius: 0.28 },
    psu: { look: [-0.12, 0.02, -0.34], from: [-0.6, 1.1, -1], radius: 0.18 },
  },
  tall: {
    overview: { look: [-0.03, 0.07, 0], from: [-0.45, 1.1, 0.95], radius: 0.42 },
    complete: { look: [0, 0.22, 0], from: [-0.45, 1.1, 0.95], radius: 0.47 },
    motherboard: { look: [-0.03, 0.03, -0.05], from: [-0.3, 1.6, 0.8], radius: 0.25 },
    cpu: { look: [0.02, 0.03, -0.05], from: [-0.2, 1.6, 0.8], radius: 0.17 },
    ram: { look: [0.02, 0.04, -0.05], from: [-0.2, 1.5, 0.9], radius: 0.19 },
    gpu: { look: [-0.1, 0.09, -0.06], from: [-0.35, 1.3, 0.95], radius: 0.24 },
    psu: { look: [0.15, 0.08, -0.13], from: [-0.45, 1.2, 0.8], radius: 0.18 },
  },
};

const GLOW = 0xffdf9a;
const GHOST = 0.16;

export type Build = {
  parts: { step: string; name: string; src: string; slot: number }[];
  focus: string | null;
  ghostCase: boolean;
  /** A server case, seen from above. Null for a tower. */
  rack: "flat" | "tall" | null;
  /** All the parts are in: close the glass panel and switch the PC on. */
  complete: boolean;
};

type Placed = { step: string; slot: number; src: string; holder: T.Group; seat: T.Group; model: T.Object3D | null; mount: Mount; progress: number; delay: number; leaving: boolean };

const damp = (from: number, to: number, speed: number, dt: number) => to + (from - to) * Math.exp(-speed * dt);

function dispose(root: T.Object3D) {
  root.traverse((node) => {
    const { geometry, material } = node as T.Mesh;
    geometry?.dispose();
    for (const item of material ? [material].flat() : []) {
      for (const value of Object.values(item)) if (value instanceof T.Texture) value.dispose();
      item.dispose();
    }
  });
}

export function createBuildScene({ canvas, tray, signal, onLoading, onPartError }: {
  canvas: HTMLCanvasElement;
  /** Covers the left of the canvas on wide screens: the model is framed in the space left. */
  tray: HTMLElement;
  signal: AbortSignal;
  onLoading: (loading: boolean) => void;
  onPartError: (name: string) => void;
}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.NeutralToneMapping;

  const scene = new T.Scene();
  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.03);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();

  /* the key light enters through the open side, so the inside of the case is readable */
  const key = new T.DirectionalLight(0xffffff, 3);
  key.position.set(-1.1, 1.25, 0.75);
  key.target.position.set(0, 0.22, 0);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(2048);
  Object.assign(key.shadow.camera, { left: -0.5, right: 0.5, top: 0.5, bottom: -0.5, near: 0.5, far: 3 });
  key.shadow.normalBias = 0.0015;
  key.shadow.radius = 4;
  const lamp = new T.PointLight(GLOW, 0, 0.9, 1.4);
  lamp.position.set(-0.06, 0.43, 0.06);
  const floor = new T.Mesh(new T.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: 0.28 }));
  floor.receiveShadow = true;
  scene.add(key, key.target, lamp, floor);

  const board = new T.Group();
  board.position.copy(BOARD);
  board.quaternion.setFromRotationMatrix(
    new T.Matrix4().makeBasis(new T.Vector3(0, 0, 1), new T.Vector3(-1, 0, 0), new T.Vector3(0, -1, 0)),
  );
  const defaultBoardRotation = board.quaternion.clone();
  scene.add(board);

  const camera = new T.PerspectiveCamera(26, 1, 0.02, 12);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 0.2;
  /* moving the camera sideways must not lose the PC */
  controls.cursor.set(0, 0.25, 0);
  controls.maxTargetRadius = 0.4;
  controls.minPolarAngle = 0.4;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  /* vertical swipes still scroll the page */
  canvas.style.touchAction = "pan-y";

  const loader = new GLTFLoader();
  // Identical parts share geometry and textures until their last copy leaves the scene.
  const assets = new Map<string, { model: Promise<T.Group>; users: number }>();
  function acquire(src: string) {
    let asset = assets.get(src);
    if (!asset) {
      asset = { model: loader.loadAsync(src).then(({ scene }) => scene), users: 0 };
      assets.set(src, asset);
    }
    asset.users++;
    return asset.model;
  }

  function release(src: string) {
    const asset = assets.get(src);
    if (!asset || --asset.users) return;
    assets.delete(src);
    void asset.model.then(dispose, () => {});
  }

  const placed = new Map<string, Placed>();
  const leaving = new Set<Placed>();
  let build: Build = { parts: [], focus: null, ghostCase: true, complete: false, rack: null };
  let pending = 0;
  let glass: T.Object3D[] = [];
  let shell: T.Material[] = [];
  let casters: T.Mesh[] = [];
  let lights: T.MeshStandardMaterial[] = [];
  let fans: T.Object3D[] = [];
  let solid = 0, closed = 0, power = 0;
  let flying = true, placedCamera = false;
  /* the visitor moved the camera: it stays there until the next step */
  let manual = false;
  /* width hidden by the tray, in pixels: measured, and animated */
  let covered = 0, shift = 0;
  /* distance that frames the whole PC */
  let whole = 0;
  /* same width as in the CSS: the tray goes under the view instead of over it */
  const small = matchMedia("(max-width: 940px)");
  /* same width as in the CSS: the speed is written above the PC instead of beside it */
  const tight = matchMedia("(max-width: 1360px)");
  const goal = { look: new T.Vector3(), at: new T.Spherical() };

  function index() {
    glass = []; shell = []; casters = []; lights = []; fans = [];
    for (const { step, model } of placed.values()) model?.traverse((node) => {
      if (step === "case" && /glass/i.test(node.name)) glass.push(node);
      if ((step === "gpu" || (step === "case" && build.rack)) && /^Fan/.test(node.name) && !/^Fan/.test(node.parent?.name ?? "")) fans.push(node);
      if (!(node instanceof T.Mesh)) return;
      if (step === "case" && !/glass|mesh|grille/i.test(node.name)) casters.push(node);
      for (const material of [node.material].flat()) {
        if (step === "case" && !/glass/i.test(node.name)) shell.push(material);
        if (material.name === "Light" && material instanceof T.MeshStandardMaterial) lights.push(material);
      }
    });
    for (const material of shell) { material.userData.opaque ??= !material.transparent; material.userData.opacity ??= material.opacity; }
    for (const panel of glass) panel.userData.x ??= panel.position.x;
    for (const material of lights) material.emissive.set(GLOW);
  }

  /** Matrix that puts the plug of a model on a slot, in the axes of the model that holds the slot. */
  function fit(host: T.Object3D | null | undefined, name: string, model: T.Object3D | null | undefined) {
    const slot = host?.getObjectByName(name), plug = model?.getObjectByName("plug");
    if (!slot || !plug) return null;
    slot.updateMatrix();
    plug.updateMatrix();
    const toPlug = plug.matrix.clone().invert(), matrix = slot.matrix.clone();
    const mark = host?.getObjectByName(`${name}_pin_1`), pin = model?.getObjectByName("plug_pin_1");
    if (mark && pin) {
      const to = mark.position.clone().applyMatrix4(slot.matrix.clone().invert());
      const from = pin.position.clone().applyMatrix4(toPlug);
      const quarters = Math.round((Math.atan2(to.y, to.x) - Math.atan2(from.y, from.x)) / (Math.PI / 2));
      matrix.multiply(new T.Matrix4().makeRotationZ(quarters * Math.PI / 2));
    }
    return matrix.multiply(toPlug);
  }

  function join() {
    const enclosure = placed.get("case:0")?.model;
    const motherboard = placed.get("motherboard:0")?.model;
    const base = fit(enclosure, "slot_motherboard", motherboard);
    if (base) base.decompose(board.position, board.quaternion, board.scale);
    else {
      board.position.copy(BOARD);
      board.quaternion.copy(defaultBoardRotation);
    }
    for (const { step, slot, mount, holder, seat, model } of placed.values()) {
      if (!model || step === "case" || step === "motherboard") continue;
      const name = `slot_${step}`;
      const numbered = `${name}_${slot + 1}`;
      const onCase = mount.on === "case" || !!enclosure?.getObjectByName(numbered);
      const host = onCase ? enclosure : motherboard;
      const parent = onCase ? scene : board;
      if (holder.parent !== parent) parent.add(holder);
      const pose = fit(host, numbered, model) ?? (slot === 0 ? fit(host, name, model) : null);
      const fallback = mount.at[slot];
      seat.visible = !!pose || (!build.rack && !!fallback);
      if (pose) pose.decompose(seat.position, seat.quaternion, seat.scale);
      else if (fallback) {
        seat.position.set(...fallback);
        seat.rotation.set(...(mount.rotate ?? [0, 0, 0]));
      }
    }
  }

  async function add(id: string, { step, name, src, slot }: Build["parts"][number], delay: number) {
    const mount = MOUNTS[step];
    const part: Placed = { step, slot, src, holder: new T.Group(), seat: new T.Group(), model: null, mount, progress: 0, delay, leaving: false };
    placed.set(id, part);
    pending++;
    onLoading(true);
    try {
      const asset = await acquire(src);
      if (signal.aborted || placed.get(id) !== part) { release(src); return; }
      const model = asset.clone();
      model.traverse((node) => {
        if (!(node instanceof T.Mesh)) return;
        /* the glass must let the key light in */
        node.castShadow = !/glass|mesh|grille/i.test(node.name);
        node.receiveShadow = true;
      });
      part.seat.add(model);
      part.holder.add(part.seat);
      part.model = model;
      (mount.on === "board" ? board : scene).add(part.holder);
      join();
      index();
    } catch (error) {
      release(src);
      if (signal.aborted || placed.get(id) !== part) return;
      console.error("Configurator:", error);
      if (placed.get(id) === part) placed.delete(id);
      onPartError(name);
    } finally {
      pending--;
      if (!signal.aborted) { onLoading(pending > 0); wake(); }
    }
  }

  function remove(id: string) {
    const part = placed.get(id);
    if (!part) return;
    placed.delete(id);
    part.leaving = true;
    if (part.model) leaving.add(part);
    index();
  }

  function aim() {
    const views = build.rack ? RACK_VIEWS[build.rack] : VIEWS;
    const view = views[build.complete && tight.matches ? "complete" : build.focus ?? ""] ?? views.overview;
    controls.cursor.set(0, views.overview.look[1], 0);
    controls.maxTargetRadius = build.rack ? 0.5 : 0.4;
    const half = T.MathUtils.degToRad(camera.fov / 2);
    const free = (canvas.clientWidth - covered) / canvas.clientHeight;
    const narrow = Math.atan(Math.tan(half) * Math.min(1, free));
    whole = views.overview.radius / Math.sin(narrow);
    controls.maxDistance = 1.5 * whole;
    goal.look.set(...view.look);
    goal.at.setFromVector3(new T.Vector3(...view.from)).radius = view.radius / Math.sin(narrow);
    if (!manual) flying = true;
  }

  function update(next: Build) {
    const refocus = next.focus !== build.focus || next.complete !== build.complete || next.rack !== build.rack;
    build = next;
    const idOf = ({ step, slot }: Build["parts"][number]) => `${step}:${slot}`;
    for (const [id, part] of [...placed]) if (!next.parts.some((q) => idOf(q) === id && q.src === part.src)) remove(id);
    let order = 0;
    for (const part of next.parts) {
      if (MOUNTS[part.step] && !placed.has(idOf(part))) void add(idOf(part), part, order++ * Math.min(0.22, 1.5 / next.parts.length));
    }
    join();
    if (refocus) { manual = false; aim(); }
    wake();
  }

  const offset = new T.Vector3(), current = new T.Spherical();
  function fly(dt: number) {
    current.setFromVector3(offset.copy(camera.position).sub(controls.target));
    const { at, look } = goal;
    const turn = Math.atan2(Math.sin(at.theta - current.theta), Math.cos(at.theta - current.theta));
    const k = placedCamera ? 1 - Math.exp(-3.4 * dt) : 1;
    if (!placedCamera) shift = covered;
    placedCamera = true;
    current.theta += turn * k;
    current.phi += (at.phi - current.phi) * k;
    current.radius += (at.radius - current.radius) * k;
    controls.target.lerp(look, k);
    camera.position.setFromSpherical(current).add(controls.target);
    if (Math.abs(turn) < 0.002 && Math.abs(at.radius - current.radius) < 0.002 && controls.target.distanceTo(look) < 0.001) flying = false;
  }

  function slide(part: Placed, dt: number) {
    if (!part.model) return false;
    if (part.delay > 0) { part.delay -= dt; part.holder.visible = false; return true; }
    part.progress = T.MathUtils.clamp(part.progress + (part.leaving ? -dt / 0.35 : dt / 1), 0, 1);
    const ease = 1 - (1 - part.progress) ** 3, still = part.mount.from.every((v) => v === 0);
    part.holder.visible = part.progress > 0;
    part.holder.position.set(...part.mount.from).multiplyScalar(1 - ease);
    if (!still) part.holder.scale.setScalar(Math.max(0.001, T.MathUtils.smoothstep(part.progress, 0, 0.3)));
    return part.leaving ? part.progress > 0 : part.progress < 1;
  }

  let frame = 0, last = 0, visible = false;
  function loop(now: number) {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    let moving = false;

    for (const part of placed.values()) moving = slide(part, dt) || moving;
    for (const part of leaving) {
      if (slide(part, dt)) moving = true;
      else { part.holder.removeFromParent(); release(part.src); leaving.delete(part); }
    }

    /* the case turns see-through to show the power supply behind its cover */
    const solidGoal = build.ghostCase || (!build.rack && build.focus === "psu") ? 0 : 1;
    const settled = pending === 0 && !moving;
    const closedGoal = build.complete && (settled || closed > 0) ? 1 : 0;
    const powerGoal = build.complete && closed > 0.97 ? 1 : 0;
    solid = damp(solid, solidGoal, 6, dt);
    closed = damp(closed, closedGoal, 4, dt);
    power = damp(power, powerGoal, 2.5, dt);
    for (const [value, target] of [[solid, solidGoal], [closed, closedGoal], [power, powerGoal]]) {
      if (Math.abs(value - target) > 0.002) moving = true;
    }

    const opaque = solid > 0.98;
    for (const material of shell) {
      if (material.userData.opaque) {
        if (material.transparent === opaque) { material.transparent = !opaque; material.needsUpdate = true; }
        material.depthWrite = opaque;
      }
      material.opacity = material.userData.opacity * (opaque ? 1 : T.MathUtils.lerp(GHOST, 1, solid));
    }
    for (const mesh of casters) mesh.castShadow = solid > 0.5;
    for (const panel of glass) { panel.visible = closed > 0.01; panel.position.x = panel.userData.x - 0.3 * (1 - closed); }
    lamp.intensity = power * 1.7;
    key.intensity = 3 - power * 1.5;
    scene.environmentIntensity = 1 - power * 0.45;
    for (const material of lights) material.emissiveIntensity = power * 5;
    if (power > 0.01) for (const fan of fans) { fan.rotateZ(-power * dt * 9); moving = true; }

    if (flying) { fly(dt); moving = true; }
    shift = damp(shift, covered, 4, dt);
    if (Math.abs(shift - covered) > 0.5) moving = true;
    const { clientWidth: width, clientHeight: height } = canvas;
    camera.setViewOffset(width, height, -shift / 2, 0, width, height);
    if (controls.update()) moving = true;
    renderer.render(scene, camera);
    if (moving) wake();
  }
  function wake() {
    if (!frame && visible && !signal.aborted) frame = requestAnimationFrame(loop);
  }

  /* a drag takes over from the automatic camera */
  controls.addEventListener("start", () => { flying = false; manual = true; wake(); });
  controls.addEventListener("change", wake);

  /*
   * The view fills the screen, so the wheel must not trap the page: a page scroll that reaches the view keeps
   * scrolling, and so does a new gesture down once the whole PC is in sight, to reach the rest of the page.
   */
  let lastWheel = -Infinity, zooming = false;
  addEventListener("wheel", (event) => {
    if (event.timeStamp - lastWheel > 200) {
      const distance = controls.getDistance();
      const atEnd = event.deltaY > 0 ? distance > whole * 0.99 : distance < controls.minDistance + 0.001;
      zooming = event.target === canvas && !atEnd;
    }
    lastWheel = event.timeStamp;
    /* a trackpad pinch comes as ctrl + wheel, and never scrolls */
    if (event.target === canvas && !zooming && !event.ctrlKey) event.stopPropagation();
  }, { capture: true, passive: true, signal });

  function measure() {
    covered = small.matches ? 0 : tray.offsetWidth;
  }
  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    measure();
    aim();
    wake();
  });
  resize.observe(canvas);
  resize.observe(tray);
  /* no rendering while the section is off screen */
  const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
  visibility.observe(canvas);

  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    visibility.disconnect();
    controls.dispose();
    for (const part of [...leaving, ...placed.values()]) {
      part.holder.removeFromParent();
      if (part.model) release(part.src);
    }
    dispose(scene);
    key.dispose();
    environment.dispose();
    renderer.dispose();
  }, { once: true });

  return { update };
}
