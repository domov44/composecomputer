import assert from "node:assert/strict";
import { test } from "node:test";
import { findIssues } from "./compatibility.ts";

const facts = (values) => ({
  count: 1, socket: null, memory: [], modules: [], channels: null, boardSize: null, boardSizes: [], psuSizes: [],
  height: null, passive: null, thickness: null, length: null, maxGpuLength: null, maxPsuLength: null, power: null, recommendedPower: null,
  draw: null, memorySpeed: null, memorySpeedTwoPerChannel: null, xmp: false, expo: false, ...values,
});
const levels = (parts, only) => findIssues(parts, only).map(({ level }) => level);

const build = {
  case: facts({ boardSizes: ["ATX", "mATX"], psuSizes: ["ATX"], height: 490, maxGpuLength: 435, maxPsuLength: 195 }),
  motherboard: facts({ socket: "AM5", memory: ["DDR5"], modules: ["UDIMM"], boardSize: "ATX" }),
  cpu: facts({ socket: "AM5", memory: ["DDR5"], channels: 2, memorySpeed: 5600 }),
  ram: facts({ count: 2, memory: ["DDR5"], modules: ["UDIMM"], memorySpeed: 5600, xmp: true, expo: true }),
  gpu: facts({ length: 304, thickness: 2, passive: false, recommendedPower: 1000, draw: 575 }),
  psu: facts({ psuSizes: ["ATX"], length: 160, power: 1200 }),
};
const server = {
  case: facts({ boardSizes: ["Rack board"], psuSizes: ["Rack"], height: 43, maxGpuLength: 267 }),
  motherboard: facts({ socket: "LGA2011-3", memory: ["DDR4"], modules: ["RDIMM", "LRDIMM"], boardSize: "Rack board" }),
  cpu: facts({ count: 2, socket: "LGA2011-3", memory: ["DDR4"], channels: 4, memorySpeed: 2400 }),
  ram: facts({ count: 16, memory: ["DDR4"], modules: ["RDIMM"], memorySpeed: 2400 }),
  "pcie-switch": facts({ boardSizes: ["Rack board"] }),
  gpu: facts({ count: 4, length: 267, thickness: 2, passive: true, recommendedPower: 600, draw: 250 }),
  psu: facts({ count: 2, psuSizes: ["Rack"], length: 230, power: 2000 }),
};
const withPart = (id, values) => ({ ...build, [id]: { ...build[id], ...values } });

test("a matching build has no issue", () => assert.deepEqual(findIssues(build), []));
test("a matching server has no issue", () => assert.deepEqual(findIssues(server), []));
test("an incomplete build is only checked on the parts it has", () => assert.deepEqual(findIssues({ cpu: build.cpu }), []));

for (const [name, id, values] of [
  ["another socket", "cpu", { socket: "LGA1851" }],
  ["a processor for another memory", "cpu", { memory: ["DDR4"] }],
  ["another memory generation", "ram", { memory: ["DDR4"] }],
  ["a motherboard too big for the case", "motherboard", { boardSize: "E-ATX" }],
  ["a graphics card too long", "gpu", { length: 436 }],
  ["a power supply too long", "psu", { length: 196 }],
]) test(`${name} is blocking`, () => assert.deepEqual(levels(withPart(id, values)), ["blocking"]));

for (const [name, id, values] of [
  ["a weak power supply", "psu", { power: 850 }],
  ["memory above the official speed", "ram", { memorySpeed: 8000 }],
  ["XMP only on AMD", "ram", { expo: false }],
]) test(`${name} is a warning`, () => assert.deepEqual(levels(withPart(id, values)), ["warning"]));

for (const [name, id, values] of [
  ["a tower motherboard in a server case", "motherboard", { boardSize: "ATX", modules: ["RDIMM"] }],
  ["desktop memory in a server", "ram", { count: 8, modules: ["UDIMM"] }],
  ["a tower power supply in a server case", "psu", { psuSizes: ["ATX"], length: 160 }],
  ["a graphics card with fans in a flat case", "gpu", { passive: false }],
  ["a PCIe switch for another motherboard", "pcie-switch", { boardSizes: ["Another board"] }],
]) test(`${name} is blocking`, () => assert.equal(levels({ ...server, [id]: { ...server[id], ...values } })[0], "blocking"));

