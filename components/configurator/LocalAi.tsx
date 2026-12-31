"use client";

import { useState, type ReactNode, type RefObject } from "react";
import type { Counts, Part } from "@/lib/configurator";
import {
  cardPace, COMFORTABLE, compactContext, contextsOf, costPerMillion, DEFAULTS, estimate, expertsInRam, KWH_PRICE, PRECISIONS,
  promptSpeed, ramBandwidth, RESERVED, suggest, type Mode, type Model,
} from "@/lib/localAi";
import ModelShelf, { type ModelOption } from "./ModelShelf";
import styles from "./Configurator.module.css";

const MODES: { id: Mode; name: string; hint: string }[] = [
  { id: "vram", name: "VRAM", hint: "Fastest, if it all fits" },
  { id: "split", name: "VRAM + RAM", hint: "Runs bigger models" },
  { id: "ram", name: "RAM", hint: "Leaves the graphics card free" },
];

/** Speed measured with llama.cpp as the context fills up. */
const FULL_TEST = "https://github.com/ggml-org/llama.cpp/tree/master/benches";
const SPARSE_TEST = "https://dev.to/engine7/35b-into-a-32g-card-qwen4-35b-a3b-local-deployment-on-rtx-5090-197-tokenss-3enn";
/** What to do with multi-token prediction, from the published tests of the model. */
const MTP_ADVICE = {
  positive: "Recommended: most published tests of this model write faster with it.",
  mixed: "Worth a try: the published tests of this model disagree.",
  negative: "Not recommended: most published tests of this model write slower with it.",
  untested: "Worth a try: no published test of this model was found.",
};

const COMPACT_CHANGE = { fits: " Enough for this model to fit.", vram: " Enough to hold the whole model in VRAM, which is faster." };
/** Quality with the context in 8 bits. */
const COMPACT_TEST = "https://localbench.substack.com/p/kv-cache-quantization-benchmark";

/** About 500 words a page, and 4 tokens for 3 words. */
const FIVE_PAGES = 3333;
const seconds = (value: number) => (value < 1 ? "under 1 s" : `~${Math.round(value)} s`);

const gb = (value: number) => `${value.toFixed(value >= 0.05 && value < 10 ? 1 : 0)} GB`;
const speed = (value: number) => (value < 10 ? value.toFixed(1) : String(Math.round(value)));

/** What the speed feels like. People read about 5 tokens per second. */
const feel = (value: number) =>
  value >= COMFORTABLE ? "Faster than you can read" : value >= 4 ? "About as fast as you read" : "Slower than you can read";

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

