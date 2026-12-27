"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./Monument.module.css";

export default function Landscape({ src, title }: { src: string; title: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sun = useRef<HTMLDivElement>(null);
  const toggle = useRef<() => void>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [raised, setRaised] = useState(false);

  useEffect(() => {
    const view = canvas.current;
    const disc = sun.current;
    if (!view || !disc) return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    const fail = () => { if (!cancelled) setStatus("error"); };
    import("./scene").then(({ mountMonument }) => {
      if (cancelled) return;
      const scene = mountMonument(view, disc, src, () => setStatus("ready"), fail, setRaised);
      toggle.current = scene.toggle;
      dispose = scene.dispose;
    }).catch(fail);
    return () => {
      cancelled = true;
      toggle.current = null;
      dispose?.();
    };
  }, [src]);

  return (
    <>
      <div ref={sun} className={styles.sun} aria-hidden="true" />
      <canvas ref={canvas} className={styles.scene} aria-label={title} />
      {status === "error" ? (
        <a className={styles.control} href={src} download>Download the 3D model</a>
      ) : (
        <button type="button" className={styles.control} disabled={status !== "ready"}
          onClick={() => toggle.current?.()}>
          <span aria-hidden="true">{raised ? "↓" : "↑"}</span>
          {status === "loading" ? "Loading monument…" : raised ? "Lower the card" : "Lift the card"}
        </button>
      )}
    </>
  );
}
