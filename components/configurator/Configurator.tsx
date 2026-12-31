"use client";

import { useEffect, useEffectEvent, useRef, useState, type CSSProperties } from "react";
import { findIssues } from "@/lib/compatibility";
import {
  countOf, DEFAULT_COUNTS, factsOf, formatPrice, openSteps, partOf, quantities, settle, totals, writeCounts,
  type Counts, type Part, type Selection, type Step,
} from "@/lib/configurator";
import { archivo, sofia } from "@/lib/fonts";
import type { Model } from "@/lib/localAi";
import { compare, filtersFor, keeps, matches, NO_FILTERS, worthFiltering } from "@/lib/shelf";
import { search } from "@/lib/search";
import BuildStage from "./BuildStage";
import LocalAi from "./LocalAi";
import PartNote from "./PartNote";
import Picture from "./Picture";
import Shelf, { type Option } from "./Shelf";
import ShelfFilters, { NO_CHOICE, StepFilters, type StepChoice } from "./ShelfFilters";
import { useBuild } from "./useBuild";
import styles from "./Configurator.module.css";

/** The next part to choose. An optional one is only offered on the way, and never needed to finish. */
function nextStep(steps: Step[], selection: Selection, current?: Step) {
  const missing = steps.filter(({ id, needs }) => !selection[id] && (!needs || selection[needs]));
  if (missing.every(({ optional }) => optional)) return null;
  return missing.find((step) => !step.optional || (current && steps.indexOf(step) > steps.indexOf(current))) ?? null;
}

const DONE = "done";
/* Milliseconds a chosen part takes to reach its place, with LAND in scene.ts, and a moment to see it there. */
const LANDING = 950;

/** A label in the middle of a sentence: "Graphics card" loses its capital, "PCIe switch" does not. */
const inline = (label: string) => label.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase());

/* Parts that can be fitted more than once. */
const UNITS: Record<string, [string, string]> = {
  cpu: ["processor", "processors"], ram: ["stick", "sticks"], gpu: ["card", "cards"], psu: ["power supply", "power supplies"],
};
const countLabel = (id: string, count: number) => `${count} ${UNITS[id][count > 1 ? 1 : 0]}`;

/** WordPress gives the price of one part. Memory is always shown for the number of sticks, like a kit in a shop. */
function priceOf(id: string, { price }: Part, count: number) {
  if (!price) return "No price yet";
  if (!price.amount) return "Included";
  const total = formatPrice({ ...price, amount: price.amount * count });
  if (id === "ram") return `${total} for ${countLabel(id, count)}`;
  return count > 1 ? `${total} for ${count}` : total;
}

