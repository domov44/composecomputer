import {
  ACESFilmicToneMapping, Box3, DirectionalLight, EquirectangularReflectionMapping,
  FogExp2, Group, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial, PCFSoftShadowMap,
  PerspectiveCamera, PlaneGeometry, Raycaster, Scene, Texture, Vector2, Vector3, WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { createCrowd } from "./crowd";
import { saltTexture } from "./ground";

function disposeCard(model: Group) {
  model.traverse(node => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of [node.material].flat()) {
      for (const value of Object.values(material)) {
        if (value instanceof Texture) value.dispose();
      }
      material.dispose();
    }
  });
}

export function mountMonument(
  canvas: HTMLCanvasElement, sun: HTMLElement, src: string,
  ready: () => void, fail: () => void, onLift: (raised: boolean) => void,
) {
  const section = canvas.closest("section")!;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(37, 1, 0.1, 140);
  scene.fog = new FogExp2(0xf9d6bc, 0.018);
  const light = new DirectionalLight(0xffc28d, 3.8);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  Object.assign(light.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.1, far: 38 });
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.normalBias = 0.004;
  light.shadow.bias = -0.00015;
  scene.add(light, new HemisphereLight(0xd5eaff, 0xe9aa91, 1.65));

  const crust = saltTexture();
  const ground = new Mesh(new PlaneGeometry(180, 180),
    new MeshStandardMaterial({ map: crust, roughness: 0.94, color: 0xd7c7c1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const crowd = createCrowd();
  scene.add(crowd.mesh);
  const card = new Group();
  card.rotation.y = -0.38;
  scene.add(card);

  let disposed = false;
  let loaded = false;
  let frame = 0;
  let previous = 0;
  let width = 1, height = 1, viewHeight = 1;
  let sunX = 0.32, targetSun = sunX, center = 0.7;
  let lift = 0, targetLift = 0;
  let drag: { id: number; y: number; start: number } | null = null;
  const travel = 1.12;

  const resize = new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    const portrait = width / height <= 1.1;
    center = portrait ? 0.55 : 0.70;
    viewHeight = portrait ? 11.6 : 6.35;
    renderer.setSize(width, height, false);
    camera.position.set(0, viewHeight * 0.087, viewHeight / (2 * Math.tan(MathUtils.degToRad(camera.fov / 2))));
    // Keep the horizon at 79% while leaving room above the lifted card.
    camera.setViewOffset(width, height, (0.5 - center) * width, -0.29 * height, width, height);
    camera.updateMatrixWorld();
    scene.fog = new FogExp2(0xf9d6bc, portrait ? 0.011 : 0.018);
    invalidate();
  });
  resize.observe(canvas);

  new HDRLoader().load("/studio-strip.hdr", texture => {
    if (disposed) return texture.dispose();
    texture.mapping = EquirectangularReflectionMapping;
    scene.environment = texture;
    scene.environmentIntensity = 0.42;
    invalidate();
  });

  new GLTFLoader().load(src, ({ scene: model }) => {
    if (disposed) return disposeCard(model);
    const box = new Box3().setFromObject(model, true);
    const size = box.getSize(new Vector3());
    if (size.x > size.y) model.rotation.z = Math.PI / 2;
    box.setFromObject(model, true);
    const scale = 4.42 / box.getSize(size).y;
    if (!Number.isFinite(scale)) {
      disposeCard(model);
      fail();
      return;
    }
    const midpoint = box.getCenter(new Vector3());
    model.position.sub(midpoint.setY(box.min.y));
    card.scale.setScalar(scale);
    model.traverse(node => {
      if (node instanceof Mesh) node.castShadow = node.receiveShadow = true;
    });
    card.add(model);
    loaded = true;
    invalidate();
    ready();
  }, undefined, () => { if (!disposed) fail(); });

  function invalidate() {
    if (!frame && !disposed) frame = requestAnimationFrame(draw);
  }

  function draw(now: number) {
    frame = 0;
    const dt = Math.min(0.05, (now - previous) / 1000);
    previous = now;
    sunX = MathUtils.damp(sunX, targetSun, 5, dt);
    sun.style.transform = `translate(calc(${width * sunX}px - 50%), -50%)`;
    light.position.set((sunX - center) * 21, 4.8, -5);
    lift = MathUtils.damp(lift, targetLift, drag ? 24 : 5, dt);
    card.position.y = -0.72 + lift * travel;
    const walking = crowd.update(lift, dt);
    renderer.render(scene, camera);
    if (walking || Math.abs(sunX - targetSun) > 0.0001 || Math.abs(lift - targetLift) > 0.0001) {
      invalidate();
    }
  }

  function settle(up: boolean) {
    targetLift = up ? 1 : 0;
    onLift(up);
    invalidate();
  }

  const ray = new Raycaster();
  const pointer = new Vector2();
  function hitsCard(e: PointerEvent) {
    if (!loaded) return false;
    const rect = canvas.getBoundingClientRect();
    pointer.set((e.clientX - rect.left) / width * 2 - 1, 1 - (e.clientY - rect.top) / height * 2);
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(card, true)[0];
    return hit && hit.point.y >= 0;
  }

  function start(e: PointerEvent) {
    if (!e.isPrimary || e.button !== 0 || !hitsCard(e)) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, y: e.clientY, start: lift };
    targetLift = lift;
    canvas.style.cursor = "grabbing";
  }

  function move(e: PointerEvent) {
    if (!e.isPrimary) return;
    const x = (e.clientX - canvas.getBoundingClientRect().left) / width;
    targetSun = MathUtils.clamp(x, 0.08, 0.92);
    invalidate();
    if (drag?.id === e.pointerId) {
      targetLift = MathUtils.clamp(drag.start + (drag.y - e.clientY) * viewHeight / (height * travel), 0, 1);
    } else if (!drag) {
      canvas.style.cursor = hitsCard(e) ? "grab" : "default";
    }
  }

  function end(e: PointerEvent) {
    if (e.pointerId !== drag?.id) return;
    const tap = e.type === "pointerup" && Math.abs(e.clientY - drag.y) < 5;
    settle(tap ? drag.start < 0.5 : targetLift >= 0.5);
    drag = null;
    canvas.style.cursor = "grab";
  }

  const events = new AbortController();
  const { signal } = events;
  canvas.addEventListener("pointerdown", start, { signal });
  section.addEventListener("pointermove", move, { signal });
  canvas.addEventListener("pointerup", end, { signal });
  canvas.addEventListener("pointercancel", end, { signal });
  canvas.addEventListener("lostpointercapture", end, { signal });
  return {
    toggle: () => settle(targetLift < 0.5),
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      events.abort();
      resize.disconnect();
      disposeCard(card);
      ground.material.dispose();
      ground.geometry.dispose();
      crust.dispose();
      crowd.mesh.dispose();
      crowd.mesh.geometry.dispose();
      crowd.mesh.material.dispose();
      scene.environment?.dispose();
      light.shadow.dispose();
      renderer.dispose();
    },
  };
}
