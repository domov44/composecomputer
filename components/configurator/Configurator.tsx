"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { findIssues, type Issue } from "@/lib/compatibility";
import { countOf, DEFAULT_COUNTS, factsOf, formatPrice, openSteps, partOf, quantities, settle, totals, writeCounts, type Counts, type Part, type Selection, type Step } from "@/lib/configurator";
import { bodoni, sofia } from "@/lib/fonts";
import type { Model } from "@/lib/localAi";
import BuildStage from "./BuildStage";
import Gaming from "./Gaming";
import LocalAi from "./LocalAi";
import type { Build } from "./scene";
import styles from "./Configurator.module.css";

/** The next part to choose. An optional one is only offered on the way, and never needed to finish. */
function nextStep(steps: Step[], selection: Selection, current?: Step) {
  const missing = steps.filter(({ id, needs }) => !selection[id] && (!needs || selection[needs]));
  if (missing.every(({ optional }) => optional)) return null;
  return missing.find((step) => !step.optional || (current && steps.indexOf(step) > steps.indexOf(current))) ?? null;
}

const DONE = "done";

/** A label in the middle of a sentence: "Graphics card" loses its capital, "PCIe switch" does not. */
const inline = (label: string) => label.replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase());

const ISSUE_LABELS: Record<Issue["level"], string> = { blocking: "Does not fit.", warning: "Good to know.", unknown: "" };

