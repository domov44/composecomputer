"use client";

import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Counts, Part } from "@/lib/configurator";
import { contextsOf, costPerMillion, estimate, PRECISIONS, ramBandwidth, type Mode, type Model, type Precision } from "@/lib/localAi";
import styles from "./Configurator.module.css";

const MODES: { id: Mode; name: string; hint: string }[] = [
  { id: "vram", name: "VRAM", hint: "Fastest, if it all fits" },
  { id: "split", name: "VRAM + RAM", hint: "Runs bigger models" },
  { id: "ram", name: "RAM", hint: "Leaves the graphics card free" },
];

const gb = (value: number) => `${value.toFixed(value >= 0.05 && value < 10 ? 1 : 0)} GB`;
const speed = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));

/** What the speed feels like. People read about 5 tokens per second. */
const feel = (value: number) =>
  value >= 12 ? "Faster than you can read" : value >= 4 ? "About as fast as you read" : "Slower than you can read";

function Segments<V extends string>({ legend, name, options, value, onChange }: {
  legend: string;
  name: string;
  options: readonly { id: V; name: string; hint: string }[];
  value: V;
  onChange: (value: V) => void;
}) {
  return (
    <div className={styles.field}>
      <fieldset className={styles.segments}>
        <legend>{legend}</legend>
        {options.map((option) => (
          <label key={option.id}>
            <input type="radio" name={name} checked={option.id === value} onChange={() => onChange(option.id)} />
            <span>{option.name}</span>
          </label>
        ))}
      </fieldset>
      <small>{options.find(({ id }) => id === value)?.hint}</small>
    </div>
  );
}

