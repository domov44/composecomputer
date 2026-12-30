import assert from "node:assert/strict";
import { test } from "node:test";
import { cardPace, contextsOf, estimate, mtpGain, promptSpeed, ramBandwidth, suggest, toModels } from "./localAi.ts";

const entry = (slug, values) => ({
  slug, title: slug,
  aiModelSpecs: {
    aiModelParametersB: 32.76, aiModelArchitecture: ["dense"], aiModelActiveParametersB: null, aiModelQ4SizeGb: 19.76,
    aiModelQ8SizeGb: null, aiModelFp16SizeGb: null, aiModelMaxContext: 40960, aiModelLayers: 64, aiModelKvHeads: 8,
    aiModelHeadDim: 128, aiModelCacheBytes: null, aiModelSparseAttention: false, ...values,
  },
});
const run = (model, values) => estimate({
  model, precision: "q4", context: 8192, mode: "split", share: null,
  vram: { capacity: 32, bandwidth: 1792 }, ram: null, gpuWatts: 575, otherWatts: 120, ...values,
});

test("uses the file size from WordPress, or the number of weights without it", () => {
  const [model] = toModels([entry("a")]);
  assert.equal(model.sizes.q4, 19.76);
  assert.equal(model.sizes.fp16, 65.52);
  assert.equal(model.cache, 262144);
});

test("uses the size of the context from WordPress, for models that do not keep it in every layer", () => {
  const [hybrid] = toModels([entry("a", { aiModelKvHeads: null, aiModelHeadDim: null, aiModelCacheBytes: 25600 })]);
  assert.equal(hybrid.cache, 25600);
  assert.equal(run(hybrid, { context: 1048576 }).needed, 19.76 + 26.8435456);
});

test("sorts by size and leaves out incomplete entries", () => {
  const models = toModels([
    entry("big", { aiModelParametersB: 70 }), entry("small", { aiModelParametersB: 8 }),
    entry("no-layers", { aiModelLayers: null }), entry("no-context", { aiModelKvHeads: null }), entry("moe-without-active", { aiModelArchitecture: ["moe"] }),
    { slug: "empty", title: "empty", aiModelSpecs: null },
  ]);
  assert.deepEqual(models.map(({ id }) => id), ["small", "big"]);
});

test("a mixture of experts takes the same memory but reads less", () => {
  const [dense, moe] = toModels([
    entry("dense"), entry("moe", { aiModelArchitecture: ["moe"], aiModelActiveParametersB: 8.19 }),
  ]).map(run);
  assert.equal(moe.needed, dense.needed);
  // A quarter of the weights, and 0.1 ms for each of the 64 layers to choose the experts.
  assert.ok(Math.abs(1 / moe.tokensPerSecond - (1 / dense.tokensPerSecond / 4 + 0.0064)) < 1e-9);
  assert.ok(Math.abs(dense.tokensPerSecond - 54.4) < 0.1);
});

test("offers context sizes up to the most the model accepts", () => {
  const contexts = (aiModelMaxContext) => contextsOf(toModels([entry("a", { aiModelMaxContext })])[0]);
  assert.deepEqual(contexts(131072), [4096, 8192, 16384, 32768, 65536, 131072]);
  assert.deepEqual(contexts(40960), [4096, 8192, 16384, 32768, 40960]);
  assert.deepEqual(contexts(8192), [4096, 8192]);
  assert.deepEqual(contexts(2048), [2048]);
  assert.deepEqual(contexts(null), [4096, 8192, 16384, 32768]);
});

test("memory is as fast as the channels that hold a stick", () => {
  const epyc = { total: 204.8, channels: 8, twoPerChannel: null };
  assert.deepEqual([2, 4, 8].map((sticks) => ramBandwidth(epyc, sticks, 2400)), [38.4, 76.8, 153.6]);
  assert.equal(ramBandwidth(epyc, 8, null), 204.8);
});

