import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createDots } from "../configurator/dots";
import { createLibrary } from "../configurator/models";
import { createPictures } from "../configurator/pictures";

/** Draws every `<canvas data-model>` of a page with a single renderer, and the dots at the top of it, if it has some. */
export function createGallery({ root, backdrop, signal }: { root: HTMLElement; backdrop: HTMLCanvasElement | null; signal: AbortSignal }) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  const scene = new T.Scene(), room = new RoomEnvironment(), pmrem = new T.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, 0.03);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();
  const key = new T.DirectionalLight(0xffffff, 3);
  key.position.set(-1.1, 1.25, 0.75);
  scene.add(key);

  const dots = backdrop && createDots(backdrop);
  const pictures = createPictures({ root, renderer, scene, library: createLibrary(), signal, wake, page: true });

  let frame = 0, last = 0, slide = 0, visible = true, changed = true;
  function loop(now: number) {
    frame = 0;
    /* the dots are slow enough for half the frames */
    if (!changed && now - last < 30) { next(); return; }
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    changed = pictures.draw(dt);
    slide -= 0.012 * dt;
    if (visible) dots?.draw({ x: slide, y: 0 }, 1, 0);
    if (changed || (dots && visible)) next();
  }
  function next() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(loop);
  }
  function wake() {
    changed = true;
    next();
  }

  const visibility = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; next(); });
  if (backdrop) visibility.observe(backdrop);

  let width = 0;
  const resize = new ResizeObserver(() => {
    if (backdrop) dots?.resize(backdrop.clientWidth, backdrop.clientHeight, renderer.getPixelRatio());
    /* the drawing board is as large as the largest picture */
    const size = new T.Vector2(), largest = new T.Vector2();
    for (const { clientWidth, clientHeight } of root.querySelectorAll("canvas[data-model]")) largest.max(size.set(clientWidth, clientHeight));
    if (!largest.equals(renderer.getSize(size)) && largest.x && largest.y) renderer.setSize(largest.x, largest.y, false);
    if (root.clientWidth !== width) { width = root.clientWidth; pictures.refresh(); }
    wake();
  });
  resize.observe(root);
  if (backdrop) resize.observe(backdrop);
  pictures.sync();

  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    visibility.disconnect();
    resize.disconnect();
    environment.dispose();
    renderer.dispose();
  }, { once: true });
}
