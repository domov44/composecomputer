import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createDots } from "./dots";
import { watchHand } from "./hand";
import { createMarks } from "./marks";
import { createLibrary, dispose, type Model } from "./models";
import { createPictures } from "./pictures";
import { createSketch, type Sketch } from "./sketch";

type Vec = [number, number, number];
type Mount = {
  /** "board" follows the motherboard axes: x to the front of the case, y out of the board, z down. */
  on: "case" | "board";
  /** Where the model origin goes, one entry per slot. In metres, like the GLB files. */
  at: Vec[];
  rotate?: Vec;
  /** Where the part waits before it is plugged in. */
  from: Vec;
  /** Point shown by the marks, from the middle of the part to its sides (0.5). */
  mark?: Vec;
};

/*
 * Case axes: Y up, +Z front, glass panel on -X, origin at the centre of the footprint.
 * Parts are joined by empty nodes in the GLB files: the `plug` of a part goes on the slot of its category, and takes
 * its direction. Numbered slots start at one. Rack GPUs can mount on the chassis instead of the motherboard.
 * The positions below are fallbacks for older models without anchors.
 */
const MOUNTS: Record<string, Mount> = {
  case: { on: "case", at: [[0, 0, 0]], from: [0, 0.06, 0], mark: [0, 0.5, 0.3] },
  /* a corner that no other part covers */
  motherboard: { on: "board", at: [[0, 0, 0]], from: [0, 0.2, 0], mark: [0.36, 0, 0.36] },
  cpu: { on: "board", at: [[0.0069, 0.0065, -0.0646]], rotate: [-Math.PI / 2, 0, 0], from: [0, 0.07, 0], mark: [0.5, 0, 0] },
  /* the two light slots. A single stick goes in the first one, second from the processor */
  ram: { on: "board", at: [[0.0718, 0.0067, -0.0646], [0.0888, 0.0067, -0.0646]], rotate: [0, -Math.PI / 2, 0], from: [0, 0.08, 0], mark: [0.4, 0.5, 0] },
  gpu: { on: "board", at: [[0.026, 0.0815, 0.041]], from: [0, 0.14, 0], mark: [0.46, 0.3, 0] },
  "pcie-switch": { on: "case", at: [], from: [0, 0.12, 0] },
  psu: { on: "case", at: [[0, 0.016, -0.152]], from: [0, 0, -0.26], mark: [0, 0, 0.5] },
};
const BOARD = new T.Vector3(0.0625, 0.297, -0.1);

/*
 * Camera per step. look: point to frame (case axes), from: direction of the camera, radius: what must fit above and under
 * it, wide: how much more must fit on its sides.
 */
const VIEWS: Record<string, { look: Vec; from: Vec; radius: number; wide?: number }> = {
  overview: { look: [0, 0.235, 0], from: [-0.85, 0.32, 0.62], radius: 0.33 },
  motherboard: { look: [0.02, 0.28, -0.03], from: [-1, 0.2, 0.42], radius: 0.24 },
  cpu: { look: [0.05, 0.35, -0.08], from: [-1, 0.32, 0.5], radius: 0.125 },
  ram: { look: [0.04, 0.35, -0.04], from: [-1, 0.3, 0.62], radius: 0.14 },
  gpu: { look: [0, 0.27, -0.04], from: [-1, 0.2, 0.55], radius: 0.2 },
  psu: { look: [0, 0.14, -0.08], from: [-1, 0.3, 0.3], radius: 0.18 },
};

/* A flat rack is long, with the graphics cards at the front. A tall one is laid out like a tower on its side. */
const RACK_VIEWS: Record<"flat" | "tall", typeof VIEWS> = {
  flat: {
    overview: { look: [0, 0.02, 0], from: [-1, 1.3, 0.6], radius: 0.37, wide: 1.46 },
    motherboard: { look: [0, 0.02, -0.22], from: [-0.5, 1.6, 0.5], radius: 0.28 },
    cpu: { look: [0, 0.02, -0.14], from: [-0.2, 1.6, 0.5], radius: 0.17 },
    ram: { look: [0, 0.02, -0.14], from: [-0.5, 1.4, 0.5], radius: 0.21 },
    "pcie-switch": { look: [0, 0.02, 0.11], from: [-0.4, 1.5, 0.6], radius: 0.21 },
    gpu: { look: [0, 0.02, 0.29], from: [-0.5, 1.5, 0.5], radius: 0.25 },
    psu: { look: [-0.12, 0.02, -0.34], from: [-0.6, 1.1, -1], radius: 0.16 },
  },
  tall: {
    overview: { look: [0, 0.07, 0.015], from: [-0.45, 1.1, 0.95], radius: 0.35 },
    motherboard: { look: [-0.03, 0.03, -0.05], from: [-0.3, 1.6, 0.8], radius: 0.22 },
    cpu: { look: [0.02, 0.03, -0.05], from: [-0.2, 1.6, 0.8], radius: 0.14 },
    ram: { look: [0.02, 0.04, -0.05], from: [-0.2, 1.5, 0.9], radius: 0.16 },
    gpu: { look: [-0.1, 0.09, -0.06], from: [-0.35, 1.3, 0.95], radius: 0.21 },
    psu: { look: [0.15, 0.08, -0.13], from: [-0.45, 1.2, 0.8], radius: 0.16 },
  },
};

