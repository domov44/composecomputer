import type { AiModelEntry } from "./requests/aiModel";

/*
 * Speed of a local language model, for one user.
 * Writing one token reads the weights once, so the time per token is the size of the weights divided by the memory
 * bandwidth, plus a short fixed time per layer. When a model is split, the time spent in each memory adds up. A mixture of experts only reads its active
 * weights, but it also needs time to choose its experts.
 *
 * Writing one token also reads all the text kept in the context, so the model slows down as the context fills up. With
 * 32,768 tokens in it, llama.cpp keeps 71% to 76% of its speed on a 7B model (81% here), and 49% to 57% on a mixture of
 * experts (57% to 64% here): https://github.com/ggml-org/llama.cpp/tree/master/benches (DGX Spark and M2 Ultra).
 */

type Pace = {
  /** Share of the theoretical bandwidth reached in practice. */
  efficiency: number;
  /** Milliseconds per layer that do not depend on the bandwidth, for a dense model and for a mixture of experts. */
  dense: number;
  experts: number;
};
/*
 * RAM, and cards without a close test. A mixture of experts takes 0.1 ms per layer, the value closest to 24 published
 * tests, most of them listed in https://github.com/lifeidle/qwen4-35b-a3b-benchmarks.
 */
const PACE: Pace = { efficiency: 0.6, dense: 0, experts: 0.1 };
/*
 * Pace of a graphics card, from its architecture and its memory. The first line that matches is used.
 * Dense models: fitted on llama.cpp with Llama 2 7B (https://github.com/ggml-org/llama.cpp/discussions/15013 for NVIDIA,
 * https://github.com/ggml-org/llama.cpp/discussions/15021 for AMD), and on Llama 3 8B and 70B, for NVIDIA cards since
 * Ampere (https://github.com/XiongjieDai/GPU-Benchmarks-on-LLM-Inference).
 * Mixtures of experts: tests without speculative decoding of the list above. NVIDIA cards older than Ampere all take the
 * value of a V100, the only one tested. AMD cards take 0.14 to 0.3 ms.
 */
const CARD_PACES: { architecture: RegExp; hbm?: boolean; pace: Pace }[] = [
  { architecture: /ampere|ada lovelace|hopper|blackwell/i, hbm: true, pace: { efficiency: 0.7, dense: 0.08, experts: 0.11 } },
  { architecture: /ampere|ada lovelace|hopper|blackwell/i, pace: { efficiency: 0.85, dense: 0.04, experts: 0.11 } },
  { architecture: /turing/i, pace: { efficiency: 0.6, dense: 0, experts: 0.23 } },
  { architecture: /volta/i, pace: { efficiency: 0.55, dense: 0, experts: 0.23 } },
  // One card tested: the Tesla P100.
  { architecture: /pascal/i, hbm: true, pace: { efficiency: 0.31, dense: 0, experts: 0.23 } },
  { architecture: /pascal/i, pace: { efficiency: 0.7, dense: 0.1, experts: 0.23 } },
  { architecture: /rdna|cdna|gcn/i, hbm: true, pace: { efficiency: 0.45, dense: 0.085, experts: 0.17 } },
  { architecture: /rdna|cdna|gcn/i, pace: { efficiency: 0.6, dense: 0, experts: 0.17 } },
];
export const cardPace = (architecture?: string | null, memory?: string[] | null): Pace => {
  const stacked = !!memory?.some((type) => /hbm/i.test(type));
  return CARD_PACES.find((line) => line.architecture.test(architecture ?? "") && (line.hbm ?? stacked) === stacked)?.pace ?? PACE;
};
/*
 * Tokens of a prompt read per second with Llama 2 7B, for each FP32 teraflop of a card: 2 x shader units x boost clock.
 * Reading a prompt depends on the computing power, not on the bandwidth. Averages of the llama.cpp tests above, whose
 * cards are mostly within 25%. Tensor Cores are why Turing cards read twice as fast as Pascal ones at equal power, and
 * why the TU116 and TU117 chips, which have none, are so slow. A card that matches no line has no estimate.
 */
const PROMPT_PACES: { chip: RegExp; hbm?: boolean; pace: number }[] = [
  { chip: /ampere/i, hbm: true, pace: 255 },
  { chip: /ampere|ada lovelace|hopper|blackwell/i, pace: 145 },
  { chip: /turing.*tu11/i, pace: 30 },
  { chip: /turing/i, pace: 190 },
  { chip: /volta/i, pace: 185 },
  { chip: /pascal/i, pace: 92 },
  { chip: /rdna 4/i, pace: 150 },
  { chip: /rdna 3/i, pace: 100 },
  { chip: /rdna 2/i, pace: 80 },
  { chip: /rdna 1/i, pace: 36 },
  { chip: /cdna [12]/i, pace: 114 },
  { chip: /cdna 3/i, pace: 140 },
  { chip: /gcn 5\.1/i, pace: 83 },
  { chip: /gcn 5\.0/i, pace: 25 },
];
/*
 * A mixture of experts reads a prompt at about half of the speed that its active weights would give: 0.4 to 0.8 with
 * five models on a DGX Spark and an M2 Ultra (https://github.com/ggml-org/llama.cpp/tree/master/benches).
 */
