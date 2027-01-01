import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createDots } from "../configurator/dots";
import { createLibrary, type Library, type Model } from "../configurator/models";
import { createPictures } from "../configurator/pictures";

const GLOW = 0xffdf9a, EMBER = 0xffb45c;

/** What is seen between the blades: the fins of the heatsink, with a lamp behind them. */
function createFins() {
  const canvas = document.createElement("canvas"), context = canvas.getContext("2d")!, size = 256;
  Object.assign(canvas, { width: size, height: size });
  const light = context.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size / 2);
  light.addColorStop(0, "#fff1c9");
  light.addColorStop(0.6, "#ffd98a");
  light.addColorStop(1, "#c98a3c");
  context.fillStyle = light;
  context.fillRect(0, 0, size, size);
  context.fillStyle = "rgba(92, 54, 18, 0.42)";
  for (let y = 0; y < size; y += 9) context.fillRect(0, y, size, 3);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The same parts, with light in their fans. */
export function lightFans(library: Library): Library {
  const lit = new WeakSet<Model>();
  return {
    ...library,
    async acquire(src) {
      const model = await library.acquire(src);
      if (!lit.has(model)) {
        lit.add(model);
        const middle = model.box.getCenter(new T.Vector3()), fans: T.Object3D[] = [];
        model.scene.updateMatrixWorld(true);
        model.scene.traverse((node) => { if (/^fan/i.test(node.name) && !/^fan/i.test(node.parent?.name ?? "")) fans.push(node); });
        model.fans = fans;
        for (const fan of fans) {
          const box = new T.Box3().setFromObject(fan, true), size = box.getSize(new T.Vector3()), at = box.getCenter(new T.Vector3());
          const axis = (["x", "y", "z"] as const).reduce((thin, next) => (size[next] < size[thin] ? next : thin));
          /* towards the heatsink */
          const inwards = Math.sign(middle[axis] - at[axis]) || 1, front = at[axis] - (inwards * size[axis]) / 2;
          fan.traverse((mesh) => {
            if (!(mesh instanceof T.Mesh) || !(mesh.material instanceof T.MeshStandardMaterial)) return;
            const { position } = mesh.geometry.attributes, depth = new Float32Array(position.count), point = new T.Vector3();
            for (let index = 0; index < position.count; index++) {
              point.fromBufferAttribute(position, index).applyMatrix4(mesh.matrixWorld);
              depth[index] = ((point[axis] - front) * inwards) / size[axis];
            }
            mesh.geometry.setAttribute("depth", new T.BufferAttribute(depth, 1));
            /* the shroud can share this material */
            const material = mesh.material = mesh.material.clone();
            material.emissive.set(EMBER);
            material.emissiveIntensity = 0.75;
            /* the blades stay dark: the lamp only reaches their edge at the back */
            material.onBeforeCompile = (shader) => {
              shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float depth; varying float vDepth;")
                .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDepth = depth;");
              shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vDepth;")
                .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance *= pow(clamp(vDepth, 0., 1.), 3.);");
            };
            material.customProgramCacheKey = () => "fan";
          });
          at[axis] += 0.45 * size[axis] * inwards;
          const lamp = new T.Mesh(
            new T.CircleGeometry(0.46 * [size.x, size.y, size.z].sort((a, b) => a - b)[1], 40),
            new T.MeshBasicMaterial({ map: createFins(), color: new T.Color(1.35, 1.35, 1.35), side: T.DoubleSide }),
          );
          lamp.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3().setComponent("xyz".indexOf(axis), 1));
          lamp.position.copy(at);
          model.scene.attach(lamp);
        }
      }
      return model;
    },
  };
}

/** Draws every `<canvas data-model>` of a page with a single renderer, and the dots at the top of it, if it has some. */
export function createGallery({ root, backdrop, signal, lit = false }: {
  root: HTMLElement;
  backdrop: HTMLCanvasElement | null;
  signal: AbortSignal;
  /** In the dark: a warm light on the parts, and in their fans. */
  lit?: boolean;
}) {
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
  if (lit) {
    /* like the lantern above each card, and its reflection below */
    const above = new T.DirectionalLight(GLOW, 5), below = new T.DirectionalLight(GLOW, 2);
    above.position.set(0.2, 1, 0.5);
    below.position.set(0.8, -0.6, 1);
    scene.add(above, below);
  }

  const dots = backdrop && createDots(backdrop);
  const pictures = createPictures({ root, renderer, scene, library: lit ? lightFans(createLibrary()) : createLibrary(), signal, wake, page: true });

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
