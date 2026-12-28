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

/** Bytes per weight, measured on GGUF files. Used when WordPress does not give the size of the file. */
export const PRECISIONS = [
  { id: "q4", name: "Q4", hint: "smallest", bytes: 0.605 },
  { id: "q8", name: "Q8", hint: "more precise", bytes: 1.063 },
  { id: "fp16", name: "FP16", hint: "original", bytes: 2 },
] as const;
export type Precision = (typeof PRECISIONS)[number]["id"];

export type Model = {
  id: string;
  name: string;
  /** Size of the weights in GB, per precision. */
  sizes: Record<Precision, number>;
  /** Share of the weights read for each token: 1, or less for a mixture of experts. */
  active: number;
  /** Bytes kept per token of context. */
  cache: number;
  maxContext: number | null;
};

/** WordPress entries to models, smallest first. An entry that lacks a required number is left out. */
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

/** Context sizes a model accepts. */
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
  /** Most of the model that fits in VRAM, from 0 to 1. */
  maxShare: number;
  share: number;
  /** GB missing per memory. The model cannot run when one is above 0. */
  missing: { vram: number; ram: number };
  tokensPerSecond: number;
  watts: number;
};

export function estimate({ model, precision, context, mode, share, vram, ram, gpuWatts, cpuWatts }: {
  model: Model;
  precision: Precision;
  context: number;
  mode: Mode;
  /** Wanted share of the model in VRAM, or null for as much as possible. Only used by "split". */
  share: number | null;
  vram: Memory | null;
  ram: Memory | null;
  gpuWatts: number;
  cpuWatts: number;
}): Estimate {
  const weights = model.sizes[precision];
  const read = weights * model.active;
  const needed = weights + (model.cache * context) / 1e9;
  const vramFree = Math.max(0, (vram?.capacity ?? 0) - RESERVED.vram);
  const ramFree = Math.max(0, (ram?.capacity ?? 0) - RESERVED.ram);
  const maxShare = Math.min(1, vramFree / needed);
  const used = mode === "vram" ? 1 : mode === "ram" ? 0 : Math.min(share ?? 1, maxShare);

  const inVram = needed * used, inRam = needed - inVram;
  const gpuTime = used > 0 && vram ? (read * used) / (vram.bandwidth * EFFICIENCY) : 0;
  const ramTime = used < 1 && ram ? (read * (1 - used)) / (ram.bandwidth * EFFICIENCY) : 0;
  const time = gpuTime + ramTime;

  return {
    needed, inVram, inRam, maxShare, share: used,
    missing: { vram: Math.max(0, inVram - vramFree - 1e-9), ram: Math.max(0, inRam - ramFree) },
    tokensPerSecond: time ? 1 / time : 0,
    // The card only draws full power while it is computing.
    watts: BASE_WATTS + cpuWatts + (time ? gpuWatts * (gpuTime / time) : 0),
  };
}

/** Electricity for a million generated tokens, in the currency of `pricePerKwh`. */
export const costPerMillion = ({ watts, tokensPerSecond }: Estimate, pricePerKwh: number) =>
  ((watts / 1000) * pricePerKwh * 1e6) / (tokensPerSecond * 3600);
