"use client";

import Script from "next/script";
import { createElement } from "react";
import type { ComponentModel } from "@/lib/requests/component";

export default function ModelViewer({ model }: { model: ComponentModel }) {
  return (
    <div className="model-viewer-shell">
      <Script
        type="module"
        src="https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js"
        strategy="afterInteractive"
      />
      {createElement("model-viewer", {
        src: `/api/wordpress-media?url=${encodeURIComponent(model.sourceUrl)}`,
        alt: model.title,
        "camera-controls": true,
        "touch-action": "pan-y",
        "shadow-intensity": "0.7",
        "exposure": "1",
        "interaction-prompt": "auto",
        "auto-rotate": true,
        "rotation-per-second": "18deg",
        style: { display: "block", width: "100%", height: "min(68vh, 620px)" },
      })}
      <p className="model-viewer-hint">Glissez pour faire tourner · molette pour zoomer</p>
    </div>
  );
}
