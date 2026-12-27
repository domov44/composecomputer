import {
  ACESFilmicToneMapping, Box3, DirectionalLight, EquirectangularReflectionMapping,
  Group, MathUtils, Mesh, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene,
  ShadowMaterial, Texture, Vector3, WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

function disposeModel(model: Group) {
  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    mesh.geometry.dispose();
    for (const material of [mesh.material].flat()) {
      for (const value of Object.values(material)) {
        if (value instanceof Texture) value.dispose();
      }
      material.dispose();
    }
  });
}

export function mountHero(canvas: HTMLCanvasElement, src: string, onError: () => void) {
  const section = canvas.closest("section")!;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 16);
  const pivot = new Group();
  scene.add(pivot);

  // The key casts a single shadow. The coloured strips only add edge highlights.
  const key = new DirectionalLight(0xff943d, 3.2);
  key.position.set(-1.7, 5, 2.8);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 1, far: 10 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.005;
  key.shadow.bias = -0.0004;
  key.shadow.radius = 1;
  const amber = new DirectionalLight(0xff4908, 3.8);
  amber.position.set(-3, 1, 0.6);
  const rim = new DirectionalLight(0xffba70, 2.4);
  rim.position.set(1, 1, -3);
  scene.add(key, amber, rim);

  // Match the CSS backdrop exactly, bypassing the model's exposure and tone mapping.
  const backdrop = new Mesh(
    new PlaneGeometry(12, 12),
    new ShadowMaterial({
      color: getComputedStyle(section).backgroundColor,
      opacity: 1,
      toneMapped: false,
    }),
  );
  backdrop.rotation.x = MathUtils.degToRad(-55);
  backdrop.position.set(0, 0, -1.06).applyEuler(backdrop.rotation);
  backdrop.receiveShadow = true;
  scene.add(backdrop);

  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Reserve extra space below the model without changing its apparent size.
    camera.setViewOffset(width, height / 1.35, 0, 0, width, height);
    camera.position.set(0, 0.22, 1).setLength(4.35 / Math.min(1, camera.aspect));
    camera.lookAt(0, -0.04, 0);
    camera.updateProjectionMatrix();
  });
  resize.observe(canvas);

  let disposed = false;
  let loaded = false;
  let visible = false;
  let frame = 0;
  let previous = 0;
  let phase = 0;
  let yaw = 20, pitch = 4;
  let targetYaw = yaw, targetPitch = pitch;
  let anchor = { yaw, pitch, x: 0, y: 0 };
  let drag: { id: number; x: number; y: number; yaw: number; pitch: number } | null = null;

  function draw(time: number) {
    const dt = Math.min(0.05, (time - previous) / 1000);
    previous = time;
    yaw = MathUtils.damp(yaw, targetYaw, drag ? 32 : 12, dt);
    pitch = MathUtils.damp(pitch, targetPitch, drag ? 32 : 12, dt);
    if (!drag) phase += dt * Math.PI / 3.2;
    pivot.position.y = Math.sin(phase) * 0.034;
    pivot.rotation.set(MathUtils.degToRad(pitch), MathUtils.degToRad(yaw), 0.105, "ZXY");
    renderer.render(scene, camera);
    frame = requestAnimationFrame(draw);
  }

  function updateLoop() {
    cancelAnimationFrame(frame);
    if (!disposed && loaded && visible) frame = requestAnimationFrame(draw);
  }

  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateLoop();
  });
  visibility.observe(canvas);

  new HDRLoader().load("/studio-strip.hdr", (texture) => {
    if (disposed) return texture.dispose();
    texture.mapping = EquirectangularReflectionMapping;
    scene.environment = texture;
    scene.environmentIntensity = 0.7;
  });

  new GLTFLoader().load(src, ({ scene: model }) => {
    if (disposed) return disposeModel(model);
    // Fit any ACF model inside a unit sphere so it clears the backdrop at every angle.
    const box = new Box3().setFromObject(model, true);
    const radius = box.getSize(new Vector3()).length() / 2;
    if (!radius) {
      disposeModel(model);
      onError();
      return;
    }
    model.position.sub(box.getCenter(new Vector3()));
    pivot.scale.setScalar(1 / radius);
    model.traverse((mesh) => {
      if (mesh instanceof Mesh) mesh.castShadow = mesh.receiveShadow = true;
    });
    pivot.add(model);
    loaded = true;
    updateLoop();
  }, undefined, () => { if (!disposed) onError(); });

  function position(event: PointerEvent) {
    const rect = section.getBoundingClientRect();
    return { x: 2 * (event.clientX - rect.left) / rect.width - 1,
      y: 2 * (event.clientY - rect.top) / rect.height - 1 };
  }

  function start(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch };
  }

  function move(event: PointerEvent) {
    if (drag) {
      if (event.pointerId !== drag.id) return;
      targetYaw = drag.yaw + (event.clientX - drag.x) * 270 / canvas.clientWidth;
      targetPitch = MathUtils.clamp(drag.pitch + (event.clientY - drag.y) * 180 / (canvas.clientHeight / 1.35), -90, 90);
    } else if (event.pointerType === "mouse" && !event.buttons) {
      const { x, y } = position(event);
      targetYaw = anchor.yaw + (x - anchor.x) * 14;
      targetPitch = MathUtils.clamp(anchor.pitch - (y - anchor.y) * 10, -90, 90);
    }
  }

  function release(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    anchor = { yaw: targetYaw, pitch: targetPitch, ...position(event) };
  }

  function reset(event: PointerEvent) {
    if (drag || event.pointerType !== "mouse") return;
    yaw -= 360 * Math.round((yaw - 20) / 360);
    targetYaw = 20;
    targetPitch = 4;
    anchor = { yaw: 20, pitch: 4, x: 0, y: 0 };
  }

  function keydown(event: KeyboardEvent) {
    switch (event.key) {
      case "ArrowLeft": targetYaw -= 15; break;
      case "ArrowRight": targetYaw += 15; break;
      case "ArrowUp": targetPitch = Math.max(-90, targetPitch - 10); break;
      case "ArrowDown": targetPitch = Math.min(90, targetPitch + 10); break;
      default: return;
    }
    event.preventDefault();
    anchor = { yaw: targetYaw, pitch: targetPitch, x: 0, y: 0 };
  }

  const events = new AbortController();
  const { signal } = events;
  canvas.addEventListener("keydown", keydown, { signal });
  canvas.addEventListener("pointerdown", start, { signal });
  canvas.addEventListener("lostpointercapture", release, { signal });
  section.addEventListener("pointermove", move, { signal });
  section.addEventListener("pointerleave", reset, { signal });

  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    events.abort();
    resize.disconnect();
    visibility.disconnect();
    disposeModel(pivot);
    backdrop.geometry.dispose();
    backdrop.material.dispose();
    scene.environment?.dispose();
    key.shadow.dispose();
    renderer.dispose();
  };
}
