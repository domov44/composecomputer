"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { COMFORTABLE } from "@/lib/localAi";
import styles from "../block/TokenSpeed.module.css";
import Lantern from "./Lantern";
import { Pot, Tunnel } from "./Net";

export type Current = { name: string; /** GB per second. */ bandwidth: number; text: string };

const show = (value: number) => (value < 9.95 ? value.toFixed(1) : String(Math.round(value)));

export default function Currents({ speeds, vram, ram, card, question, answer, note, children }: {
  /** Tokens per second, for each GB of the model moved to the RAM. */
  speeds: number[];
  vram: Current;
  ram: Current;
  /** Address of the 3D model of the graphics card. */
  card: string | null;
  question: string;
  answer: string;
  note: string;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), paper = useRef<HTMLSpanElement>(null);
  const [moved, setMoved] = useState(0);
  const fish = speeds.length - 1, speed = speeds[moved], live = useRef({ moved, speed });
  useEffect(() => { live.current = { moved, speed }; }, [moved, speed]);

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller, element = root.current!;
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      // Without the drawings, the speeds and the slider still work.
      Promise.all([import("./flow"), import("../part/gallery")]).then(([{ createCurrents }, { createGallery }]) => {
        if (signal.aborted) return;
        createCurrents({ root: element, canvas: canvas.current!, paper: paper.current!, answer, fish, bandwidths: [vram.bandwidth, ram.bandwidth], live, signal });
        createGallery({ root: element, backdrop: null, signal, lit: true });
      }).catch((reason) => console.error("Currents:", reason));
    }, { rootMargin: "300px" });
    near.observe(element);
    signal.addEventListener("abort", () => near.disconnect(), { once: true });
    return () => controller.abort();
  }, [answer, fish, vram.bandwidth, ram.bandwidth]);

  const tunnel = ({ name, bandwidth, text }: Current, kind: string, held: number) => (
    <div className={styles.memory} data-kind={kind} data-empty={!held || undefined}>
      <p><b>{name}</b><strong>{Math.round(bandwidth).toLocaleString("en-US")} GB/s</strong><em>{held} GB of the model</em><span>{text}</span></p>
      <div className={styles.tunnel} data-tunnel><Tunnel hoops={kind === "vram" ? 8 : 12} color={kind === "vram" ? "#e6bd82" : "#8fd0ea"} /></div>
    </div>
  );
  return (
    <div ref={root} className={styles.currents} data-slow={speed < COMFORTABLE || undefined}>
      <div className={styles.copy}>{children}</div>
      <div className={styles.answer}>
        <p className={styles.question}>{question}</p>
        <p className={styles.paper}><span className={styles.ghost}>{answer}</span><span ref={paper} className={styles.written} aria-hidden /></p>
      </div>
      <div className={styles.stage}>
        <div className={styles.memories}>
          {tunnel(vram, "vram", fish - moved)}
          {tunnel(ram, "ram", moved)}
          <label className={styles.slider}>
            <span>Move the model to the RAM</span>
            <input type="range" min={0} max={fish} value={moved} onChange={({ target }) => setMoved(Number(target.value))}
              style={{ "--at": `${(100 * moved) / fish}%` } as CSSProperties} aria-valuetext={`${moved} of ${fish} GB in RAM, ${show(speed)} tokens per second`} />
            <span className={styles.ends} aria-hidden><i>All in VRAM</i><i>All in RAM</i></span>
          </label>
        </div>
        <div className={styles.trap}>
          {/* `createCurrents` lights it at each token */}
          <Pot className={styles.pot} floor={372} door={false} />
          <div className={styles.result}>
            <p className={styles.speed} aria-live="polite"><b>{show(speed)}</b> tokens per second</p>
            <p className={styles.reading}>{speed < COMFORTABLE ? "Slower than you read" : "Faster than you read"}</p>
            <div className={styles.gpu} data-lantern>
              {card && <canvas data-model={card} data-step="gpu" data-fit="ground" data-spin={Math.min(14, 1.5 + speed / 6)} role="img" aria-label="Graphics card that reads the model" />}
              <Lantern className={styles.lantern} power={0} halo={0} />
            </div>
          </div>
        </div>
        <canvas ref={canvas} className={styles.water} aria-hidden />
      </div>
      <p className={styles.note}>{note}</p>
    </div>
  );
}
