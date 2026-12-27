"use client";

import Script from "next/script";
import { createElement, useEffect, useRef, useState } from "react";
import type { ComponentModel } from "@/lib/requests/component";

type Props = {
  model: Pick<ComponentModel, "sourceUrl" | "title">;
  hero?: boolean;
};

export default function ModelViewer({ model, hero = false }: Props) {
  const viewer = useRef<HTMLElement & {
    getCameraOrbit?: () => { theta: number; phi: number };
  }>(null);
  const [failed, setFailed] = useState(false);
  const [rotating, setRotating] = useState(false);

  useEffect(() => {
    const element = viewer.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateRotation = () => setRotating(!hero && !motion.matches);
    const onError = () => setFailed(true);
    updateRotation();
    motion.addEventListener("change", updateRotation);
    element?.addEventListener("error", onError);
    return () => {
      motion.removeEventListener("change", updateRotation);
      element?.removeEventListener("error", onError);
    };
  }, [hero]);

  useEffect(() => {
    const element = viewer.current;
    const section = element?.closest("section");
    if (!hero || !element || !section || failed) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let anchor: { theta: number; phi: number; x: number; y: number } | null = null;
    let x = 0;
    let y = 0;

    // Let model-viewer interpolate the actual camera, including the return to rest.
    const render = () => {
      frame = 0;
      const theta = anchor ? anchor.theta - (x - anchor.x) * 14 : -20 - x * 14;
      const phi = anchor ? anchor.phi + (y - anchor.y) * 10 : 73 + y * 10;
      element.setAttribute("camera-orbit", `${theta}deg ${phi}deg auto`);
      element.style.setProperty("translate", `${x * 1.6}% ${y * 1.8}%`);
    };

    const position = (event: PointerEvent) => {
      const rect = section.getBoundingClientRect();
      return {
        x: 2 * (event.clientX - rect.left) / rect.width - 1,
        y: 2 * (event.clientY - rect.top) / rect.height - 1,
      };
    };

    const move = (event: PointerEvent) => {
      if (motion.matches || event.buttons || event.pointerType !== "mouse") return;
      ({ x, y } = position(event));
      if (!frame) frame = requestAnimationFrame(render);
    };

    function reset(event: Event) {
      if (event instanceof PointerEvent && event.pointerType !== "mouse") return;
      anchor = null;
      cancelAnimationFrame(frame);
      x = y = 0;
      render();
    }

    function start(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      cancelAnimationFrame(frame);
      frame = 0;
    }

    // Resume parallax around the angle chosen by dragging, without snapping back.
    const release = (event: PointerEvent) => {
      if (motion.matches || event.pointerType !== "mouse") return;
      const orbit = element.getCameraOrbit?.();
      if (!orbit) return;
      anchor = {
        theta: orbit.theta * 180 / Math.PI,
        phi: orbit.phi * 180 / Math.PI,
        ...position(event),
      };
    };

    section.addEventListener("pointermove", move);
    section.addEventListener("pointerleave", reset);
    element.addEventListener("pointerdown", start);
    element.addEventListener("pointerup", release);
    motion.addEventListener("change", reset);
    return () => {
      cancelAnimationFrame(frame);
      section.removeEventListener("pointermove", move);
      section.removeEventListener("pointerleave", reset);
      element.removeEventListener("pointerdown", start);
      element.removeEventListener("pointerup", release);
      motion.removeEventListener("change", reset);
    };
  }, [hero, failed]);

  const src = `/api/wordpress-media?url=${encodeURIComponent(model.sourceUrl)}`;
  if (failed) return <a href={src} download>Télécharger le modèle 3D</a>;

  return (
    <div className={hero ? undefined : "model-viewer-shell"}>
      <Script
        type="module"
        src="https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js"
        strategy="afterInteractive"
        onError={() => setFailed(true)}
      />
      {createElement("model-viewer", {
        ref: viewer,
        src,
        alt: model.title,
        "camera-controls": true,
        "touch-action": "pan-y",
        "shadow-intensity": hero ? "0" : "0.7",
        exposure: hero ? "1.18" : "1",
        "interaction-prompt": hero ? "none" : "auto",
        "auto-rotate": rotating || undefined,
        "rotation-per-second": hero ? undefined : "18deg",
        "camera-orbit": hero ? "-20deg 73deg auto" : undefined,
        "disable-zoom": hero || undefined,
        style: hero ? undefined : { display: "block", width: "100%", height: "min(68vh, 620px)" },
      })}
      {!hero && (
        <p className="model-viewer-hint">Glissez pour faire tourner · molette pour zoomer</p>
      )}
    </div>
  );
}
