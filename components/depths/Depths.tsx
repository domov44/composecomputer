"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Place } from "@/lib/depths";
import styles from "../block/CardDepths.module.css";
import { sizeOf } from "./shoals";

export type DeepCard = Place & {
  slug: string;
  name: string;
  price: string | null;
  src: string | null;
  /** GB of memory. */
  capacity: number;
  /** For each shoal: GB missing to hold the model, and its tokens per second. */
  runs: { missing: number; speed: number }[];
};
export type Shoal = Place & { id: string; name: string; fish: number; /** GB of memory that hold it. */ depth: number };

const INKS = ["#ffd766", "#f58a45", "#ffffff"];

export default function Depths({ cards, shoals, initial, note, children }: {
  cards: DeepCard[];
  shoals: Shoal[];
  initial: string;
  note?: string | null;
  children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [slug, setSlug] = useState(initial);
  const card = cards.find((item) => item.slug === slug) ?? cards[0];
  const deepest = Math.max(...cards.map(({ capacity }) => capacity), ...shoals.map(({ depth }) => depth));
  const place = ({ x, narrow }: Place, depth: number) => ({ "--x": `${x}%`, "--narrow": `${narrow}%`, "--depth": depth }) as CSSProperties;

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller, element = root.current!;
    const start = async () => {
      const [{ createShoals }, { createGallery }] = await Promise.all([import("./shoals"), import("../part/gallery")]);
      if (signal.aborted) return;
      createShoals(element, signal);
      createGallery({ root: element, backdrop: null, signal });
    };
    /* the 3D models can wait for the visitor to leave the hero */
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      // Without 3D, the names, the depths and the speeds are still there.
      start().catch((reason) => console.error("Depths:", reason));
    }, { rootMargin: "300px" });
    near.observe(element);

    /* each card goes down on its cable when its depth comes in sight */
    const slots = [...element.querySelectorAll<HTMLElement>("[data-slot]")];
    const arrive = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        delete (target.parentElement as HTMLElement).dataset.up;
        arrive.unobserve(target);
      }
    });
    for (const slot of slots) {
      slot.dataset.up = "";
      arrive.observe(slot.firstElementChild!);
    }
    signal.addEventListener("abort", () => { near.disconnect(); arrive.disconnect(); }, { once: true });
    return () => controller.abort();
  }, []);

  return (
    <div ref={root} className={styles.sea} style={{ "--deepest": deepest, "--reach": card.capacity } as CSSProperties}>
      <div className={styles.light} aria-hidden>
        <svg viewBox="0 0 1440 1000" preserveAspectRatio="none">
          <linearGradient id="depths-ray" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#d9f6f2" stopOpacity="0" />
            <stop offset="0.16" stopColor="#d9f6f2" stopOpacity="0.24" />
            <stop offset="1" stopColor="#d9f6f2" stopOpacity="0" />
          </linearGradient>
          <path d="M700 0h60L704 1000H560Z" />
          <path d="M860 0h110l84 1000H790Z" />
          <path d="M1040 0h70l118 1000h-168Z" />
          <path d="M1210 0h130l302 1000h-312Z" />
        </svg>
      </div>
      <svg className={styles.rock} viewBox="0 0 180 1490" preserveAspectRatio="none" aria-hidden>
        <path d="M0 0 46 40 30 170 74 280 52 440 96 600 70 810 118 980 92 1200 150 1360 140 1490H0Z" />
        <path data-face d="M0 180 30 170 74 280 20 380ZM0 490 52 440 96 600 26 680ZM0 880 70 810 118 980 40 1080ZM0 1280 92 1200 150 1360 50 1490H0Z" />
      </svg>

      <div className={styles.copy}>{children}</div>

      <ul className={styles.ruler} aria-hidden>
        {[...new Set(cards.map(({ capacity }) => capacity))].map((capacity) => (
          <li key={capacity} data-on={capacity === card.capacity || undefined} style={{ "--depth": capacity } as CSSProperties}>{capacity} GB</li>
        ))}
      </ul>
      <div className={styles.limit} aria-hidden />

      <ul className={styles.shoals} aria-label={`AI models with the ${card.name}`}>
        {shoals.map((shoal, index) => {
          const { missing, speed } = card.runs[index], { width, height } = sizeOf(shoal.fish);
          return (
            <li key={shoal.id} data-lit={!missing || undefined} style={{ ...place(shoal, shoal.depth), "--w": width, "--h": height } as CSSProperties}>
              <canvas data-fish={shoal.fish} data-ink={INKS[index % INKS.length]} data-speed={missing ? 0 : Math.round(speed)} aria-hidden />
              <p>
                <b>{shoal.name}</b>
                {missing ? `${Math.ceil(missing)} GB too deep` : `~${Math.round(speed)} tokens/s`}
              </p>
            </li>
          );
        })}
      </ul>

      <fieldset className={styles.cards}>
        <legend>Graphics card</legend>
        {cards.map((item, index) => {
          const held = item.runs.filter(({ missing }) => !missing).length;
          return (
            <div key={item.slug} data-slot className={styles.slot} data-deep={item.capacity > card.capacity || undefined}
              style={{ ...place(item, item.capacity), zIndex: cards.length - index, "--sway": `${-index * 1.7}s` } as CSSProperties}>
              <span className={styles.stop} />
              <div className={styles.line}>
                <label data-part={item.slug}>
                  <input type="radio" name="deep-card" checked={item === card} onChange={() => setSlug(item.slug)} />
                  {item.src ? <canvas data-model={item.src} data-step="gpu" aria-hidden /> : <span className={styles.blank} />}
                  <span className={styles.name}>
                    <b>{item.name}</b>
                    {[`${item.capacity} GB`, item.price].filter(Boolean).join(", ")}
                    {item === card && <em>Runs {held} of these {shoals.length} models</em>}
                  </span>
                </label>
              </div>
            </div>
          );
        })}
      </fieldset>
      {note && <p className={styles.note}>{note}</p>}
    </div>
  );
}
