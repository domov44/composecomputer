"use client";

import { useState, type ReactNode } from "react";
import type { Part, Sticks } from "@/lib/configurator";
import { bodoni, sofia } from "@/lib/fonts";
import { contextsOf, costPerMillion, estimate, PRECISIONS, ramBandwidth, type Mode, type Model, type Precision } from "@/lib/localAi";
import styles from "./LocalAi.module.css";

const MODES: { id: Mode; name: string; hint: string }[] = [
  { id: "vram", name: "VRAM only", hint: "Fastest, but the whole model must fit" },
  { id: "split", name: "VRAM + RAM", hint: "Runs bigger models, more slowly" },
  { id: "ram", name: "RAM only", hint: "Leaves the graphics card free" },
];

const gb = (value: number) => `${value.toFixed(value >= 0.05 && value < 10 ? 1 : 0)} GB`;
const speed = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));

function Choice<V extends string | number>({ legend, name, options, value, onChange }: {
  legend: string;
  name: string;
  options: { value: V; label: string; hint?: string }[];
  value: V;
  onChange: (value: V) => void;
}) {
  return (
    <fieldset className={styles.choice}>
      <legend>{legend}</legend>
      <div>
        {options.map((option) => (
          <label key={option.value}>
            <input type="radio" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
            <span>{option.label}</span>
            {option.hint && <small>{option.hint}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Bar({ label, used, capacity }: { label: string; used: number; capacity: number }) {
  return (
    <div className={styles.bar} data-over={used > capacity || undefined}>
      <p><span>{label}</span><span>{gb(used)} of {capacity} GB</span></p>
      <div aria-hidden><i style={{ width: `${Math.min(100, (used / capacity) * 100)}%` }} /></div>
    </div>
  );
}

export default function LocalAi({ models, gpu, cpu, ram, sticks }: {
  /** Smallest first, at least one. */
  models: Model[];
  gpu?: Part;
  cpu?: Part;
  ram?: Part;
  sticks: Sticks;
}) {
  // Start with a mid-size model.
  const [modelId, setModelId] = useState(models[Math.floor(models.length / 2)].id);
  const [precision, setPrecision] = useState<Precision>("q4");
  const [wantedContext, setContext] = useState<number>(8192);
  const [mode, setMode] = useState<Mode>("split");
  const [share, setShare] = useState<number | null>(null);
  const [price, setPrice] = useState("0.20");

  const model = models.find(({ id }) => id === modelId) ?? models[0];
  const contexts = contextsOf(model);
  const context = contexts.findLast((size) => size <= wantedContext) ?? contexts[0];
  const vram = gpu?.vram ?? null;
  const stickSize = ram?.stick.capacity;
  const memory = ram && stickSize && cpu?.memoryBandwidth
    ? { capacity: stickSize * sticks, bandwidth: ramBandwidth(cpu.memoryBandwidth, sticks, ram.stick.speed) }
    : null;
  const result = estimate({
    model, precision, context, mode, share, vram, ram: memory, gpuWatts: gpu?.watts ?? 0, cpuWatts: cpu?.watts ?? 0,
  });
  const needsVram = mode === "vram" || (mode === "split" && !vram);
  const needsRam = result.share < 1;

  let problem: ReactNode = null;
  if (needsVram && !gpu) problem = "Choose a graphics card in your build to see its speed.";
  else if (needsVram && !vram) problem = `The memory size or bandwidth of ${gpu!.name} is not known yet.`;
  else if (needsRam && !(cpu && ram)) {
    problem = mode === "ram"
      ? "Choose a processor and memory in your build to run a model in RAM."
      : `Only ${Math.round(result.share * 100)}% of this model goes in VRAM. Choose a processor and memory in your build to hold the rest.`;
  } else if (needsRam && !memory) problem = stickSize
    ? `The memory bandwidth of ${cpu!.name} is not known yet.`
    : `The size of a ${ram!.name} stick is not known yet, so the part of the model in RAM cannot be estimated.`;
  else if (result.missing.vram > 0) problem = `This model needs ${gb(result.missing.vram)} more VRAM. Try VRAM + RAM, a smaller model or a lower precision.`;
  else if (result.missing.ram > 0) problem = `This model needs ${gb(result.missing.ram)} more RAM. ${sticks === 1 ? "Try a second stick, a" : "Try a"} smaller model or a lower precision.`;

  const kwh = Number(price.replace(",", "."));
  const cost = !problem && price.trim() && kwh >= 0 ? costPerMillion(result, kwh) : null;

  return (
    <section id="local-ai" className={`${styles.root} ${bodoni.variable} ${sofia.variable}`} aria-labelledby="local-ai-title">
      <div className={styles.controls}>
        <h2 id="local-ai-title">Run AI at home</h2>
        <p className={styles.intro}>See how fast your build writes with a local language model, and what the electricity costs.</p>

        <Choice legend="Model" name="ai-model" value={model.id} onChange={setModelId}
          options={models.map(({ id, name }) => ({ value: id, label: name }))} />
        <Choice legend="Precision" name="ai-precision" value={precision} onChange={setPrecision}
          options={PRECISIONS.map(({ id, name, hint }) => ({ value: id, label: name, hint }))} />
        <Choice legend="Where the model runs" name="ai-mode" value={mode} onChange={setMode}
          options={MODES.map(({ id, name, hint }) => ({ value: id, label: name, hint }))} />

        {mode === "split" && vram && (
          <div className={styles.slider}>
            <label htmlFor="ai-share">Share of the model in VRAM</label>
            <output htmlFor="ai-share">{Math.round(result.share * 100)}%</output>
            <input id="ai-share" type="range" min={0} max={Math.floor(result.maxShare * 100)} step={1}
              value={Math.floor(result.share * 100)}
              onChange={(event) => {
                const value = Number(event.target.value);
                // At the end of the track, keep following the most that fits.
                setShare(value >= Math.floor(result.maxShare * 100) ? null : value / 100);
              }} />
            <small>
              {result.maxShare < 1
                ? `Your card holds ${Math.floor(result.maxShare * 100)}% of this model at most.`
                : "The whole model fits. Lower it to keep VRAM for something else."}
            </small>
          </div>
        )}

        <div className={styles.fields}>
          <label>
            Context
            <select value={context} onChange={(event) => setContext(Number(event.target.value))}>
              {contexts.map((size) => <option key={size} value={size}>{size.toLocaleString("en")} tokens</option>)}
            </select>
          </label>
          <label>
            Electricity, € per kWh
            <input type="text" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
          </label>
        </div>
      </div>

      <div className={styles.result}>
        <div aria-live="polite">
          {problem ? <p className={styles.problem}>{problem}</p> : (
            <>
              <p className={styles.speed}>{model.active < 1 && "Up to "}<strong>~{speed(result.tokensPerSecond)}</strong> tokens per second</p>
              {cost != null && (
                <p className={styles.cost}>
                  About €{cost.toFixed(2)} of electricity per million tokens, at {Math.round(result.watts)} W
                </p>
              )}
            </>
          )}
        </div>

        <div className={styles.bars}>
          {vram && <Bar label="VRAM" used={result.inVram} capacity={vram.capacity} />}
          {memory && <Bar label={`RAM, ${sticks} × ${stickSize} GB`} used={result.inRam} capacity={memory.capacity} />}
        </div>

        <details>
          <summary>How this is estimated</summary>
          <p>
            To write a token, the PC reads the whole model once. Speed is the memory bandwidth divided by the size of the
            model, with 60% of the bandwidth reached in practice. It is an estimate for one user, not a benchmark.
          </p>
          <p>
            The graphics card sets the speed in VRAM. In RAM, it is the slower of the processor and the sticks, and one stick
            halves the bandwidth of a dual channel processor. The motherboard is not part of the calculation.
          </p>
          {model.active < 1 && (
            <p>
              This model is a mixture of experts: it only reads {Math.round(model.active * 100)}% of its weights for each
              token. Its real speed is lower than this figure, because choosing the experts takes time too.
            </p>
          )}
          <p>1 GB of VRAM and 4 GB of RAM are kept for the system. Reading a long prompt takes extra time.</p>
        </details>
      </div>
    </section>
  );
}
