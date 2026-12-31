import assert from "node:assert/strict";
import { test } from "node:test";
import { around, DEFAULT_COUNTS, draft, openSteps, parseConfig, quantities, readCounts, settle, toSteps, totals, writeCounts } from "./configurator.ts";

const component = (category, slug, values) => ({
  slug, title: slug, componentCategories: { nodes: [{ slug: category, name: category }] }, componentGeneral: null, ...values,
});
const steps = toSteps([
  component("case", "rack", { componentCase: { caseType: ["Rackmount"], caseMotherboardFormFactors: ["Rack board"], casePsuCount: 2 } }),
  component("case", "tower", { componentCase: { caseType: ["Mid Tower"], caseMotherboardFormFactors: ["ATX"], caseMaxGpuSlots: 7 } }),
  component("motherboard", "atx", {
    componentMotherboard: { motherboardFormFactor: ["ATX"], motherboardDimmCount: 4, motherboardMemoryMaxGb: 64, motherboardPcieX16Count: 3 },
  }),
  component("motherboard", "server", {
    componentMotherboard: { motherboardFormFactor: ["Rack board"], motherboardSocketCount: 2, motherboardDimmCount: 16, motherboardPcieX16Count: 4 },
  }),
  component("case", "4u", { componentCase: { caseType: ["Rackmount"], caseMotherboardFormFactors: ["ATX", "EEB"], caseMaxGpuSlots: 8 } }),
  component("motherboard", "dual", {
    componentMotherboard: { motherboardFormFactor: ["EEB"], motherboardSocketCount: 2, motherboardDimmCount: 8, motherboardPcieX16Count: 7 },
  }),
  component("cpu", "cpu", { componentCpu: { cpuSocket: ["LGA2011-3"] } }),
  component("ram", "16gb", { componentRam: { ramModuleCapacityGb: 16 } }),
  component("ram", "32gb", { componentRam: { ramModuleCapacityGb: 32 } }),
  component("pcie-switch", "switch", { componentPcieSwitch: { pcieSwitchGpuPorts: 4, pcieSwitchMotherboardFormFactors: ["Rack board"] } }),
  component("gpu", "thick", { componentGpu: { gpuSlotWidth: 2.5 } }),
  component("gpu", "double", { componentGpu: { gpuSlotWidth: 2 } }),
  component("gpu", "single", { componentGpu: { gpuSlotWidth: 1 } }),
  component("psu", "psu", {}),
]);
const tower = { case: "tower", motherboard: "atx", cpu: "cpu", ram: "16gb", gpu: "thick", psu: "psu" };
const server = { case: "rack", motherboard: "server", cpu: "cpu", ram: "32gb", gpu: "thick", psu: "psu" };
const all = { cpu: 99, ram: 99, gpu: 99, psu: 99 };
const ids = (list) => list.map(({ id }) => id);

test("the outline shown before any choice is a tower", () => assert.equal(steps[0].parts[0].slug, "tower"));

test("graphics cards without a fan come last, the others keep the order of WordPress", () => {
  const card = (slug, cooling) => component("gpu", slug, { componentGpu: { gpuCoolingType: cooling } });
  const [{ parts }] = toSteps([card("passive-1", ["passive"]), card("air", ["air"]), card("passive-2", ["passive"]), card("unknown", null), card("liquid", ["liquid"])]);
  assert.deepEqual(parts.map(({ slug }) => slug), ["air", "unknown", "liquid", "passive-1", "passive-2"]);
});

test("a PCIe switch is only offered with a motherboard it is made for", () => {
  assert.ok(!ids(openSteps(steps, {})).includes("pcie-switch"));
  assert.ok(!ids(openSteps(steps, tower)).includes("pcie-switch"));
  assert.ok(ids(openSteps(steps, server)).includes("pcie-switch"));
});

test("a PCIe switch leaves with its motherboard", () => {
  const linked = { ...server, "pcie-switch": "switch" };
  assert.equal(settle(steps, linked)["pcie-switch"], "switch");
  assert.equal(settle(steps, { ...linked, motherboard: "atx" })["pcie-switch"], undefined);
  assert.equal(parseConfig(steps, "tower,atx,switch")["pcie-switch"], undefined);
});

test("the drawing completes the chosen parts with ones that fit, and leaves out the optional ones", () => {
  const boards = { tower: ["atx"], rack: ["server"], "4u": ["atx", "dual"] };
  const fits = (selection, id) => id !== "motherboard" || boards[selection.case].includes(selection.motherboard);
  assert.deepEqual(draft(steps, {}, fits), { case: "tower", motherboard: "atx", cpu: "cpu", ram: "16gb", gpu: "thick", psu: "psu" });
  assert.deepEqual(draft(steps, { case: "rack", ram: "32gb" }, fits), { case: "rack", motherboard: "server", cpu: "cpu", ram: "32gb", gpu: "thick", psu: "psu" });
});

test("the drawing has a gap where nothing fits, and nothing on top of it", () => {
  assert.deepEqual(draft(steps, { case: "tower" }, (selection, id) => id !== "motherboard"), { case: "tower", psu: "psu" });
});

