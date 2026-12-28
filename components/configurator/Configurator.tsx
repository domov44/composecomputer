"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { findIssues, type Issue } from "@/lib/compatibility";
import { factsOf, formatPrice, partOf, settle, STICKS, totals, type Part, type Selection, type Step, type Sticks } from "@/lib/configurator";
import { bodoni, sofia } from "@/lib/fonts";
import type { Model } from "@/lib/localAi";
import BuildStage from "./BuildStage";
import Gaming from "./Gaming";
import LocalAi from "./LocalAi";
import type { Build } from "./scene";
import styles from "./Configurator.module.css";

const nextStep = (steps: Step[], selection: Selection) =>
  steps.find((step) => !selection[step.id] && (!step.needs || selection[step.needs])) ?? null;

const DONE = "done";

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
  return `${formatPrice({ ...price, amount: price.amount * sticks })} for ${countLabel(sticks)}`;
}

export default function Configurator({ steps, models, initial, initialSticks }: {
  steps: Step[];
  models: Model[];
  initial: Selection;
  initialSticks: Sticks;
}) {
  const [selection, setSelection] = useState(initial);
  const [sticks, setSticks] = useState(initialSticks);
  const chosen = steps.flatMap((step) => partOf(step, selection) ?? []);
  const complete = chosen.length === steps.length;
  const issues = findIssues(factsOf(steps, selection));
  const blocked = issues.some(({ level }) => level === "blocking");
  const ready = complete && !blocked;
  const next = nextStep(steps, selection);

  const [active, setActive] = useState<string>(() => (ready ? DONE : (next ?? steps[0]).id));
  const [copied, setCopied] = useState(false);
  const tray = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);
  const cards = useRef<HTMLFieldSetElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /* the speed is written next to the PC, but it belongs to the AI settings */
  const [sky, setSky] = useState<HTMLElement | null>(null);

  const done = active === DONE && ready;
  const step = steps.find(({ id }) => id === active) ?? steps[0];
  const part = partOf(step, selection);
  const options = step.parts.map((option) => {
    const found = findIssues(factsOf(steps, selection, step, option), step.id);
    const checked = part === option;
    // A part that is already in stays selectable, so it can be seen and removed.
    return { option, found, checked, impossible: !checked && found[0]?.level === "blocking" };
  }).sort((a, b) => Number(a.impossible) - Number(b.impossible));
  const pick = (id: string) => partOf(steps.find((item) => item.id === id), selection);
  const sums = totals(chosen.map((item) => ({ part: item, count: item.slug === selection.ram ? sticks : 1 })));
  const unpriced = chosen.filter((item) => !item.price).length;
  const lastLabel = models.length > 0 ? "Run AI" : "Finish";

  const build = useMemo<Build>(() => {
    const parts = steps.flatMap((item) => {
      // Before a case is chosen, the first one is shown as an outline.
      const shown = partOf(item, selection) ?? (item.id === "case" ? item.parts[0] : undefined);
      if (!shown?.model) return [];
      const src = `/api/wordpress-media?url=${encodeURIComponent(shown.model)}`;
      return Array.from({ length: item.id === "ram" ? sticks : 1 }, (_, slot) => ({ step: item.id, name: shown.name, src, slot }));
    });
    return { parts, focus: done ? null : step.id, ghostCase: !selection.case, complete: done };
  }, [steps, selection, sticks, step, done]);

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

  useEffect(() => {
    const list = rail.current, current = list?.querySelector<HTMLElement>("[aria-current]");
    if (list && current) list.scrollTo({ left: current.parentElement!.offsetLeft - (list.clientWidth - current.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  /* the buttons that come with a choice make the list shorter: keep the chosen part in sight */
  useEffect(() => {
    const list = cards.current, picked = list?.querySelector("label:has(:checked)");
    if (!list || !picked) return;
    const view = list.getBoundingClientRect(), card = picked.getBoundingClientRect();
    const by = Math.min(card.top - view.top - 4, Math.max(0, card.bottom - view.bottom + 16));
    if (by) list.scrollBy({ top: by, behavior: "smooth" });
  }, [active, selection]);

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
      <BuildStage build={build} tray={tray} label={`3D view of your PC: ${chosen.map(({ name }) => name).join(", ") || "no parts yet"}`} />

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
            {steps.map((item, index) => {
              const fitted = partOf(item, selection);
              const support = steps.find(({ id }) => id === item.needs);
              const locked = Boolean(support && !selection[support.id]);
              return (
                <li key={item.id} style={{ order: 2 * index }}>
                  <button type="button" disabled={locked} data-filled={fitted ? true : undefined}
                    aria-current={!done && item === step ? "step" : undefined} onClick={() => setActive(item.id)}>
                    <span>{item.label}</span>
                    <small>{fitted?.name ?? (locked ? `Needs a ${support!.label.toLowerCase()}` : "Not chosen yet")}</small>
                  </button>
                </li>
              );
            })}
            <li style={{ order: 2 * steps.length }}>
              <button type="button" disabled={!ready} aria-current={done ? "step" : undefined} data-filled={done || undefined} onClick={() => setActive(DONE)}>
                <span>{lastLabel}</span>
                <small>{complete && blocked ? "Some parts do not fit" : ready ? "Ready" : `${steps.length - chosen.length} parts to go`}</small>
              </button>
            </li>
          </ol>
        </nav>

        <div className={styles.bar}>
          <h3 ref={heading} tabIndex={-1}>{done ? (models.length > 0 ? "Run AI at home" : "Your build is complete") : `Pick the ${step.label.toLowerCase()}`}</h3>
          <p className={styles.total}>
            {chosen.length === 0 && <small>No parts yet</small>}
            {sums.length > 0 && <strong>{sums.map(formatPrice).join(" + ")}</strong>}
            {sums.length > 0 && unpriced > 0 && <small>{unpriced === 1 ? "1 part has" : `${unpriced} parts have`} no price yet</small>}
          </p>
          <div className={styles.tools} inert={chosen.length === 0}>
            <button type="button" onClick={copyLink}>{copied ? "Link copied" : "Copy link"}</button>
            <button type="button" onClick={() => { change({}, 2); go(steps[0].id); }}>Start over</button>
          </div>
        </div>

        {!done && (
          <div key={step.id} className={styles.content} style={{ order: 2 * steps.indexOf(step) + 1 }}>
            <fieldset ref={cards} className={styles.cards}>
              <legend className={styles.srOnly}>{step.label}</legend>
              {options.map(({ option, found, checked, impossible }) => (
                <label key={option.slug} className={styles.card}>
                  <input type="radio" name={`build-${step.id}`} value={option.slug} checked={checked} disabled={impossible}
                    onChange={() => change({ ...selection, [step.id]: option.slug })} />
                  <span className={styles.name}>{option.name}</span>
                  {option.specs.length > 0 && <small>{option.specs.join(", ")}</small>}
                  {impossible && <Issues issues={found.filter(({ level }) => level === "blocking")} />}
                  {/* only shown in the column. On small screens the same notes are under the cards */}
                  {checked && found.length > 0 && <span className={styles.notes}><Issues issues={found} /></span>}
                  {!option.model && <small>No 3D model for this part</small>}
                  <span className={styles.price}>{priceOf(step, option, sticks)}</span>
                </label>
              ))}
            </fieldset>

            {part && (
              <div className={styles.aside}>
                {step.id === "ram" && (
                  <fieldset className={styles.segments}>
                    <legend className={styles.srOnly}>How many sticks?</legend>
                    {STICKS.map((count) => (
                      <label key={count}>
                        <input type="radio" name="build-sticks" value={count} checked={sticks === count} onChange={() => change(selection, count)} />
                        <span>{countLabel(count)}</span>
                      </label>
                    ))}
                  </fieldset>
                )}
                <div className={styles.issues}><Issues issues={findIssues(factsOf(steps, selection), step.id)} /></div>
                <div className={styles.actions}>
                  {(next || ready) && (
                    <button type="button" className={styles.primary} onClick={() => go(next?.id ?? DONE)}>
                      {next ? `Next: ${next.label.toLowerCase()}` : "Turn it on"}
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
            <LocalAi models={models} gpu={pick("gpu")} cpu={pick("cpu")} ram={pick("ram")} sticks={sticks} sky={sky} />
          </div>
        )}
      </div>
    </section>
    <Gaming gpu={pick("gpu")} cpu={pick("cpu")} ram={pick("ram")} sticks={sticks} night={done} />
    </>
  );
}
