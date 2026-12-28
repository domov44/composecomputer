"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { findIssues, type Issue } from "@/lib/compatibility";
import { factsOf, formatPrice, partOf, settle, STICKS, totals, type Part, type Selection, type Step, type Sticks } from "@/lib/configurator";
import { bodoni, sofia } from "@/lib/fonts";
import BuildStage from "./BuildStage";
import type { Model } from "@/lib/localAi";
import LocalAi from "./LocalAi";
import type { Build } from "./scene";
import styles from "./Configurator.module.css";

const nextStep = (steps: Step[], selection: Selection) =>
  steps.find((step) => !selection[step.id] && (!step.needs || selection[step.needs])) ?? null;

const ISSUE_LABELS: Record<Issue["level"], string> = { blocking: "Does not fit.", warning: "Good to know.", unknown: "" };

function Issues({ issues }: { issues: Issue[] }) {
  return issues.map(({ level, text }) => (
    <span key={text} className={styles.issue} data-level={level}>
      {ISSUE_LABELS[level] && <strong>{ISSUE_LABELS[level]} </strong>}{text}
    </span>
  ));
}

const countLabel = (sticks: Sticks) => (sticks === 1 ? "1 stick" : `${sticks} sticks`);

/** Memory is priced per stick in WordPress, but shown for the number of sticks chosen, like a kit in a shop. */
function priceOf(step: Step, { price }: Part, sticks: Sticks) {
  if (!price) return "No price yet";
  if (step.id !== "ram") return formatPrice(price);
  return `${formatPrice({ ...price, amount: price.amount * sticks })} for ${sticks} ${sticks === 1 ? "stick" : "sticks"}`;
}

