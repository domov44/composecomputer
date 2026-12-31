/** Seconds for a beam to go around, like the lighthouse of the hero. */
const ROUND = 14;
const WARM = { glow: "255, 223, 154", ember: "255, 176, 84" }, COLD = { glow: "205, 238, 255", ember: "110, 190, 235" };
/* Half of the opening of a beam, in radians. */
const SPREAD = 0.13;

type Lamp = { x: number; y: number; reach: number; power: number; halo: number; side: number; cold: boolean; oneWay: boolean };

/**
 * The light in the water, drawn on a canvas that stays in the window: the halo of every `[data-lamp]`, its two beams, and
 * the dust they cross. `data-lamp` is its strength from 0 to 1, `data-reach` the length of its beams in pixels (none
 * without it), `data-halo` the radius
 * of its halo, `data-cold` makes it blue, and with `data-one-way` a single beam sweeps the right.
 */
export function createWater({ root, canvas, signal }: { root: HTMLElement; canvas: HTMLCanvasElement; signal: AbortSignal }) {
  const context = canvas.getContext("2d");
  /* where each speck is in the window, from 0 to 1, and how close */
  const dust = Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), near: 0.3 + 0.7 * Math.random() ** 2, phase: 6.3 * Math.random() }));
  const strengths = new Map<Element, number>();
  let lamps: Lamp[] = [], frame = 0, last = 0, visible = false;

  function measure(now: number, dt: number) {
    /* a phone shows less water around each lamp */
    const zoom = Math.min(1, Math.max(0.55, canvas.clientWidth / 1000));
    lamps = [...root.querySelectorAll<HTMLElement>("[data-lamp]")].map((element, index) => {
      const { left, top, width, height } = element.getBoundingClientRect(), wanted = element.closest("[data-up]") ? 0 : Number(element.dataset.lamp);
      const power = wanted + ((strengths.get(element) ?? 0) - wanted) * Math.exp(-3 * dt);
      strengths.set(element, power);
      return {
        x: left + width / 2, y: top + height / 2,
        power, cold: element.dataset.cold !== undefined, oneWay: element.dataset.oneWay !== undefined,
        reach: zoom * Number(element.dataset.reach ?? 0), halo: zoom * Number(element.dataset.halo ?? 150),
        side: Math.cos((now / 1000 / ROUND) * 2 * Math.PI + index * 2.4),
      };
    });
  }

  /** How much light reaches a point of the window, from 0 to 1. */
  function lightAt(x: number, y: number) {
    let light = 0;
    for (const lamp of lamps) {
      const dx = x - lamp.x, dy = y - lamp.y, away = Math.hypot(dx, dy);
      light += lamp.power * 0.8 * Math.max(0, 1 - away / lamp.halo) ** 2;
      const length = lamp.reach * Math.abs(lamp.side);
      if (away < length && (dx > 0 || !lamp.oneWay)) light += lamp.power * (1 - away / length) ** 0.6 * Math.max(0, 1 - Math.abs(dy) / (Math.abs(dx) * SPREAD * 1.3 + 6));
    }
    return Math.min(1, light);
  }

  function draw(now: number, dt: number) {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!context || !width) return;
    /* soft shapes do not need more than one pixel per pixel */
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const { left, top } = canvas.getBoundingClientRect();
    measure(now, dt);
    context.setTransform(1, 0, 0, 1, -left, -top);
    context.clearRect(left, top, width, height);
    context.globalCompositeOperation = "lighter";
    for (const { x, y, reach, power, halo, side, cold, oneWay } of lamps) {
      const { glow, ember } = cold ? COLD : WARM;
      const far = Math.max(reach, halo);
      if (y < top - far || y > top + height + far || power < 0.01) continue;
      const round = context.createRadialGradient(x, y, 0, x, y, halo);
      round.addColorStop(0, `rgba(${glow}, ${0.5 * power})`);
      round.addColorStop(0.3, `rgba(${ember}, ${0.24 * power})`);
      round.addColorStop(1, `rgba(${ember}, 0)`);
      context.fillStyle = round;
      context.fillRect(x - halo, y - halo, 2 * halo, 2 * halo);
      if (!reach) continue;
      /* only towards the open sea: the wall stops the other beam */
      for (const way of oneWay ? [1] : [1, -1]) {
        const length = reach * (oneWay ? Math.abs(side) : side) * way, open = reach * SPREAD * (0.55 + 0.45 * Math.abs(side));
        const along = context.createLinearGradient(x, y, x + length, y);
        /* brighter when it comes towards us */
        const strength = power * (way > 0 ? 0.72 : 0.5) * Math.min(1, Math.abs(side) * 4);
        along.addColorStop(0, `rgba(${glow}, ${strength})`);
        along.addColorStop(0.5, `rgba(${glow}, ${strength * 0.45})`);
        along.addColorStop(1, `rgba(${glow}, 0)`);
        context.fillStyle = along;
        context.beginPath();
        context.moveTo(x, y - 5);
        context.lineTo(x + length, y - open);
        context.lineTo(x + length, y + open);
        context.lineTo(x, y + 5);
        context.fill();
      }
    }
    for (const { x, y, near, phase } of dust) {
      /* it sinks slowly, and the closest specks follow the scroll the most */
      const px = left + (((x + 0.012 * Math.sin(now / 3000 + phase)) % 1) + 1) % 1 * width;
      const py = top + (((y + now * 0.000006 * near + (top - root.getBoundingClientRect().top) * -0.00035 * near) % 1) + 1) % 1 * height;
      const light = lightAt(px, py);
      context.fillStyle = `rgba(${light > 0.1 ? "255, 240, 205" : "190, 225, 232"}, ${0.13 * near + 0.8 * light})`;
      context.beginPath();
      context.arc(px, py, 0.6 + 1.3 * near, 0, 7);
      context.fill();
    }
  }

  function loop(now: number) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    draw(now, dt);
    frame = visible ? requestAnimationFrame(loop) : 0;
  }
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
  });
  visibility.observe(root);
  signal.addEventListener("abort", () => { cancelAnimationFrame(frame); visibility.disconnect(); }, { once: true });

  return { lightAt };
}