test("four sticks run at the official speed of a desktop processor for four sticks", () => {
  const ryzen = { total: 83.2, channels: 2, twoPerChannel: 3600 };
  assert.deepEqual([1, 2, 3, 4].map((sticks) => ramBandwidth(ryzen, sticks, 6000)), [41.6, 83.2, 57.6, 57.6]);
  assert.equal(ramBandwidth({ ...ryzen, twoPerChannel: null }, 4, 6000), 83.2);
  // Slower sticks keep their own speed.
  assert.equal(ramBandwidth({ total: 51.2, channels: 2, twoPerChannel: 2933 }, 4, 2400), 38.4);
});

// Tokens per second before and after 32,768 tokens: https://github.com/ggml-org/llama.cpp/tree/master/benches
for (const [pc, bandwidth, dense, experts] of [
  ["DGX Spark", 273, [29.43, 22.51], [61.06, 30.21]], ["M2 Ultra", 800, [79.68, 56.83], [78.97, 45.26]],
]) {
  test(`a full context slows down a ${pc} within 20% of the measured speeds`, () => {
    const models = toModels([
      entry("7b", { aiModelParametersB: 7.62, aiModelQ8SizeGb: 8.1, aiModelLayers: 28, aiModelKvHeads: 4 }),
      entry("30b-a3b", {
        aiModelParametersB: 30.53, aiModelQ8SizeGb: 32.48, aiModelLayers: 48, aiModelKvHeads: 4,
        aiModelArchitecture: ["moe"], aiModelActiveParametersB: 3.3,
      }),
    ]);
    [dense, experts].forEach(([empty, full], i) => {
      const result = run(models[i], { precision: "q8", context: 32768, vram: { capacity: 128, bandwidth } });
      const kept = result.tokensPerSecondWhenFull / result.tokensPerSecond;
      assert.ok(Math.abs(kept / (full / empty) - 1) < 0.2, `${models[i].id} keeps ${kept} for ${full / empty}`);
    });
  });
}

// Measured on an A100 with Qwen3 8B: https://sotaaz.com/post/llamacpp-kv-cache-quantization-bench-en
for (const [context, measured] of [[32768, 105], [65536, 81.6]]) {
  test(`an A100 with ${context} tokens of context is within 15% of the measured speed`, () => {
    const [qwen8] = toModels([entry("8b", { aiModelParametersB: 8.19, aiModelQ4SizeGb: 5.03, aiModelLayers: 36 })]);
    const { tokensPerSecondWhenFull } = run(qwen8, { context, vram: { capacity: 80, bandwidth: 1935, pace: cardPace("Ampere", ["HBM2e"]) } });
    assert.ok(Math.abs(tokensPerSecondWhenFull / measured - 1) < 0.15, `${tokensPerSecondWhenFull} for ${measured}`);
  });
}

const [qwen4, mistral5] = toModels([
  entry("qwen4-35b-a3b", {
    aiModelParametersB: 35, aiModelArchitecture: ["moe"], aiModelActiveParametersB: 3, aiModelQ4SizeGb: 23.66,
    aiModelLayers: 40, aiModelCacheBytes: 25600, aiModelSparseAttention: true,
  }),
  entry("mistral-5-nano", {
    aiModelParametersB: 95.2, aiModelArchitecture: ["moe"], aiModelActiveParametersB: 6.7, aiModelQ4SizeGb: 53.38,
    aiModelLayers: 40, aiModelCacheBytes: 10240, aiModelSparseAttention: true,
  }),
]);