export default function LocalAi({ models, gpu, cpu, ram, bridge, counts, limits, linked, linkable, on, heading }: {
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
  /** The PC is on. When it is off, the choices are kept for the next time. */
  on: boolean;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  // No model until the visitor chooses one: the suggestion follows the build.
  const [modelId, setModelId] = useState<string | null>(null);
  const [precision, setPrecision] = useState(DEFAULTS.precision);
  const [wantedContext, setContext] = useState(DEFAULTS.context);
  const [mode, setMode] = useState(DEFAULTS.mode);
  const [share, setShare] = useState(DEFAULTS.share);
  const [price, setPrice] = useState(String(KWH_PRICE));

  const vram = gpu?.vram ? { ...gpu.vram, pace: cardPace(gpu.vram.architecture, gpu.vram.type) } : null;
  const stickSize = ram?.stick.capacity;
  // Only one processor counts for the speed: llama.cpp gains little from a second one without tuning.
  // https://github.com/ggml-org/llama.cpp/discussions/11733
  const memory = ram && stickSize && cpu?.memoryBandwidth
    ? { capacity: stickSize * counts.ram, bandwidth: ramBandwidth(cpu.memoryBandwidth, counts.ram / counts.cpu, ram.stick.speed) }
    : null;
  const hardware = {
    vram, cards: counts.gpu, linked, ram: memory,
    gpuWatts: gpu?.watts ?? 0, otherWatts: (cpu?.watts ?? 0) * counts.cpu + (bridge?.watts ?? 0),
  };
  const model = models.find(({ id }) => id === modelId) ?? suggest(models, hardware);
  const contexts = contextsOf(model);
  const contextFor = (item: Model) => contextsOf(item).findLast((size) => size <= wantedContext) ?? contextsOf(item)[0];
  const setup = (item: Model) => ({ ...hardware, model: item, precision, context: contextFor(item), mode, share });
  const run = (item: Model) => estimate(setup(item));
  const result = run(model);
  const describe = (item: Model): ModelOption => {
    const { missing, tokensPerSecond, share: held, inVram, inRam } = run(item);
    const lacking = missing.vram + missing.ram;
    const unknown = (held > 0 && !vram) || (held < 1 && !memory);
    return {
      model: item, checked: item === model,
      room: { vram: inVram - missing.vram, ram: inRam - missing.ram, missing: lacking },
      summary: unknown ? undefined : lacking > 0 ? `${gb(lacking)} short` : `~${speed(tokensPerSecond)} tokens/s`,
      tone: lacking > 0 ? "misfit" : tokensPerSecond >= COMFORTABLE ? "good" : "slow",
    };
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
  else if (result.missing.vram > 0) problem = `This model needs ${gb(result.missing.vram)} more VRAM. ${counts.gpu < limits.gpu ? "Add graphics cards, or try" : "Try"} VRAM + RAM, a smaller model or context, or a lower precision.`;
  else if (result.missing.ram > 0) problem = `This model needs ${gb(result.missing.ram)} more RAM. ${counts.ram < limits.ram ? "Add memory sticks, or try a" : "Try a"} smaller model or context, or a lower precision.`;

  const kwh = Number(price.replace(",", "."));
  const cost = !problem && price.trim() && kwh >= 0 ? costPerMillion(result, kwh) : null;

  const { missing } = result;
  const used = [
    { at: "gpu", name: "VRAM", size: result.inVram, capacity: vram && vram.capacity * counts.gpu, over: missing.vram > 0, reserved: RESERVED.vram * counts.gpu },
    { at: "ram", name: "RAM", size: result.inRam, capacity: memory?.capacity, over: missing.ram > 0, reserved: RESERVED.ram },
  ].flatMap(({ size, capacity, ...item }) => (capacity ? { ...item, size, capacity, text: `${gb(size).replace(" GB", "")} of ${capacity} GB` } : []));

  const reading = vram && result.share === 1 ? promptSpeed(model, vram) : null;

  const compact = compactContext(setup(model));
  const profiles = [ram?.facts.xmp && "XMP", ram?.facts.expo && "EXPO"].filter(Boolean).join(" or ");
  const boosts = [
    model.mtp && {
      name: "MTP", what: "to guess a few tokens ahead",
      advice: `${MTP_ADVICE[model.mtpAdvice ?? "untested"]} It is a setting of the software, and is not counted in the speed.`,
    },
    compact && {
      name: "Compressed context", what: "in 8 bits instead of 16",
      advice: `${compact.change ? "Recommended" : "Worth a try"}: takes up to ${gb(compact.saved)} less memory.${compact.change ? COMPACT_CHANGE[compact.change] : ""} The answers can lose a little quality, depending on the model.`,
    },
    expertsInRam(setup(model)) && {
      name: "Experts in RAM", what: "and the rest in VRAM",
      advice: "Recommended: the graphics card keeps the parts that every token needs. Recent versions of llama.cpp do it on their own.",
    },
    profiles && memory && result.share < 1 && !missing.ram && {
      name: `${profiles} profile`, what: "for faster memory",
      advice: `Recommended: turn it on in the BIOS of the motherboard. Without it, the memory often runs below its ${ram?.stick.speed ? `${ram.stick.speed} MT/s` : "rated speed"}.`,
    },
  ].filter((item) => !!item);

  const { together } = result;
  let teamwork = "The graphics cards take turns: they add memory, not speed.";
  if (together > 1) {
    teamwork = `${together < counts.gpu ? `${together} of the ${counts.gpu}` : together} graphics cards work together`
      + (bridge ? ", linked by the PCIe switch." : together > linked ? ` across two processors.${linkable ? " A PCIe switch would link them directly." : ""}` : ".");
  } else if (result.holding === 1) {
    teamwork = result.share < 1 ? "Only one graphics card is used." : "One graphics card is enough: sharing this model would not make it faster.";
  }

  if (!on) return null;

  return (
    <>
      {/* the same values are written in the settings */}
      <div className={styles.marks} aria-hidden>
        {used.map(({ at, text, size, over }) => (
          <span key={at} className={styles.memory} data-at={at} data-in={at === "gpu" ? "vram" : "ram"} data-over={over || undefined} data-empty={!size || undefined}>
            <span>{text}</span>
          </span>
        ))}
      </div>

      <div className={styles.results} data-covers>
        <div className={styles.speed} data-covers aria-live="polite">
          {problem ? <p className={styles.problem}>{problem}</p> : (
            <>
              <p className={styles.figure}>
                <strong>~{speed(result.tokensPerSecond)}</strong> tokens per second
              </p>
              <p>{feel(result.tokensPerSecond)}, with {model.name}</p>
            </>
          )}
        </div>
        <div className={styles.details}>
          {!problem && (
            <dl>
              <div><dt>Once the context is full</dt><dd>~{speed(result.tokensPerSecondWhenFull)} tokens/s</dd></div>
              {reading && <div><dt>To read 5 pages</dt><dd>{seconds(FIVE_PAGES / reading)}</dd></div>}
              {cost != null && <div><dt>Electricity</dt><dd>${cost.toFixed(2)} per million tokens</dd></div>}
            </dl>
          )}
          {boosts.length > 0 && (
            <section aria-labelledby="ai-boosts">
              <h4 id="ai-boosts">Available optimizations</h4>
              <ul>
                {boosts.map(({ name, what, advice }, index) => (
                  <li key={name}>
                    <button type="button" popoverTarget={`ai-boost-${index}`}>{name}</button>
                    <div id={`ai-boost-${index}`} popover="auto" className={styles.method}>
                      <h4>{name}, {what}</h4>
                      <p>{advice}</p>
                      <button type="button" className={styles.primary} popoverTarget={`ai-boost-${index}`} popoverTargetAction="hide">Close</button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <button type="button" className={styles.link} popoverTarget="ai-method">How is this estimated?</button>
        <div id="ai-method" popover="auto" className={styles.method}>
          <h4>How this is estimated</h4>
          <p>
            To write a token, the PC reads the whole model once, so the speed mostly depends on the memory bandwidth.
            {result.share > 0 && vram && ` This graphics card is counted at ${Math.round(vram.pace.efficiency * 100)}% of its bandwidth${vram.pace.dense && model.active === 1 ? `, plus ${vram.pace.dense} ms per layer` : ""}.`}
            {result.share < 1 && " The RAM is counted at 60% of its bandwidth."}{" "}
            These values come from tests published
            for <a href="https://github.com/ggml-org/llama.cpp/discussions/15013" target="_blank" rel="noreferrer">NVIDIA</a> and <a href="https://github.com/ggml-org/llama.cpp/discussions/15021" target="_blank" rel="noreferrer">AMD</a> cards,
            or are an average when a card has no close test. It is an estimate for one user, not a benchmark.
          </p>
          <p>
            The graphics card sets the speed in VRAM. In RAM, it is the slower of the processor and the sticks. The
            processor reads several sticks at once, such as 2 in a desktop PC and 8 in a server, so missing sticks slow it
            down. Four sticks in a desktop PC also run slower: the official speed of the processor is counted, when it is
            known.
            {counts.gpu === 1 && " The motherboard does not change this speed."}
          </p>
          <p>
            This is the speed of a short conversation. For each token, the PC also reads {model.reread < 1
              ? "about a third of the text it keeps in mind, as this model picks the passages it needs"
              : "all the text it keeps in mind"}. So it slows down as the context fills up.
            In <a href={model.reread < 1 ? SPARSE_TEST : FULL_TEST} target="_blank" rel="noreferrer">llama.cpp tests</a>, the
            drop is close to this estimate. Some models only reach their longest context with a setting such as YaRN.
          </p>
          {model.active < 1 && (
            <p>
              This model is a mixture of experts: it only reads {Math.round(model.active * 100)}% of its weights for each
              token, and is counted with {result.share > 0 && vram ? vram.pace.experts : 0.1} ms per layer to choose its
              experts. This time comes from <a href="https://github.com/lifeidle/qwen4-35b-a3b-benchmarks" target="_blank" rel="noreferrer">published
              tests</a>, where it changes a lot with the software. Older NVIDIA cards and AMD cards have few of them, so
              their speed is less certain.
            </p>
          )}
          {model.mtp && (
            <p>
              This model has MTP, or multi-token prediction: it guesses a few tokens ahead, then checks them all at once.
              The gain is not counted here, as it changes with the graphics card, the text and the settings. It is often
              higher for code than for prose, and can turn into a loss when a part of the model is in RAM.
            </p>
          )}
          {compact && (
            <p>
              The context is counted in 16 bits, the usual setting. In 8 bits, it takes about half of the memory. In
              a <a href={COMPACT_TEST} target="_blank" rel="noreferrer">published test</a>, this changed the answers of
              Qwen3.6 very little, and those of Gemma 4 more. Not every software can do it with every model.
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
          <p>1 GB of VRAM per graphics card and 4 GB of RAM are kept for the system.</p>
          <p>
            Before it answers, the PC reads your text, which mostly depends on the computing power of the graphics card.
            {reading
              ? ` This one should read about ${Number(reading.toPrecision(2)).toLocaleString("en")} tokens per second, and slow down with very long texts.`
              : " This time is only estimated when the whole model is in VRAM, on a card close to a published test."}
          </p>
          <button type="button" className={styles.primary} popoverTarget="ai-method" popoverTargetAction="hide">Close</button>
        </div>
        </div>
      </div>

      <div className={`${styles.side} ${styles.tuning}`} data-covers>
        <div className={`${styles.note} ${styles.settings}`} role="group" aria-label="Settings">
          <Segments legend="Precision" name="ai-precision" options={PRECISIONS} value={precision} onChange={setPrecision} />
          <Segments legend="Runs in" name="ai-mode" options={MODES} value={mode} onChange={setMode} />

          <div className={styles.field}>
            <label htmlFor="ai-share">Model in VRAM: {vram && missing.vram > 0
              ? <output className={styles.over}>{gb(missing.vram)} too big</output>
              : <output>{Math.floor(result.share * 100)}%</output>}</label>
            <input id="ai-share" type="range" min={0} max={mode === "split" ? Math.floor(result.maxShare * 100) : 100} step={1}
              disabled={mode !== "split" || !vram} value={Math.floor(result.share * 100)}
              onChange={(event) => {
                const value = Number(event.target.value);
                // At the end of the track, keep following the most that fits.
                setShare(value >= Math.floor(result.maxShare * 100) ? null : value / 100);
              }} />
            <div className={styles.usage}>
              {used.map(({ name, text, size, capacity, over, reserved }) => (
                <small key={name} className={over ? styles.over : undefined}>
                  {/* the model can be too big although it is under the capacity */}
                  {name} {text}{over && size <= capacity && ` (${reserved} GB kept for the system)`}
                </small>
              ))}
            </div>
            {counts.gpu > 1 && result.share > 0 && <small>{teamwork}</small>}
          </div>

          <div className={styles.field}>
            <label htmlFor="ai-context">Context</label>
            <select id="ai-context" aria-describedby="ai-context-hint" value={contextFor(model)} onChange={(event) => setContext(Number(event.target.value))}>
              {contexts.map((size) => <option key={size} value={size}>{size.toLocaleString("en")}</option>)}
            </select>
            <small id="ai-context-hint">Tokens kept in mind</small>
          </div>

          <div className={styles.field}>
            <label htmlFor="ai-price">$ per kWh</label>
            <input id="ai-price" type="text" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
          </div>
        </div>
      </div>

      <ModelShelf heading={heading} title={<>Pick the <span>model</span></>} options={models.map(describe)} onChoose={setModelId} />
    </>
  );
}
