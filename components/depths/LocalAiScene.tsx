"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "../block/LocalAiIntro.module.css";
import Crab from "./Crab";
import Lantern from "./Lantern";
import City from "./City";
import Rock from "./Rock";
import StreetLamp from "./StreetLamp";

export type Side = { title: string; text: string; /** Once the cable is cut. */ after: string };

/*
 * The cable, in two halves that fall when it is cut: from the street lamp to the middle, then to the city. `at` is the
 * middle, `pivots` the points where the halves are held.
 */
const CABLES = {
  wide: { box: "0 0 1440 1130", start: "M630 552 688 562", halves: ["M688 562C700 676 738 762 800 790", "M800 790C856 815 912 838 1002 866"], at: [800, 790], pivots: ["688px 562px", "1002px 866px"] },
  narrow: { box: "0 0 390 300", start: "M352 -170 386 -164", halves: ["M386 -164C388 30 290 122 205 142", "M205 142C90 170 14 300 34 566"], at: [205, 142], pivots: ["386px -164px", "34px 566px"] },
};

function Cable({ kind }: { kind: keyof typeof CABLES }) {
  const { box, start, halves, at: [x, y], pivots } = CABLES[kind];
  const whole = `${start}${halves[0].replace(/^M\S+ [\d.-]+/, "")}${halves[1].replace(/^M\S+ [\d.-]+/, "")}`;
  return (
    <svg className={styles.cable} data-kind={kind} viewBox={box} aria-hidden>
      <path className={styles.wire} d={start} />
      {halves.map((half, index) => (
        <g key={half} className={styles.half} data-side={index ? "right" : "left"} style={{ transformOrigin: pivots[index] }}>
          <path className={styles.wire} d={half} />
          <path className={styles.shine} d={half} />
        </g>
      ))}
      {/* questions go, answers come back */}
      <g className={styles.pulses}>
        {[0, 1.6, 3.2].map((begin) => (
          <circle key={begin} r="6" fill="#ffd766"><animateMotion dur="4.8s" begin={`${begin}s`} repeatCount="indefinite" path={whole} /></circle>
        ))}
        {[0.8, 2.4, 4].map((begin) => (
          <circle key={begin} r="5" fill="#9fe6ff">
            <animateMotion dur="4.8s" begin={`${begin}s`} repeatCount="indefinite" path={whole} keyPoints="1;0" keyTimes="0;1" calcMode="linear" />
          </circle>
        ))}
      </g>
      <g transform={`translate(${x} ${y})`}>
        <g className={styles.spark}><path d="M0-30V-14M22-22 11-11M30 0H14M-22-22-11-11M-30 0H-14" /></g>
        <Crab />
      </g>
    </svg>
  );
}

/** A graphics card makes its own light. Next to it, a street lamp needs the one of a city, through a cable that the visitor can cut. */
export default function LocalAiScene({ local, cloud, card, cutLabel, plugLabel, children }: {
  local: Side;
  cloud: Side;
  /** Address of its 3D model. */
  card: string | null;
  cutLabel: string;
  plugLabel: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null), water = useRef<HTMLCanvasElement>(null);
  const [cut, setCut] = useState(false);

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller, element = root.current!;
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      // Without 3D, the words still explain it.
      Promise.all([import("./water"), import("../part/gallery")]).then(([{ createWater }, { createGallery }]) => {
        if (signal.aborted) return;
        createWater({ root: element, canvas: water.current!, signal });
        createGallery({ root: element, backdrop: null, signal, lit: true });
      }).catch((reason) => console.error("Local AI:", reason));
    }, { rootMargin: "300px" });
    near.observe(element);
    signal.addEventListener("abort", () => near.disconnect(), { once: true });
    return () => controller.abort();
  }, []);

  const caption = ({ title, text, after }: Side) => (
    <div className={styles.caption}>
      <h3>{title}</h3>
      <p>{cut ? after : text}</p>
    </div>
  );
  return (
    <div ref={root} className={styles.scene} data-cut={cut || undefined}>
      <div className={styles.home}>
        <Rock>
          <StreetLamp />
        </Rock>
      </div>
      {/* without the city, the night falls */}
      <div className={styles.night} aria-hidden />
      <div className={`${styles.cloud} ${styles.city}`}>
        <div className={styles.haze} aria-hidden />
        <Rock seed={4}><City /></Rock>
      </div>
      <div className={styles.sea} aria-hidden><canvas ref={water} className={styles.water} /></div>
      {children}
      <div className={styles.home}>
        <span className={styles.lampLight} data-lamp={cut ? 0 : 0.75} data-halo={170} data-cold />
        <Lantern className={styles.lantern} power={cut ? 1 : 0.75} reach={cut ? 760 : 420} halo={cut ? 460 : 300} />
        {card && <canvas className={styles.card} data-model={card} data-step="gpu" data-fit="ground" data-spin={cut ? 11 : 6} role="img" aria-label="A graphics card with a lantern on it" />}
        {caption(local)}
      </div>
      <div className={styles.cloud}>{caption(cloud)}</div>
      <Cable kind="wide" />
      <div className={styles.link}>
        <Cable kind="narrow" />
        <button type="button" aria-pressed={cut} onClick={() => setCut(!cut)}>{cut ? plugLabel : cutLabel}</button>
      </div>
    </div>
  );
}
