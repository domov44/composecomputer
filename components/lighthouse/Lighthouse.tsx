"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import styles from "../block/HeroModel.module.css";

type Scene = Awaited<ReturnType<typeof import("./scene").mountLighthouse>>;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeToMotion(onChange: () => void) {
  const query = matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

export default function Lighthouse({ sourceUrl, label, children }: {
  sourceUrl: string;
  label: string;
  children: ReactNode;
}) {
  const hero = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene>(undefined);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const paused = useSyncExternalStore(subscribeToMotion, () => matchMedia(REDUCED_MOTION).matches, () => false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const onError = (error: unknown) => {
      if (signal.aborted) return;
      console.error("Lighthouse:", error);
      setStatus("error");
      controller.abort();
    };
    import("./scene").then(async ({ mountLighthouse }) => {
      if (signal.aborted) return;
      const mounted = await mountLighthouse({
        canvas: canvas.current!, hero: hero.current!, signal, onError, paused: true,
        src: `/api/wordpress-media?url=${encodeURIComponent(sourceUrl)}`,
      });
      if (signal.aborted) return;
      scene.current = mounted;
      setStatus("ready");
    }).catch(onError);
    return () => {
      controller.abort();
      scene.current = undefined;
    };
  }, [sourceUrl]);

  useEffect(() => scene.current?.setPaused(paused), [paused, status]);

  return (
    <div className={styles.hero} ref={hero}>
      <canvas ref={canvas} className={styles.scene} data-ready={status === "ready" || undefined} role="img" aria-label={label} />
      <div className={styles.copy}>{children}</div>
      {status === "error" && (
        <p className={styles.error} role="status">3D is unavailable. Enable hardware acceleration in your browser, then reload.</p>
      )}
    </div>
  );
}