const GLOW = 0xffdf9a;
/* the dots turn with the PC, but never faster than the pointer that drags it */
const FOLLOW = 0.08;
/* their own speed, in radians per second */
const DRIFT = 0.012;

export type Look = "real" | "sketch" | "misfit";
export type Placement = { step: string; name: string; src: string; slot: number; look: Look };
export type Build = {
  /** The chosen parts, and the ones drawn where something is missing or being tried. */
  parts: Placement[];
  /** The step in view. Null for the whole PC. */
  focus: string | null;
  /** A server case, seen from above. Null for a tower. */
  rack: "flat" | "tall" | null;
  /** All the parts are in: close the glass panel and switch the PC on. */
  complete: boolean;
};

/** Middle of a part, its rotation and its size, in world axes. */
type Pose = { at: T.Vector3; turn: T.Quaternion; scale: number };
type Leg = { to: (part: Placed, pose: Pose) => void; time: number; ease: (k: number) => number };
type Placed = {
  step: string; slot: number; src: string; look: Look; mount: Mount;
  holder: T.Group; seat: T.Group;
  model: Model | null; sketch: Sketch | null;
  /** The way left to its slot, or out of the PC. Empty: the part is in place. */
  legs: Leg[]; from: Pose; pose: Pose; clock: number;
};

