import type { RefObject } from "react";

/* Pixels per second for one GB per second, in a tunnel of 1000 pixels. The same for both memories. */
const SCALE = 0.9;
/** Seconds the finished answer stays. */
const REST = 2.6;

type Fish = { way: number; row: number; phase: number; lane: number; size: number };

/**
 * One fish per GB of the model goes through the first or the second `[data-tunnel]`, at the speed of its memory. The answer
 * is written in `paper` at the real speed, and `[data-lantern]` flashes at each token.
 */
export function createCurrents({ root, canvas, paper, answer, fish: count, bandwidths, live, signal }: {
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  paper: HTMLElement;
  answer: string;
  fish: number;
  bandwidths: number[];
  live: RefObject<{ moved: number; speed: number }>;
  signal: AbortSignal;
}) {
  const context = canvas.getContext("2d")!;
  const tunnels = [...root.querySelectorAll<HTMLElement>("[data-tunnel]")], lantern = root.querySelector<HTMLElement>("[data-lantern]")!;
  const body = new Path2D("M-8 0C-4-5 3-5 8 0 3 5-4 5-8 0Z");
  const shoal = Array.from({ length: count }, (_, index): Fish => ({
    way: ((index * 0.618) % 1), row: ((index * 0.7549 + 0.2) % 1) * 2 - 1, phase: index * 2.1, lane: 0, size: 1.5 + 0.5 * ((index * 0.73) % 1),
  }));
  /* a token is about four characters */
  const tokens = answer.match(/\s?\S{1,5}/g) ?? [];
  let written = 0, rest = 0, flash = 0, frame = 0, last = 0;

  function write(dt: number) {
    if (written >= tokens.length) {
      rest += dt;
      if (rest < REST) return;
      written = rest = 0;
    }
    const before = Math.floor(written);
    written = Math.min(tokens.length, written + live.current.speed * dt);
    if (Math.floor(written) === before) return;
    flash = 1;
    paper.textContent = tokens.slice(0, Math.floor(written)).join("");
  }

  function draw(now: number, dt: number) {
    const { clientWidth: width, clientHeight: height } = canvas, ratio = Math.min(devicePixelRatio, 2);
    if (!width) return;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const origin = canvas.getBoundingClientRect();
    const boxes = tunnels.map((tunnel) => {
      const { left, top, width, height } = tunnel.getBoundingClientRect();
      return { left: left - origin.left, top: top - origin.top, width, height };
    });
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);

    /* the light of the card */
    const lamp = lantern.getBoundingClientRect(), x = lamp.left - origin.left + lamp.width / 2, y = lamp.top - origin.top + lamp.height * 0.2;
    flash *= Math.exp(-7 * dt);
    const reach = lamp.width * 0.8, light = context.createRadialGradient(x, y, 0, x, y, reach);
    light.addColorStop(0, `rgba(255, 223, 154, ${0.12 + 0.62 * flash})`);
    light.addColorStop(0.45, `rgba(255, 176, 84, ${0.05 + 0.26 * flash})`);
    light.addColorStop(1, "rgba(255, 176, 84, 0)");
    context.globalCompositeOperation = "lighter";
    context.fillStyle = light;
    context.fillRect(x - reach, y - reach, 2 * reach, 2 * reach);

    /* water that shows the current, even without a fish */
    context.save();
    context.beginPath();
    for (const { left, top, width, height } of boxes) context.rect(left, top, width, height);
    context.clip();
    boxes.forEach((box, lane) => {
      const pace = bandwidths[lane] * SCALE, streak = Math.min(box.width * 0.3, 8 + pace * 0.12);
      for (let line = 0; line < 26; line++) {
        const at = (line * 0.381 + (now / 1000) * (pace / 1000) * (0.8 + 0.4 * ((line * 0.27) % 1))) % 1;
        const px = box.left + at * box.width, py = box.top + box.height * (0.12 + 0.76 * ((line * 0.7549) % 1));
        context.fillStyle = `rgba(${lane ? "150, 205, 225" : "255, 214, 140"}, ${0.2 * Math.sin(Math.PI * at)})`;
        context.fillRect(px - streak, py, streak, 1.4);
      }
    });
    context.globalCompositeOperation = "source-over";

    shoal.forEach((one, index) => {
      const wanted = index >= count - live.current.moved ? 1 : 0;
      one.lane += Math.sign(wanted - one.lane) * Math.min(Math.abs(wanted - one.lane), 2.4 * dt);
      const lane = one.lane > 0.5 ? 1 : 0, box = boxes[lane], pace = bandwidths[lane] * SCALE;
      /* in the narrow tunnel, they follow each other */
      one.way = (one.way + (pace / 1000) * dt) % 1;
      const hidden = Math.min(1, 4 * Math.min(one.way, 1 - one.way) * 2.2) * Math.abs(2 * one.lane - 1);
      const size = Math.min(one.size, box.height / 15), px = box.left + one.way * box.width;
      const py = box.top + box.height * (0.5 + 0.36 * one.row * (lane ? 0.35 : 1)) + 2 * Math.sin(now / 400 + one.phase) + (one.lane * 2 - 1 > 0 ? -1 : 1) * 30 * (1 - Math.abs(2 * one.lane - 1));
      const trail = Math.min(150, pace * 0.1) * (box.width / 1000 + 0.2);
      context.globalAlpha = hidden;
      if (trail > 12) {
        const tail = context.createLinearGradient(px - trail, 0, px, 0);
        tail.addColorStop(0, "rgba(255, 215, 102, 0)");
        tail.addColorStop(1, "rgba(255, 215, 102, 0.6)");
        context.fillStyle = tail;
        context.fillRect(px - trail, py - 2.6 * size, trail, 5.2 * size);
      }
      context.save();
      /* they are drawn head to the left */
      context.translate(px, py);
      context.scale(-size * (1 + Math.min(0.7, pace / 2500)), size);
      context.fillStyle = lane ? "#9fd3e6" : "#ffd766";
      context.fill(body);
      const flick = 2.4 * Math.sin((now / 1000) * (lane ? 6 : 40) + one.phase);
      context.beginPath();
      context.moveTo(6, 0);
      context.lineTo(12, flick - 4.5);
      context.lineTo(11, flick * 0.6);
      context.lineTo(12, flick + 4.5);
      context.fill();
      context.fillStyle = "#0d2233";
      context.beginPath();
      context.arc(-4.6, -0.8, 0.9, 0, 7);
      context.fill();
      context.restore();
    });
    context.globalAlpha = 1;
    context.restore();
  }

  let visible = false;
  function loop(now: number) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    write(dt);
    draw(now, dt);
    frame = visible ? requestAnimationFrame(loop) : 0;
  }
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
  });
  visibility.observe(root);
  signal.addEventListener("abort", () => { cancelAnimationFrame(frame); visibility.disconnect(); }, { once: true });
}
