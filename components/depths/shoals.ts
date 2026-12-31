import { FRONT, POT, threads } from "./Net";

/* Pixels between two fish, how flat a shoal is, and the room left around it to swim. */
const STEP = 12.2, WIDE = 1.35, FLAT = 0.72, ROOM = 46;
/** Each fish turns by the golden angle from the previous one, which fills the shoal evenly. */
const TURN = Math.PI * (3 - Math.sqrt(5));
/* How far a shoal swims to each side, and how close the pointer can get, in pixels. */
const DRIFT = 24, FEAR = 74;
const DARK = [63, 114, 135];

/** Room that a shoal takes, in pixels. CSS can scale it. */
export function sizeOf(fish: number) {
  const radius = STEP * Math.sqrt(fish);
  return { width: Math.round(2 * (radius * WIDE + ROOM)), height: Math.round(2 * (radius * FLAT + ROOM)) };
}

type Fish = {
  /** Place in the shoal. */
  homeX: number; homeY: number; size: number; phase: number;
  /** In pixels from the root, and pixels per second. */
  x: number; y: number; vx: number; vy: number;
  heading: number; scale: number;
  /** Seconds before it follows the others, and the pot it is in. */
  wait: number; pot: Element | null;
};
type Shoal = { element: HTMLElement; fish: Fish[]; width: number; ink: number[]; glow: number; pace: number; way: number; tail: number; called: Element | null };

const noise = (seed: number) => { const value = Math.sin(seed * 127.1) * 43758.5453; return value - Math.floor(value); };
const parse = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/**
 * Draws every `[data-fish="17"]` as a shoal: one fish per GB. A model that writes faster also swims faster. The shoal
 * with `data-called` follows the light into the `[data-pot]`, which holds `data-pot` fish: the others wait at its door.
 * `lightAt` tells how much light reaches a point of the window. The canvas stays in the window.
 */