test("a PC starts with one of each part and two sticks", () => {
  assert.deepEqual(quantities(steps, tower, DEFAULT_COUNTS).counts, { cpu: 1, ram: 2, gpu: 1, psu: 1 });
  assert.deepEqual(quantities(steps, {}, DEFAULT_COUNTS).counts, { cpu: 1, ram: 2, gpu: 1, psu: 1 });
});

test("the slots, the most memory and the room in the case limit a PC", () => {
  // Three slots of the case per card, and 64 GB on the motherboard.
  assert.deepEqual(quantities(steps, tower, all).counts, { cpu: 1, ram: 4, gpu: 2, psu: 1 });
  assert.equal(quantities(steps, { ...tower, ram: "32gb" }, all).counts.ram, 2);
});

test("a processor only reaches its own slots", () => {
  const { counts, limits, asleep, linked, slotOf } = quantities(steps, server, { ...all, cpu: 1 });
  assert.deepEqual(counts, { cpu: 1, ram: 8, gpu: 2, psu: 2 });
  assert.equal(limits.cpu, 2);
  assert.deepEqual(asleep, { ram: 8, gpu: 2 });
  assert.equal(linked, 2);
  assert.deepEqual([0, 1, 2].map((index) => slotOf("ram", index)), [0, 2, 4]);
});

test("two processors fill every slot, with the same memory each", () => {
  const { counts, asleep, linked, slotOf } = quantities(steps, server, all);
  assert.deepEqual(counts, { cpu: 2, ram: 16, gpu: 4, psu: 2 });
  assert.deepEqual(asleep, { ram: 0, gpu: 0 });
  assert.equal(linked, 2);
  assert.deepEqual([0, 1, 2, 3].map((index) => slotOf("ram", index)), [0, 1, 2, 3]);
  assert.equal(quantities(steps, server, { ...all, ram: 7 }).counts.ram, 6);
  assert.equal(quantities(steps, server, { ...all, ram: 1 }).counts.ram, 2);
});

test("an odd number of card slots is shared in turn between two processors", () => {
  const build = (gpu, cpu) => quantities(steps, { ...server, case: "4u", motherboard: "dual", gpu }, { ...all, cpu });
  const places = ({ counts, slotOf }) => Array.from({ length: counts.gpu }, (_, index) => slotOf("gpu", index));
  assert.deepEqual(places(build("single", 2)), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(places(build("double", 2)), [0, 1, 2, 3]);
  assert.deepEqual(places(build("thick", 2)), [0, 1]);
  assert.deepEqual([2, 1].map((cpu) => build("double", cpu).asleep.gpu), [0, 3]);
  // With one processor, only every other slot works, and it only reaches half of the case.
  assert.deepEqual(places(build("single", 1)), [0, 2, 4, 6]);
  assert.deepEqual(places(build("double", 1)), [0, 2]);
  assert.deepEqual(places(build("thick", 1)), [0]);
  assert.deepEqual(["single", "double", "thick"].map((gpu) => build(gpu, 2).linked), [4, 2, 1]);
});

test("a server that holds the graphics cards itself fills them side by side", () => {
  const { slotOf } = quantities(steps, server, { ...all, cpu: 1 });
  assert.deepEqual([0, 1].map((index) => slotOf("gpu", index)), [0, 1]);
});

test("a PCIe switch opens all its ports with one processor", () => {
  const { counts, asleep, linked } = quantities(steps, { ...server, "pcie-switch": "switch" }, { ...all, cpu: 1 });
  assert.equal(counts.gpu, 4);
  assert.equal(asleep.gpu, 0);
  assert.equal(linked, 4);
});

test("the quantities are kept in the link, except the usual ones", () => {
  const params = new URLSearchParams("sticks=1");
  writeCounts(params, server, { cpu: 2, ram: 16, gpu: 4, psu: 1 });
  assert.equal(params.toString(), "sticks=16&cpus=2&gpus=4");
  assert.deepEqual(readCounts(Object.fromEntries(params)), { cpu: 2, ram: 16, gpu: 4, psu: 1 });
  writeCounts(params, {}, DEFAULT_COUNTS);
  assert.equal(params.toString(), "");
  assert.deepEqual(readCounts({ cpus: "-2", sticks: "many", gpus: ["2", "3"], psus: "0" }), DEFAULT_COUNTS);
});

test("the total counts every part, and never adds two currencies", () => {
  const part = (amount, currency = "USD") => ({ price: { amount, currency } });
  assert.deepEqual(
    totals([{ part: part(35), count: 2 }, { part: part(0), count: 1 }, { part: { price: null }, count: 4 }, { part: part(10, "EUR"), count: 1 }]),
    [{ currency: "USD", amount: 70 }, { currency: "EUR", amount: 10 }],
  );
});

test("a PC is built around any part, or not at all", () => {
  const fits = (selection) => (selection.case === "rack") === (selection.motherboard === "server");
  assert.equal(around(steps, "motherboard", "server", fits).case, "rack");
  const plan = around(steps, "case", "tower", fits);
  assert.equal(plan.case, "tower");
  assert.ok(steps.every(({ id, optional }) => optional || plan[id]));
  assert.equal(around(steps, "case", "tower", () => false), null);
  assert.equal(around(steps, "case", "unknown", fits), null);
});
