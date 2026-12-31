import * as T from "three";
import { drawingOf, type Model } from "./models";

/**
 * `focus`: the part to choose now. `plan`: the other parts still missing. `misfit`: a part that has no place here.
 * `glass`: a chosen part that would hide the current step.
 */
export type Pen = "focus" | "plan" | "misfit" | "glass" | "icon";

const PENS: Record<Pen, { line: number; lines: number; paper: number; fill: number; order: number }> = {
  focus: { line: 0x0d2233, lines: 0.85, paper: 0xffffff, fill: 0.82, order: 1 },
  misfit: { line: 0xb8350c, lines: 0.95, paper: 0xffd9cb, fill: 0.7, order: 1 },
  /* drawn over the part to choose, so it never hides it */
  plan: { line: 0x0d2233, lines: 0.4, paper: 0xffffff, fill: 0.3, order: 4 },
  glass: { line: 0x0d2233, lines: 0.45, paper: 0xffffff, fill: 0.1, order: 4 },
  icon: { line: 0x0d2233, lines: 0.4, paper: 0xffffff, fill: 0.9, order: 1 },
};

const VERTEX = /* glsl */ `
varying float height;
void main() {
  vec4 place = modelViewMatrix * vec4(position, 1.0);
  height = place.y;
  gl_Position = projectionMatrix * place;
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 color;
uniform float opacity;
uniform float level;
varying float height;
void main() {
  if (height > level) discard;
  gl_FragColor = vec4(color, opacity);
  #include <colorspace_fragment>
}`;

/** The line drawing of a part. It appears from bottom to top, as if someone was drawing it. */
export function createSketch(model: Model) {
  const { faces, edges } = drawingOf(model);
  /* top of what is drawn so far, in camera axes */
  const level = { value: 1e3 };
  const ink = (options?: T.ShaderMaterialParameters) => new T.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, side: T.DoubleSide, ...options,
    uniforms: { color: { value: new T.Color() }, opacity: { value: 1 }, level },
  });
  /* the first pass only fills the depth, so the lines at the back stay hidden */
  const mask = ink({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const fill = ink({ depthWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const line = ink({ depthWrite: false });
  const layers = [new T.Mesh(faces, mask), new T.Mesh(faces, fill), new T.LineSegments(edges, line)];
  /* one hit per part is enough for the pointer */
  layers[0].raycast = layers[2].raycast = () => {};
  const group = new T.Group();
  group.add(...layers);

  const sphere = model.box.getBoundingSphere(new T.Sphere()), centre = new T.Vector3();
  let drawn = 0, shown = 1, pen = PENS.focus;
  function paint() {
    fill.uniforms.opacity.value = pen.fill * shown;
    line.uniforms.opacity.value = pen.lines * shown;
  }

  return {
    group,
    style(name: Pen) {
      pen = PENS[name];
      fill.uniforms.color.value.set(pen.paper);
      line.uniforms.color.value.set(pen.line);
      layers.forEach((layer, index) => { layer.renderOrder = pen.order + index; });
      paint();
    },
    /** Returns true while the drawing is not finished. */
    grow(dt: number, camera: T.Camera) {
      if (drawn >= 1) return false;
      drawn = Math.min(1, drawn + dt / 0.7);
      centre.copy(sphere.center).applyMatrix4(group.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      level.value = drawn < 1 ? centre.y + sphere.radius * (2 * drawn - 1) : 1e3;
      return true;
    },
    /** Returns true until the drawing is gone. */
    fade(dt: number) {
      shown = Math.max(0, shown - dt / 0.18);
      paint();
      return shown > 0;
    },
    /** Only draw what is under a height, in camera axes. */
    cut(height: number) {
      drawn = 1;
      level.value = height;
    },
    get finished() { return drawn >= 1; },
    dispose() { for (const material of [mask, fill, line]) material.dispose(); },
  };
}

export type Sketch = ReturnType<typeof createSketch>;
