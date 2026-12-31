/* Pixels between two fish, how flat a shoal is, and the room left around it to swim. */
const STEP = 12.2, WIDE = 1.35, FLAT = 0.72, ROOM = 46;
/** Each fish turns by the golden angle from the previous one, which fills the shoal evenly. */
const TURN = Math.PI * (3 - Math.sqrt(5));
/* How far a shoal swims to each side, and how close the pointer can get, in pixels. */
const DRIFT = 24, FEAR = 74;
const DARK = [63, 114, 135];

/** Size of the picture of a shoal, in pixels. CSS can scale it. */
export function sizeOf(fish: number) {
  const radius = STEP * Math.sqrt(fish);
  return { width: Math.round(2 * (radius * WIDE + ROOM)), height: Math.round(2 * (radius * FLAT + ROOM)) };
}

type Fish = { x: number; y: number; size: number; phase: number; dx: number; dy: number; vx: number; vy: number };
type Shoal = {
  canvas: HTMLCanvasElement; fish: Fish[]; width: number; height: number; ink: number[];
  /** From 0 in the dark to 1 in the light of the card. */
  glow: number; pace: number; way: number; tail: number;
};

const noise = (seed: number) => { const value = Math.sin(seed * 127.1) * 43758.5453; return value - Math.floor(value); };
const parse = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** Draws every `<canvas data-fish="17">` as a shoal: one fish per GB. A model that writes faster also swims faster. */
export function createShoals(root: HTMLElement, signal: AbortSignal) {
  const shoals = new Map<Element, Shoal>(), visible = new Set<Shoal>();
  const body = new Path2D("M-8 0C-4-5 3-5 8 0 3 5-4 5-8 0Z");
  let pointer: { x: number; y: number } | null = null, frame = 0, last = 0;

  root.querySelectorAll<HTMLCanvasElement>("canvas[data-fish]").forEach((canvas, order) => {
    const count = Number(canvas.dataset.fish);
    const fish = Array.from({ length: count }, (_, index): Fish => {
      const away = STEP * Math.sqrt(index + 0.4), angle = index * TURN, seed = order * 100 + index;
      return {
        x: away * Math.cos(angle) * WIDE, y: away * Math.sin(angle) * FLAT,
        size: 0.95 + 0.25 * noise(seed), phase: 6.3 * noise(seed + 0.5), dx: 0, dy: 0, vx: 0, vy: 0,
      };
    });
    shoals.set(canvas, { canvas, fish, ...sizeOf(count), ink: parse(canvas.dataset.ink!), glow: 0, pace: 0.5, way: order * 2.1, tail: 0 });
  });

  function draw(shoal: Shoal, dt: number) {
    const { canvas, fish, width, height, ink } = shoal, speed = Number(canvas.dataset.speed), context = canvas.getContext("2d");
    if (!context || !canvas.clientWidth) return;
    const follow = 1 - Math.exp(-3 * dt);
    shoal.glow += ((speed ? 1 : 0) - shoal.glow) * follow;
    shoal.pace += ((speed ? 0.6 + Math.sqrt(speed) / 9 : 0.4) - shoal.pace) * follow;
    shoal.way += 0.4 * shoal.pace * dt;
    shoal.tail += 9 * shoal.pace * dt;

    const zoom = canvas.clientWidth / width, ratio = Math.min(devicePixelRatio, 2) * zoom;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const { left, top } = canvas.getBoundingClientRect();
    const mouse = pointer && { x: (pointer.x - left) / zoom - width / 2, y: (pointer.y - top) / zoom - height / 2 };

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, w, h);
    const color = `rgb(${DARK.map((dark, index) => Math.round(dark + (ink[index] - dark) * shoal.glow)).join()})`;
    for (const one of fish) {
      /* the ones at the back turn a little later */
      const way = shoal.way - one.x * 0.004, x = one.x + DRIFT * Math.sin(way) + one.dx;
      const y = one.y + 2.5 * Math.sin(1.7 * shoal.way + one.phase) + one.dy;
      if (mouse) {
        const away = Math.hypot(x - mouse.x, y - mouse.y) || 1, push = 900 * Math.max(0, 1 - away / FEAR);
        one.vx += push * (x - mouse.x) / away * dt;
        one.vy += push * (y - mouse.y) / away * dt;
      }
      one.vx += (-16 * one.dx - 5 * one.vx) * dt;
      one.vy += (-16 * one.dy - 5 * one.vy) * dt;
      one.dx += one.vx * dt;
      one.dy += one.vy * dt;

      /* they are drawn head to the left */
      const heading = Math.max(-1, Math.min(1, -5 * Math.cos(way) - 0.06 * one.vx)) || 0.1;
      const turned = Math.abs(heading) < 0.15 ? 0.15 * Math.sign(heading) : heading;
      const scale = one.size * ratio;
      context.setTransform(scale * turned, 0, 0, scale, (x + width / 2) * ratio, (y + height / 2) * ratio);
      context.rotate(0.1 * Math.sin(shoal.way + one.phase));
      context.fillStyle = color;
      context.fill(body);
      const flick = 2.4 * Math.sin(shoal.tail + one.phase);
      context.beginPath();
      context.moveTo(6, 0);
      context.lineTo(12, flick - 4.5);
      context.lineTo(11, flick * 0.6);
      context.lineTo(12, flick + 4.5);
      context.fill();
      context.fillStyle = `rgba(13, 34, 51, ${shoal.glow})`;
      context.beginPath();
      context.arc(-4.6, -0.8, 0.9, 0, 7);
      context.fill();
    }
  }

  function loop(now: number) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    for (const shoal of visible) draw(shoal, dt);
    frame = visible.size ? requestAnimationFrame(loop) : 0;
  }

  const visibility = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) visible[isIntersecting ? "add" : "delete"](shoals.get(target)!);
    if (visible.size && !frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
  });
  for (const canvas of shoals.keys()) visibility.observe(canvas);

  addEventListener("pointermove", ({ clientX: x, clientY: y, pointerType }) => { pointer = pointerType === "mouse" ? { x, y } : null; }, { signal, passive: true });
  document.documentElement.addEventListener("pointerleave", () => { pointer = null; }, { signal });
  signal.addEventListener("abort", () => { cancelAnimationFrame(frame); visibility.disconnect(); }, { once: true });
}
