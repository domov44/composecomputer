/** Radians between two dots, and how much their rows lean. */
const CELL = 0.0365, LEAN = 0.24;
/* enough of them to fill the view, even when it moves back */
const COLUMNS = 59, ROWS = 51;

const cos = Math.cos(LEAN), sin = Math.sin(LEAN);
const wrap = (value: number) => value - Math.floor(value);

/*
 * Dots printed on the inside of a sphere, with the PC in the middle. Their size only depends on their place in the view,
 * so they grow and shrink as they slide: nothing behind the PC, then larger and larger towards the sides.
 * The view is 1440 × 900 pixels, scaled to cover the canvas.
 */
const VERTEX = `#version 300 es
uniform vec2 view, slide;
uniform float zoom, pixel, night;
out vec2 spot;
out vec4 ink;

/* some patches have larger dots */
float swell(vec2 at) {
  return 0.58 + 0.17 * sin(dot(at, vec2(1.0, 4.9)) + 5.6) + 0.18 * sin(dot(at, vec2(-7.9, -2.8)) + 5.1)
    + 0.13 * sin(dot(at, vec2(2.3, -1.0)) + 4.2) + 0.11 * sin(dot(at, vec2(-6.0, -10.0)) + 6.1);
}

/* from the middle of the sphere, which is a little up and to the left of the middle of the view */
vec2 project(vec2 at) {
  return vec2(tan(at.x), tan(at.y) / cos(at.x)) * 720.0 * zoom;
}

void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
  vec2 cell = vec2(gl_InstanceID % ${COLUMNS}, gl_InstanceID / ${COLUMNS}) - vec2(${COLUMNS >> 1}, ${ROWS >> 1}) + slide;
  /* longitude and latitude */
  vec2 at = mat2(${cos}, ${-sin}, ${sin}, ${cos}) * cell * ${CELL};
  float radius = max(0.00001, 0.0079 * smoothstep(0.17, 0.78, length(at * vec2(1.0, 1.12))) * mix(0.42, 1.0, swell(at)));

  spot = corner * (1.0 + pixel / radius);
  gl_Position = vec4((project(at + corner * (radius + pixel)) - vec2(30.0, 65.0)) / view * vec2(2.0, -2.0), 0.0, 1.0);

  /* by day, a little ink. By night, warm light near the PC, and the blue of the sky further away */
  vec3 light = mix(vec3(1.0, 0.875, 0.604), vec3(0.588, 0.816, 0.871), clamp(length(project(at)) / 403.0 - 0.54, 0.0, 1.0));
  ink = mix(vec4(0.051, 0.133, 0.2, 1.0) * 0.075, vec4(light, 1.0) * 0.2, night) * smoothstep(0.0, 0.0022, radius);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 spot;
in vec4 ink;
out vec4 color;

void main() {
  float edge = length(spot);
  color = ink * clamp((1.0 - edge) / fwidth(edge) + 0.5, 0.0, 1.0);
}`;

/** The background of the configurator. Returns null when the browser cannot draw it: the page has a plain one. */
export function createDots(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { antialias: false, depth: false });
  const program = gl?.createProgram();
  if (!gl || !program) return null;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const [view, slide, zoom, pixel, night] = ["view", "slide", "zoom", "pixel", "night"].map((name) => gl.getUniformLocation(program, name));
  let scale = 1;

  return {
    resize(width: number, height: number, ratio: number) {
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      gl.viewport(0, 0, canvas.width, canvas.height);
      const cover = Math.max(width / 1440, height / 900);
      gl.uniform2f(view, width / cover, height / cover);
      scale = 720 * cover * ratio;
    },
    /** `turn` slides the dots, in radians. `closer` is 1 for the whole PC, more inside it. `light` goes from 0 to 1. */
    draw(turn: { x: number; y: number }, closer: number, light: number) {
      gl.uniform2f(slide, wrap((cos * turn.x - sin * turn.y) / CELL), wrap((sin * turn.x + cos * turn.y) / CELL));
      gl.uniform1f(zoom, closer);
      gl.uniform1f(pixel, 1 / (scale * closer));
      gl.uniform1f(night, light);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, COLUMNS * ROWS);
    },
  };
}
