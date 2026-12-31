"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { mediaUrl } from "@/components/configurator/Picture";
import type { Part, Step } from "@/lib/configurator";
import { compare, makersIn, matches, NO_FILTERS, VRAM_STEPS, type Filters } from "@/lib/shelf";
import { formatNumber, formatPrice, KINDS, plain } from "@/lib/specSheet";
import styles from "./Catalog.module.css";

/* Room for a posed part at the top of the page, in metres: width and height. The width is the span of `pictures.ts`. */
const ROOM: Record<string, [number, number]> = {
  case: [0.5, 0.56], motherboard: [0.36, 0.34], cpu: [0.06, 0.06], ram: [0.15, 0.07], "pcie-switch": [0.45, 0.24], gpu: [0.34, 0.2], psu: [0.24, 0.19],
};

/* The shelves at the top of the page, from top to bottom in each column. */
const COLUMNS = [["case"], ["motherboard"], ["gpu", "pcie-switch"], ["cpu", "ram", "psu"]];

type Order = "newest" | "cheapest" | "dearest" | "name";
const ORDERS: [Order, string][] = [["newest", "Derniers ajouts"], ["cheapest", "Prix croissant"], ["dearest", "Prix décroissant"], ["name", "Nom"]];

const severalOf = (step: Step) => KINDS[step.id]?.[1] ?? step.label;

/** What tells a part from the others of its kind. */
function figuresOf(id: string, { facts, holds, rack, stick, vram, watts }: Part) {
  const amount = (value: number | null | undefined, unit: string) => (value ? formatNumber(value, unit) : null);
  const figures: Record<string, (string | null | undefined)[]> = {
    case: [rack ? "Rack" : "Tour", facts.boardSizes.join(", ")],
    motherboard: [facts.socket, facts.boardSize, facts.memory.join(", ")],
    cpu: [facts.socket, facts.memory.join(", "), amount(watts, "W")],
    ram: [amount(stick.capacity, "Go"), facts.memory[0], amount(stick.speed, "MT/s")],
    gpu: [amount(vram?.capacity, "Go"), amount(vram?.bandwidth, "Go/s")],
    psu: [amount(facts.power, "W"), facts.psuSizes.join(", ")],
    "pcie-switch": [holds.gpu ? `${holds.gpu} cartes graphiques` : null],
  };
  return (figures[id] ?? []).filter(Boolean).join(", ");
}

function priceOf({ price, launchPrice }: Part) {
  if (!price) return "Pas encore de prix";
  return formatPrice(price.amount, price.currency) + (launchPrice && price.amount ? " au lancement" : "");
}

function sorted(parts: Part[], order: Order) {
  if (order === "newest") return parts;
  return [...parts].sort((a, b) => (order === "name" ? a.name.localeCompare(b.name, "fr", { numeric: true }) : compare(a, b, order)));
}

