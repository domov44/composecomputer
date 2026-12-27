"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "../block/HeroModel.module.css";

export default function Lighthouse({ sourceUrl, label, children }: {
  sourceUrl: string;
  label: string;
  children: ReactNode;
}) {
  const hero = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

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
      await mountLighthouse({
        canvas: canvas.current!, hero: hero.current!, signal, onError,
        src: `/api/wordpress-media?url=${encodeURIComponent(sourceUrl)}`,
      });
      if (signal.aborted) return;
      setStatus("ready");
    }).catch(onError);
    return () => controller.abort();
  }, [sourceUrl]);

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
