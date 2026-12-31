"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Build, Placement } from "../configurator/scene";
import styles from "../block/DeepBuild.module.css";
import Crab from "./Crab";

/** Blades of a plant, from left to right. */
const PLANTS = [[60, 760, 1.2], [650, 726, 0.9], [715, 806, 1.1], [1372, 726, 1.4], [1325, 800, 0.8]];

export default function Seabed({ parts, rack, label, children }: { parts: Placement[]; rack: Build["rack"]; label: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), backdrop = useRef<HTMLCanvasElement>(null), water = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  /* the server sends a new list on each refresh, for the same PC */
  const latest = useRef({ parts, rack });

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller, element = root.current!;
    let scene: ReturnType<typeof import("../configurator/scene").createBuildScene> | null = null, seen = false;
    const assemble = () => {
      if (seen) scene?.update({ ...latest.current, focus: null, complete: true });
    };
    const start = async () => {
      const [{ createBuildScene }, { createWater }] = await Promise.all([import("../configurator/scene"), import("./water")]);
      if (signal.aborted) return;
      createWater({ root: element, canvas: water.current!, signal });
      scene = createBuildScene({
        canvas: canvas.current!, backdrop: backdrop.current!, root: element, signal, glow: 5,
        onLoading: () => {}, onPartError: () => setFailed(true), onPick: () => {}, onCarry: () => {}, onDrop: () => false,
      });
      assemble();
    };
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      start().catch((reason) => {
        if (signal.aborted) return;
        console.error("Seabed:", reason);
        setFailed(true);
      });
    }, { rootMargin: "600px" });
    near.observe(element);
    /* the PC puts itself together in front of the visitor */
    const arrive = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      arrive.disconnect();
      seen = true;
      assemble();
    }, { rootMargin: "0px 0px -45%" });
    arrive.observe(element);
    /* here the wheel scrolls the page: it never zooms in the PC */
    element.addEventListener("wheel", (event) => event.stopPropagation(), { capture: true, passive: true, signal });
    signal.addEventListener("abort", () => { near.disconnect(); arrive.disconnect(); }, { once: true });
    return () => controller.abort();
  }, []);

  return (
    <div ref={root} className={styles.bed}>
      <canvas ref={backdrop} className={styles.plankton} aria-hidden />
      <svg className={styles.ground} viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden>
        <path fill="#1b4351" d="M0 640 180 600 390 632 610 588 860 612 1100 574 1290 606 1440 580V900H0Z" />
        <path fill="#28505a" d="M0 742 240 700 520 736 800 690 1080 716 1440 676V900H0Z" />
        <path fill="#2f5a62" d="M0 742 240 700 200 900H0ZM520 736 800 690 760 900H470ZM1080 716 1440 676V900H1130Z" />
      </svg>
      <svg className={styles.crab} viewBox="-62 -52 124 74" aria-hidden><Crab /></svg>
      <div className={styles.glow} data-lamp={0.45} data-halo={420} aria-hidden />
      <canvas ref={water} className={styles.water} aria-hidden />
      <canvas ref={canvas} className={styles.canvas} role="img" aria-label={label} />
      {PLANTS.map(([x, y, size], plant) => (
        <svg key={x} className={styles.plant} data-aside={x < 1350 || undefined} viewBox="-30 -130 90 135" style={{ left: `${x / 14.4}%`, top: `${y / 9}%`, width: 90 * size }} aria-hidden>
          {[0, 1, 2, 3, 4].map((blade) => {
            const lean = (blade - 2) * 8, tall = 70 + (blade % 3) * 24;
            return <path key={blade} style={{ animationDelay: `${-plant - blade * 0.7}s` }} d={`M${blade * 9} 0q${blade * 6 - 14}-45 ${lean} ${-tall}q6 50 ${6 - lean} ${tall}Z`} />;
          })}
        </svg>
      ))}
      <div className={styles.copy} data-covers>{children}</div>
      {failed && <p className={styles.status} role="status">The PC cannot be shown in 3D. You can still open it.</p>}
    </div>
  );
}
