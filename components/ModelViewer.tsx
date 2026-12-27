"use client";

import Script from "next/script";
import { createElement, useEffect, useRef, useState } from "react";
import type { ComponentModel } from "@/lib/requests/component";

type Props = {
  model: Pick<ComponentModel, "sourceUrl" | "title">;
};

export default function ModelViewer({ model }: Props) {
  const viewer = useRef<HTMLElement>(null);
  const [failed, setFailed] = useState(false);
  const src = `/api/wordpress-media?url=${encodeURIComponent(model.sourceUrl)}`;

  useEffect(() => {
    const element = viewer.current;
    const onError = () => setFailed(true);
    element?.addEventListener("error", onError);
    return () => element?.removeEventListener("error", onError);
  }, []);

  if (failed) return <a href={src} download>Download 3D model</a>;

  return (
    <div className="model-viewer-shell">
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
        exposure: "1",
        "interaction-prompt": "auto",
        "auto-rotate": true,
        "rotation-per-second": "18deg",
        style: { display: "block", width: "100%", height: "min(68vh, 620px)" },
      })}
      <p className="model-viewer-hint">Drag to rotate · Scroll to zoom</p>
    </div>
  );
}