const newPose = (): Pose => ({ at: new T.Vector3(), turn: new T.Quaternion(), scale: 1 });
const copyPose = (to: Pose, from: Pose) => { to.at.copy(from.at); to.turn.copy(from.turn); to.scale = from.scale; };
const damp = (from: number, to: number, speed: number, dt: number) => to + (from - to) * Math.exp(-speed * dt);
const easeInOut = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2);
const easeIn = (k: number) => k * k;
/** The shortest way between two directions. */
const arc = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function createBuildScene({ canvas, backdrop, root, signal, onLoading, onPartError, onPick, onCarry, onDrop }: {
  canvas: HTMLCanvasElement;
  /** Behind the PC, for the dots. */
  backdrop: HTMLCanvasElement;
  /** Holds the page elements tied to the model: marks, pictures, and `data-covers`, which hide a side of the view. */
  root: HTMLElement;
  signal: AbortSignal;
  onLoading: (loading: boolean) => void;
  onPartError: (name: string) => void;
  /** The visitor clicked a part in the PC. */
  onPick: (step: string) => void;
  /** The visitor holds a part of the shelf. Null once it is let go. */
  onCarry: (part: string | null) => void;
  /** The visitor let go of a part over the PC. Returns false if it does not fit. */
  onDrop: (part: string) => boolean;
}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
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
  /* the PC. `board` holds the parts plugged in the motherboard */
  const world = new T.Group(), board = new T.Group();
  scene.add(key, key.target, lamp, world.add(floor, board));

  const defaultBoard = new T.Matrix4().makeBasis(new T.Vector3(0, 0, 1), new T.Vector3(-1, 0, 0), new T.Vector3(0, -1, 0)).setPosition(BOARD);

  const camera = new T.PerspectiveCamera(26, 1, 0.02, 12);
  const halfLens = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.minDistance = 0.2;
  controls.minPolarAngle = 0.4;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  /* vertical swipes still scroll the page */
  canvas.style.touchAction = "pan-y";

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const library = createLibrary();
  const pictures = createPictures({ root, renderer, scene, library, signal, wake });
  const marks = createMarks(root, canvas);
  const dots = createDots(backdrop);

  /** By "cpu:0" for the chosen parts, and "~cpu:0" for the drawings. */
  const placed = new Map<string, Placed>();
  const leaving = new Set<Placed>();
  let build: Build = { parts: [], focus: null, complete: false, rack: null };
  let pending = 0, notice = 0;
  let glass: T.Object3D[] = [];
  let lights: T.MeshStandardMaterial[] = [];
  let fans: T.Object3D[] = [];
  let closed = 0, power = 0;
  let flying = true, placedCamera = false;
  /* the visitor moved the camera: it stays there until the next step */
  let manual = false;
  /* pixels hidden by the interface on each side, and the resulting move of the view, animated */
  const covered = { left: 0, right: 0, top: 0, bottom: 0 };
  const shift = new T.Vector2(), shiftGoal = new T.Vector2();
  /* distance that frames the whole PC */
  let whole = 0;
  const goal = { look: new T.Vector3(), at: new T.Spherical() };
  /* the part carried by the visitor: pointer position, and how firmly its slot holds it */
  let hand: { part: Placed; x: number; y: number; startX: number; startY: number; hold: number } | null = null;

  const isReal = (part: Placed | undefined) => part?.look === "real";
  const modelOf = (step: string) => (placed.get(`${step}:0`)?.model ?? placed.get(`~${step}:0`)?.model)?.scene;

  function index() {
    glass = []; lights = []; fans = [];
    for (const { step, model, look, seat } of placed.values()) if (model && look === "real") seat.traverse((node) => {
      if (step === "case" && /glass/i.test(node.name)) glass.push(node);
      if ((step === "gpu" || (step === "case" && build.rack)) && /^Fan/.test(node.name) && !/^Fan/.test(node.parent?.name ?? "")) fans.push(node);
      if (!(node instanceof T.Mesh)) return;
      for (const material of [node.material].flat()) if (material.name === "Light" && material instanceof T.MeshStandardMaterial) lights.push(material);
    });
    for (const panel of glass) panel.userData.x ??= panel.position.x;
    for (const material of lights) material.emissive.set(GLOW);
  }

  /** The node that receives a part, and the group that moves with it. */
  function socket(step: string, slot: number) {
    const enclosure = modelOf("case"), name = `slot_${step}`, numbered = `${name}_${slot + 1}`;
    const onCase = step === "motherboard" || MOUNTS[step].on === "case" || !!enclosure?.getObjectByName(numbered);
    const host = onCase ? enclosure : modelOf("motherboard");
    const node = host?.getObjectByName(numbered) ?? (slot === 0 ? host?.getObjectByName(name) : undefined);
    return { host, node, parent: onCase ? world : board };
  }

  /** Matrix that puts the plug of a model on a slot, in the axes of the model that holds the slot. */
  function fit(host: T.Object3D | undefined, slot: T.Object3D | undefined, model: T.Object3D | undefined) {
    const plug = model?.getObjectByName("plug");
    if (!slot || !plug) return null;
    slot.updateMatrix();
    plug.updateMatrix();
    const toPlug = plug.matrix.clone().invert(), matrix = slot.matrix.clone();
    const mark = host?.getObjectByName(`${slot.name}_pin_1`), pin = model?.getObjectByName("plug_pin_1");
    if (mark && pin) {
      const to = mark.position.clone().applyMatrix4(slot.matrix.clone().invert());
      const from = pin.position.clone().applyMatrix4(toPlug);
      const quarters = Math.round((Math.atan2(to.y, to.x) - Math.atan2(from.y, from.x)) / (Math.PI / 2));
      matrix.multiply(new T.Matrix4().makeRotationZ(quarters * Math.PI / 2));
    }
    return matrix.multiply(toPlug);
  }

  function join() {
    const { host, node } = socket("motherboard", 0);
    const base = fit(host, node, modelOf("motherboard")) ?? defaultBoard;
    base.decompose(board.position, board.quaternion, board.scale);
    world.updateMatrixWorld();
    for (const { step, slot, mount, holder, seat, model } of placed.values()) {
      if (!model || step === "case") continue;
      const { host, node, parent } = socket(step, slot);
      if (holder.parent !== parent) parent.add(holder);
      const pose = fit(host, node, model.scene) ?? (step === "motherboard" ? base : null);
      const fallback = build.rack ? undefined : mount.at[slot];
      if (pose) pose.decompose(seat.position, seat.quaternion, seat.scale);
      else if (fallback) {
        seat.position.set(...fallback);
        seat.rotation.set(...(mount.rotate ?? [0, 0, 0]));
      }
      seat.visible = !!pose || !!fallback;
      seat.updateMatrix();
    }
  }

  const matrix = new T.Matrix4(), inverse = new T.Matrix4(), vector = new T.Vector3(), size = new T.Vector3();

  /** The part in its slot. */
  function rest({ holder, seat, model }: Placed, pose: Pose) {
    matrix.multiplyMatrices(holder.parent!.matrixWorld, seat.matrix).decompose(pose.at, pose.turn, vector);
    model!.box.getCenter(pose.at).applyMatrix4(matrix);
    pose.scale = 1;
  }

  /** The part in front of its slot. */
  function near(part: Placed, pose: Pose) {
    rest(part, pose);
    vector.set(...part.mount.from);
    pose.at.add(part.mount.on === "board" ? vector.applyQuaternion(board.quaternion) : vector);
  }

  function gone(part: Placed, pose: Pose) {
    near(part, pose);
    pose.scale = 0.001;
  }

  /** A point of the screen, at a distance from the camera. */
  function unproject(x: number, y: number, depth: number, to: T.Vector3) {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    to.set((x - left) / width * 2 - 1, 1 - (y - top) / height * 2, 0.5).unproject(camera).sub(camera.position);
    const { elements } = camera.matrixWorld;
    const ahead = -(to.x * elements[8] + to.y * elements[9] + to.z * elements[10]);
    return to.multiplyScalar(depth / ahead).add(camera.position);
  }
  const pixelsPerMetre = (depth: number) => canvas.clientHeight / (2 * depth * halfLens);

  /** The part on its shelf, close to the camera, so the PC never hides it. */
  function shelved(part: Placed, pose: Pose) {
    const picture = pictures.locate(part.src, pose.turn);
    if (!picture) { gone(part, pose); return; }
    const depth = 0.35 * controls.getDistance();
    pose.turn.premultiply(camera.quaternion);
    unproject(picture.x, picture.y, depth, pose.at);
    pose.scale = picture.scale / pixelsPerMetre(depth);
  }

  /** Put the part in a pose, whatever its slot. */
  function wear({ holder, seat, model, pose }: Placed) {
    const { at, turn, scale } = pose;
    model!.box.getCenter(vector).negate();
    holder.matrix.makeTranslation(vector);
    holder.matrix.premultiply(matrix.compose(at, turn, size.setScalar(scale)));
    holder.matrix.premultiply(inverse.copy(holder.parent!.matrixWorld).invert()).multiply(inverse.copy(seat.matrix).invert());
    holder.matrixWorldNeedsUpdate = true;
  }

  function send(part: Placed, legs: Leg[], wait = 0) {
    copyPose(part.from, part.pose);
    part.legs = legs;
    part.clock = -wait;
  }

  const LAND: Leg[] = [{ to: near, time: 0.62, ease: easeInOut }, { to: rest, time: 0.24, ease: easeIn }];
  const LEAVE: Leg[] = [{ to: near, time: 0.2, ease: easeInOut }, { to: shelved, time: 0.5, ease: easeInOut }];
  const target = newPose();

  /** Returns true while the part moves. */
  function travel(part: Placed, dt: number) {
    if (!part.legs.length) return false;
    part.clock = calm.matches ? Infinity : part.clock + dt;
    while (part.legs.length && part.clock > 0) {
      const [{ to, time, ease }] = part.legs, k = Math.min(1, part.clock / time);
      to(part, target);
      const { from, pose } = part, e = ease(k);
      pose.at.lerpVectors(from.at, target.at, e);
      pose.turn.slerpQuaternions(from.turn, target.turn, e);
      pose.scale = from.scale * (target.scale / from.scale) ** e;
      if (k < 1) break;
      part.clock -= time;
      part.legs = part.legs.slice(1);
      copyPose(part.from, pose);
    }
    if (part.legs.length) { if (part.clock > 0) wear(part); }
    else { part.holder.matrix.identity(); part.holder.matrixWorldNeedsUpdate = true; }
    return true;
  }

  /** The carried part follows the pointer. The closer to its slot, the more it takes its place. */
  function carry(dt: number) {
    if (!hand) return false;
    const { part, x, y, startX, startY } = hand, { pose } = part;
    near(part, target);
    const { left, top, width, height } = canvas.getBoundingClientRect();
    vector.copy(target.at).project(camera);
    const slotX = left + (vector.x + 1) / 2 * width, slotY = top + (1 - vector.y) / 2 * height;
    const way = 1 - Math.min(1, Math.hypot(x - slotX, y - slotY) / Math.max(120, Math.hypot(startX - slotX, startY - slotY)));
    const k = T.MathUtils.smoothstep(way, 0.1, 0.85);
    hand.hold = damp(hand.hold, way > 0.8 ? 1 : 0, 10, dt);

    const slotDepth = vector.copy(target.at).sub(camera.position).dot(camera.getWorldDirection(size));
    shelved(part, part.from);
    const depth = T.MathUtils.lerp(0.35 * controls.getDistance(), slotDepth, k);
    unproject(x, y, depth, part.from.at).lerp(target.at, hand.hold);
    part.from.turn.slerp(target.turn, k);
    /* keep the size it has on the shelf, then take its real one */
    part.from.scale = (part.from.scale * depth / (0.35 * controls.getDistance())) ** (1 - k);
    const speed = calm.matches ? 1 : 1 - Math.exp(-18 * dt);
    pose.at.lerp(part.from.at, speed);
    pose.turn.slerp(part.from.turn, speed);
    pose.scale += (part.from.scale - pose.scale) * speed;
    wear(part);
    return true;
  }

  function newPart({ step, src, slot, look }: Omit<Placement, "name">): Placed {
    const holder = new T.Group(), seat = new T.Group();
    holder.matrixAutoUpdate = false;
    holder.visible = false;
    world.add(holder.add(seat));
    return {
      step, src, slot, look, mount: MOUNTS[step], holder, seat, model: null, sketch: null,
      legs: [], from: newPose(), pose: newPose(), clock: 0,
    };
  }

  function furnish(part: Placed, model: Model) {
    part.model = model;
    if (part.look === "real") part.seat.add(model.scene.clone());
    else {
      part.sketch = createSketch(model);
      part.sketch.style(penOf(part));
      part.seat.add(part.sketch.group);
    }
  }
  function penOf({ look, step }: Placed) {
    if (look === "misfit") return look;
    if (step === build.focus) return "focus";
    return build.parts.some((part) => part.step === step && part.look === "real") ? "glass" : "plan";
  }

  /** Say that something is loading, unless it only takes a moment. */
  function count(change: number) {
    pending += change;
    clearTimeout(notice);
    notice = window.setTimeout(() => { if (!signal.aborted) onLoading(pending > 0); }, pending ? 400 : 0);
  }

  async function add(id: string, { name, ...placement }: Placement, wait: number) {
    const part = newPart(placement);
    placed.set(id, part);
    count(1);
    try {
      const model = await library.acquire(part.src);
      if (signal.aborted || placed.get(id) !== part) { library.release(part.src); return; }
      furnish(part, model);
      join();
      if (isReal(part)) {
        /* from the shelf if it is there, else in front of its slot */
        camera.updateMatrixWorld();
        shelved(part, part.pose);
        send(part, LAND, wait);
      }
      index();
    } catch (error) {
      library.release(part.src);
      if (signal.aborted || placed.get(id) !== part) return;
      console.error("Configurator:", error);
      placed.delete(id);
      part.holder.removeFromParent();
      if (isReal(part)) onPartError(name);
    } finally {
      count(-1);
      wake();
    }
  }

  function discard(part: Placed) {
    leaving.delete(part);
    part.holder.removeFromParent();
    part.sketch?.dispose();
    if (part.model) library.release(part.src);
  }

  function remove(id: string) {
    const part = placed.get(id);
    if (!part) return;
    placed.delete(id);
    if (!part.model) { part.holder.removeFromParent(); return; }
    leaving.add(part);
    if (part.sketch) return;
    index();
    /* it has not left the shelf yet, or it made room for another one */
    if (!part.holder.visible) { discard(part); return; }
    if (!part.legs.length) rest(part, part.pose);
    send(part, LEAVE);
  }

  function aim() {
    const views = build.rack ? RACK_VIEWS[build.rack] : VIEWS;
    const view = views[build.focus ?? ""] ?? views.overview;
    /* moving the camera sideways must not lose the PC */
    controls.cursor.set(0, views.overview.look[1], 0);
    controls.maxTargetRadius = build.rack ? 0.5 : 0.4;
    const { clientWidth: width, clientHeight: height } = canvas, { left, right, top, bottom } = covered;
    const distance = ({ radius, wide = 1 }: typeof view) => {
      const free = Math.max(0.2, Math.min((width - left - right) / wide, height - top - bottom) / height);
      return radius / Math.sin(Math.atan(halfLens * free));
    };
    shiftGoal.set((left - right) / 2, (top - bottom) / 2);
    whole = distance(views.overview);
    controls.maxDistance = 1.5 * whole;
    goal.look.set(...view.look);
    goal.at.setFromVector3(vector.set(...view.from)).radius = distance(view);
    if (!manual) flying = true;
  }

  function update(next: Build) {
    const refocus = next.focus !== build.focus || next.complete !== build.complete || next.rack !== build.rack;
    build = next;
    const wanted = new Map(next.parts.filter(({ step }) => MOUNTS[step])
      .map((part) => [`${part.look === "real" ? "" : "~"}${part.step}:${part.slot}`, part]));
    for (const [id, part] of [...placed]) if (part !== hand?.part && wanted.get(id)?.src !== part.src) remove(id);
    let order = 0;
    for (const [id, part] of wanted) {
      const present = placed.get(id);
      if (present) present.look = part.look;
      else if (part.look === "real" && hand?.part.src === part.src) {
        /* the carried part is the first of its kind to go in */
        const { part: carried } = hand;
        hand = null;
        carried.slot = part.slot;
        placed.delete("hand");
        placed.set(id, carried);
        send(carried, LAND);
        index();
      } else void add(id, part, part.look === "real" ? Math.min(0.12, 1.5 / wanted.size) * order++ : 0);
    }
    for (const part of placed.values()) part.sketch?.style(penOf(part));
    join();
    pictures.sync();
    marks.sync();
    observe();
    if (refocus) { manual = false; aim(); }
    wake();
  }

  const offset = new T.Vector3(), current = new T.Spherical();
  function fly(dt: number) {
    current.setFromVector3(offset.copy(camera.position).sub(controls.target));
    const { at, look } = goal;
    const turn = arc(at.theta - current.theta);
    const k = placedCamera && !calm.matches ? 1 - Math.exp(-3.4 * dt) : 1;
    if (!placedCamera) shift.copy(shiftGoal);
    placedCamera = true;
    current.theta += turn * k;
    current.phi += (at.phi - current.phi) * k;
    current.radius += (at.radius - current.radius) * k;
    controls.target.lerp(look, k);
    camera.position.setFromSpherical(current).add(controls.target);
    if (Math.abs(turn) < 0.002 && Math.abs(at.radius - current.radius) < 0.002 && controls.target.distanceTo(look) < 0.001) flying = false;
  }

  /** Draws the PC. */
  function draw(dt: number) {
    let moving = false;

    if (flying) { fly(dt); moving = true; }
    shift.lerp(shiftGoal, calm.matches ? 1 : 1 - Math.exp(-4 * dt));
    if (shift.distanceTo(shiftGoal) > 0.5) moving = true;
    const { clientWidth: width, clientHeight: height } = canvas;
    camera.setViewOffset(width, height, -shift.x, -shift.y, width, height);
    if (controls.update()) moving = true;
    camera.updateMatrixWorld();

    let shadows = false;
    for (const part of [...placed.values(), ...leaving]) {
      if (part === hand?.part || !part.legs.length) continue;
      travel(part, dt);
      shadows = true;
      if (part.legs.length) continue;
      if (leaving.has(part)) discard(part);
      else if (!calm.matches) marks.land(part.step);
    }
    if (carry(dt)) shadows = true;

    const parts = [...placed.values()];
    const hidden = new Set<string>();
    for (const { sketch, step, seat } of parts) {
      if (!sketch) continue;
      if (sketch.grow(calm.matches ? 1 : dt, camera)) moving = true;
      /* Clear the whole set of slots before a preview starts. The see-through case can wait for its outline. */
      if (seat.visible && (step === build.focus || sketch.finished)) hidden.add(step);
    }
    const fading: Placed[] = [];
    for (const part of leaving) {
      if (!part.sketch) continue;
      if (hidden.has(part.step)) { discard(part); continue; }
      /* Only keep the guide for the part actually being installed. */
      if (parts.some((other) => isReal(other) && other.step === part.step && other.src === part.src && other.legs.length)) continue;
      if (!part.sketch.fade(calm.matches ? 1 : dt)) discard(part);
      else if (part.seat.visible) fading.push(part);
      moving = true;
    }
    for (const part of parts) {
      if (!part.model || part === hand?.part) continue;
      /* On hover exit, wait for the last lines to fade before restoring the selection. */
      const restoring = !part.holder.visible && fading.some((other) => other.step === part.step && other.src !== part.src);
      const waiting = part.legs.length && part.clock <= 0;
      const shown = part.seat.visible && !waiting && !(isReal(part) && (hidden.has(part.step) || restoring));
      if (part.holder.visible !== shown) { part.holder.visible = shown; shadows = true; }
    }
    /* a drawing has no shadow */
    floor.visible = !!placed.get("case:0")?.holder.visible;

    const closedGoal = build.complete && ((pending === 0 && !shadows) || closed > 0) ? 1 : 0;
    const powerGoal = build.complete && closed > 0.97 ? 1 : 0;
    closed = damp(closed, closedGoal, 4, dt);
    power = damp(power, powerGoal, 2.5, dt);
    for (const [value, target] of [[closed, closedGoal], [power, powerGoal]]) if (Math.abs(value - target) > 0.002) moving = true;
    for (const panel of glass) { panel.visible = closed > 0.01; panel.position.x = panel.userData.x - 0.3 * (1 - closed); }
    lamp.intensity = power * 1.7;
    key.intensity = 3 - power * 1.5;
    scene.environmentIntensity = 1 - power * 0.45;
    for (const material of lights) material.emissiveIntensity = power * 5;
    if (power > 0.01) for (const fan of fans) { fan.rotateZ(-power * dt * 9); moving = true; }

    world.visible = false;
    if (pictures.draw(dt, calm.matches)) moving = true;
    world.visible = true;
    renderer.shadowMap.needsUpdate = shadows || stale;
    stale = false;
    renderer.render(scene, camera);
    marks.place({ camera, focus: build.focus, covered, locate });
    if (moving || shadows) wake();
  }

  /* where the camera was, and what the dots make of it */
  const seen = new T.Spherical(), slide = new T.Vector2();
  let depth = 1;
  function drift(dt: number) {
    current.setFromVector3(offset.copy(camera.position).sub(controls.target));
    slide.x += FOLLOW * arc(current.theta - seen.theta) - (calm.matches ? 0 : DRIFT * dt);
    slide.y += FOLLOW * (current.phi - seen.phi);
    seen.copy(current);
    /* they are much further than the PC, so going into it barely brings them closer */
    depth = damp(depth, current.radius / whole, calm.matches ? Infinity : 6, dt);
    dots?.draw(slide, 13 / (12 + depth), power);
  }

  let frame = 0, last = 0, visible = false;
  /* the PC is only drawn again when something changed: the dots are much lighter */
  let changed = true;
  function loop(now: number) {
    frame = 0;
    if (!changed && now - last < 30) { next(); return; }
    const dt = T.MathUtils.clamp((now - last) / 1000, 0.001, 0.05);
    last = now;
    if (changed) { changed = false; draw(dt); }
    drift(dt);
    if (dots && !calm.matches) next();
  }
  function next() {
    if (!frame && visible && !signal.aborted) frame = requestAnimationFrame(loop);
  }
  /* the shadows were computed before something changed */
  let stale = true;
  function wake() {
    changed = true;
    next();
  }

  /** World position of a mark: a part, or one of its slots. */
  function locate(at: string, to: T.Vector3) {
    const [step, slot] = at.split(":");
    if (!MOUNTS[step]) return false;
    if (slot) {
      const { node, parent } = socket(step, Number(slot));
      if (!node) return false;
      to.copy(node.position).applyMatrix4(parent.matrixWorld);
      return true;
    }
    for (const part of placed.values()) {
      if (part.step !== step || !part.model || !part.seat.visible || part === hand?.part) continue;
      const { box } = part.model, [x, y, z] = part.mount.mark ?? [0, 0, 0];
      box.getCenter(to).add(box.getSize(size).multiply(vector.set(x, y, z)));
      to.applyMatrix4(matrix.multiplyMatrices(part.holder.parent!.matrixWorld, part.seat.matrix));
      return true;
    }
    return false;
  }

  /* a drag takes over from the automatic camera */
  controls.addEventListener("start", () => { flying = false; manual = true; wake(); });
  controls.addEventListener("change", wake);

  const ray = new T.Raycaster(), mouse = new T.Vector2();
  function partAt({ clientX, clientY }: PointerEvent | MouseEvent) {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    ray.setFromCamera(mouse.set((clientX - left) / width * 2 - 1, 1 - (clientY - top) / height * 2), camera);
    const steps = new Map<T.Object3D, string>();
    for (const { holder, model, step } of placed.values()) if (holder.visible && model) steps.set(holder, step);
    for (const { object } of ray.intersectObjects([...steps.keys()])) {
      for (let node: T.Object3D | null = object; node?.visible && !glass.includes(node); node = node.parent) {
        const step = steps.get(node);
        if (step) return step;
      }
    }
    return null;
  }
  /* the case is all around: only the parts inside answer to a click */
  let pressed = { x: 0, y: 0 };
  canvas.addEventListener("pointerdown", ({ clientX: x, clientY: y }) => { pressed = { x, y }; }, { signal });
  canvas.addEventListener("click", (event) => {
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 6) return;
    const step = partAt(event);
    if (step && step !== "case") onPick(step);
  }, { signal });
  let looking = 0;
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || event.buttons || looking) return;
    looking = requestAnimationFrame(() => {
      looking = 0;
      const step = partAt(event), other = step !== "case" && step !== build.focus ? step : null;
      canvas.style.cursor = other ? "pointer" : "";
      marks.point(other);
    });
  }, { signal });
  canvas.addEventListener("pointerleave", () => marks.point(null), { signal });

  watchHand(root, signal, {
    lift(card, startX, startY) {
      const { model: src = "", step = "" } = card.querySelector<HTMLCanvasElement>("canvas[data-model]")?.dataset ?? {};
      if (!MOUNTS[step] || hand || card.matches(":has(:checked)")) return false;
      const part = newPart({ step, src, slot: 0, look: "real" });
      hand = { part, x: startX, y: startY, startX, startY, hold: 0 };
      void library.acquire(src).then((model) => {
        if (signal.aborted || hand?.part !== part) { library.release(src); return; }
        furnish(part, model);
        placed.set("hand", part);
        join();
        shelved(part, part.pose);
        part.holder.visible = true;
        wake();
      }, () => { library.release(src); });
      onCarry(card.dataset.part!);
      return true;
    },
    move(x, y) {
      if (!hand) return;
      Object.assign(hand, { x, y });
      wake();
    },
    drop(card, x, y, inside) {
      if (!hand) return;
      const { part } = hand;
      const shelf = card.closest("[data-covers]")?.getBoundingClientRect().top ?? innerHeight;
      if (part.model && inside && y < shelf && onDrop(card.dataset.part!)) return;
      hand = null;
      placed.delete("hand");
      onCarry(null);
      if (!part.model) { part.holder.removeFromParent(); return; }
      leaving.add(part);
      send(part, LEAVE.slice(1));
      wake();
    },
  });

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

  /** The CSS says which side an element hides, with `--covers`: it changes with the width of the screen. */
  function measure() {
    const { clientWidth: width, clientHeight: height } = canvas;
    Object.assign(covered, { left: 0, right: 0, top: 0, bottom: 0 });
    for (const item of root.querySelectorAll<HTMLElement>("[data-covers]")) {
      const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = item;
      if (!w || !h) continue;
      const side = getComputedStyle(item).getPropertyValue("--covers").trim();
      if (side === "left") covered.left = Math.max(covered.left, x + w);
      if (side === "right") covered.right = Math.max(covered.right, width - x);
      if (side === "top") covered.top = Math.max(covered.top, y + h);
      if (side === "bottom") covered.bottom = Math.max(covered.bottom, height - y);
    }
  }
  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio, 2), resized = canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio);
    if (resized) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      dots?.resize(width, height, ratio);
      camera.aspect = width / height;
      pictures.refresh();
    }
    measure();
    marks.sync();
    aim();
    /* a new size clears the canvas: draw before the browser shows it */
    wake();
    if (resized && visible) { cancelAnimationFrame(frame); loop(performance.now()); }
  });
  let observed: Element[] = [];
  function observe() {
    const items = [canvas, ...root.querySelectorAll("[data-covers], [data-note]")];
    for (const item of observed) if (!items.includes(item)) resize.unobserve(item);
    for (const item of items) if (!observed.includes(item)) resize.observe(item);
    observed = items;
  }
  observe();
  /* no rendering while the section is off screen, even when its edge touches the screen, as under the hero */
  const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }, { rootMargin: "-1px" });
  visibility.observe(canvas);

  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(looking);
    clearTimeout(notice);
    resize.disconnect();
    visibility.disconnect();
    controls.dispose();
    for (const part of [...leaving, ...placed.values()]) discard(part);
    dispose(world);
    key.dispose();
    environment.dispose();
    renderer.dispose();
  }, { once: true });

  return { update };
}