// Measured with llama.cpp: https://github.com/ggml-org/llama.cpp/discussions/15013 (NVIDIA) and 15021 (AMD) for the 7B in
// Q4_0, https://github.com/XiongjieDai/GPU-Benchmarks-on-LLM-Inference for the 70B in Q4_K_M.
const [llama7, llama3] = toModels([
  entry("7b", { aiModelParametersB: 7, aiModelQ4SizeGb: 3.83, aiModelLayers: 32 }),
  entry("70b", { aiModelParametersB: 70.6, aiModelQ4SizeGb: 42.5, aiModelLayers: 80 }),
]);
const card = (bandwidth, architecture, type) => ({ capacity: 80, bandwidth, pace: cardPace(architecture, [type]) });
const CARDS = {
  "RTX 5090": card(1792, "Blackwell", "GDDR7"), "RTX 4090": card(1008, "Ada Lovelace", "GDDR6X"),
  "RTX 4060 Ti": card(288, "Ada Lovelace", "GDDR6"), "RTX 3090": card(936, "Ampere", "GDDR6X"),
  "RTX 3060": card(360, "Ampere", "GDDR6"), "RTX A6000": card(768, "Ampere", "GDDR6"),
  "A100": card(1935, "Ampere", "HBM2e"), "RTX 2080 Ti": card(616, "Turing", "GDDR6"), "V100": card(900, "Volta", "HBM2"),
  "GTX 1080 Ti": card(484, "Pascal", "GDDR5X"), "GTX 1060": card(192, "Pascal", "GDDR5"),
  "Tesla P100": card(732, "Pascal", "HBM2"), "RX 6900 XT": card(512, "RDNA 2.0", "GDDR6"),
  "RX 9070 XT": card(645, "RDNA 4.0", "GDDR6"), "MI210": card(1638, "CDNA 2", "HBM2e"), "MI50": card(1024, "GCN 5.1", "HBM2"),
};
for (const [name, model, measured] of [
  ["RTX 5090", llama7, 290], ["RTX 4090", llama7, 186.2], ["RTX 4060 Ti", llama7, 63.9], ["RTX 3090", llama7, 158.2],
  ["RTX 3060", llama7, 75.6], ["RTX A6000", llama3, 14.58], ["A100", llama3, 22.11], ["RTX 2080 Ti", llama7, 107.5],
  ["V100", llama7, 129.1], ["GTX 1080 Ti", llama7, 62.5], ["GTX 1060", llama7, 27.8], ["Tesla P100", llama7, 58.4],
  ["RX 6900 XT", llama7, 88.5], ["RX 9070 XT", llama7, 101.3], ["MI210", llama7, 124.5], ["MI50", llama7, 99],
]) {
  test(`${model.id} on a ${name} is within 20% of the measured speed`, () => {
    const { tokensPerSecond } = run(model, { vram: CARDS[name] });
    assert.ok(Math.abs(tokensPerSecond / measured - 1) < 0.2, `${tokensPerSecond} for ${measured}`);
  });
}

test("a card without an architecture, or with an unknown one, keeps the average pace", () => {
  assert.deepEqual(cardPace(null, null), cardPace("Wormhole", ["GDDR6"]));
  assert.equal(run(llama7, { vram: { capacity: 32, bandwidth: 512, pace: cardPace(null, null) } }).tokensPerSecond,
    run(llama7, { vram: { capacity: 32, bandwidth: 512 } }).tokensPerSecond);
});

// Qwen4 35B in Q4 without speculative decoding: https://github.com/lifeidle/qwen4-35b-a3b-benchmarks
for (const [name, measured] of [["RTX 5090", 174.9], ["RTX 4090", 127.6], ["V100", 75], ["MI50", 94]]) {
  test(`a mixture of experts on a ${name} is within 20% of the published speed`, () => {
    const { tokensPerSecond } = run(qwen4, { vram: CARDS[name] });
    assert.ok(Math.abs(tokensPerSecond / measured - 1) < 0.2, `${tokensPerSecond} for ${measured}`);
  });
}

