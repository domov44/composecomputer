"use client";

import Script from "next/script";
import { createElement, useEffect, useRef, useState } from "react";
import type { ComponentModel } from "@/lib/requests/component";

type Props = {
  model: Pick<ComponentModel, "sourceUrl" | "title">;
  hero?: boolean;
};

export default function ModelViewer({ model, hero = false }: Props) {
  const viewer = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);
  const [failed, setFailed] = useState(false);
  const src = `/api/wordpress-media?url=${encodeURIComponent(model.sourceUrl)}`;

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    const onError = () => { if (!cancelled) setFallback(true); };
    import("./heroScene").then(({ mountHero }) => {
      if (!cancelled) dispose = mountHero(element, src, onError);
    }).catch(onError);
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [src, hero, fallback]);

  useEffect(() => {
    const element = viewer.current;
    const onError = () => setFailed(true);
    element?.addEventListener("error", onError);
    return () => element?.removeEventListener("error", onError);
  }, [fallback]);

  if (hero && !fallback) {
    return <canvas ref={canvas} tabIndex={0} aria-label={model.title} aria-description="Drag or use the arrow keys to rotate" />;
  }

  if (failed) return <a href={src} download>Download 3D model</a>;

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
        "environment-image": hero ? "/studio-strip.hdr" : undefined,
        exposure: hero ? "1.15" : "1",
        "interaction-prompt": hero ? "none" : "auto",
        "auto-rotate": hero ? undefined : true,
        "rotation-per-second": hero ? undefined : "18deg",
        "camera-orbit": hero ? "-20deg 73deg auto" : undefined,
        "disable-tap": hero || undefined,
        "disable-pan": hero || undefined,
        "disable-zoom": hero || undefined,
        style: hero ? undefined : { display: "block", width: "100%", height: "min(68vh, 620px)" },
      })}
      {!hero && (
        <p className="model-viewer-hint">Drag to rotate · Scroll to zoom</p>
      )}
    </div>
  );
}
