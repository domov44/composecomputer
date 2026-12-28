import type { AiModelEntry } from "./requests/aiModel";

/*
 * Speed of a local language model, for one user.
 * Writing one token reads the weights once, so the time per token is the size of the weights divided by the memory
 * bandwidth. When a model is split, the time spent in each memory adds up. A mixture of experts only reads its active
 * weights: its real speed is lower than this, because choosing the experts takes time too.
 */

/* Share of the theoretical bandwidth reached in practice. A rough average, to be tuned with real benchmarks. */
const EFFICIENCY = 0.6;
/* GB taken by the runtime in VRAM, and by the system in RAM. */
const RESERVED = { vram: 1, ram: 4 };
/* Watts for the rest of the PC: motherboard, drives, fans, losses. */
const BASE_WATTS = 50;
/*
 * Milliseconds that cards sharing every layer take to put their results together, per layer. Fitted on V100 cards with a
 * 27B model of 64 layers in Q4: 28 tokens/s with one card, 45 with two on the same processor, 53 with four on two
 * processors (https://youtu.be/qSoYqb4d2bg). Four cards that talk directly take 0.06 to 0.1 ms
 * (https://github.com/noonghunna/club-3090/discussions/773), so cards behind a PCIe switch count as direct. No test with
 * and without a switch was found.
 */
const SYNC = { direct: 0.07, acrossProcessors: 0.155 };

/** Bytes per weight, measured on GGUF files. Used when WordPress does not give the size of the file. */
export const PRECISIONS = [
  { id: "q4", name: "Q4", hint: "Small loss of quality", bytes: 0.605 },
  { id: "q8", name: "Q8", hint: "Close to the original", bytes: 1.063 },
  { id: "fp16", name: "FP16", hint: "Original quality", bytes: 2 },
] as const;
export type Precision = (typeof PRECISIONS)[number]["id"];

export type Model = {
  id: string;
  name: string;
  /** Size of the weights in GB, per precision. */
  sizes: Record<Precision, number>;
  /** Share of the weights read for each token: 1, or less for a mixture of experts. */
  active: number;
  layers: number;
  /** Bytes kept per token of context. */
  cache: number;
  maxContext: number | null;
};

export function toModels(entries: AiModelEntry[]): Model[] {
  return entries
    .flatMap(({ slug, title, aiModelSpecs: specs }) => {
      const billions = specs?.aiModelParametersB;
      if (!specs || !billions || !specs.aiModelLayers || !specs.aiModelKvHeads || !specs.aiModelHeadDim) return [];
      const experts = specs.aiModelArchitecture?.includes("moe");
      if (experts && !specs.aiModelActiveParametersB) return [];

      const files = { q4: specs.aiModelQ4SizeGb, q8: specs.aiModelQ8SizeGb, fp16: specs.aiModelFp16SizeGb };
      const sizes = Object.fromEntries(
        PRECISIONS.map(({ id, bytes }) => [id, files[id] || billions * bytes]),
      ) as Model["sizes"];

      return {
        billions,
        model: {
          id: slug,
          name: title,
          sizes,
          active: experts ? Math.min(1, specs.aiModelActiveParametersB! / billions) : 1,
          layers: specs.aiModelLayers,
          // A key and a value, 2 bytes each, for every layer.
          cache: 2 * specs.aiModelLayers * specs.aiModelKvHeads * specs.aiModelHeadDim * 2,
          maxContext: specs.aiModelMaxContext || null,
        },
      };
    })
    .sort((a, b) => a.billions - b.billions)
    .map(({ model }) => model);
}

const CONTEXTS = [4096, 8192, 32768];

export function contextsOf({ maxContext }: Model) {
  if (!maxContext) return CONTEXTS;
  const sizes = CONTEXTS.filter((size) => size <= maxContext);
  return sizes.length ? sizes : [maxContext];
}

/**
 * RAM bandwidth in GB/s. One stick uses one channel, and a channel runs at the slower of the processor and the stick:
 * a DDR5 channel moves 8 bytes per transfer.
 */