// Prompt of 512 tokens, same tests as above.
const chip = (architecture, codename, type, shaders, boost) => ({ architecture, codename, type: [type], shaders, boost });
const CHIPS = {
  "RTX 4090": chip("Ada Lovelace", "AD102", "GDDR6X", 16384, 2520), "RTX 3060": chip("Ampere", "GA106", "GDDR6", 3584, 1777),
  "A100": chip("Ampere", "GA100", "HBM2e", 6912, 1410), "GTX 1660": chip("Turing", "TU116", "GDDR5", 1408, 1785),
  "GTX 1080 Ti": chip("Pascal", "GP102", "GDDR5X", 3584, 1582), "RX 6900 XT": chip("RDNA 2.0", "Navi 21", "GDDR6", 5120, 2250),
  "MI210": chip("CDNA 2", "Aldebaran", "HBM2e", 6656, 1700), "MI50": chip("GCN 5.1", "Vega 20", "HBM2", 3840, 1746),
  "RTX A6000": chip("Ampere", "GA102", "GDDR6", 10752, 1800),
};
for (const [name, model, measured] of [
  ["RTX 4090", llama7, 11993], ["RTX 3060", llama7, 2138], ["A100", llama7, 4850], ["GTX 1660", llama7, 149],
  ["GTX 1080 Ti", llama7, 1084], ["RX 6900 XT", llama7, 1890], ["MI210", llama7, 2486], ["MI50", llama7, 1057],
  ["RTX A6000", llama3, 467],
]) {
  test(`${model.id} on a ${name} reads a prompt within 25% of the measured speed`, () => {
    const speed = promptSpeed(model, CHIPS[name]);
    assert.ok(Math.abs(speed / measured - 1) < 0.25, `${speed} for ${measured}`);
  });
}

test("has no prompt speed for a card without a close test or without its clock", () => {
  assert.equal(promptSpeed(llama7, chip("GCN 4.0", "Polaris 20", "GDDR5", 2304, 1366)), null);
  assert.equal(promptSpeed(llama7, { ...CHIPS["RTX 3060"], boost: null }), null);
});

test("a mixture of experts reads a prompt at half the speed of its active weights", () => {
  const dense = promptSpeed(llama7, CHIPS["RTX 4090"]);
  assert.ok(Math.abs(promptSpeed(qwen4, CHIPS["RTX 4090"]) / (dense * 7 / 3 / 2) - 1) < 1e-9);
});

// Measured with llama.cpp and Qwen4 35B: https://unsloth.ai/docs/models/qwen4
for (const [pc, bandwidth, measured] of [["RTX 5090", 1792, 174.9], ["M5 Max", 614, 91.2], ["RTX Spark", 273, 62.8]]) {
  test(`a mixture of experts on a ${pc} is within 20% of the measured speed`, () => {
    const { tokensPerSecond } = run(qwen4, { vram: { capacity: 32, bandwidth } });
    assert.ok(Math.abs(tokensPerSecond / measured - 1) < 0.2, `${tokensPerSecond} for ${measured}`);
  });
}

// https://dev.to/engine7/35b-into-a-32g-card-qwen4-35b-a3b-local-deployment-on-rtx-5090-197-tokenss-3enn
// https://dev.classmethod.jp/en/articles/dgx-spark-mistral-5-nano-first-touch/
for (const [pc, model, bandwidth, context, empty, full] of [
  ["RTX 5090", qwen4, 1792, 252027, 199.6, 150.3], ["DGX Spark", mistral5, 273, 253026, 36.14, 29.23],
]) {
  test(`sparse attention slows down a ${pc} within 20% of the measured speeds`, () => {
    const result = run(model, { context, vram: { capacity: 128, bandwidth } });
    assert.ok(Math.abs(result.tokensPerSecond / empty - 1) < 0.2, `${result.tokensPerSecond} for ${empty}`);
    assert.ok(Math.abs(result.tokensPerSecondWhenFull / full - 1) < 0.2, `${result.tokensPerSecondWhenFull} for ${full}`);
  });
}