const PROMPT_EXPERTS = 0.5;
export type Chip = {
  architecture: string | null;
  codename: string | null;
  /** Memory types. */
  type: string[] | null;
  shaders: number | null;
  /** MHz */
  boost: number | null;
};
/** Tokens of a prompt read per second when the whole model is in VRAM, or null when no test is close to the card. */
export function promptSpeed(model: Model, { architecture, codename, type, shaders, boost }: Chip) {
  const line = PROMPT_PACES.find(({ chip, hbm }) =>
    chip.test(`${architecture ?? ""} ${codename ?? ""}`) && (!hbm || type?.some((name) => /hbm/i.test(name))));
  if (!line || !shaders || !boost) return null;
  const teraflops = (2 * shaders * boost) / 1e6;
  return (line.pace * teraflops * 7 * (model.active < 1 ? PROMPT_EXPERTS : 1)) / (model.billions * model.active);
}

/* GB taken by the runtime in VRAM, and by the system in RAM. */
export const RESERVED = { vram: 1, ram: 4 };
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
 * Share of the context read again for each token by a model with sparse attention, which picks the passages it needs.
 * Measured with llama.cpp: 28% on an RTX 5090 with Qwen4 35B
 * (https://dev.to/engine7/35b-into-a-32g-card-qwen4-35b-a3b-local-deployment-on-rtx-5090-197-tokenss-3enn), 41% on a DGX
 * Spark with Mistral 5 Nano (https://dev.classmethod.jp/en/articles/dgx-spark-mistral-5-nano-first-touch/).
 */
const SPARSE = 1 / 3;
/*
 * Size of the context in 8 bits (q8_0 in llama.cpp) divided by its size in 16 bits: 32 values take 34 bytes instead of
 * 64. llama.cpp keeps it in 16 bits by default
 * (https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md).
 */
const COMPACT = 34 / 64;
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
  /** Weights, in billions. */
  billions: number;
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
  /** Can guess several tokens ahead (multi-token prediction). Not counted in the speed, as the gain changes too much. */
  mtp: boolean;
  /** What most published tests of this model say about it, or null without a test. */
  mtpAdvice: "positive" | "mixed" | "negative" | null;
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
        id: slug,
        name: title,
        billions,
        sizes,
        active: experts ? Math.min(1, specs.aiModelActiveParametersB! / billions) : 1,
        layers,
        cache,
        reread: specs.aiModelSparseAttention ? SPARSE : 1,
        mtp: !!specs.aiModelMtp,
        mtpAdvice: specs.aiModelMtpAdvice?.[0] ?? null,
        maxContext: specs.aiModelMaxContext || null,
      };
    })
    .sort((a, b) => a.billions - b.billions);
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
type Memory = { capacity: number; bandwidth: number; pace?: Pace };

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

type Setup = {
  model: Model;
  precision: Precision;
  context: number;
  mode: Mode;
  /** Wanted share of the model in VRAM, or null for as much as possible. Only used by "split". */
  share: number | null;
} & Hardware;

export function estimate({ model, precision, context, mode, share, vram, cards = 1, linked = 1, ram, gpuWatts, otherWatts }: Setup): Estimate {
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
  // Seconds per token to read `size` GB from a memory, or from the same memory on `team` cards.
  const reading = (size: number, { bandwidth, pace = PACE }: Memory, team = 1) =>
    size / (bandwidth * pace.efficiency * team) + (model.layers * (model.active < 1 ? pace.experts : pace.dense)) / 1000;
  // The same, for the share held by the cards and for the rest.
  const onCards = (size: number, team: number) => {
    if (!used || !vram) return 0;
    const sync = team > 1 ? model.layers * (team <= linked ? SYNC.direct : SYNC.acrossProcessors) : 0;
    return used * reading(size, vram, team) + sync / 1000;
  };
  const onRam = (size: number) => (used < 1 && ram ? (1 - used) * reading(size, ram) : 0);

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

const fits = ({ missing }: Estimate) => !missing.vram && !missing.ram;

/**
 * GB saved at most by a context in 8 bits, and what it changes: the model now fits, or now fits whole in VRAM. Null when
 * it saves less than 1 GB and changes nothing.
 */
export function compactContext(setup: Setup): { saved: number; change: "fits" | "vram" | null } | null {
  const { model } = setup;
  const before = estimate(setup), after = estimate({ ...setup, model: { ...model, cache: model.cache * COMPACT } });
  const saved = before.needed - after.needed;
  const change = !fits(after) ? null : !fits(before) ? "fits" : before.share < 1 && after.share === 1 ? "vram" : null;
  return saved >= 1 || (change && saved >= 0.1) ? { saved, change } : null;
}

/** A mixture of experts too big for the VRAM, but not for the VRAM and the RAM together. */
export function expertsInRam(setup: Setup) {
  if (setup.model.active === 1 || setup.mode === "ram") return false;
  const split = estimate({ ...setup, mode: "split", share: null });
  return split.share > 0 && split.share < 1 && fits(split);
}

/** The biggest model that writes faster than people read on this PC, or the smallest one. */
export const suggest = (models: Model[], hardware: Hardware) =>
  models.findLast((model) => {
    const result = estimate({ ...hardware, model, ...DEFAULTS });
    return fits(result) && result.tokensPerSecond >= COMFORTABLE;
  }) ?? models[0];

/** Dollars per kWh, until the visitor gives their own price. */
export const KWH_PRICE = 0.18;

/** Electricity for a million generated tokens, in the currency of `pricePerKwh`. */
export const costPerMillion = ({ watts, tokensPerSecond }: Estimate, pricePerKwh: number) =>
  ((watts / 1000) * pricePerKwh * 1e6) / (tokensPerSecond * 3600);