export function createShoals({ root, canvas, signal, lightAt }: {
  root: HTMLElement; canvas: HTMLCanvasElement; signal: AbortSignal; lightAt: (x: number, y: number) => number;
}) {
  const context = canvas.getContext("2d")!, body = new Path2D("M-8 0C-4-5 3-5 8 0 3 5-4 5-8 0Z");
  let pointer: { x: number; y: number } | null = null, frame = 0, last = 0, visible = false;

  const shoals = [...root.querySelectorAll<HTMLElement>("[data-fish]")].map((element, order): Shoal => {
    const count = Number(element.dataset.fish);
    return {
      element, width: sizeOf(count).width, ink: parse(element.dataset.ink!), glow: 0, pace: 0.5, way: order * 2.1, tail: 0, called: null,
      fish: Array.from({ length: count }, (_, index): Fish => {
        const away = STEP * Math.sqrt(index + 0.4), angle = index * TURN, seed = order * 100 + index;
        return {
          homeX: away * Math.cos(angle) * WIDE, homeY: away * Math.sin(angle) * FLAT, size: 0.95 + 0.25 * noise(seed), phase: 6.3 * noise(seed + 0.5),
          x: NaN, y: 0, vx: 0, vy: 0, heading: 1, scale: 1, wait: 0, pot: null,
        };
      }),
    };
  });

  function measure(pot: HTMLElement, origin: DOMRect) {
    /* the pot sways, so its box is not enough */
    const [from, to] = [...pot.querySelectorAll("[data-corner]")].map((corner) => corner.getBoundingClientRect());
    const { left, top } = from, unit = Math.hypot(to.left - left, to.top - top) / POT, angle = Math.atan2(to.top - top, to.left - left), floor = Number(pot.querySelector<SVGElement>("[data-floor]")!.dataset.floor);
    const x = left - origin.left, y = top - origin.top;
    return {
      unit, angle, floor, x, y, room: Number(pot.dataset.pot),
      middleX: x + 0.5 * (FRONT.left + FRONT.right + 22) * unit, middleY: y + ((FRONT.top + floor) / 2 - 14) * unit,
      wide: 0.41 * (FRONT.right - FRONT.left) * unit, tall: 0.36 * (floor - FRONT.top) * unit, door: x + (FRONT.right + 34) * unit,
    };
  }

  function draw(now: number, dt: number) {
    const { clientWidth: width, clientHeight: height } = canvas, ratio = Math.min(devicePixelRatio, 2);
    if (!width) return;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const origin = root.getBoundingClientRect(), top = canvas.getBoundingClientRect().top - origin.top;
    const element = root.querySelector<HTMLElement>("[data-pot]"), pot = element && measure(element, origin);
    const mouse = pointer && { x: pointer.x - origin.left, y: pointer.y - origin.top };
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, w, h);

    for (const shoal of shoals) {
      const { fish, ink } = shoal, box = shoal.element.getBoundingClientRect(), speed = Number(shoal.element.dataset.speed);
      const called = shoal.element.dataset.called !== undefined ? element : null;
      if (called !== shoal.called) {
        /* they leave one after the other */
        shoal.called = called;
        fish.forEach((one, index) => { one.wait = 0.9 * (index / fish.length) + 0.25 * noise(index); });
      }
      const zoom = box.width / shoal.width, middleX = box.left - origin.left + box.width / 2, middleY = box.top - origin.top + box.height / 2;
      const follow = 1 - Math.exp(-3 * dt);
      shoal.glow += ((speed ? 1 : called ? 0.75 : 0) - shoal.glow) * follow;
      shoal.pace += ((speed ? 0.6 + Math.sqrt(speed) / 9 : 0.4) - shoal.pace) * follow;
      shoal.way += 0.4 * shoal.pace * dt;
      shoal.tail += 9 * shoal.pace * dt;
      const plain = DARK.map((dark, index) => dark + (ink[index] - dark) * shoal.glow);

      fish.forEach((one, index) => {
        one.wait -= dt;
        /* the ones at the back turn a little later */
        const way = shoal.way - one.homeX * 0.004;
        let toX = middleX + zoom * (one.homeX + DRIFT * Math.sin(way)), toY = middleY + zoom * (one.homeY + 2.5 * Math.sin(1.7 * shoal.way + one.phase));
        let home = true, small = zoom, pull = 26;
        const inside = called && pot && index < pot.room, moves = one.wait <= 0;
        if (one.pot && (one.pot !== called || !inside) && moves) one.pot = null;
        if (called && pot && moves) {
          home = false;
          if (inside) {
            const swimmers = Math.min(pot.room, fish.length);
            small = Math.min(1, 1.15 * Math.sqrt((pot.wide * pot.tall * 4) / (swimmers * 420)));
            if (one.pot) {
              /* around the light */
              const turn = index * TURN + shoal.way * 1.5 * (index % 2 ? 1 : 0.8), away = Math.sqrt((index + 0.6) / swimmers);
              toX = pot.middleX + pot.wide * away * Math.cos(turn);
              toY = pot.middleY + pot.tall * away * Math.sin(turn);
            } else {
              toX = pot.door - 6;
              toY = pot.middleY;
              if (Math.abs(one.x - pot.door) < 34 && Math.abs(one.y - toY) < 40) one.pot = called;
            }
          } else {
            const rank = index - pot.room, angle = rank * TURN, away = 9 * Math.sqrt(rank + 0.5);
            small = 0.85;
            toX = pot.door + 46 + away * (1 + 0.8 * Math.cos(angle)) + 6 * Math.sin(now / 300 + one.phase);
            toY = pot.middleY + away * 1.2 * Math.sin(angle);
          }
          pull = one.pot ? 30 : 9;
        }
        if (Number.isNaN(one.x)) { one.x = toX; one.y = toY; }
        const farX = toX - one.x, farY = toY - one.y, far = Math.hypot(farX, farY) || 1;
        /* a far fish swims at a steady speed, then settles */
        const fast = Math.min(far * (home || one.pot ? 5 : 8), 620 + 160 * noise(index + 7)), bend = 90 * Math.min(1, far / 300) * Math.sin(now / 260 + one.phase);
        const ease = 1 - Math.exp(-(home ? 7 : pull / 3) * dt);
        one.vx += ((farX / far) * fast - (farY / far) * bend - one.vx) * ease;
        one.vy += ((farY / far) * fast + (farX / far) * bend - one.vy) * ease;
        if (mouse && !one.pot) {
          const away = Math.hypot(one.x - mouse.x, one.y - mouse.y) || 1, push = 2600 * Math.max(0, 1 - away / FEAR);
          one.vx += ((push * (one.x - mouse.x)) / away) * dt;
          one.vy += ((push * (one.y - mouse.y)) / away) * dt;
        }
        one.x += one.vx * dt;
        one.y += one.vy * dt;
        one.scale += (small - one.scale) * (1 - Math.exp(-4 * dt));
        /* they are drawn head to the left */
        one.heading += (Math.max(-1, Math.min(1, -one.vx / 4)) - one.heading) * (1 - Math.exp(-9 * dt));

        const y = one.y - top;
        if (y < -40 || y > height + 40) return;
        const turned = Math.abs(one.heading) < 0.15 ? 0.15 * (Math.sign(one.heading) || 1) : one.heading, scale = one.size * one.scale * ratio;
        const speedy = Math.hypot(one.vx, one.vy), lean = speedy > 40 ? Math.max(-0.7, Math.min(0.7, Math.atan2(one.vy, Math.abs(one.vx)))) : 0.1 * Math.sin(shoal.way + one.phase);
        context.setTransform(scale * turned, 0, 0, scale, one.x * ratio, y * ratio);
        context.rotate(-lean);
        /* a beam shows the colour of the fish it crosses */
        const lit = one.pot ? 0.25 : lightAt(origin.left + one.x, origin.top + one.y);
        context.fillStyle = `rgb(${plain.map((value, tone) => Math.round(value + ((ink[tone] + 255) / 2 - value) * lit)).join()})`;
        context.fill(body);
        const flick = 2.4 * Math.sin(shoal.tail * (speedy > 200 ? 3 : 1) + one.phase);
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
      });
    }
    /* the front of the pot, before the fish it holds */
    if (!pot) return;
    context.setTransform(pot.unit * ratio, 0, 0, pot.unit * ratio, pot.x * ratio, (pot.y - top) * ratio);
    context.rotate(pot.angle);
    context.strokeStyle = "rgba(190, 220, 226, 0.32)";
    context.lineWidth = 1;
    context.stroke(new Path2D(threads(FRONT.left, FRONT.top, FRONT.right, pot.floor, 22)));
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
  addEventListener("pointermove", ({ clientX: x, clientY: y, pointerType }) => { pointer = pointerType === "mouse" ? { x, y } : null; }, { signal, passive: true });
  document.documentElement.addEventListener("pointerleave", () => { pointer = null; }, { signal });
  signal.addEventListener("abort", () => { cancelAnimationFrame(frame); visibility.disconnect(); }, { once: true });
}