export default function Configurator({ steps, models, initial, initialCounts }: {
  steps: Step[];
  models: Model[];
  initial: Selection;
  initialCounts: Counts;
}) {
  const [selection, setSelection] = useState(initial);
  /* what the visitor asked for: a smaller motherboard limits it, without forgetting it */
  const [wanted, setWanted] = useState(initialCounts);
  const { counts, limits, asleep, linked, slotOf } = quantities(steps, selection, wanted);
  const open = openSteps(steps, selection);
  const pick = (id: string) => partOf(steps.find((item) => item.id === id), selection);
  const chosen = open.flatMap((step) => {
    const part = partOf(step, selection);
    return part ? [{ part, count: countOf(step.id, counts) }] : [];
  });
  const remaining = open.filter(({ id, optional }) => !optional && !selection[id]).length;
  const complete = remaining === 0;
  const issues = findIssues(factsOf(steps, selection, counts));
  const blocked = issues.some(({ level }) => level === "blocking");
  const ready = complete && !blocked;

  const [active, setActive] = useState<string>(() => (ready ? DONE : (nextStep(open, selection) ?? open[0]).id));
  /* a part under the pointer, shown in the PC before it is chosen */
  const [tried, setTried] = useState<string | null>(null);
  /* a part that was just put in with the mouse or a finger */
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [filters, setFilters] = useState(NO_FILTERS);
  /* the filters of the other steps, by step */
  const [choices, setChoices] = useState<Record<string, StepChoice>>({});
  const [queries, setQueries] = useState<Record<string, string>>({});
  const root = useRef<HTMLElement>(null);
  const rail = useRef<HTMLOListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const done = active === DONE && ready;
  const step = open.find(({ id }) => id === active) ?? open[0];
  const next = nextStep(open, selection, step);
  const part = partOf(step, selection);
  const options = step.parts.map((option): Option => {
    const picked = settle(steps, { ...selection, [step.id]: option.slug });
    const fitted = quantities(steps, picked, wanted).counts;
    const found = findIssues(factsOf(steps, picked, fitted), step.id);
    const checked = part === option;
    const count = countOf(step.id, fitted);
    // A part that is already in stays selectable, so it can be seen and removed.
    return { option, count, price: priceOf(step.id, option, count), found, checked, impossible: !checked && found[0]?.level === "blocking" };
  });
  /* there are many graphics cards: they have their own filters */
  const cards = step.id === "gpu" && worthFiltering(step.parts);
  const choice = choices[step.id] ?? NO_CHOICE;
  const filtered = cards || filtersFor(step.id, step.parts, choice.chosen).length > 0;
  const sort = cards ? filters.sort : choice.sort;
  const query = queries[step.id] ?? "";
  const kept = search(options.filter(({ option }) => (cards ? matches(option, filters) : keeps(step.id, option, choice.chosen))), query,
    ({ option }) => [option.brand, option.name, option.slug, ...option.specs].join(" "));
  const shelf = (sort ? kept.sort((a, b) => compare(a.option, b.option, sort)) : kept)
    .sort((a, b) => Number(a.impossible) - Number(b.impossible));
  const trial = options.find(({ option, checked }) => !checked && option.slug === tried);
  const placed = options.find(({ checked }) => checked);
  const shown = done ? undefined : trial ?? placed;

  const limit = limits[step.id as keyof Counts] ?? 1;
  const count = countOf(step.id, counts);
  // Each processor gets the same memory.
  const increment = step.id === "ram" ? counts.cpu : 1;
  const linkable = !selection["pcie-switch"] && open.some(({ id }) => id === "pcie-switch");
  const idle = step.id === "ram" ? asleep.ram : step.id === "gpu" ? asleep.gpu : 0;
  let hint = "";
  if (idle > 0) hint = `The other ${idle > 1 ? `${idle} slots need` : "slot needs"} another processor${step.id === "gpu" && linkable ? " or a PCIe switch" : ""}.`;
  else if (step.id === "psu" && limit > 1) hint = "Each extra power supply is a backup.";
  const adjustable = limit > 1 || hint !== "";
  /* no quantity to choose and nothing to read: the next step opens without the button */
  const passing = next && !trial && !adjustable && placed?.option.slug === fresh && placed.found.every(({ level }) => level === "unknown") ? fresh : null;
  const sums = totals(chosen);
  const unpriced = chosen.filter((item) => !item.part.price).length;

  const focus = done ? null : step.id;
  const { plan, build } = useBuild({ steps, selection, wanted, focus, tried: trial?.option.slug, misfit: Boolean(trial?.impossible) });

  function change(value: Selection, amounts: Counts) {
    const settled = settle(steps, value);
    setSelection(settled);
    setWanted(amounts);
    setTried(null);
    setCopied(false);
    const url = new URL(window.location.href);
    const slugs = Object.values(settled);
    if (slugs.length) url.searchParams.set("config", slugs.join(","));
    else url.searchParams.delete("config");
    writeCounts(url.searchParams, settled, quantities(steps, settled, amounts).counts);
    window.history.replaceState(null, "", url.href.replaceAll("%2C", ","));
  }
  /* the order stays */
  function clearFilters() {
    lookFor("");
    if (cards) setFilters({ ...NO_FILTERS, sort: filters.sort });
    else setChoices({ ...choices, [step.id]: { ...choice, chosen: {} } });
  }

  function lookFor(value: string) {
    // The part under the pointer may leave the shelf.
    setTried(null);
    setQueries({ ...queries, [step.id]: value });
  }
  const setCount = (value: number) => change(selection, { ...wanted, [step.id]: value });

  useEffect(() => {
    const list = rail.current, current = list?.querySelector<HTMLElement>("[aria-current]");
    if (list && current) list.scrollTo({ left: current.parentElement!.offsetLeft - (list.clientWidth - current.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  function choose(slug: string, pointed: boolean) {
    change({ ...selection, [step.id]: slug }, wanted);
    setFresh(pointed ? slug : null);
  }

  function show(id: string) {
    setTried(null);
    setFresh(null);
    setActive(id);
  }

  /** Go to a step from a button that goes away with the current one: the focus moves to the new heading. */
  function go(id: string) {
    show(id);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  /** Open the step of a part clicked in the PC, or the one it is waiting for. */
  function reach(id: string) {
    const item = open.find((other) => other.id === id);
    show(item?.needs && !selection[item.needs] ? (nextStep(open, selection) ?? item).id : id);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      window.prompt("Copy this link", window.location.href);
    }
  }

  const goOn = () => go(next?.id ?? DONE);
  const pass = useEffectEvent(goOn);
  useEffect(() => {
    if (!passing) return;
    const timer = setTimeout(() => pass(), LANDING);
    return () => clearTimeout(timer);
  }, [passing]);
  const size = step.id === "ram" ? part?.stick.capacity : part?.vram?.capacity;

  return (
    <section ref={root} className={`${styles.root} ${archivo.variable} ${sofia.variable}`} data-night={done || undefined} aria-labelledby="build-title"
      style={{ "--count": open.length + 1 } as CSSProperties}>
      <BuildStage build={build} root={root} onPick={reach} onCarry={setTried}
        onDrop={(slug) => {
          if (options.find(({ option }) => option.slug === slug)?.impossible) return false;
          choose(slug, true);
          return true;
        }}
        label={`3D view of your PC: ${chosen.map(({ part, count }) => count > 1 ? `${count} × ${part.name}` : part.name).join(", ") || "no parts yet"}`} />

      {/* the same steps and quantities have buttons below, made for the keyboard and screen readers */}
      <div className={styles.marks} aria-hidden>
        <svg><path data-lead /><path data-lead /></svg>
        {open.map(({ id, label, needs }) => (!needs || selection[needs]) && (
          <button key={id} type="button" tabIndex={-1} className={styles.mark} data-at={id} data-filled={selection[id] ? true : undefined}
            data-current={id === focus || undefined} onClick={() => reach(id)}>
            <span>{pick(id)?.name ?? label}</span>
          </button>
        ))}
        {!done && part && !trial && Array.from({ length: limit - count }, (_, index) => count + index).map((rank) => (
          <button key={rank} type="button" tabIndex={-1} className={styles.mark} data-at={`${step.id}:${slotOf(step.id, rank)}`}
            onClick={() => setCount(Math.ceil((rank + 1) / increment) * increment)} />
        ))}
      </div>

      <div className={styles.intro} data-hidden={chosen.length > 0 || shown ? true : undefined}>
        <h1 id="build-title">Make <span>your build</span></h1>
        <p>Every part you choose goes straight into the PC.</p>
      </div>

      <nav className={styles.steps} data-covers aria-label="Build steps">
        <ol ref={rail}>
          {open.map((item) => {
            const fitted = partOf(item, selection);
            const support = steps.find(({ id }) => id === item.needs);
            const locked = Boolean(support && !selection[support.id]);
            const amount = countOf(item.id, counts);
            return (
              <li key={item.id}>
                <button type="button" disabled={locked} data-filled={fitted ? true : undefined}
                  aria-current={!done && item === step ? "step" : undefined} onClick={() => show(item.id)}>
                  <span className={styles.porthole}>
                    <Picture part={fitted ?? partOf(item, plan) ?? item.parts[0]} step={item.id} look={fitted ? "real" : "sketch"} fit="round" />
                  </span>
                  <span className={styles.label}>
                    <span>{item.label}</span>
                    <small>
                      {fitted ? `${amount > 1 ? `${amount} × ` : ""}${fitted.name}`
                        : locked ? `Needs a ${inline(support!.label)}` : item.optional ? "Optional" : "Not chosen yet"}
                    </small>
                  </span>
                </button>
              </li>
            );
          })}
          <li>
            <button type="button" disabled={!ready} aria-current={done ? "step" : undefined} data-filled={done || undefined} data-ready={ready || undefined}
              onClick={() => show(DONE)}>
              <span className={styles.porthole}>
                <svg className={styles.power} viewBox="0 0 24 24" aria-hidden><path d="M12 3v8M7.2 6.2a7.5 7.5 0 1 0 9.6 0" /></svg>
              </span>
              <span className={styles.label}>
                <span>{models.length > 0 ? "Run AI" : "Finish"}</span>
                <small>{complete && blocked ? "Some parts do not fit" : ready ? "Ready" : `${remaining} ${remaining === 1 ? "part" : "parts"} to go`}</small>
              </span>
            </button>
          </li>
        </ol>
      </nav>

      {!done && (
        <Shelf key={step.id} step={step} heading={heading} options={shelf} onTry={setTried}
          title={<>Pick the <span>{inline(step.label)}</span></>} hint="Click one, or drag it into the PC."
          onChoose={choose} order={JSON.stringify([query, cards ? filters : choice])}
          filters={filtered && (cards
            ? <ShelfFilters parts={step.parts} query={query} onSearch={lookFor} onClear={clearFilters} filters={filters} onChange={setFilters} />
            : <StepFilters step={step} query={query} onSearch={lookFor} onClear={clearFilters} choice={choice} onChange={(value) => setChoices({ ...choices, [step.id]: value })} />)} />
      )}

      <div className={styles.side} data-covers hidden={done}>
        {shown && (
          <PartNote key={`${step.id}-${shown.option.slug}`} shown={shown}
            next={next ? `Next: ${inline(next.label)}` : ready ? "Turn it on" : null} onNext={goOn}
            onRemove={() => {
              const rest = { ...selection };
              delete rest[step.id];
              change(rest, wanted);
            }}
            passing={passing !== null}
            quantity={adjustable && (
              <>
                {limit > 1 && (
                  <div className={styles.quantity} role="group" aria-label="Quantity">
                    <button type="button" aria-label="Fewer" disabled={count <= increment} onClick={() => setCount(count - increment)}>−</button>
                    <output>{countLabel(step.id, count)}{size && `, ${size * count} GB`}</output>
                    <button type="button" aria-label="More" disabled={count >= limit} onClick={() => setCount(count + increment)}>+</button>
                    {limit > 2 * increment && count < limit && (
                      <button type="button" className={styles.link} onClick={() => setCount(limit)}>Fill all {limit}</button>
                    )}
                  </div>
                )}
                {hint && <small>{hint}</small>}
              </>
            )} />
        )}
        {!shown && step.optional && (
          <div className={styles.note} data-note>
            <small>Optional. It lets the graphics cards talk to each other directly, which can speed up AI models shared between them.</small>
            {(next || ready) && <button type="button" className={styles.link} onClick={goOn}>Continue without it</button>}
          </div>
        )}
      </div>

      <div className={styles.summary}>
        <p className={styles.total}>
          {chosen.length === 0 && <small>No parts yet</small>}
          {sums.length > 0 && <strong>{sums.map(formatPrice).join(" + ")}</strong>}
          {sums.length > 0 && unpriced > 0 && <small>{unpriced === 1 ? "1 part has" : `${unpriced} parts have`} no price yet</small>}
        </p>
        <div className={styles.tools} inert={chosen.length === 0}>
          <button type="button" onClick={copyLink}>{copied ? "Link copied" : "Copy link"}</button>
          <button type="button" className={styles.reset} onClick={() => { change({}, DEFAULT_COUNTS); setFilters(NO_FILTERS); setChoices({}); setQueries({}); go(steps[0].id); }}>
            <svg viewBox="0 0 24 24" aria-hidden><path d="M5.2 8.2A8 8 0 1 1 4 12.6M4.6 3.6v4.9h4.9" /></svg>
            Reset
          </button>
        </div>
      </div>

      {models.length > 0 ? (
        <LocalAi models={models} gpu={pick("gpu")} cpu={pick("cpu")} ram={pick("ram")} bridge={pick("pcie-switch")}
          counts={counts} limits={limits} linked={linked} linkable={linkable} on={done} heading={heading} />
      ) : done && (
        <div className={styles.results} data-covers>
          <h3 ref={heading} tabIndex={-1}>Your build is complete</h3>
        </div>
      )}
    </section>
  );
}