test("a graphics card without a fan is a warning in a tower", () =>
  assert.deepEqual(levels(withPart("gpu", { passive: true })), ["warning"]));
test("four desktop sticks are a warning with two channels", () =>
  assert.deepEqual(levels(withPart("ram", { count: 4 })), ["warning"]));
test("four desktop sticks are compared with the official speed for four, when it is known", () => {
  const texts = (ram) => findIssues({ ...withPart("ram", ram), cpu: { ...build.cpu, memorySpeedTwoPerChannel: 3600 } }).map(({ text }) => text);
  assert.deepEqual(texts({ count: 4 }), [
    "With more than 2 sticks, the processor is rated for 3600 MT/s instead of 5600: 5600 MT/s is an overclock, so full speed is not guaranteed.",
  ]);
  assert.deepEqual(texts({ count: 4, memorySpeed: 3600 }), []);
  assert.deepEqual(texts({ count: 2 }), []);
});
test("empty memory channels are a warning, with the speed that is left", () => {
  const texts = (parts) => findIssues(parts).map(({ text }) => text);
  assert.deepEqual(texts(withPart("ram", { count: 1 })), ["The processor reads 2 sticks at once: with 1, the memory runs at 50% of its speed."]);
  assert.deepEqual(texts({ ...server, ram: { ...server.ram, count: 2 } }), ["The processors read 8 sticks at once: with 2, the memory runs at 25% of its speed."]);
  assert.deepEqual(texts({ ...server, ram: { ...server.ram, count: 8 } }), []);
  assert.deepEqual(levels({ ...withPart("ram", { count: 1 }), cpu: { ...build.cpu, channels: null } }), ["unknown"]);
});
test("two thick graphics cards are a warning, one is not", () => {
  const power = { ...build, psu: { ...build.psu, power: 2000 } };
  assert.deepEqual(levels({ ...power, gpu: { ...build.gpu, thickness: 3.5 } }), []);
  assert.deepEqual(levels({ ...power, gpu: { ...build.gpu, thickness: 3.5, count: 2 } }), ["warning"]);
});
test("each graphics card adds its own power", () => {
  assert.deepEqual(levels(withPart("gpu", { count: 2 })), ["warning"]);
  assert.deepEqual(levels({ ...withPart("gpu", { count: 2 }), psu: { ...build.psu, power: 1575 } }), []);
  assert.deepEqual(levels(withPart("gpu", { count: 2, draw: null })), ["unknown"]);
});
test("a memory profile is only needed above the official speed", () => {
  const plain = { xmp: false, expo: false };
  assert.deepEqual(levels(withPart("ram", plain)), []);
  assert.deepEqual(levels(withPart("ram", { ...plain, memorySpeed: 6000 })), ["warning", "unknown"]);
});
test("limits are inclusive", () => {
  assert.deepEqual(findIssues(withPart("gpu", { length: 435 })), []);
  assert.deepEqual(findIssues(withPart("psu", { power: 1000 })), []);
});
test("XMP only is fine on Intel", () => {
  const intel = { socket: "LGA1851" };
  assert.deepEqual(findIssues({ cpu: { ...build.cpu, ...intel }, ram: { ...build.ram, expo: false } }), []);
});
for (const socket of ["AM4", "sTR5", "sTRX4", "sWRX8"]) test(`XMP only is a warning on ${socket}`, () =>
  assert.deepEqual(levels({ cpu: { ...build.cpu, socket }, ram: { ...build.ram, expo: false } }), ["warning"]));
test("a processor for two memory generations fits either", () =>
  assert.deepEqual(findIssues(withPart("cpu", { memory: ["DDR4", "DDR5"] })), []));
test("missing data is reported once per pair, never as compatible", () =>
  assert.deepEqual(findIssues({ ...build, motherboard: facts({ boardSize: "ATX" }) }).map(({ text }) => text), [
    "Not fully checked: processor and motherboard (missing data).",
    "Not fully checked: memory and motherboard (missing data).",
  ]));
test("only keeps the rules of one category, worst first", () => {
  const parts = { ...withPart("ram", { memory: ["DDR4"], memorySpeed: 8000 }), gpu: facts({ length: 500 }) };
  assert.deepEqual(levels(parts, "ram"), ["blocking", "warning"]);
});
