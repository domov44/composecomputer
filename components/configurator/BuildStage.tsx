"use client";

import { useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import type { Build } from "./scene";
import styles from "./Configurator.module.css";

export default function BuildStage({ build, label, root, onPick, onCarry, onDrop }: {
  build: Build;
  label: string;
  root: RefObject<HTMLElement | null>;
  onPick: (step: string) => void;
  onCarry: (part: string | null) => void;
  onDrop: (part: string) => boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null), backdrop = useRef<HTMLCanvasElement>(null);
  const latest = useRef(build);
  const scene = useRef<{ update: (build: Build) => void } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pick = useEffectEvent(onPick), carry = useEffectEvent(onCarry), drop = useEffectEvent(onDrop);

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
        backdrop: backdrop.current!,
        root: root.current!,
        signal,
        onLoading: setLoading,
        onPartError: (name) => setError(`The 3D model of ${name} could not be loaded. It is still in your build.`),
        onPick: (step) => pick(step),
        onCarry: (part) => carry(part),
        onDrop: (part) => drop(part),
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
  }, [root]);

  return (
    <div className={styles.stage}>
      <canvas ref={backdrop} className={styles.dots} aria-hidden />
      <canvas ref={canvas} className={styles.canvas} role="img" aria-label={label} />
      <p className={styles.status} role="status">{error ?? (loading ? "Loading 3D model…" : "")}</p>
    </div>
  );
}
