import assert from "node:assert/strict";
import { test } from "node:test";
import { contextsOf, estimate, ramBandwidth, suggest, toModels } from "./localAi.ts";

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
    const { tokensPerSecondWhenFull } = run(qwen8, { context, vram: { capacity: 80, bandwidth: 1935 } });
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

const V100 = { vram: { capacity: 32, bandwidth: 900 }, gpuWatts: 250 };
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
