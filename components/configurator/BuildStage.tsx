"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { Build } from "./scene";
import styles from "./Configurator.module.css";

export default function BuildStage({ build, label, tray }: {
  build: Build;
  label: string;
  tray: RefObject<HTMLElement | null>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef(build);
  const scene = useRef<{ update: (build: Build) => void } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    latest.current = build;
    scene.current?.update(build);
  }, [build]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const start = async () => {
      const { createBuildScene } = await import("./scene");
      if (signal.aborted) return;
      scene.current = createBuildScene({
        canvas: canvas.current!,
        tray: tray.current!,
        signal,
        onLoading: setLoading,
        onPartError: (name) => setError(`The 3D model of ${name} could not be loaded. It is still in your build.`),
      });
      scene.current.update(latest.current);
    };
    // Wait until the section is close: the hero already runs its own 3D scene.
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      start().catch((reason) => {
        if (signal.aborted) return;
        console.error("Configurator:", reason);
        setLoading(false);
        setError("3D is unavailable. You can still choose your parts. To see them, enable hardware acceleration in your browser, then reload.");
      });
    }, { rootMargin: "600px" });
    near.observe(canvas.current!);
    return () => {
      near.disconnect();
      controller.abort();
      scene.current = null;
    };
  }, [tray]);

  return (
    <div className={styles.stage}>
      <canvas ref={canvas} className={styles.canvas} role="img" aria-label={label} />
      <p className={styles.status} role="status">{error ?? (loading ? "Loading 3D model…" : "")}</p>
    </div>
  );
}
