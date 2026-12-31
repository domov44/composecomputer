"use client";

import { useRouter } from "next/navigation";
import { useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { Measure } from "@/lib/specSheet";
import styles from "./Part.module.css";

/** Every part of the category on one line. The closest one to the pointer gives its name, and a click opens its page. */
export default function Scale({ slug, label, scale: { low, high, points } }: { slug: string; label: string; scale: NonNullable<Measure["scale"]> }) {
  const router = useRouter();
  const own = points.findIndex((point) => point.slug === slug);
  const [seen, setSeen] = useState<number | null>(null);
  const near = seen === null ? null : points[seen];

  function point({ currentTarget, clientX }: PointerEvent<HTMLElement>) {
    const { left, width } = currentTarget.getBoundingClientRect(), at = (clientX - left) / width;
    let best = 0;
    points.forEach((one, index) => { if (Math.abs(one.at - at) < Math.abs(points[best].at - at)) best = index; });
    setSeen(best);
  }
  function key(event: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (move) {
      event.preventDefault();
      setSeen(Math.min(points.length - 1, Math.max(0, (seen ?? own) + move)));
    } else if (event.key === "Enter") open();
  }
  function open() {
    if (near && near.slug !== slug) router.push(`/components/${near.slug}`);
  }

  return (
    <div className={styles.scale} role="group" tabIndex={0} aria-label={`${label} : les autres pièces du site, de ${low} à ${high}. Flèches pour parcourir, Entrée pour ouvrir.`}
      onPointerMove={point} onPointerDown={point} onPointerLeave={() => setSeen(null)} onBlur={() => setSeen(null)} onKeyDown={key}
      onClick={open} data-open={(near && near.slug !== slug) || undefined}>
      <div className={styles.track}>
        {points.map((one, index) => (
          <i key={one.slug} style={{ "--at": one.at } as CSSProperties} data-own={index === own || undefined} data-seen={index === seen || undefined} />
        ))}
        {near && (
          <p className={styles.tip} style={{ "--at": near.at } as CSSProperties} role="status"><strong>{near.text}</strong> {near.name}</p>
        )}
      </div>
      <p className={styles.ends} aria-hidden><span>{low}</span><span>{high}</span></p>
    </div>
  );
}