export default function Configurator({ steps, models, initial, initialSticks }: {
  steps: Step[];
  models: Model[];
  initial: Selection;
  initialSticks: Sticks;
}) {
  const [selection, setSelection] = useState(initial);
  const [sticks, setSticks] = useState(initialSticks);
  const [open, setOpen] = useState<string | null>(() => nextStep(steps, initial)?.id ?? null);
  const [copied, setCopied] = useState(false);
  const root = useRef<HTMLElement>(null);

  const chosen = steps.flatMap((step) => partOf(step, selection) ?? []);
  const complete = chosen.length === steps.length;
  const next = nextStep(steps, selection);
  const issues = findIssues(factsOf(steps, selection));
  const blocked = issues.some(({ level }) => level === "blocking");
  const pick = (id: string) => partOf(steps.find((step) => step.id === id), selection);
  const gpu = pick("gpu");
  const sums = totals(chosen.map((part) => ({ part, count: part.slug === selection.ram ? sticks : 1 })));
  const unpriced = chosen.filter((part) => !part.price).length;

  const build = useMemo<Build>(() => {
    const parts = steps.flatMap((step) => {
      // Before a case is chosen, the first one is shown as an outline.
      const part = partOf(step, selection) ?? (step.id === "case" ? step.parts[0] : undefined);
      if (!part?.model) return [];
      const src = `/api/wordpress-media?url=${encodeURIComponent(part.model)}`;
      return Array.from({ length: step.id === "ram" ? sticks : 1 }, (_, slot) => ({ step: step.id, name: part.name, src, slot }));
    });
    return { parts, focus: open, ghostCase: !selection.case, complete: complete && open === null };
  }, [steps, selection, sticks, open, complete]);

  function change(value: Selection, count = sticks) {
    const settled = settle(steps, value);
    setSelection(settled);
    setSticks(count);
    setCopied(false);
    const url = new URL(window.location.href);
    const slugs = Object.values(settled);
    if (slugs.length) url.searchParams.set("config", slugs.join(","));
    else url.searchParams.delete("config");
    if (settled.ram && count === 1) url.searchParams.set("sticks", "1");
    else url.searchParams.delete("sticks");
    window.history.replaceState(null, "", url.href.replaceAll("%2C", ","));
  }

  function show(id: string | null) {
    setOpen(id);
    // The button that was pressed goes away with its step: keep the focus in the list.
    const target = id ? `[data-step="${id}"]` : "[data-summary]";
    requestAnimationFrame(() => {
      const element = root.current?.querySelector<HTMLElement>(target);
      element?.focus({ preventScroll: true });
      (element?.closest("li") ?? element)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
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
      <section id="build" ref={root} className={`${styles.root} ${bodoni.variable} ${sofia.variable}`} aria-labelledby="build-title">
        <div className={styles.panel}>
          <h2 id="build-title">Make your build</h2>
          <p className={styles.intro}>Start with the case. Every part you choose goes straight into the 3D model.</p>

          <ol className={styles.steps}>
            {steps.map((step) => {
              const part = partOf(step, selection);
              const locked = Boolean(step.needs && !selection[step.needs]);
              const expanded = open === step.id;
              const support = steps.find(({ id }) => id === step.needs);

              return (
                <li key={step.id} className={styles.step}>
                  <h3>
                    <button type="button" className={styles.header} data-step={step.id} disabled={locked}
                      aria-expanded={expanded} aria-controls={`build-${step.id}`}
                      onClick={() => setOpen(expanded ? null : step.id)}>
                      <span className={styles.label}>{step.label}</span>
                      <span className={part ? styles.value : styles.hint}>
                        {part ? `${part.name}${step.id === "ram" ? `, ${countLabel(sticks)}` : ""}` : (locked ? `Needs a ${support?.label.toLowerCase()}` : "Not chosen yet")}
                      </span>
                    </button>
                  </h3>

                  <div id={`build-${step.id}`} className={styles.body} hidden={!expanded}>
                    <fieldset>
                      <legend className={styles.srOnly}>{step.label}</legend>
                      {step.parts.map((option) => {
                        const found = findIssues(factsOf(steps, selection, step, option), step.id);
                        const checked = selection[step.id] === option.slug;
                        // A part that is already in stays selectable, so it can be seen and removed.
                        const impossible = !checked && found[0]?.level === "blocking";
                        return (
                          <label key={option.slug} className={styles.option}>
                            <input type="radio" name={`build-${step.id}`} value={option.slug}
                              checked={checked} disabled={impossible}
                              onChange={() => change({ ...selection, [step.id]: option.slug })} />
                            <span className={styles.name}>{option.name}</span>
                            <span className={styles.price}>{priceOf(step, option, sticks)}</span>
                            {option.specs.length > 0 && <span className={styles.specs}>{option.specs.join(", ")}</span>}
                            <Issues issues={impossible ? found.filter(({ level }) => level === "blocking") : found} />
                            {!option.model && <span className={styles.specs}>No 3D model for this part</span>}
                          </label>
                        );
                      })}
                    </fieldset>

                    {step.id === "ram" && part && (
                      <fieldset className={styles.count}>
                        <legend>How many sticks?</legend>
                        {STICKS.map((count) => (
                          <label key={count} className={styles.option}>
                            <input type="radio" name="build-sticks" value={count} checked={sticks === count}
                              onChange={() => change(selection, count)} />
                            <span className={styles.name}>{countLabel(count)}</span>
                          </label>
                        ))}
                      </fieldset>
                    )}

                    {part && (
                      <div className={styles.actions}>
                        <button type="button" className={styles.primary} onClick={() => show(next?.id ?? null)}>
                          {next ? `Next: ${next.label.toLowerCase()}` : "Finish the build"}
                        </button>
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
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          <div className={styles.summary} data-summary tabIndex={-1}>
            <p className={styles.total}>
              <span>{complete ? (blocked ? "Some parts do not fit together" : "Your build is complete") : `${chosen.length} of ${steps.length} parts chosen`}</span>
              {sums.length > 0 && <strong>{sums.map(formatPrice).join(" + ")}</strong>}
            </p>
            {sums.length > 0 && unpriced > 0 && (
              <p className={styles.note}>
                {unpriced === 1 ? "1 part has no price yet and is" : `${unpriced} parts have no price yet and are`} not in this total.
              </p>
            )}
            {!open && <Issues issues={issues} />}
          {chosen.length > 0 && (
              <div className={styles.actions}>
                <button type="button" className={complete && !open ? styles.primary : styles.link} onClick={copyLink}>
                  {copied ? "Link copied" : "Copy link to this build"}
                </button>
                <button type="button" className={styles.link} onClick={() => { change({}, 2); show(steps[0].id); }}>Start over</button>
              </div>
            )}
          </div>
        </div>

        <BuildStage build={build} label={`3D view of your PC: ${chosen.map(({ name }) => name).join(", ") || "no parts yet"}`} />
      </section>
      {models.length > 0 && <LocalAi models={models} gpu={gpu} cpu={pick("cpu")} ram={pick("ram")} sticks={sticks} />}
    </>
  );
}
