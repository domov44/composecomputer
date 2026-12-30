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
 * Speed with multi-token prediction (MTP) divided by the speed without it, for a dense model and for a mixture of
 * experts: the model guesses 2 tokens ahead, then checks them in one pass. Medians of llama.cpp tests that ran both on
 * the same card.
 * Dense: 29 tests of Qwen3.8 27B (https://github.com/sudoingX/qwen38-mtp). Cards of one family go from 1.4 to 2.1.
 * Mixture of experts: 15 tests of Qwen4 35B A3B, from https://github.com/sudoingX/qwen4-35b-mtp,
 * https://github.com/lifeidle/qwen4-35b-a3b-benchmarks and the pages of unsloth and radeon-arena. Volta, Turing and
 * RDNA 4 have a single one.
 */
const MTP_GAINS: { architecture: RegExp; dense?: number; experts?: number }[] = [
  { architecture: /blackwell/i, dense: 1.95, experts: 1.25 },
  { architecture: /ada lovelace/i, dense: 1.75, experts: 1.15 },
  { architecture: /ampere/i, dense: 1.5, experts: 1.4 },
  { architecture: /turing/i, experts: 1.35 },
  { architecture: /volta/i, dense: 1.45, experts: 1.55 },
  { architecture: /rdna 4/i, dense: 1.75, experts: 1.5 },
  { architecture: /rdna 3/i, dense: 1.7, experts: 1.35 },
];
/*
 * Lowest gains above, for the other cards: every family gained. With other settings, an AMD MI210 (CDNA 2) and Tesla P40
 * cards (Pascal) also gained more than this with the dense model.
 */
const MTP_LOWEST = { dense: 1.45, experts: 1.15 };
/* Share of the guessed tokens that the model kept in these tests. */
const MTP_TESTED_ACCEPTANCE = 0.8;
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
  /** Multi-token prediction, or null for a model without it. */
  mtp: {
    /** Share of the guessed tokens that the model keeps, or null without a published test. */
    acceptance: number | null;
    /** GB of VRAM it takes. */
    vram: number;
  } | null;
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
        mtp: specs.aiModelMtp
          ? { acceptance: specs.aiModelMtpAcceptance ? specs.aiModelMtpAcceptance / 100 : null, vram: specs.aiModelMtpVramGb ?? 0 }
          : null,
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
type Memory = { capacity: number; bandwidth: number; pace?: Pace; architecture?: string | null };

export type Estimate = {
  /** GB, weights and context together, with multi-token prediction when it is used. */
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
  /** Guess tokens ahead, when `mtpGain` knows the gain. */
  mtp?: boolean;
} & Hardware;

/** Why the gain of multi-token prediction is unknown, or why it cannot run. */
export type MtpProblem = "model" | "untested model" | "ram" | "shared" | "several cards" | "room";
/** How many times faster the model writes. Not tested: no test with this family of cards, so the lowest gain. */
export type MtpGain = { gain: number; tested: boolean };

/** Gain of multi-token prediction, or why there is no answer. */
export function mtpGain(setup: Setup): MtpGain | MtpProblem {
  const { model, vram, cards = 1 } = setup;
  if (!model.mtp) return "model";
  if (!model.mtp.acceptance) return "untested model";
  const { share, together, needed } = estimate({ ...setup, mtp: false });
  const kind = model.active < 1 ? "experts" : "dense";
  /*
   * With experts in RAM, even the direction is unsure: a PC with an RTX 5060 Ti goes from 43 tokens/s to 51 with 1 token
   * ahead, and to 31 with 3 (https://cyberq.tw/2026/12/04/qwen4-35b-a3b-real-world-test-16gb). One with an RTX 3060 goes
   * from 68 to 108 (https://github.com/sudoingX/qwen4-35b-mtp).
   */
  if (!vram || share < 1) return vram && share > 0 && kind === "experts" ? "shared" : "ram";
  const measured = MTP_GAINS.find(({ architecture }) => architecture.test(vram.architecture ?? ""))?.[kind];
  // Two cards that work together gain as much as one with a dense model. No test was found with experts.
  if (kind === "experts" && together > 1) return "several cards";
  if (needed + model.mtp.vram > Math.max(0, vram.capacity - RESERVED.vram) * cards) return "room";
  // Tokens written per pass: the one that is always right, and the guesses that are kept.
  const kept = (1 + 2 * model.mtp.acceptance) / (1 + 2 * MTP_TESTED_ACCEPTANCE);
  return { gain: (measured ?? MTP_LOWEST[kind]) * kept, tested: measured !== undefined };
}

export function estimate(setup: Setup): Estimate {
  const { model, precision, context, mode, share, vram, cards = 1, linked = 1, ram, gpuWatts, otherWatts } = setup;
  const found = setup.mtp ? mtpGain(setup) : null;
  const boost = typeof found === "object" ? found : null;
  const gain = boost?.gain ?? 1;
  const weights = model.sizes[precision];
  const read = weights * model.active;
  const cache = (model.cache * context) / 1e9;
  const readWhenFull = read + cache * model.reread;
  const needed = weights + cache + (boost ? model.mtp!.vram : 0);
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
    tokensPerSecond: time ? gain / time : 0,
    tokensPerSecondWhenFull: timeWhenFull ? gain / timeWhenFull : 0,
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
