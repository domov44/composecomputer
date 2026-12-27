"use client";

import Script from "next/script";
import { createElement, useEffect, useRef, useState } from "react";
import type { ComponentModel } from "@/lib/requests/component";

type Props = {
  model: Pick<ComponentModel, "sourceUrl" | "title">;
  hero?: boolean;
  autoRotate?: boolean;
};

export default function ModelViewer({ model, hero = false, autoRotate = true }: Props) {
  const viewer = useRef<HTMLElement>(null);
  const [failed, setFailed] = useState(false);
  const [rotating, setRotating] = useState(false);

  useEffect(() => {
    const element = viewer.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateRotation = () => setRotating(autoRotate && !motion.matches);
    const onError = () => setFailed(true);
    updateRotation();
    motion.addEventListener("change", updateRotation);
    element?.addEventListener("error", onError);
    return () => {
      motion.removeEventListener("change", updateRotation);
      element?.removeEventListener("error", onError);
    };
  }, [autoRotate]);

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
        "shadow-intensity": "0.7",
        "interaction-prompt": hero ? "none" : "auto",
        "auto-rotate": rotating || undefined,
        "rotation-per-second": hero ? "9deg" : "18deg",
        "camera-orbit": hero ? "-22deg 72deg auto" : undefined,
        "disable-zoom": hero || undefined,
        style: hero ? undefined : { display: "block", width: "100%", height: "min(68vh, 620px)" },
      })}
      {hero ? (
        <footer>
          <span>360° · Glissez pour tourner</span>
          {autoRotate && (
            <button type="button" onClick={() => setRotating(!rotating)}
              aria-label={rotating ? "Suspendre la rotation" : "Relancer la rotation"}>
              {rotating ? "Ⅱ" : "▶"}
            </button>
          )}
        </footer>
      ) : (
        <p className="model-viewer-hint">Glissez pour faire tourner · molette pour zoomer</p>
      )}
    </div>
  );
}