export function ramBandwidth(cpu: { total: number; channels: number }, sticks: number, speed: number | null) {
  const channel = cpu.total / cpu.channels;
  return Math.min(channel, speed ? (speed * 8) / 1000 : channel) * Math.min(sticks, cpu.channels);
}

/** vram: graphics card only. split: the card first, the rest in RAM. ram: processor only. */
export type Mode = "vram" | "split" | "ram";
type Memory = { capacity: number; bandwidth: number };

export type Estimate = {
  /** GB, weights and context together. */
  needed: number;
  inVram: number;
  inRam: number;
  maxShare: number;
  share: number;
  /** GB missing per memory. The model cannot run when one is above 0. */
  missing: { vram: number; ram: number };
  /** Graphics cards that hold a part of the model, and those that compute at the same time. */
  holding: number;
  together: number;
  tokensPerSecond: number;
  watts: number;
};

export function estimate({ model, precision, context, mode, share, vram, cards = 1, linked = 1, ram, gpuWatts, otherWatts }: {
  model: Model;
  precision: Precision;
  context: number;
  mode: Mode;
  /** Wanted share of the model in VRAM, or null for as much as possible. Only used by "split". */
  share: number | null;
  /** One graphics card. */
  vram: Memory | null;
  cards?: number;
  /** Cards that exchange data without going from one processor to another. */
  linked?: number;
  ram: Memory | null;
  /** One graphics card. */
  gpuWatts: number;
  /** Processors and PCIe switch. */
  otherWatts: number;
}): Estimate {
  const weights = model.sizes[precision];
  const read = weights * model.active;
  const needed = weights + (model.cache * context) / 1e9;
  const cardFree = Math.max(0, (vram?.capacity ?? 0) - RESERVED.vram);
  const vramFree = cardFree * cards;
  const ramFree = Math.max(0, (ram?.capacity ?? 0) - RESERVED.ram);
  const maxShare = Math.min(1, vramFree / needed);
  const used = mode === "vram" ? 1 : mode === "ram" ? 0 : Math.min(share ?? 1, maxShare);

  const inVram = needed * used, inRam = needed - inVram;
  // Cards that hold different layers take turns: they add memory, not speed.
  const alone = used > 0 && vram ? (read * used) / (vram.bandwidth * EFFICIENCY) : 0;
  let gpuTime = alone, together = 1;
  /*
   * Cards that hold a share of every layer work at the same time (tensor parallelism). Software for it, such as vLLM,
   * keeps the whole model in VRAM, and splits the attention heads evenly: with three cards, only two can do it.
   */
  for (let team = 2; team <= cards && used === 1; team *= 2) {
    const shared = alone / team + (model.layers * (team <= linked ? SYNC.direct : SYNC.acrossProcessors)) / 1000;
    if (needed <= cardFree * team && shared < gpuTime) [gpuTime, together] = [shared, team];
  }
  const ramTime = used < 1 && ram ? (read * (1 - used)) / (ram.bandwidth * EFFICIENCY) : 0;
  const time = gpuTime + ramTime;

  return {
    needed, inVram, inRam, maxShare, share: used, together,
    holding: Math.max(together, cardFree ? Math.min(cards, Math.ceil(inVram / cardFree)) : 0),
    missing: { vram: Math.max(0, inVram - vramFree - 1e-9), ram: Math.max(0, inRam - ramFree) },
    tokensPerSecond: time ? 1 / time : 0,
    // A card only draws full power while it is computing.
    watts: BASE_WATTS + otherWatts + (time ? gpuWatts * together * (gpuTime / time) : 0),
  };
}

/** Electricity for a million generated tokens, in the currency of `pricePerKwh`. */
export const costPerMillion = ({ watts, tokensPerSecond }: Estimate, pricePerKwh: number) =>
  ((watts / 1000) * pricePerKwh * 1e6) / (tokensPerSecond * 3600);