test("suggests the biggest model that writes faster than people read", () => {
  const [small] = toModels([entry("8b", { aiModelParametersB: 8.03, aiModelQ4SizeGb: 4.92, aiModelLayers: 32 })]);
  const [dense] = toModels([entry("70b", { aiModelParametersB: 70.6, aiModelQ4SizeGb: 42.5, aiModelLayers: 80 })]);
  const best = (values) => suggest([small, qwen4, dense, mistral5], {
    vram: { capacity: 24, bandwidth: 1008 }, ram: { capacity: 64, bandwidth: 96 }, gpuWatts: 450, otherWatts: 120, ...values,
  }).id;
  assert.equal(best({}), "mistral-5-nano");
  assert.equal(best({ ram: { capacity: 32, bandwidth: 96 } }), "qwen4-35b-a3b");
  assert.equal(best({ ram: null }), "8b");
  assert.equal(best({ vram: null, ram: null }), "8b");
});

const V100 = { vram: { capacity: 32, bandwidth: 900, pace: cardPace("Volta", ["HBM2"]) }, gpuWatts: 250 };
const [qwen27, llama70] = toModels([
  entry("27b", { aiModelParametersB: 27, aiModelQ4SizeGb: 17 }),
  entry("70b", { aiModelParametersB: 70.6, aiModelQ4SizeGb: 42.5, aiModelLayers: 80 }),
]);

// Measured on V100 cards, four of them on two processors: https://youtu.be/qSoYqb4d2bg
for (const [cards, linked, measured] of [[1, 1, 28], [2, 2, 45], [4, 2, 53]]) {
  test(`${cards} V100 are within 15% of the measured speed`, () => {
    const { tokensPerSecond } = run(qwen27, { ...V100, cards, linked });
    assert.ok(Math.abs(tokensPerSecond / measured - 1) < 0.15, `${tokensPerSecond} for ${measured}`);
  });
}

test("a PCIe switch speeds up cards spread over two processors", () => {
  const speed = (linked) => run(llama70, { ...V100, cards: 4, linked }).tokensPerSecond;
  assert.ok(speed(4) > speed(2) * 1.2);
});

test("cards that work together all draw power", () => {
  const { together, watts } = run(llama70, { ...V100, cards: 4, linked: 4 });
  assert.equal(together, 4);
  assert.equal(watts, 50 + 120 + 4 * 250);
});

test("only two cards out of three work together, when the model fits on them", () => {
  assert.equal(run(qwen27, { ...V100, cards: 3, linked: 3 }).together, 2);
  assert.equal(run(llama70, { ...V100, cards: 3, linked: 3, precision: "q8" }).together, 1);
});

test("a second fast card is useless for a small model", () => {
  const [small] = toModels([entry("4b", { aiModelParametersB: 4, aiModelQ4SizeGb: 2.5, aiModelLayers: 36 })]);
  const { holding, together } = run(small, { cards: 2, linked: 2 });
  assert.deepEqual([holding, together], [1, 1]);
});

test("cards take turns when a part of the model is in RAM", () => {
  const split = run(llama70, { ...V100, cards: 2, linked: 2, share: 0.5, ram: { capacity: 128, bandwidth: 60 } });
  assert.deepEqual([split.holding, split.together], [1, 1]);
  assert.deepEqual(split.missing, { vram: 0, ram: 0 });
});

test("several cards add their memory", () => {
  const missing = (cards) => run(llama70, { ...V100, cards, mode: "vram" }).missing.vram;
  assert.ok(missing(1) > 0);
  assert.equal(missing(2), 0);
});

const mtpModel = (values) => toModels([entry("a", { aiModelMtp: true, aiModelMtpAcceptance: 80, aiModelMtpVramGb: 1.7, ...values })])[0];
const cardOf = (architecture, values) => ({ vram: { capacity: 32, bandwidth: 1792, architecture, ...values } });
const experts = { aiModelArchitecture: ["moe"], aiModelActiveParametersB: 3 };
const gainOf = (model, values) => mtpGain({ model, precision: "q4", context: 8192, mode: "split", share: null, ram: null, gpuWatts: 0, otherWatts: 0, ...values });

