import type { AiModelEntry } from "./requests/aiModel";

/*
 * Speed of a local language model, for one user.
 * Writing one token reads the weights once, so the time per token is the size of the weights divided by the memory
 * bandwidth. When a model is split, the time spent in each memory adds up. A mixture of experts only reads its active
 * weights, but it also needs time to choose its experts.
 *
 * Writing one token also reads all the text kept in the context, so the model slows down as the context fills up. With
 * 32,768 tokens in it, llama.cpp keeps 71% to 76% of its speed on a 7B model (81% here), and 49% to 57% on a mixture of
 * experts (57% to 64% here): https://github.com/ggml-org/llama.cpp/tree/master/benches (DGX Spark and M2 Ultra).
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
/*
 * Milliseconds that a mixture of experts takes to choose its experts, per layer. This is the value closest to 24
 * published tests, most of them listed in https://github.com/lifeidle/qwen4-35b-a3b-benchmarks. Recent NVIDIA cards take
 * 0.07 to 0.14 ms, but older and AMD cards 0.14 to 0.31 ms: a V100 writes 75 tokens/s with Qwen4 35B in Q4, 125 here.
 */
const CHOOSING = 0.1;
/*
 * Share of the context read again for each token by a model with sparse attention, which picks the passages it needs.
 * Measured with llama.cpp: 28% on an RTX 5090 with Qwen4 35B
 * (https://dev.to/engine7/35b-into-a-32g-card-qwen4-35b-a3b-local-deployment-on-rtx-5090-197-tokenss-3enn), 41% on a DGX
 * Spark with Mistral 5 Nano (https://dev.classmethod.jp/en/articles/dgx-spark-mistral-5-nano-first-touch/).
 */
const SPARSE = 1 / 3;
/* Tokens per second from which a model writes faster than people read. */
export const COMFORTABLE = 12;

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
  /** Layers computed for each token. */
  layers: number;
  /** Bytes kept per token of context. */
  cache: number;
  /** Share of the context read again for each token: 1, or less with sparse attention. */
  reread: number;
  maxContext: number | null;
};

export function toModels(entries: AiModelEntry[]): Model[] {
  return entries
    .flatMap(({ slug, title, aiModelSpecs: specs }) => {
      const billions = specs?.aiModelParametersB, layers = specs?.aiModelLayers;
      if (!specs || !billions || !layers) return [];
      // Without a value in WordPress: a key and a value, 2 bytes each, for every layer.
      const cache = specs.aiModelCacheBytes || 2 * layers * (specs.aiModelKvHeads ?? 0) * (specs.aiModelHeadDim ?? 0) * 2;
      if (!cache) return [];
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
          layers,
          cache,
          reread: specs.aiModelSparseAttention ? SPARSE : 1,
          maxContext: specs.aiModelMaxContext || null,
        },
      };
    })
    .sort((a, b) => a.billions - b.billions)
    .map(({ model }) => model);
}

/** Context sizes to choose from, in tokens: each one doubles, up to the most the model accepts. */
export function contextsOf({ maxContext }: Model) {
  const most = maxContext ?? 32768;
  const sizes: number[] = [];
  for (let size = 4096; size < most; size *= 2) sizes.push(size);
  return [...sizes, most];
}

/**
 * RAM bandwidth in GB/s. One stick uses one channel, and a channel runs at the slower of the processor and the stick:
 * a DDR5 channel moves 8 bytes per transfer. With more sticks than channels, the processor may run them all slower.
 */
export function ramBandwidth(cpu: { total: number; channels: number; twoPerChannel: number | null }, sticks: number, speed: number | null) {
  const limits = [speed, sticks > cpu.channels ? cpu.twoPerChannel : null].flatMap((mts) => (mts ? (mts * 8) / 1000 : []));
  return Math.min(cpu.total / cpu.channels, ...limits) * Math.min(sticks, cpu.channels);
}

