import assert from "node:assert/strict";
import { test } from "node:test";
import { contextsOf, estimate, toModels } from "./localAi.ts";

const entry = (slug, values) => ({
  slug, title: slug,
  aiModelSpecs: {
    aiModelParametersB: 32.76, aiModelArchitecture: ["dense"], aiModelActiveParametersB: null, aiModelQ4SizeGb: 19.76,
    aiModelQ8SizeGb: null, aiModelFp16SizeGb: null, aiModelMaxContext: 40960, aiModelLayers: 64, aiModelKvHeads: 8,
    aiModelHeadDim: 128, ...values,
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

test("sorts by size and leaves out incomplete entries", () => {
  const models = toModels([
    entry("big", { aiModelParametersB: 70 }), entry("small", { aiModelParametersB: 8 }),
    entry("no-layers", { aiModelLayers: null }), entry("moe-without-active", { aiModelArchitecture: ["moe"] }),
    { slug: "empty", title: "empty", aiModelSpecs: null },
  ]);
  assert.deepEqual(models.map(({ id }) => id), ["small", "big"]);
});

test("a mixture of experts takes the same memory but reads less", () => {
  const [dense, moe] = toModels([
    entry("dense"), entry("moe", { aiModelArchitecture: ["moe"], aiModelActiveParametersB: 8.19 }),
  ]).map(run);
  assert.equal(moe.needed, dense.needed);
  assert.ok(Math.abs(moe.tokensPerSecond / dense.tokensPerSecond - 4) < 0.01);
  assert.ok(Math.abs(dense.tokensPerSecond - 54.4) < 0.1);
});

test("never offers more context than the model accepts", () => {
  const contexts = (aiModelMaxContext) => contextsOf(toModels([entry("a", { aiModelMaxContext })])[0]);
  assert.deepEqual(contexts(8192), [4096, 8192]);
  assert.deepEqual(contexts(2048), [2048]);
  assert.deepEqual(contexts(null), [4096, 8192, 32768]);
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
