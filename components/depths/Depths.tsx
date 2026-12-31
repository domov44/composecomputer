"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Place } from "@/lib/depths";
import styles from "../block/CardDepths.module.css";
import Lantern from "./Lantern";
import { Pot } from "./Net";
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
  const root = useRef<HTMLDivElement>(null), water = useRef<HTMLCanvasElement>(null), fish = useRef<HTMLCanvasElement>(null);
  const [slug, setSlug] = useState(initial);
  const card = cards.find((item) => item.slug === slug) ?? cards[0];
  /* the light calls the biggest model that the card can run, until the visitor calls another one */
  const [called, setCalled] = useState<string | null>(null);
  const model = shoals.find(({ id }) => id === called) ?? shoals.findLast((_, index) => !card.runs[index].missing) ?? shoals[0];
  const run = card.runs[shoals.indexOf(model)];
  const deepest = Math.max(...cards.map(({ capacity }) => capacity), ...shoals.map(({ depth }) => depth));
  const place = ({ x, narrow }: Place, depth: number) => ({ "--x": `${x}%`, "--narrow": `${narrow}%`, "--depth": depth }) as CSSProperties;

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller, element = root.current!;
    const start = async () => {
      const [{ createWater }, { createShoals }, { createGallery }] = await Promise.all([import("./water"), import("./shoals"), import("../part/gallery")]);
      if (signal.aborted) return;
      const { lightAt } = createWater({ root: element, canvas: water.current!, signal });
      createShoals({ root: element, canvas: fish.current!, signal, lightAt });
      createGallery({ root: element, backdrop: null, signal, lit: true });
    };
    /* the 3D models can wait for the visitor to leave the hero */
    const near = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      near.disconnect();
      // Without 3D, the names, the depths and the speeds are still there.
      start().catch((reason) => console.error("Depths:", reason));
    }, { rootMargin: "300px" });
    near.observe(element);

    /* each card lights up when its depth comes in sight */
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
      <div className={styles.light} aria-hidden />
      <canvas ref={water} className={styles.water} aria-hidden />

      <div className={styles.copy}>{children}</div>

      <ul className={styles.ruler} aria-hidden>
        {[...new Set(cards.map(({ capacity }) => capacity))].map((capacity) => (
          <li key={capacity} data-on={capacity === card.capacity || undefined} style={{ "--depth": capacity } as CSSProperties}>{capacity} GB</li>
        ))}
      </ul>
      <div className={styles.limit} aria-hidden />

      <fieldset className={styles.shoals}>
        <legend>AI model</legend>
        {shoals.map((shoal, index) => {
          const { missing, speed } = card.runs[index], { width, height } = sizeOf(shoal.fish);
          return (
            <label key={shoal.id} data-lit={!missing || undefined} style={{ ...place(shoal, shoal.depth), "--w": width, "--h": height } as CSSProperties}>
              <input type="radio" name="deep-model" checked={shoal === model} onChange={() => setCalled(shoal.id)} />
              <span data-fish={shoal.fish} data-ink={INKS[index % INKS.length]} data-speed={missing ? 0 : Math.round(speed)} data-called={shoal === model || undefined} />
              <span className={styles.model}>
                <b>{shoal.name}</b>
                {missing ? `${Math.ceil(missing)} GB too big` : `~${Math.round(speed)} tokens/s`}
              </span>
            </label>
          );
        })}
      </fieldset>

      <fieldset className={styles.cards}>
        <legend>Graphics card</legend>
        {cards.map((item, index) => {
          return (
            <div key={item.slug} data-slot className={styles.slot} data-deep={item.capacity > card.capacity || undefined}
              style={{ ...place(item, item.capacity), zIndex: index, "--rank": index } as CSSProperties}>
              <span className={styles.stop} />
              <div className={styles.line}>
                <label data-part={item.slug}>
                  <input type="radio" name="deep-card" checked={item === card} onChange={() => { setSlug(item.slug); setCalled(null); }} />
                  <span className={styles.sway}>
                    <span className={styles.rope} />
                    {/* one GB is for the software */}
                    <span className={styles.pot} data-pot={item === card ? Math.floor(item.capacity - 1) : undefined}><Pot floor={214} /><i data-corner /><i data-corner /></span>
                    <span className={styles.float}>
                      {item.src ? <canvas data-model={item.src} data-step="gpu" data-fit="ground" data-spin={item === card ? 11 : 3} aria-hidden /> : <span className={styles.blank} />}
                      <Lantern className={styles.lantern} power={item === card ? 1 : 0.8} reach={item === card ? 900 : undefined} halo={item === card ? 300 : 210} oneWay />
                    </span>
                  </span>
                  <span className={styles.name}>
                    <b>{item.name}</b>
                    {[`${item.capacity} GB`, item.price].filter(Boolean).join(", ")}
                    {item === card && <em>{run.missing ? `${model.name} does not fit` : `Runs ${model.name}`}</em>}
                  </span>
                </label>
              </div>
            </div>
          );
        })}
      </fieldset>
      <div className={styles.front} aria-hidden><canvas ref={fish} className={styles.water} /></div>
      {note && <p className={styles.note}>{note}</p>}
    </div>
  );
}