/** vram: graphics card only. split: the card first, the rest in RAM. ram: processor only. */
export type Mode = "vram" | "split" | "ram";
/** What the visitor starts with. */
export const DEFAULTS: { precision: Precision; context: number; mode: Mode; share: number | null } =
  { precision: "q4", context: 8192, mode: "split", share: null };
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
  /** With an empty context, then with a full one. */
  tokensPerSecond: number;
  tokensPerSecondWhenFull: number;
  watts: number;
};

type Hardware = {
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
};

export function estimate({ model, precision, context, mode, share, vram, cards = 1, linked = 1, ram, gpuWatts, otherWatts }: {
  model: Model;
  precision: Precision;
  context: number;
  mode: Mode;
  /** Wanted share of the model in VRAM, or null for as much as possible. Only used by "split". */
  share: number | null;
} & Hardware): Estimate {
  const weights = model.sizes[precision];
  const read = weights * model.active;
  const cache = (model.cache * context) / 1e9;
  const readWhenFull = read + cache * model.reread;
  const needed = weights + cache;
  const cardFree = Math.max(0, (vram?.capacity ?? 0) - RESERVED.vram);
  const vramFree = cardFree * cards;
  const ramFree = Math.max(0, (ram?.capacity ?? 0) - RESERVED.ram);
  const maxShare = Math.min(1, vramFree / needed);
  const used = mode === "vram" ? 1 : mode === "ram" ? 0 : Math.min(share ?? 1, maxShare);

  const inVram = needed * used, inRam = needed - inVram;
  const choosing = model.active < 1 ? (model.layers * CHOOSING) / 1000 : 0;
  // Seconds per token when `size` GB are read, for the share held by the cards and for the rest.
  const onCards = (size: number, team: number) => {
    if (!used || !vram) return 0;
    const sync = team > 1 ? model.layers * (team <= linked ? SYNC.direct : SYNC.acrossProcessors) : 0;
    return used * (size / (vram.bandwidth * EFFICIENCY * team) + choosing) + sync / 1000;
  };
  const onRam = (size: number) => (used < 1 && ram ? (1 - used) * (size / (ram.bandwidth * EFFICIENCY) + choosing) : 0);

  // Cards that hold different layers take turns: they add memory, not speed.
  let gpuTime = onCards(read, 1), together = 1;
  /*
   * Cards that hold a share of every layer work at the same time (tensor parallelism). Software for it, such as vLLM,
   * keeps the whole model in VRAM, and splits the attention heads evenly: with three cards, only two can do it.
   */
  for (let team = 2; team <= cards && used === 1; team *= 2) {
    const shared = onCards(read, team);
    if (needed <= cardFree * team && shared < gpuTime) [gpuTime, together] = [shared, team];
  }
  const time = gpuTime + onRam(read);
  const timeWhenFull = onCards(readWhenFull, together) + onRam(readWhenFull);

  return {
    needed, inVram, inRam, maxShare, share: used, together,
    holding: Math.max(together, cardFree ? Math.min(cards, Math.ceil(inVram / cardFree)) : 0),
    missing: { vram: Math.max(0, inVram - vramFree - 1e-9), ram: Math.max(0, inRam - ramFree) },
    tokensPerSecond: time ? 1 / time : 0,
    tokensPerSecondWhenFull: timeWhenFull ? 1 / timeWhenFull : 0,
    // A card only draws full power while it is computing.
    watts: BASE_WATTS + otherWatts + (time ? gpuWatts * together * (gpuTime / time) : 0),
  };
}

/** The biggest model that writes faster than people read on this PC, or the smallest one. */
export const suggest = (models: Model[], hardware: Hardware) =>
  models.findLast((model) => {
    const { missing, tokensPerSecond } = estimate({ ...hardware, model, ...DEFAULTS });
    return !missing.vram && !missing.ram && tokensPerSecond >= COMFORTABLE;
  }) ?? models[0];

/** Electricity for a million generated tokens, in the currency of `pricePerKwh`. */
export const costPerMillion = ({ watts, tokensPerSecond }: Estimate, pricePerKwh: number) =>
  ((watts / 1000) * pricePerKwh * 1e6) / (tokensPerSecond * 3600);
