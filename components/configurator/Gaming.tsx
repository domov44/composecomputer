"use client";

import { useState, type CSSProperties } from "react";
import type { Counts, Part } from "@/lib/configurator";
import { bodoni, sofia } from "@/lib/fonts";
import { capacityOf, frameRate, latency, memoryFactor, RESOLUTIONS, type Memory, type Quality } from "@/lib/gaming";
import styles from "./Gaming.module.css";

const QUALITIES: { id: Quality; name: string }[] = [
  { id: "raster", name: "Standard" },
  { id: "rayTracing", name: "Ray tracing" },
];

const LIMITS = {
  gpu: "The graphics card is the limit",
  cpu: "The processor holds the card back",
  ram: "The memory holds the card back",
};

function siteOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function memoryNote(memory: Memory, cache: number | null) {
  const { capacity, speed, cas, sticks } = memory;
  const facts = [
    capacity && `${capacity} GB`,
    speed && `${speed} MT/s`,
    cas && (speed ? `CL${cas} (${latency(speed, cas).toFixed(1)} ns)` : `CL${cas}`),
    sticks === 1 ? "single channel (1 stick)" : `${sticks} sticks`,
  ].filter(Boolean).join(", ");
  const size = capacityOf(memory);
  if (size === "short") return `${facts}. Recent games need at least 16 GB: expect heavy stutter, whatever the graphics card.`;
  const loss = Math.round((1 - memoryFactor(memory, cache)) * 100);
  return [
    `${facts}.`,
    size === "tight" && "Some games need more than 16 GB: the average drops by about 3%, with more stutter.",
    loss > 0 && `This memory slows the processor by about ${loss}%${sticks === 1 ? ", mostly because it runs in single channel: a second stick doubles the bandwidth" : ""}.`,
    size === "enough" && loss <= 0 && "Enough for every game, and fast enough for this processor.",
  ].filter(Boolean).join(" ");
}

export default function Gaming({ gpu, cpu, ram, counts, night }: {
  gpu?: Part;
  cpu?: Part;
  ram?: Part;
  counts: Counts;
  night: boolean;
}) {
  const [quality, setQuality] = useState<Quality>("raster");
  const card = gpu?.fps ?? null;
  const cache = cpu?.cache ?? null;
  const memory: Memory | null = ram
    ? { ...ram.stick, capacity: ram.stick.capacity && ram.stick.capacity * counts.ram, sticks: counts.ram }
    : null;
  const short = memory != null && capacityOf(memory) === "short";
  const rates = RESOLUTIONS.map((resolution) => ({
    ...resolution,
    rate: card && frameRate({ card, limit: cpu?.fpsLimit ?? null, cache, memory, quality, resolution: resolution.id }),
  }));
  const known = RESOLUTIONS.some(({ id }) => card?.[quality][id]);
  const site = card?.source && siteOf(card.source);

  let intro = "Choose a graphics card to see how many frames per second your PC reaches.";
  if (gpu) intro = known
    ? `Average frames per second with the ${gpu.name}${cpu ? ` and the ${cpu.name}` : ""}.${counts.gpu > 1 ? " Games only use one graphics card." : ""}`
    : `There is no ${quality === "rayTracing" ? "ray tracing " : ""}benchmark for the ${gpu.name} yet.`;

  return (
    <section id="gaming" className={`${styles.root} ${bodoni.variable} ${sofia.variable}`} data-night={night || undefined} aria-labelledby="gaming-title">
      <div className={styles.head}>
        <div>
          <h2 id="gaming-title">Play on it</h2>
          <p>{intro}</p>
        </div>
        {gpu ? (
          <fieldset className={styles.quality}>
            <legend>Graphics</legend>
            {QUALITIES.map(({ id, name }) => (
              <label key={id}>
                <input type="radio" name="gaming-quality" checked={quality === id} onChange={() => setQuality(id)} />
                <span>{name}</span>
              </label>
            ))}
          </fieldset>
        ) : <a className={styles.link} href="#build">Go to the build</a>}
      </div>

      {/* The screens are drawn to scale: 4K has four times the pixels of 1080p. */}
      <ul className={styles.screens} aria-live="polite">
        {rates.map(({ id, name, width, height, rate }) => (
          <li key={id} style={{ "--pixels": width } as CSSProperties}>
            <div className={styles.screen} data-off={!rate || undefined}>
              {rate && <p><strong>{rate.fps}</strong> FPS</p>}
              {short && known && <p>Not enough memory</p>}
            </div>
            <h3>{name} <small>{width} × {height}</small></h3>
            {rate && (
              <p>
                {rate.monitor ? `Enough for a ${rate.monitor} Hz monitor` : "Under 60 FPS: lower the settings"}
                {rate.limit && `. ${LIMITS[rate.limit]}`}
              </p>
            )}
          </li>
        ))}
      </ul>

      {known && memory && cpu && <p className={styles.memory}><strong>Memory</strong> {memoryNote(memory, cache)}</p>}

      {known && (
        <p className={styles.note}>
          Average of several recent games at high to ultra settings, without upscaling or frame generation. The two graphics
          modes use different games. Each game runs faster or slower than this. The effect of the processor and the memory is an estimate.
          {site && <> Card measured by <a href={card!.source!} target="_blank" rel="noreferrer">{site}</a>.</>}
        </p>
      )}
    </section>
  );
}
