import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Dimension } from "@/lib/specSheet";
import { createDots } from "../configurator/dots";
import { createLibrary, dispose, type Model } from "../configurator/models";
import { standOf } from "../configurator/pictures";
import { createSketch } from "../configurator/sketch";

/** What the page tells about the part: the object, its drawing with its sizes, then its performance, at night. */
export type Chapter = "hero" | "plan" | "night";
type Seat = { x: number; y: number; width: number; height: number };
/** Angles in radians, and size of the posed part in metres. */
type Pose = { tilt: number; turn: number; width: number; height: number; seat: Seat };

const RADIANS = Math.PI / 180;
/* a long lens, like a product photo */
const LENS = 14;
const GLOW = 0xffdf9a;
/* pixels between the part and its dimension lines */
const GAP = 30;
const AXES = ["x", "y", "z"] as const;

const { lerp, clamp, smoothstep } = T.MathUtils;
const damp = (from: number, to: number, speed: number, dt: number) => to + (from - to) * Math.exp(-speed * dt);
/** The same angle, less than half a turn away from zero. */
const arc = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function createPartScene({ canvas, backdrop, root, src, step, signal, progress, onReady }: {
  canvas: HTMLCanvasElement;
  /** Behind the part, for the dots. */
  backdrop: HTMLCanvasElement;
  /** Holds the chapters. In each one, `data-seat` is where the part goes, and `data-axis` a dimension line. */
  root: HTMLElement;
  src: string;
  step: string;
  signal: AbortSignal;
  /** Chapter in view: 1.5 is halfway between the second and the third. */
  progress: () => number;
  onReady: () => void;
}) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.localClippingEnabled = true;

  const scene = new T.Scene(), room = new RoomEnvironment(), pmrem = new T.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, 0.03);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();

  const key = new T.DirectionalLight(0xffffff, 3), lamp = new T.DirectionalLight(GLOW, 0), rim = new T.DirectionalLight(0x6fc3e6, 0);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(2048);
  key.shadow.radius = 5;
  const floor = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.ShadowMaterial());
  floor.receiveShadow = true;
  const tilt = new T.Group(), turn = new T.Group(), upright = new T.Group(), stool = new T.Group();
  scene.add(key, lamp, rim, tilt.add(floor, turn.add(upright.add(stool))));
  const camera = new T.PerspectiveCamera(LENS, 1, 0.01, 100);
  const halfLens = Math.tan(LENS / 2 * RADIANS);

  const library = createLibrary(), dots = createDots(backdrop);
  /* the drawing replaces the part under this height */
  const cut = new T.Plane(new T.Vector3(0, 1, 0), 0);
  let model: Model | null = null, sketch: ReturnType<typeof createSketch> | null = null;
  let lights: T.MeshStandardMaterial[] = [], fans: T.Object3D[] = [];

  const kinds = [...root.querySelectorAll<HTMLElement>("[data-chapter]")].map((chapter) => chapter.dataset.chapter as Chapter);
  let poses: Pose[] = [];
  const corner = new T.Vector3(), size = new T.Vector3();

  function* corners() {
    const { min, max } = model!.box;
    for (let i = 0; i < 8; i++) yield corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
  }

  /** Where the part goes in each chapter, and how. */
  function measure() {
    if (!model) return;
    const stand = standOf(step, model.box.getSize(size));
    upright.rotation.x = stand.upright ? Math.PI / 2 : 0;
    model.box.getCenter(stool.position).negate();
    /* a whole turn while the part becomes a drawing */
    const angles: Record<Chapter, [tilt: number, turn: number]> = {
      hero: [stand.tilt, stand.turn],
      plan: [Math.max(stand.tilt, 14), stand.turn + 360 + (stand.upright ? 0 : -6)],
      night: [stand.tilt + 6, stand.turn + 360 + 50],
    };
    poses = kinds.map((kind, index) => {
      const chapter = root.querySelectorAll<HTMLElement>("[data-chapter]")[index];
      const seat = chapter.querySelector("[data-seat]")!.getBoundingClientRect(), pin = chapter.querySelector("[data-pin]")!.getBoundingClientRect();
      const [tiltBy, turnBy] = angles[kind];
      tilt.rotation.x = tiltBy * RADIANS;
      turn.rotation.y = turnBy * RADIANS;
      scene.updateMatrixWorld(true);
      const low = new T.Vector2(Infinity, Infinity), high = new T.Vector2(-Infinity, -Infinity);
      for (const point of corners()) {
        const { x, y } = point.applyMatrix4(stool.matrixWorld);
        low.min({ x, y } as T.Vector2);
        high.max({ x, y } as T.Vector2);
      }
      return {
        tilt: tilt.rotation.x, turn: turn.rotation.y, width: high.x - low.x, height: high.y - low.y,
        seat: { x: seat.left - pin.left + seat.width / 2, y: seat.top - pin.top + seat.height / 2, width: seat.width, height: seat.height },
      };
    });
    const radius = size.length() / 2;
    floor.scale.setScalar(radius * 12);
    floor.position.y = -(stand.upright ? size.z : size.y) / 2 - radius * 0.004;
    /* seen from below, it would hide the part */
    floor.visible = stand.tilt > 0;
    key.position.set(-1, 1.9, 1.1).multiplyScalar(radius * 2);
    lamp.position.set(1.4, 1.1, 1.2);
    rim.position.set(-1.3, 0.5, -1);
    Object.assign(key.shadow.camera, { left: -radius * 1.8, right: radius * 1.8, top: radius * 1.8, bottom: -radius * 1.8, near: radius, far: radius * 9 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = radius * 0.004;
  }

  /* ---- the visitor turns the part ---- */

  const free = { yaw: 0, pitch: 0, speed: 0, zoom: 1, zoomGoal: 1 };
  let held: { pointer: number; x: number; y: number } | null = null;
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || held) return;
    held = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    canvas.dataset.held = "";
  }, { signal });
  canvas.addEventListener("pointermove", (event) => {
    if (held?.pointer !== event.pointerId) return;
    free.speed = (event.clientX - held.x) * 0.008;
    free.yaw += free.speed;
    /* a finger that goes up scrolls the page */
    if (event.pointerType === "mouse") free.pitch = clamp(free.pitch + (event.clientY - held.y) * 0.005, -1.2, 1.2);
    held.x = event.clientX;
    held.y = event.clientY;
  }, { signal });
  const release = ({ pointerId }: PointerEvent) => {
    if (held?.pointer !== pointerId) return;
    held = null;
    delete canvas.dataset.held;
  };
  canvas.addEventListener("pointerup", release, { signal });
  canvas.addEventListener("pointercancel", release, { signal });

  /* ---- dimension lines ---- */

  const lines = [...root.querySelectorAll<SVGGElement>("[data-axis]")].map((group) => ({
    group, axis: AXES.indexOf(group.dataset.axis as Dimension["axis"]), path: group.querySelector("path")!, label: group.querySelector("text")!,
  }));
  const ends = [new T.Vector3(), new T.Vector3()];

  /** On the edge of the part that is the furthest from its middle, so the line never crosses it. */
  function drawLines(shown: number, middle: { x: number; y: number }) {
    for (const { group, axis, path, label } of lines) {
      group.style.opacity = String(shown);
      if (!shown || !model) continue;
      const { min, max } = model.box;
      let best = { score: -Infinity, ax: 0, ay: 0, bx: 0, by: 0, nx: 0, ny: 0 };
      for (let edge = 0; edge < 4; edge++) {
        const [a, b] = ends.map((end, side) => {
          const pick = [0, 0, 0];
          pick[axis] = side;
          pick[(axis + 1) % 3] = edge & 1;
          pick[(axis + 2) % 3] = edge >> 1;
          end.set(pick[0] ? max.x : min.x, pick[1] ? max.y : min.y, pick[2] ? max.z : min.z).applyMatrix4(stool.matrixWorld).project(camera);
          return { x: (end.x + 1) / 2 * width, y: (1 - end.y) / 2 * height };
        });
        const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        let nx = (a.y - b.y) / length, ny = (b.x - a.x) / length;
        const away = ((a.x + b.x) / 2 - middle.x) * nx + ((a.y + b.y) / 2 - middle.y) * ny;
        if (away < 0) { nx = -nx; ny = -ny; }
        /* rather under the part, or on its right */
        const score = Math.abs(away) * (1 + 0.3 * ny + 0.15 * nx);
        if (score > best.score) best = { score, ax: a.x, ay: a.y, bx: b.x, by: b.y, nx, ny };
      }
      const { ax, ay, bx, by, nx, ny } = best;
      const mx = (ax + bx) / 2 + nx * GAP, my = (ay + by) / 2 + ny * GAP;
      /* the line grows from its middle */
      const hx = (bx - ax) / 2 * shown, hy = (by - ay) / 2 * shown, tx = nx * 6, ty = ny * 6;
      const side = (x: number, y: number) => `M${x + nx * 8} ${y + ny * 8}L${x + nx * (GAP + 9)} ${y + ny * (GAP + 9)}`;
      path.setAttribute("d", `${side(ax, ay)}${side(bx, by)}M${mx - hx} ${my - hy}L${mx + hx} ${my + hy}`
        + `M${mx - hx - tx} ${my - hy - ty}l${2 * tx} ${2 * ty}M${mx + hx - tx} ${my + hy - ty}l${2 * tx} ${2 * ty}`);
      label.setAttribute("text-anchor", Math.abs(nx) < 0.35 ? "middle" : nx > 0 ? "start" : "end");
      label.setAttribute("x", String(mx + nx * 16));
      label.setAttribute("y", String(my + ny * (ny > 0 ? 30 : 16) + 5));
    }
  }

  /* ---- the frame ---- */

  let width = 0, height = 0, place = progress(), intro = 0, clock = 0, slide = 0, readied = false;

  function draw(dt: number) {
    const goal = progress(), scrolling = Math.abs(goal - place) > 0.002;
    place = scrolling ? damp(place, goal, 9, dt) : goal;
    const index = Math.min(Math.floor(place), kinds.length - 1), next = Math.min(index + 1, kinds.length - 1);
    const between = clamp(place - index, 0, 1), travel = smoothstep(between, 0, 1);
    const share = (kind: Chapter, from: number, to: number) => lerp(Number(kinds[index] === kind), Number(kinds[next] === kind), smoothstep(between, from, to));
    const night = share("night", 0.15, 0.7), drawn = share("plan", 0.2, 0.85);

    clock += dt;
    slide -= 0.012 * dt;
    dots?.draw({ x: slide - place * 0.25 + free.yaw * 0.03, y: place * 0.12 }, 1, night);
    if (!model || !sketch || !poses.length || !width) return;

    if (!held) {
      free.yaw += free.speed;
      free.speed = damp(free.speed, 0, 4, dt);
      free.pitch = damp(free.pitch, 0, 1.5, dt);
      if (scrolling) free.yaw = damp(free.yaw, 0, 5, dt);
    }
    free.yaw = arc(free.yaw);
    free.zoom = damp(free.zoom, lerp(free.zoomGoal, 1, smoothstep(place, 0, 0.5)), 8, dt);
    intro = damp(intro, 1, 2.6, dt);

    const a = poses[index], b = poses[next];
    const idle = Math.sin(clock * 0.45) * 0.16 * (1 - drawn);
    tilt.rotation.x = clamp(lerp(a.tilt, b.tilt, travel) + free.pitch, -1.5, 1.5);
    turn.rotation.y = lerp(a.turn, b.turn, travel) + free.yaw + idle - (1 - intro) * 2.4;
    const scaleOf = ({ width: w, height: h, seat }: Pose) => Math.min(seat.width / w, seat.height / h);
    /* pixels per metre */
    const scale = scaleOf(a) ** (1 - travel) * scaleOf(b) ** travel * free.zoom * lerp(0.8, 1, intro);
    const x = lerp(a.seat.x, b.seat.x, travel), y = lerp(a.seat.y, b.seat.y, travel);
    const distance = height / (2 * scale * halfLens), radius = size.length() / 2;
    camera.position.z = distance;
    camera.near = Math.max(distance - radius * 3, distance * 0.02);
    camera.far = distance + radius * 8;
    camera.setViewOffset(width, height, width / 2 - x, height / 2 - y, width, height);

    const half = lerp(a.height, b.height, travel) / 2 + radius * 0.25, edge = lerp(-half, half, drawn);
    cut.constant = -edge;
    sketch.cut(edge);
    sketch.group.visible = drawn > 0;
    model.scene.visible = drawn < 1;

    scene.environmentIntensity = lerp(1, 0.55, night);
    key.intensity = lerp(3, 1.6, night);
    lamp.intensity = night * 2.6;
    rim.intensity = night * 5;
    (floor.material as T.ShadowMaterial).opacity = 0.24 * (1 - night) * (1 - drawn) * intro;
    for (const light of lights) light.emissiveIntensity = night * 5;
    if (night > 0.01) for (const fan of fans) fan.rotateZ(-night * dt * 9);

    renderer.render(scene, camera);
    drawLines(smoothstep(share("plan", 0, 1), 0.86, 1), { x, y });
    canvas.style.opacity = String(Math.min(1, intro * 1.6));
    if (!readied) { readied = true; onReady(); }
  }

  let frame = 0, last = 0, visible = false;
  function loop(now: number) {
    frame = 0;
    draw(clamp((now - last) / 1000, 0.001, 0.05));
    last = now;
    next();
  }
  function next() {
    if (!frame && visible && !signal.aborted) frame = requestAnimationFrame(loop);
  }
  const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; next(); });
  visibility.observe(canvas);

  const resize = new ResizeObserver(() => {
    ({ clientWidth: width, clientHeight: height } = canvas);
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    dots?.resize(width, height, ratio);
    camera.aspect = width / height;
    measure();
    /* a new size clears the canvas: draw before the browser shows it */
    if (visible) { cancelAnimationFrame(frame); loop(performance.now()); }
  });
  resize.observe(canvas);
  for (const seat of root.querySelectorAll("[data-seat]")) resize.observe(seat);

  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    visibility.disconnect();
    resize.disconnect();
    sketch?.dispose();
    if (model) library.release(src);
    dispose(floor);
    key.dispose();
    environment.dispose();
    renderer.dispose();
  }, { once: true });

  return {
    /** Resolves once the part is on stage. */
    async load() {
      const loaded = await library.acquire(src);
      if (signal.aborted) { library.release(src); return; }
      model = loaded;
      sketch = createSketch(loaded);
      sketch.style("focus");
      stool.add(loaded.scene, sketch.group);
      loaded.scene.traverse((node) => {
        if (/^Fan/.test(node.name) && !/^Fan/.test(node.parent?.name ?? "")) fans.push(node);
        if (!(node instanceof T.Mesh)) return;
        for (const material of [node.material].flat()) {
          material.clippingPlanes = [cut];
          if (material.name === "Light" && material instanceof T.MeshStandardMaterial) lights.push(material);
        }
      });
      if (step !== "gpu" && step !== "case") fans = [];
      lights = [...new Set(lights)];
      for (const light of lights) light.emissive.set(GLOW);
      measure();
    },
    zoom(by: number) { free.zoomGoal = clamp(free.zoomGoal * by, 1, 3); },
  };
}
