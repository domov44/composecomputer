import assert from "node:assert/strict";
import { test } from "node:test";
import { capacityOf, frameRate, latency, memoryFactor } from "./gaming.ts";

const card = {
  raster: { "1080p": 203.8, "1440p": 167.3, "4k": 110.8 },
  rayTracing: { "1080p": 125.7, "1440p": null, "4k": 42 },
  source: null,
};
const run = (values) => frameRate({ card, limit: 203.8, quality: "raster", resolution: "1080p", ...values });

test("gives the measured average on the processor used for the tests", () => {
  assert.deepEqual(run({}), { fps: 204, limit: null, monitor: 180 });
  assert.deepEqual(run({ resolution: "4k" }), { fps: 111, limit: "gpu", monitor: 100 });
});

test("a slower processor costs more at low resolutions", () => {
  assert.deepEqual(run({ limit: 130 }), { fps: 130, limit: "cpu", monitor: 120 });
  const share = (resolution) => run({ limit: 130, resolution }).fps / card.raster[resolution];
  assert.ok(share("1080p") < share("1440p") && share("1440p") < share("4k") && share("4k") < 1);
});

test("handles unknown values", () => {
  assert.equal(run({ quality: "rayTracing", resolution: "1440p" }), null);
  assert.equal(run({ limit: null }).fps, 204);
  assert.equal(run({ quality: "rayTracing", resolution: "4k" }).monitor, null);
});

const good = { capacity: 32, speed: 6000, cas: 30, sticks: 2 };
const slow = { ...good, speed: 4800, cas: 40 };
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 0.006, `${value} is not close to ${expected}`);

test("memory speed and latency match the reviews", () => {
  assert.equal(latency(6000, 30), 10);
  assert.equal(memoryFactor(good, 96), 1);
  near(memoryFactor(slow, 96), 0.985);
  near(memoryFactor(slow, 32), 0.942);
  assert.ok(memoryFactor({ ...good, cas: 40 }, 32) < 1);
  assert.ok(memoryFactor({ ...good, speed: 5200, cas: 26 }, 32) < 1);
  near(memoryFactor({ ...good, sticks: 1 }, 96), 0.972);
  near(memoryFactor({ ...good, sticks: 1 }, 32), 0.91);
});

test("slow memory costs frames where the processor sets the pace, hardly any in 4K", () => {
  const memory = { ...slow, sticks: 1 };
  assert.deepEqual(run({ cache: 96, memory }), { fps: 195, limit: "ram", monitor: 180 });
  assert.equal(run({ cache: 96, memory, resolution: "1440p" }).fps, 164);
  assert.equal(run({ cache: 96, memory, resolution: "4k" }).fps, 110);
});

test("capacity counts at every resolution", () => {
  assert.equal(run({ memory: { ...good, capacity: 8 }, resolution: "4k" }), null);
  assert.equal(capacityOf({ ...good, capacity: 8 }), "short");
  assert.equal(run({ memory: { ...good, capacity: 16 }, resolution: "4k" }).fps, 107);
  assert.equal(run({ memory: good, resolution: "4k" }).fps, 111);
  assert.equal(run({ memory: { capacity: null, speed: null, cas: null, sticks: 2 } }).fps, 204);
});

test("the 9800X3D leads the 7600X as measured, with a strong and a modest card", () => {
  const cards = [
    { fps: { "1080p": 203.8, "1440p": 167.3, "4k": 110.8 }, lead: { "1080p": 1.26, "1440p": 1.11, "4k": 1.08 } }, // RTX 5090
    { fps: { "1080p": 140.9, "1440p": 104, "4k": 57.7 }, lead: { "1080p": 1.08, "1440p": 1.03, "4k": 1 } }, // RX 9070
  ];
  for (const { fps, lead } of cards) {
    for (const resolution of Object.keys(fps)) {
      const slower = frameRate({ card: { raster: fps }, limit: 164.5, quality: "raster", resolution }).fps;
      assert.ok(Math.abs(fps[resolution] / slower - lead[resolution]) < 0.05, `${resolution}: ${fps[resolution] / slower}`);
    }
  }
});
