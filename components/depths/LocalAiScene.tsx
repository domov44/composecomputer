"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "../block/LocalAiIntro.module.css";
import { link } from "../lighthouse/link";
import type { Dive } from "./undersea";

export type Side = { title: string; text?: string | null; /** Once the Internet is off. */ after?: string | null };

/** Heights of the window: how much of the hero the water can cover (also in the CSS), how high it rises on it, and how long the dive is. */
const COVER = 0.16, RISE = 0.115, DIVE = 1.35;
/** How far the visitor is, from 0 to 1, when the title, then the captions appear. */
const TITLE = [0.42, 0.66], CAPTIONS = [0.62, 0.92];

const between = ([from, to]: number[], x: number) => { const k = Math.max(0, Math.min(1, (x - from) / (to - from))); return k * k * (3 - 2 * k); };

/** The visitor dives under the hero, and finds a graphics card that works alone, next to a city that needs the Internet. */
export default function LocalAiScene({ local, cloud, card, offLabel, onLabel, children }: {
  local: Side;
  cloud: Side;
  /** Address of its 3D model. */
  card: string | null;
  offLabel: string;
  onLabel: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null), view = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), line = useRef<SVGSVGElement>(null);
  const dive = useRef<Dive>({ line: COVER, length: DIVE, depth: 0, offline: false });
  const [offline, setOffline] = useState(false);

  useEffect(() => { dive.current.offline = offline; }, [offline]);

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller, element = root.current!, screen = view.current!;
    let frame = 0, seen = false;

    function follow(now: number) {
      const { top } = element.getBoundingClientRect(), { clientWidth: width, clientHeight: height } = screen;
      const depth = dive.current.depth = Math.max(0, Math.min(1, -top / (DIVE * height)));
      element.style.setProperty("--title", `${between(TITLE, depth)}`);
      element.style.setProperty("--captions", `${between(CAPTIONS, depth)}`);
      element.toggleAttribute("data-arrived", depth > 0.8);

      /* the water only rises over the hero once the visitor scrolls: at the top of the page, it is under the window */
      const risen = between([0, 0.5], (height - top) / height - COVER), t = now / 1000, above = top > -COVER * height;
      dive.current.line = COVER - RISE * risen;
      element.toggleAttribute("data-night", link.night > 0.5);
      if (above) {
        const points: string[] = [];
        for (let x = -12; x <= width + 12; x += 12) {
          const wave = 0.016 * Math.sin(x * 0.006 + t * 1.1) + 0.008 * Math.sin(x * 0.013 - t * 1.7) + 0.012 * Math.sin(x * 0.0027 + t * 0.6);
          points.push(`${x} ${(height * (COVER + risen * (wave - RISE)) + Math.min(0, top)).toFixed(1)}`);
        }
        for (const path of line.current!.children) path.setAttribute("d", `M${points.join("L")}`);
        screen.style.clipPath = `polygon(${points.map((point) => point.replace(/(\S+) (\S+)/, "$1px $2px")).join()}, ${width + 12}px 100%, -12px 100%)`;
      } else screen.style.clipPath = "none";
      line.current!.style.opacity = above ? `${risen * (1 - 0.6 * link.night)}` : "0";
      frame = seen ? requestAnimationFrame(follow) : 0;
    }
    const watch = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      if (seen && !frame) frame = requestAnimationFrame(follow);
    });
    watch.observe(element);
    follow(performance.now());

    // Without 3D, the words still explain it.
    import("./undersea").then(({ createUndersea }) => {
      if (!signal.aborted) return createUndersea({ canvas: canvas.current!, dive: dive.current, card, signal });
    }).catch((reason) => { if (!signal.aborted) console.error("Local AI:", reason); });
    signal.addEventListener("abort", () => { cancelAnimationFrame(frame); watch.disconnect(); }, { once: true });
    return () => controller.abort();
  }, [card]);

  /* with the keyboard, the button can be reached before the visitor has scrolled to it */
  function arrive() {
    const element = root.current!, height = view.current!.clientHeight;
    if (dive.current.depth < 0.9) scrollTo({ top: element.getBoundingClientRect().top + scrollY + DIVE * height });
  }

  const caption = ({ title, text, after }: Side) => (
    <div className={styles.caption}>
      <h3>{title}</h3>
      <p>{offline ? after : text}</p>
    </div>
  );
  return (
    <div ref={root} className={styles.dive} data-offline={offline || undefined}>
      <div ref={view} className={styles.view}>
        <canvas ref={canvas} className={styles.sea} aria-hidden />
        <div className={styles.shade} aria-hidden />
        <div className={styles.copy}>{children}</div>
        <div className={styles.sides} aria-live="polite">
          {caption(local)}
          {caption(cloud)}
        </div>
        <button type="button" onClick={() => setOffline(!offline)} onFocus={arrive}>{offline ? onLabel : offLabel}</button>
      </div>
      <svg ref={line} className={styles.line} aria-hidden><path /><path /></svg>
    </div>
  );
}