export default function LocalAi({ models, gpu, cpu, ram, bridge, counts, limits, linked, linkable, sky }: {
  /** Smallest first, at least one. */
  models: Model[];
  gpu?: Part;
  cpu?: Part;
  ram?: Part;
  /** PCIe switch. */
  bridge?: Part;
  counts: Counts;
  limits: Counts;
  /** Graphics cards that exchange data without going from one processor to another. */
  linked: number;
  /** A PCIe switch is made for the motherboard, but not in the build. */
  linkable: boolean;
  sky: HTMLElement | null;
}) {
  const [modelId, setModelId] = useState(models[Math.floor(models.length / 2)].id);
  const [precision, setPrecision] = useState<Precision>("q4");
  const [wantedContext, setContext] = useState<number>(8192);
  const [mode, setMode] = useState<Mode>("split");
  const [share, setShare] = useState<number | null>(null);
  const [price, setPrice] = useState("0.18");

  const model = models.find(({ id }) => id === modelId) ?? models[0];
  const contexts = contextsOf(model);
  const contextFor = (item: Model) => contextsOf(item).findLast((size) => size <= wantedContext) ?? contextsOf(item)[0];
  const vram = gpu?.vram ?? null;
  const stickSize = ram?.stick.capacity;
  // Only one processor counts for the speed: llama.cpp gains little from a second one without tuning.
  // https://github.com/ggml-org/llama.cpp/discussions/11733
  const memory = ram && stickSize && cpu?.memoryBandwidth
    ? { capacity: stickSize * counts.ram, bandwidth: ramBandwidth(cpu.memoryBandwidth, counts.ram / counts.cpu, ram.stick.speed) }
    : null;
  const run = (item: Model) => estimate({
    model: item, precision, context: contextFor(item), mode, share, vram, cards: counts.gpu, linked, ram: memory,
    gpuWatts: gpu?.watts ?? 0, otherWatts: (cpu?.watts ?? 0) * counts.cpu + (bridge?.watts ?? 0),
  });
  const result = run(model);
  const summary = (item: Model) => {
    const { missing, tokensPerSecond, share: inVram } = run(item);
    if ((inVram > 0 && !vram) || (inVram < 1 && !memory)) return undefined;
    return missing.vram > 0 || missing.ram > 0 ? "Does not fit" : `~${speed(tokensPerSecond)} tokens/s`;
  };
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
  else if (result.missing.vram > 0) problem = `This model needs ${gb(result.missing.vram)} more VRAM. ${counts.gpu < limits.gpu ? "Add graphics cards, or try" : "Try"} VRAM + RAM, a smaller model or a lower precision.`;
  else if (result.missing.ram > 0) problem = `This model needs ${gb(result.missing.ram)} more RAM. ${counts.ram < limits.ram ? "Add memory sticks, or try a" : "Try a"} smaller model or a lower precision.`;

  const kwh = Number(price.replace(",", "."));
  const cost = !problem && price.trim() && kwh >= 0 ? costPerMillion(result, kwh) : null;

  const used = [
    vram && `VRAM ${gb(result.inVram)} of ${vram.capacity * counts.gpu} GB`,
    memory && `RAM ${gb(result.inRam)} of ${memory.capacity} GB`,
  ].filter(Boolean).join(", ");

  const { together } = result;
  let teamwork = "The graphics cards take turns: they add memory, not speed.";
  if (together > 1) {
    teamwork = `${together < counts.gpu ? `${together} of the ${counts.gpu}` : together} graphics cards work together`
      + (bridge ? ", linked by the PCIe switch." : together > linked ? ` across two processors.${linkable ? " A PCIe switch would link them directly." : ""}` : ".");
  } else if (result.holding === 1) {
    teamwork = result.share < 1 ? "Only one graphics card is used." : "One graphics card is enough: sharing this model would not make it faster.";
  }

  return (
    <>
      <fieldset className={styles.cards} data-models>
        <legend className={styles.srOnly}>Model</legend>
        {models.map((item) => (
          <label key={item.id} className={styles.card}>
            <input type="radio" name="ai-model" checked={item === model} onChange={() => setModelId(item.id)} />
            <span className={styles.name}>{item.name}</span>
            <small>{summary(item)}</small>
          </label>
        ))}
      </fieldset>

      <div className={styles.settings}>
        <Segments legend="Precision" name="ai-precision" options={PRECISIONS} value={precision} onChange={setPrecision} />
        <Segments legend="Runs in" name="ai-mode" options={MODES} value={mode} onChange={setMode} />

        <div className={styles.field}>
          <label htmlFor="ai-share">Model in VRAM: <output>{Math.floor(result.share * 100)}%</output></label>
          <input id="ai-share" type="range" min={0} max={mode === "split" ? Math.floor(result.maxShare * 100) : 100} step={1}
            disabled={mode !== "split" || !vram} value={Math.floor(result.share * 100)}
            onChange={(event) => {
              const value = Number(event.target.value);
              // At the end of the track, keep following the most that fits.
              setShare(value >= Math.floor(result.maxShare * 100) ? null : value / 100);
            }} />
          <small>{used}</small>
          {counts.gpu > 1 && result.share > 0 && <small>{teamwork}</small>}
        </div>

        <div className={styles.field}>
          <label htmlFor="ai-context">Context</label>
          <select id="ai-context" value={contextFor(model)} onChange={(event) => setContext(Number(event.target.value))}>
            {contexts.map((size) => <option key={size} value={size}>{size.toLocaleString("en")} tokens</option>)}
          </select>
          <small>Text it can keep in mind</small>
        </div>

        <div className={styles.field}>
          <label htmlFor="ai-price">Power, $ per kWh</label>
          <input id="ai-price" type="text" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
          <small>{cost != null && `$${cost.toFixed(2)} per million tokens`}</small>
        </div>
      </div>

      {sky && createPortal(
        <>
          <div aria-live="polite">
            {problem ? <p className={styles.problem}>{problem}</p> : (
              <>
                <p className={styles.figure}>
                  {model.active < 1 && "Up to "}<strong>~{speed(result.tokensPerSecond)}</strong> tokens per second
                </p>
                <p>{feel(result.tokensPerSecond)}, with {model.name}</p>
              </>
            )}
          </div>
          <button type="button" className={styles.link} popoverTarget="ai-method">How is this estimated?</button>
          <div id="ai-method" popover="auto" className={styles.method}>
            <h4>How this is estimated</h4>
            <p>
              To write a token, the PC reads the whole model once. Speed is the memory bandwidth divided by the size of the
              model, with 60% of the bandwidth reached in practice. It is an estimate for one user, not a benchmark.
            </p>
            <p>
              The graphics card sets the speed in VRAM. In RAM, it is the slower of the processor and the sticks, and one
              stick halves the bandwidth of a dual channel processor.
              {counts.gpu === 1 && " The motherboard does not change this speed."}
            </p>
            {model.active < 1 && (
              <p>
                This model is a mixture of experts: it only reads {Math.round(model.active * 100)}% of its weights for each
                token. Its real speed is lower than this figure, because choosing the experts takes time too.
              </p>
            )}
            {counts.gpu > 1 && (
              <p>
                When the whole model is in VRAM, several graphics cards each compute a part of every layer, then put their
                results together. This takes about 0.07 ms per layer on the same processor or behind a PCIe switch, and
                0.16 ms from one processor to another. These times come from tests
                with <a href="https://youtu.be/qSoYqb4d2bg" target="_blank" rel="noreferrer">V100 cards</a> and
                with <a href="https://github.com/noonghunna/club-3090/discussions/773" target="_blank" rel="noreferrer">RTX 3090 cards</a>.
                The gain of the switch is worked out from them: it was not measured. It needs software that shares every
                layer, such as vLLM.
              </p>
            )}
            {counts.cpu > 1 && <p>A second processor adds room for memory. Its bandwidth is not counted: without tuning, it brings little speed.</p>}
            <p>1 GB of VRAM per graphics card and 4 GB of RAM are kept for the system. Reading a long prompt takes extra time.</p>
            <button type="button" className={styles.primary} popoverTarget="ai-method" popoverTargetAction="hide">Close</button>
          </div>
        </>,
        sky,
      )}
    </>
  );
}