function Issues({ issues }: { issues: Issue[] }) {
  return issues.map(({ level, text }) => (
    <span key={text} className={styles.issue} data-level={level}>
      {ISSUE_LABELS[level] && <strong>{ISSUE_LABELS[level]} </strong>}{text}
    </span>
  ));
}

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
  const { counts, limits, asleep, linked } = quantities(steps, selection, wanted);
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
  const [copied, setCopied] = useState(false);
  const tray = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);
  const cards = useRef<HTMLFieldSetElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /* the speed is written next to the PC, but it belongs to the AI settings */
  const [sky, setSky] = useState<HTMLElement | null>(null);

  const done = active === DONE && ready;
  const step = open.find(({ id }) => id === active) ?? open[0];
  const next = nextStep(open, selection, step);
  const part = partOf(step, selection);
  const options = step.parts.map((option) => {
    const picked = settle(steps, { ...selection, [step.id]: option.slug });
    const fitted = quantities(steps, picked, wanted).counts;
    const found = findIssues(factsOf(steps, picked, fitted), step.id);
    const checked = part === option;
    // A part that is already in stays selectable, so it can be seen and removed.
    return { option, count: countOf(step.id, fitted), found, checked, impossible: !checked && found[0]?.level === "blocking" };
  }).sort((a, b) => Number(a.impossible) - Number(b.impossible));
  const limit = limits[step.id as keyof Counts] ?? 1;
  // Each processor gets the same memory.
  const increment = step.id === "ram" ? counts.cpu : 1;
  const linkable = !selection["pcie-switch"] && open.some(({ id }) => id === "pcie-switch");
  const idle = step.id === "ram" ? asleep.ram : step.id === "gpu" ? asleep.gpu : 0;
  let hint = "";
  if (idle > 0) hint = `The other ${idle > 1 ? `${idle} slots need` : "slot needs"} another processor${step.id === "gpu" && linkable ? " or a PCIe switch" : ""}.`;
  else if (step.id === "psu" && limit > 1) hint = "Each extra power supply is a backup.";
  const sums = totals(chosen);
  const unpriced = chosen.filter((item) => !item.part.price).length;
  const lastLabel = models.length > 0 ? "Run AI" : "Finish";

  const focus = done ? null : step.id;
  const build = useMemo<Build>(() => {
    const { counts, slotOf } = quantities(steps, selection, wanted);
    const enclosure = partOf(steps.find(({ id }) => id === "case"), selection);
    const parts = steps.flatMap((item) => {
      // Before a case is chosen, the first one is shown as an outline.
      const shown = partOf(item, selection) ?? (item.id === "case" ? item.parts[0] : undefined);
      if (!shown?.model) return [];
      const src = `/api/wordpress-media?url=${encodeURIComponent(shown.model)}`;
      return Array.from({ length: countOf(item.id, counts) }, (_, index) => ({ step: item.id, name: shown.name, src, slot: slotOf(item.id, index) }));
    });
    return { parts, focus, ghostCase: !enclosure, rack: Boolean(enclosure?.rack), complete: focus === null };
  }, [steps, selection, wanted, focus]);

  function change(value: Selection, amounts = wanted) {
    const settled = settle(steps, value);
    setSelection(settled);
    setWanted(amounts);
    setCopied(false);
    const url = new URL(window.location.href);
    const slugs = Object.values(settled);
    if (slugs.length) url.searchParams.set("config", slugs.join(","));
    else url.searchParams.delete("config");
    writeCounts(url.searchParams, settled, quantities(steps, settled, amounts).counts);
    window.history.replaceState(null, "", url.href.replaceAll("%2C", ","));
  }

  useEffect(() => {
    const list = rail.current, current = list?.querySelector<HTMLElement>("[aria-current]");
    if (list && current) list.scrollTo({ left: current.parentElement!.offsetLeft - (list.clientWidth - current.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  /* the buttons that come with a choice make the list shorter: keep the chosen part in sight */
  useEffect(() => {
    const list = cards.current, picked = list?.querySelector("label:has(:checked)");
    if (!list || !picked) return;
    const view = list.getBoundingClientRect(), card = picked.getBoundingClientRect();
    const top = Math.min(card.top - view.top - 4, Math.max(0, card.bottom - view.bottom + 16));
    /* on small screens the list is a row */
    const left = Math.min(card.left - view.left, Math.max(0, card.right - view.right));
    if (top || left) list.scrollBy({ top, left, behavior: "smooth" });
  }, [active, selection, wanted]);

  /** Go to a step from a button that goes away with the current one: the focus moves to the new heading. */
  function go(id: string) {
    setActive(id);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      window.prompt("Copy this link", window.location.href);
    }
  }

  return (
    <>
    <section id="build" className={`${styles.root} ${bodoni.variable} ${sofia.variable}`} data-night={done || undefined} aria-labelledby="build-title">
      <BuildStage build={build} tray={tray} label={`3D view of your PC: ${chosen.map(({ part, count }) => count > 1 ? `${count} × ${part.name}` : part.name).join(", ") || "no parts yet"}`} />

      <div className={styles.sky}>
        <div className={styles.intro} data-hidden={chosen.length > 0 || undefined}>
          <h2 id="build-title">Make your build</h2>
          <p>Every part you choose goes straight into the PC.</p>
        </div>
        <div ref={setSky} className={styles.speed} inert={!done} />
      </div>

      <div ref={tray} className={styles.tray}>
        <nav ref={rail} className={styles.nav} aria-label="Build steps">
          <ol className={styles.rail}>
            {open.map((item, index) => {
              const fitted = partOf(item, selection);
              const support = steps.find(({ id }) => id === item.needs);
              const locked = Boolean(support && !selection[support.id]);
              const count = countOf(item.id, counts);
              return (
                <li key={item.id} style={{ order: 2 * index }}>
                  <button type="button" disabled={locked} data-filled={fitted ? true : undefined}
                    aria-current={!done && item === step ? "step" : undefined} onClick={() => setActive(item.id)}>
                    <span>{item.label}</span>
                    <small>
                      {fitted ? `${count > 1 ? `${count} × ` : ""}${fitted.name}`
                        : locked ? `Needs a ${inline(support!.label)}` : item.optional ? "Optional" : "Not chosen yet"}
                    </small>
                  </button>
                </li>
              );
            })}
            <li style={{ order: 2 * steps.length }}>
              <button type="button" disabled={!ready} aria-current={done ? "step" : undefined} data-filled={done || undefined} onClick={() => setActive(DONE)}>
                <span>{lastLabel}</span>
                <small>{complete && blocked ? "Some parts do not fit" : ready ? "Ready" : `${remaining} ${remaining === 1 ? "part" : "parts"} to go`}</small>
              </button>
            </li>
          </ol>
        </nav>

        <div className={styles.bar}>
          <h3 ref={heading} tabIndex={-1}>{done ? (models.length > 0 ? "Run AI at home" : "Your build is complete") : `Pick the ${inline(step.label)}`}</h3>
          <p className={styles.total}>
            {chosen.length === 0 && <small>No parts yet</small>}
            {sums.length > 0 && <strong>{sums.map(formatPrice).join(" + ")}</strong>}
            {sums.length > 0 && unpriced > 0 && <small>{unpriced === 1 ? "1 part has" : `${unpriced} parts have`} no price yet</small>}
          </p>
          <div className={styles.tools} inert={chosen.length === 0}>
            <button type="button" onClick={copyLink}>{copied ? "Link copied" : "Copy link"}</button>
            <button type="button" onClick={() => { change({}, DEFAULT_COUNTS); go(steps[0].id); }}>Start over</button>
          </div>
        </div>

        {!done && (
          <div key={step.id} className={styles.content} style={{ order: 2 * open.indexOf(step) + 1 }}>
            <fieldset ref={cards} className={styles.cards}>
              <legend className={styles.srOnly}>{step.label}</legend>
              {options.map(({ option, count, found, checked, impossible }) => (
                <label key={option.slug} className={styles.card}>
                  <input type="radio" name={`build-${step.id}`} value={option.slug} checked={checked} disabled={impossible}
                    onChange={() => change({ ...selection, [step.id]: option.slug })} />
                  <span className={styles.name}>{option.name}</span>
                  {option.specs.length > 0 && <small>{option.specs.join(", ")}</small>}
                  {impossible && <Issues issues={found.slice(0, 1)} />}
                  {/* only shown in the column. On small screens the same notes are under the cards */}
                  {checked && found.length > 0 && <span className={styles.notes}><Issues issues={found} /></span>}
                  {!option.model && <small>No 3D model for this part</small>}
                  <span className={styles.price}>{priceOf(step.id, option, count)}</span>
                </label>
              ))}
            </fieldset>

            {step.optional && !part && (
              <div className={styles.aside}>
                <small>Optional. It lets the graphics cards talk to each other directly, which can speed up AI models shared between them.</small>
                {(next || ready) && <button type="button" className={styles.link} onClick={() => go(next?.id ?? DONE)}>Continue without it</button>}
              </div>
            )}
            {part && (
              <div className={styles.aside}>
                {limit > 1 && (
                  <label className={styles.quantity}>
                    Quantity
                    <select value={countOf(step.id, counts)} onChange={(event) => change(selection, { ...wanted, [step.id]: Number(event.target.value) })}>
                      {Array.from({ length: limit / increment }, (_, index) => (index + 1) * increment).map((count) => {
                        const size = step.id === "ram" ? part.stick.capacity : part.vram?.capacity;
                        return <option key={count} value={count}>{countLabel(step.id, count)}{size && `, ${size * count} GB`}</option>;
                      })}
                    </select>
                  </label>
                )}
                {hint && <small>{hint}</small>}
                <div className={styles.issues}><Issues issues={options.find(({ checked }) => checked)?.found ?? []} /></div>
                <div className={styles.actions}>
                  {(next || ready) && (
                    <button type="button" className={styles.primary} onClick={() => go(next?.id ?? DONE)}>
                      {next ? `Next: ${inline(next.label)}` : "Turn it on"}
                    </button>
                  )}
                  <Link href={`/components/${part.slug}`}>Details</Link>
                  <button type="button" className={styles.link}
                    onClick={() => {
                      const rest = { ...selection };
                      delete rest[step.id];
                      change(rest);
                    }}>
                    Remove
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {models.length > 0 && (
          <div className={styles.content} style={{ order: 2 * steps.length + 1 }} hidden={!done}>
            <LocalAi models={models} gpu={pick("gpu")} cpu={pick("cpu")} ram={pick("ram")} bridge={pick("pcie-switch")}
              counts={counts} limits={limits} linked={linked} linkable={linkable} sky={sky} />
          </div>
        )}
      </div>
    </section>
    <Gaming gpu={pick("gpu")} cpu={pick("cpu")} ram={pick("ram")} counts={counts} night={done} />
    </>
  );
}
