import * as T from "three";
import type { Library, Model } from "./models";
import { createSketch, type Sketch } from "./sketch";

export type Stand = { span: number; tilt: number; turn: number; upright?: boolean };

/*
 * How each part poses, in degrees. `span` is the width of the picture in metres: the parts of a step share it, so a
 * small graphics card looks small next to a big one.
 */
const STANDS: Record<string, Stand> = {
  case: { span: 0.5, tilt: 18, turn: 52 },
  motherboard: { span: 0.36, tilt: 6, turn: -24, upright: true },
  cpu: { span: 0.06, tilt: -12, turn: -24 },
  ram: { span: 0.15, tilt: 8, turn: -24 },
  "pcie-switch": { span: 0.45, tilt: 50, turn: -18 },
  gpu: { span: 0.34, tilt: 14, turn: -28 },
  psu: { span: 0.24, tilt: 24, turn: 215 },
};
const RACK: Stand = { span: 0.5, tilt: 34, turn: 40 };
const OTHER: Stand = { span: 0, tilt: 20, turn: 35 };
/** A server case is flat: it shows its top. */
export const standOf = (step: string, { x, y }: T.Vector3) => (step === "case" && y < x / 2 ? RACK : STANDS[step] ?? OTHER);
const RADIANS = Math.PI / 180;
/* a long lens, like a product photo */
const LENS = 14;
/** How far out of sight the parts of a shelf are loaded, on each side: half of what it shows. */
const AHEAD = "0px 50%";
/** The same for a page of parts, which scrolls down. */
const BELOW = "50% 0px";

type Picture = {
  canvas: HTMLCanvasElement;
  src: string;
  look: string;
  stand: Stand;
  model: Model | null;
  sketch: Sketch | null;
  /** Size of the posed part, in metres. */
  size: T.Vector3;
  /** Turn on itself, in radians, where it should be, and seconds before it starts. */
  yaw: number;
  goal: number;
  wait: number;
  stale: boolean;
  /** Speed of its fans, in radians per second. */
  spin: number;
};

/**
 * Draws the parts in the page: each `<canvas data-model="…glb" data-step="gpu">` gets a picture of its part, or its
 * line drawing with `data-look="sketch"`. `data-spin` is the speed of its fans, in radians per second. They share the renderer of the scene, which must draw itself again after.
 */