test("counts the gain of multi-token prediction only when it is asked for", () => {
  const model = mtpModel(), off = run(model, cardOf("Blackwell")), on = run(model, { ...cardOf("Blackwell"), mtp: true });
  assert.ok(Math.abs(on.tokensPerSecond / off.tokensPerSecond - 1.95) < 1e-9);
  assert.ok(Math.abs(on.tokensPerSecondWhenFull / off.tokensPerSecondWhenFull - 1.95) < 1e-9);
  assert.ok(Math.abs(on.needed - off.needed - 1.7) < 1e-9);
});

test("the gain follows the card, the kind of model and the share of guesses that it keeps", () => {
  assert.deepEqual(gainOf(mtpModel(), cardOf("Ampere")), { gain: 1.5, tested: true });
  assert.deepEqual(gainOf(mtpModel(experts), cardOf("Ampere")), { gain: 1.4, tested: true });
  assert.ok(gainOf(mtpModel({ aiModelMtpAcceptance: 60 }), cardOf("Ampere")).gain < 1.5);
});

test("a card without a test takes the lowest gain of the tested ones, and says so", () => {
  const families = ["Blackwell", "Ada Lovelace", "Ampere", "Volta", "RDNA 4", "RDNA 3"];
  for (const model of [mtpModel(), mtpModel(experts)]) {
    const lowest = Math.min(...families.map((family) => gainOf(model, cardOf(family)).gain));
    for (const family of ["RDNA 2", null]) assert.deepEqual(gainOf(model, cardOf(family)), { gain: lowest, tested: false });
  }
  assert.equal(gainOf(mtpModel(), cardOf("Turing")).tested, false);
});

test("says why the gain of multi-token prediction is unknown, and leaves the speed as it is", () => {
  const cases = [
    ["model", mtpModel({ aiModelMtp: null }), cardOf("Ampere")],
    ["untested model", mtpModel({ aiModelMtpAcceptance: null }), cardOf("Ampere")],
    ["ram", mtpModel(), cardOf("Ampere", { capacity: 16 })],
    ["ram", mtpModel(), { vram: null }],
    ["shared", mtpModel(experts), cardOf("Ampere", { capacity: 16 })],
    ["ram", mtpModel(experts), { ...cardOf("Ampere"), mode: "ram" }],
    ["several cards", mtpModel({ ...experts, aiModelActiveParametersB: 20 }), { ...cardOf("Ampere"), cards: 2, linked: 2 }],
    ["room", mtpModel(), cardOf("Ampere", { capacity: 23 })],
  ];
  for (const [reason, model, values] of cases) {
    assert.equal(gainOf(model, values), reason);
    assert.deepEqual(run(model, { ...values, mtp: true }), run(model, values));
  }
});

test("is close to published tests of Qwen3.8 27B with multi-token prediction", () => {
  const [qwen] = toModels([entry("a", {
    aiModelParametersB: 27, aiModelQ4SizeGb: 16.56, aiModelKvHeads: null, aiModelHeadDim: null, aiModelCacheBytes: 65536,
    aiModelMtp: true, aiModelMtpAcceptance: 78, aiModelMtpVramGb: 1.7,
  })]);
  // https://github.com/sudoingX/qwen38-mtp: RTX 3090, 5090 and 4090, all with a Q4 file.
  for (const [architecture, capacity, bandwidth, measured] of [["Ampere", 24, 936, 63.5], ["Blackwell", 32, 1792, 155.5], ["Ada Lovelace", 24, 1008, 76.3]]) {
    const { tokensPerSecond } = run(qwen, { mtp: true, vram: { capacity, bandwidth, architecture, pace: cardPace(architecture, ["GDDR6X"]) } });
    assert.ok(Math.abs(tokensPerSecond / measured - 1) < 0.15, `${architecture}: ${tokensPerSecond}`);
  }
});
