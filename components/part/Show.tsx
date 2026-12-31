"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Dimension } from "@/lib/specSheet";
import styles from "./Part.module.css";

/** The part in 3D stays on screen while the chapters scroll over it. The title is between the background and the part. */
export default function Show({ src, step, title, dimensions, children }: {
  /** Null when the sheet has no 3D model. */
  src: string | null;
  step: string;
  title: string;
  dimensions: Dimension[];
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), backdrop = useRef<HTMLCanvasElement>(null);
  const scene = useRef<{ zoom: (by: number) => void } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">(src ? "loading" : "failed");

  /* the hint goes away once the visitor plays with the part */
  const [used, setUsed] = useState(false);
  const zoom = (by: number) => { setUsed(true); scene.current?.zoom(by); };

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller, element = root.current!;
    const chapters = [...element.querySelectorAll<HTMLElement>("[data-chapter]")];
    let place = 0;
    /* each chapter counts for one, from the moment it comes in to the moment it fills the screen */
    const read = () => {
      place = 0;
      for (const chapter of chapters.slice(1)) place += Math.min(1, Math.max(0, 1 - chapter.getBoundingClientRect().top / innerHeight));
      element.style.setProperty("--place", place.toFixed(4));
      chapters.forEach((chapter, index) => {
        const shown = Math.min(1, Math.max(0, 1.5 - Math.abs(place - index) * 2.2));
        chapter.style.setProperty("--shown", shown.toFixed(3));
        if (chapter.dataset.chapter === "night") {
          const night = Math.min(1, Math.max(0, (place - index + 0.85) / 0.55));
          element.style.setProperty("--night", (night * night * (3 - 2 * night)).toFixed(3));
        }
      });
    };
    read();
    addEventListener("scroll", read, { passive: true, signal });
    addEventListener("resize", read, { signal });

    if (src) void (async () => {
      try {
        const { createPartScene } = await import("./partScene");
        if (signal.aborted) return;
        const stage = createPartScene({
          canvas: canvas.current!, backdrop: backdrop.current!, root: element, src, step, signal, progress: () => place, onReady: () => setState("ready"),
        });
        scene.current = stage;
        await stage.load();
      } catch (reason) {
        if (signal.aborted) return;
        console.error("Part:", reason);
        setState("failed");
      }
    })();
    return () => { controller.abort(); scene.current = null; };
  }, [src, step]);

  return (
    <div ref={root} className={styles.show} style={{ "--letters": title.length } as CSSProperties}>
      <div className={styles.stage}>
        <canvas ref={backdrop} className={styles.dots} aria-hidden />
        <h1 className={styles.title}>{title}</h1>
        {/* a lost WebGL context cannot be used again: a new part gets a new canvas */}
        <canvas ref={canvas} key={src} className={styles.canvas} onPointerDown={() => setUsed(true)} role="img" aria-label={`Modèle 3D : ${title}`} />
        <svg className={styles.lines} aria-hidden>
          {dimensions.map(({ axis, text }) => <g key={axis} data-axis={axis}><path /><text>{text}</text></g>)}
        </svg>
        <p className={styles.status} role="status">
          {state === "loading" && "Chargement du modèle 3D…"}
          {state === "failed" && (src ? "Le modèle 3D ne s’affiche pas. Les informations restent disponibles plus bas." : "Cette pièce n’a pas encore de modèle 3D.")}
        </p>
        {state === "ready" && (
          <div className={styles.zoom}>
            {!used && <span>Glissez pour tourner</span>}
            <button type="button" aria-label="Éloigner" onClick={() => zoom(1 / 1.35)}>−</button>
            <button type="button" aria-label="Rapprocher" onClick={() => zoom(1.35)}>+</button>
          </div>
        )}
      </div>
      {children}
    </div>
  );
}