export function createPictures({ root, renderer, scene, library, signal, wake, page = false }: {
  root: HTMLElement;
  renderer: T.WebGLRenderer;
  scene: T.Scene;
  library: Library;
  signal: AbortSignal;
  wake: () => void;
  /** The parts are spread over a long page: a part out of sight keeps its picture, but its model is released. */
  page?: boolean;
}) {
  const pictures = new Map<HTMLCanvasElement, Picture>();
  /* under the floor, out of the shadows and of the lamp */
  const studio = new T.Group(), tilt = new T.Group(), turn = new T.Group(), upright = new T.Group(), stool = new T.Group();
  studio.position.y = -50;
  studio.visible = false;
  scene.add(studio.add(tilt.add(turn.add(upright.add(stool)))));
  const camera = new T.PerspectiveCamera(LENS, 1, 0.02, 30);
  const box = new T.Box3(), centre = new T.Vector3();

  function pose({ stand, model, sketch, yaw }: Picture) {
    tilt.rotation.x = stand.tilt * RADIANS;
    turn.rotation.y = stand.turn * RADIANS + yaw;
    upright.rotation.x = stand.upright ? Math.PI / 2 : 0;
    stool.clear();
    stool.add(sketch?.group ?? model!.scene);
    stool.position.copy(model!.box.getCenter(centre)).negate();
    studio.updateMatrixWorld(true);
  }

  /** Pixels per metre. */
  function scaleOf({ canvas, stand, size }: Picture) {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (canvas.dataset.fit === "round") return 0.86 * width / Math.hypot(size.x, size.y);
    return 0.94 * Math.min(width / Math.max(stand.span, size.x), height / size.y);
  }

  async function add(canvas: HTMLCanvasElement, wait: number) {
    const { model: src = "", step = "", look = "" } = canvas.dataset;
    const picture: Picture = {
      canvas, src, look, stand: OTHER, model: null, sketch: null, size: new T.Vector3(),
      yaw: look ? 0 : 1.1, goal: 0, wait, stale: false, spin: 0,
    };
    pictures.set(canvas, picture);
    try {
      const model = await library.acquire(src);
      if (signal.aborted || pictures.get(canvas) !== picture) { library.release(src); return; }
      picture.stand = standOf(step, model.box.getSize(centre));
      picture.model = model;
      if (look === "sketch") {
        picture.sketch = createSketch(model);
        picture.sketch.style("icon");
      }
      const { yaw } = picture;
      picture.yaw = 0;
      pose(picture);
      box.setFromObject(tilt, true).getSize(picture.size);
      stool.clear();
      picture.yaw = yaw;
      picture.stale = true;
      wake();
    } catch {
      /* the name and the price are enough: the scene reports the parts it cannot show */
      if (pictures.get(canvas) === picture) pictures.delete(canvas);
      library.release(src);
    }
  }

  function drop(picture: Picture) {
    pictures.delete(picture.canvas);
    picture.sketch?.dispose();
    if (picture.model) library.release(picture.src);
  }

  function paint(picture: Picture) {
    const { canvas } = picture, { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const ratio = renderer.getPixelRatio(), source = renderer.domElement;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    pose(picture);
    camera.aspect = width / height;
    const scale = scaleOf(picture), standing = canvas.dataset.fit === "ground", tall = picture.size.y * scale;
    /* the part stands on the bottom of its picture, and the page can put something on it */
    if (standing) canvas.parentElement?.style.setProperty("--tall", `${Math.round(tall)}px`);
    camera.position.set(0, studio.position.y + (standing ? (height - tall) / (2 * scale) : 0), height / (2 * scale * Math.tan(LENS / 2 * RADIANS)));
    camera.updateProjectionMatrix();
    renderer.setViewport(0, 0, width, height);
    renderer.setScissor(0, 0, width, height);
    renderer.render(scene, camera);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const context = canvas.getContext("2d");
    context?.clearRect(0, 0, w, h);
    context?.drawImage(source, 0, source.height - h, w, h, 0, 0, w, h);
    canvas.dataset.drawn = "";
  }

  /* a shelf only loads the parts in sight and their neighbours */
  const waiting = new Set<HTMLCanvasElement>();
  let shelf: Element | null = null, watcher: IntersectionObserver | null = null;

  const passing = page ? new IntersectionObserver((entries) => {
    let order = 0;
    for (const { isIntersecting, target } of entries) {
      const canvas = target as HTMLCanvasElement, picture = pictures.get(canvas);
      if (isIntersecting && !picture) void add(canvas, order++ * 0.04);
      else if (!isIntersecting && picture) drop(picture);
    }
  }, { rootMargin: BELOW }) : null;
  const seen = new Set<HTMLCanvasElement>();

  function watch(canvas: HTMLCanvasElement, row: Element) {
    if (row !== shelf) {
      watcher?.disconnect();
      waiting.clear();
      shelf = row;
      watcher = new IntersectionObserver((entries) => {
        let order = 0;
        for (const { isIntersecting, target } of entries) {
          const near = target as HTMLCanvasElement;
          if (isIntersecting && waiting.has(near)) { forget(near); void add(near, order++ * 0.05); }
        }
      }, { root: row, rootMargin: AHEAD });
    }
    if (waiting.has(canvas)) return;
    waiting.add(canvas);
    watcher?.observe(canvas);
  }

  function forget(canvas: HTMLCanvasElement) {
    waiting.delete(canvas);
    watcher?.unobserve(canvas);
  }

  /* the part under the pointer turns with it */
  function follow(event: PointerEvent) {
    const card = event.pointerType === "mouse" && !event.buttons && event.type !== "pointerleave" && event.target instanceof Element
      ? event.target.closest("[data-part]") : null;
    for (const picture of pictures.values()) {
      let goal = 0;
      if (card?.contains(picture.canvas)) {
        const { left, width } = card.getBoundingClientRect();
        goal = 1.6 * ((event.clientX - left) / width - 0.5);
      }
      if (goal === picture.goal) continue;
      picture.goal = goal;
      wake();
    }
  }
  root.addEventListener("pointermove", follow, { signal });
  root.addEventListener("pointerleave", follow, { signal });
  signal.addEventListener("abort", () => { changes.disconnect(); watcher?.disconnect(); passing?.disconnect(); for (const picture of [...pictures.values()]) drop(picture); }, { once: true });

  /** Match the canvases of the page. */
  function sync() {
    const found = new Set(root.querySelectorAll<HTMLCanvasElement>("canvas[data-model]"));
    for (const picture of [...pictures.values()]) {
      const { model, look = "" } = picture.canvas.dataset;
      if (!found.has(picture.canvas) || model !== picture.src || look !== picture.look) drop(picture);
    }
    for (const canvas of waiting) if (!found.has(canvas)) forget(canvas);
    if (passing) {
      for (const canvas of seen) if (!found.has(canvas)) { passing.unobserve(canvas); seen.delete(canvas); }
      for (const canvas of found) if (!seen.has(canvas)) { passing.observe(canvas); seen.add(canvas); }
      return;
    }
    for (const canvas of found) {
      if (pictures.has(canvas)) continue;
      const row = canvas.closest("[data-part]")?.parentElement;
      if (row) watch(canvas, row);
      else void add(canvas, 0);
    }
  }
  /* the filters of a shelf change its parts, but not the PC */
  const changes = new MutationObserver(sync);
  changes.observe(root, { childList: true, subtree: true });

  return {
    sync,
    refresh() { for (const picture of pictures.values()) picture.stale = true; },
    /** Returns true if something was drawn, so the scene must be too. */
    draw(dt: number) {
      let drawn = false, turning = false;
      for (const picture of pictures.values()) {
        if (!picture.model) continue;
        const { canvas, model: { fans } } = picture, spin = Number(canvas.dataset.spin ?? 0);
        if (fans && (spin || picture.spin)) {
          turning = true;
          picture.spin += (spin - picture.spin) * (1 - Math.exp(-1.5 * dt));
          const { top, bottom } = canvas.getBoundingClientRect();
          if (bottom > 0 && top < innerHeight) {
            for (const fan of fans) fan.rotateZ(-picture.spin * dt);
            picture.stale = true;
          }
        }
        const away = picture.goal - picture.yaw;
        if (!picture.stale && !away) continue;
        if ((picture.wait -= dt) > 0) { drawn = true; continue; }
        picture.yaw = Math.abs(away) < 0.002 ? picture.goal : picture.goal - away * Math.exp(-7 * dt);
        if (!drawn) {
          studio.visible = true;
          scene.matrixWorldAutoUpdate = false;
          renderer.setScissorTest(true);
        }
        paint(picture);
        picture.stale = false;
        drawn = true;
      }
      if (studio.visible) {
        const { clientWidth: width, clientHeight: height } = renderer.domElement;
        studio.visible = false;
        stool.clear();
        scene.matrixWorldAutoUpdate = true;
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, width, height);
      }
      return drawn || turning;
    },
    /** Where a part stands on the shelf, in client pixels, or null when it is not in sight. */
    locate(src: string, turnTo: T.Quaternion) {
      for (const picture of pictures.values()) {
        if (picture.src !== src || !picture.model || !picture.canvas.closest("[data-part]")) continue;
        const { left, top, width, height } = picture.canvas.getBoundingClientRect();
        if (left > innerWidth || left + width < 0) return null;
        pose(picture);
        upright.getWorldQuaternion(turnTo);
        stool.clear();
        return { x: left + width / 2, y: top + height / 2, scale: scaleOf(picture) };
      }
      return null;
    },
  };
}
