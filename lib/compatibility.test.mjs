import assert from "node:assert/strict";
import { test } from "node:test";
import { findIssues } from "./compatibility.ts";

const facts = (values) => ({
  socket: null, memory: [], boardSize: null, boardSizes: [], length: null, maxGpuLength: null, maxPsuLength: null,
  power: null, recommendedPower: null, memorySpeed: null, xmp: false, expo: false, ...values,
});
const levels = (parts, only) => findIssues(parts, only).map(({ level }) => level);

const build = {
  case: facts({ boardSizes: ["ATX", "mATX"], maxGpuLength: 435, maxPsuLength: 195 }),
  motherboard: facts({ socket: "AM5", memory: ["DDR5"], boardSize: "ATX" }),
  cpu: facts({ socket: "AM5", memory: ["DDR5"], memorySpeed: 5600 }),
  ram: facts({ memory: ["DDR5"], memorySpeed: 5600, xmp: true, expo: true }),
  gpu: facts({ length: 304, recommendedPower: 1000 }),
  psu: facts({ length: 160, power: 1200 }),
};
const withPart = (id, values) => ({ ...build, [id]: { ...build[id], ...values } });

test("a matching build has no issue", () => assert.deepEqual(findIssues(build), []));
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
