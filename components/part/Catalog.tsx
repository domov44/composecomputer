"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { mediaUrl } from "@/components/configurator/Picture";
import type { Part, Step } from "@/lib/configurator";
import { ALL, compare, isFiltered, keeps, type Chosen } from "@/lib/shelf";
import { search } from "@/lib/search";
import { formatNumber, formatPrice, KINDS } from "@/lib/specSheet";
import styles from "./Catalog.module.css";
import FilterSelects, { ClearFilters } from "./FilterSelects";

/* Room for a posed part at the top of the page, in metres: width and height. The width is the span of `pictures.ts`. */
const ROOM: Record<string, [number, number]> = {
  case: [0.5, 0.56], motherboard: [0.36, 0.34], cpu: [0.06, 0.06], ram: [0.15, 0.07], "pcie-switch": [0.45, 0.24], gpu: [0.34, 0.2], psu: [0.24, 0.19],
};

/* The shelves at the top of the page, from top to bottom in each column. */
const COLUMNS = [["case"], ["motherboard"], ["gpu", "pcie-switch"], ["cpu", "ram", "psu"]];

type Order = "newest" | "cheapest" | "dearest" | "name";
const ORDERS: [Order, string][] = [["newest", "Newest"], ["cheapest", "Lowest price"], ["dearest", "Highest price"], ["name", "Name"]];

const severalOf = (step: Step) => KINDS[step.id]?.[1] ?? step.label;

/** What tells a part from the others of its kind. */
function figuresOf(id: string, { facts, holds, rack, stick, vram, watts }: Part) {
  const amount = (value: number | null | undefined, unit: string) => (value ? formatNumber(value, unit) : null);
  const figures: Record<string, (string | null | undefined)[]> = {
    case: [rack ? "Rack" : "Tower", facts.boardSizes.join(", ")],
    motherboard: [facts.socket, facts.boardSize, facts.memory.join(", ")],
    cpu: [facts.socket, facts.memory.join(", "), amount(watts, "W")],
    ram: [amount(stick.capacity, "GB"), facts.memory[0], amount(stick.speed, "MT/s")],
    gpu: [amount(vram?.capacity, "GB"), amount(vram?.bandwidth, "GB/s")],
    psu: [amount(facts.power, "W"), facts.psuSizes.join(", ")],
    "pcie-switch": [holds.gpu ? `${holds.gpu} graphics cards` : null],
  };
  return (figures[id] ?? []).filter(Boolean).join(", ");
}

function priceOf({ price, launchPrice }: Part) {
  if (!price) return "No price yet";
  return formatPrice(price.amount, price.currency) + (launchPrice && price.amount ? " at launch" : "");
}

function sorted(parts: Part[], order: Order) {
  if (order === "newest") return parts;
  return [...parts].sort((a, b) => (order === "name" ? a.name.localeCompare(b.name, "en", { numeric: true }) : compare(a, b, order)));
}

/** The part in 3D, over a line drawing of its kind until it is there. The drawings come from `Outlines.tsx`. */
function Picture({ step, part }: { step: string; part: Part }) {
  return (
    <span className={styles.picture}>
      <canvas data-model={mediaUrl(part.model!)} data-step={step} aria-hidden />
      <svg aria-hidden><use href={`#outline-${step === "case" && part.rack ? "rack" : step}`} /></svg>
    </span>
  );
}

/* the page is static: only the browser knows the address */
const noChange = () => () => {};
const typeInAddress = () => new URLSearchParams(window.location.search).get("type");

/** Every part of the site. The ones at the top share the same scale, and choose the category. */
export default function Catalog({ steps }: { steps: Step[] }) {
  const root = useRef<HTMLDivElement>(null), backdrop = useRef<HTMLCanvasElement>(null), list = useRef<HTMLDivElement>(null);
  const linked = useSyncExternalStore(noChange, typeInAddress, () => null);
  /* undefined until the visitor chooses */
  const [picked, setPicked] = useState<string | null>();
  const kind = picked !== undefined ? picked : steps.some(({ id }) => id === linked) ? linked : null;
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<Order>("newest");
  const [chosen, setChosen] = useState<Chosen>({});

  useEffect(() => {
    const controller = new AbortController(), { signal } = controller;
    // Without 3D, the names, the figures and the prices are still there.
    void import("./gallery").then(({ createGallery }) => {
      if (!signal.aborted) createGallery({ root: root.current!, backdrop: backdrop.current!, signal });
    }).catch((reason) => console.error("Catalog:", reason));
    return () => controller.abort();
  }, []);

  function choose(id: string | null) {
    setPicked(id);
    setChosen({});
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("type", id);
    else url.searchParams.delete("type");
    window.history.replaceState(null, "", url);
    list.current!.scrollIntoView({ behavior: "smooth" });
  }

  const found = steps.flatMap((step) => {
    if (kind && step.id !== kind) return [];
    const parts = search(step.parts.filter((part) => keeps(kind ?? ALL, part, chosen)), query,
      (part) => `${part.name} ${part.slug} ${severalOf(step)} ${figuresOf(step.id, part)}`);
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
          <Link href="/">Home</Link>
          <Link href="/build">Make your build</Link>
        </p>
        <h1>All parts</h1>
        <div className={styles.lineup}>
          {columns.map((column) => <div key={column[0].step.id}>{column.map(({ step, part, room: [width, height] }) => (
            <button key={step.id} type="button" data-part={part.slug} aria-pressed={kind === step.id} onClick={() => choose(kind === step.id ? null : step.id)}
              style={{ "--width": width, "--height": height } as CSSProperties}>
              <Picture step={step.id} part={part} />
              <span>{severalOf(step)} <small>{step.parts.length}</small></span>
            </button>
          ))}</div>)}
        </div>
        <p className={styles.ruler}><i />10 cm, every part is at the same scale</p>
      </header>

      <div ref={list} className={styles.list}>
        <div className={styles.tools}>
          <div className={styles.kinds} role="group" aria-label="Kind of part">
            <button type="button" aria-pressed={!kind} onClick={() => choose(null)}>All</button>
            {steps.map((step) => (
              <button key={step.id} type="button" aria-pressed={kind === step.id} onClick={() => choose(step.id)}>{severalOf(step)}</button>
            ))}
          </div>
          <div className={styles.fields}>
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search for a part" aria-label="Search for a part" />
            <select value={order} onChange={(event) => setOrder(event.target.value as Order)} aria-label="Sort">
              {ORDERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <FilterSelects kind={kind ?? ALL} parts={steps.flatMap(({ id, parts }) => (!kind || id === kind ? parts : []))} chosen={chosen} onChange={setChosen} />
            {(query || isFiltered(chosen)) && <ClearFilters className={styles.clear} onClear={() => { setQuery(""); setChosen({}); }} />}
            <p role="status">{count === 0 ? "No parts found" : `${count} ${count > 1 ? "parts" : "part"}`}</p>
          </div>
        </div>

        {found.map(({ step, parts }) => (
          <section key={step.id} aria-labelledby={`kind-${step.id}`}>
            <h2 id={`kind-${step.id}`}>{severalOf(step)}</h2>
            <ul>
              {parts.map((part) => (
                <li key={part.slug}>
                  <Link href={`/components/${part.slug}`} data-part={part.slug} prefetch={false}>
                    {part.model ? <Picture step={step.id} part={part} /> : <span className={styles.blank} />}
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
