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
const run = (model) => estimate({
  model, precision: "q4", context: 8192, mode: "split", share: null,
  vram: { capacity: 32, bandwidth: 1792 }, ram: null, gpuWatts: 575, cpuWatts: 120,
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