/** Every part of the site. The ones at the top share the same scale, and choose the category. */
export default function Catalog({ steps, initial }: { steps: Step[]; initial: string | null }) {
  const root = useRef<HTMLDivElement>(null), backdrop = useRef<HTMLCanvasElement>(null), list = useRef<HTMLDivElement>(null);
  const [kind, setKind] = useState(steps.some(({ id }) => id === initial) ? initial : null);
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<Order>("newest");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller;
    // Without 3D, the names, the figures and the prices are still there.
    void import("./gallery").then(({ createGallery }) => {
      if (!signal.aborted) createGallery({ root: root.current!, backdrop: backdrop.current!, signal });
    }).catch((reason) => console.error("Catalog:", reason));
    return () => controller.abort();
  }, []);

  function choose(id: string | null) {
    setKind(id);
    setFilters(NO_FILTERS);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("type", id);
    else url.searchParams.delete("type");
    window.history.replaceState(null, "", url);
    list.current!.scrollIntoView({ behavior: "smooth" });
  }

  const words = plain(query).split(/\s+/).filter(Boolean);
  const cards = steps.find(({ id }) => id === "gpu")?.parts ?? [];
  const found = steps.flatMap((step) => {
    if (kind && step.id !== kind) return [];
    const parts = step.parts.filter((part) => {
      const text = plain(`${part.name} ${part.slug} ${severalOf(step)} ${figuresOf(step.id, part)}`);
      return words.every((word) => text.includes(word)) && (kind !== "gpu" || matches(part, filters));
    });
    return parts.length ? [{ step, parts: sorted(parts, order) }] : [];
  });
  const count = found.reduce((sum, { parts }) => sum + parts.length, 0);
  const columns = COLUMNS.map((ids) => ids.flatMap((id) => {
    const step = steps.find((step) => step.id === id), part = step?.parts.find(({ model }) => model);
    return step && part ? [{ step, part, room: ROOM[id] }] : [];
  })).filter(({ length }) => length);
  const metres = columns.reduce((sum, column) => sum + Math.max(...column.map(({ room }) => room[0])), 0);

  return (
    <div ref={root} className={styles.catalog}>
      <header className={styles.hero} style={{ "--metres": metres, "--columns": columns.length } as CSSProperties}>
        <canvas ref={backdrop} className={styles.dots} aria-hidden />
        <p className={styles.top}>
          <Link href="/">Accueil</Link>
          <Link href="/build">Composer un PC</Link>
        </p>
        <h1>Tous les composants</h1>
        <div className={styles.lineup}>
          {columns.map((column) => <div key={column[0].step.id}>{column.map(({ step, part, room: [width, height] }) => (
            <button key={step.id} type="button" data-part={part.slug} aria-pressed={kind === step.id} onClick={() => choose(kind === step.id ? null : step.id)}
              style={{ "--width": width, "--height": height } as CSSProperties}>
              <canvas data-model={mediaUrl(part.model!)} data-step={step.id} aria-hidden />
              <span>{severalOf(step)} <small>{step.parts.length}</small></span>
            </button>
          ))}</div>)}
        </div>
        <p className={styles.ruler}><i />10 cm, toutes les pièces sont à la même échelle</p>
      </header>

      <div ref={list} className={styles.list}>
        <div className={styles.tools}>
          <div className={styles.kinds} role="group" aria-label="Type de pièce">
            <button type="button" aria-pressed={!kind} onClick={() => choose(null)}>Tout</button>
            {steps.map((step) => (
              <button key={step.id} type="button" aria-pressed={kind === step.id} onClick={() => choose(step.id)}>{severalOf(step)}</button>
            ))}
          </div>
          <div className={styles.fields}>
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Chercher une pièce" aria-label="Chercher une pièce" />
            <select value={order} onChange={(event) => setOrder(event.target.value as Order)} aria-label="Trier">
              {ORDERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            {kind === "gpu" && (
              <>
                <select value={filters.maker ?? ""} onChange={(event) => setFilters({ ...filters, maker: event.target.value || null })} aria-label="Marque de la puce">
                  <option value="">Toutes les puces</option>
                  {makersIn(cards, NO_FILTERS).map(({ name }) => <option key={name}>{name}</option>)}
                </select>
                <select value={filters.vram} onChange={(event) => setFilters({ ...filters, vram: Number(event.target.value) })} aria-label="Mémoire vidéo">
                  <option value={0}>Toute mémoire</option>
                  {VRAM_STEPS.map((size) => <option key={size} value={size}>{size} Go et plus</option>)}
                </select>
              </>
            )}
            <p role="status">{count === 0 ? "Aucune pièce trouvée" : `${count} ${count > 1 ? "pièces" : "pièce"}`}</p>
          </div>
        </div>

        {found.map(({ step, parts }) => (
          <section key={step.id} aria-labelledby={`kind-${step.id}`}>
            <h2 id={`kind-${step.id}`}>{severalOf(step)}</h2>
            <ul>
              {parts.map((part) => (
                <li key={part.slug}>
                  <Link href={`/components/${part.slug}`} data-part={part.slug} prefetch={false}>
                    {part.model ? <canvas data-model={mediaUrl(part.model)} data-step={step.id} aria-hidden /> : <span className={styles.blank} />}
                    <strong>{part.name}</strong>
                    <small>{figuresOf(step.id, part)}</small>
                    <span>{priceOf(part)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
