import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL, compare, filtersFor, keeps, makerOf, makersIn, matches, NO_FILTERS } from "./shelf.ts";

const card = (slug, architecture, capacity, amount, launchPrice = false) => ({
  slug, launchPrice, price: amount == null ? null : { amount, currency: "USD" }, vram: capacity ? { architecture, capacity } : null,
});
const cards = [
  card("old", "Pascal", 8, 100, true),
  card("4090", "Ada Lovelace", 24, 3000),
  card("9070", "RDNA 4.0", 16, 800),
  card("unpriced", "Turing", 11, null),
  card("b580", "Xe2-HPG", 12, 400),
  card("7900", "RDNA 3.0", 24, 1200),
];
const sorted = (sort) => [...cards].sort((a, b) => compare(a, b, sort)).map(({ slug }) => slug);

test("the architecture tells who made the chip", () => {
  assert.deepEqual(cards.map(makerOf), ["NVIDIA", "NVIDIA", "AMD", "NVIDIA", "Intel", "AMD"]);
  assert.equal(makerOf(card("new", "Unheard of", 16, 1)), null);
  assert.equal(makerOf({ vram: null }), null);
});

test("cards without a current price come last, whatever the order of prices", () => {
  assert.deepEqual(sorted("cheapest"), ["b580", "9070", "7900", "4090", "old", "unpriced"]);
  assert.deepEqual(sorted("dearest"), ["4090", "7900", "9070", "b580", "old", "unpriced"]);
});

test("with the same memory, the cheapest card comes first", () =>
  assert.deepEqual(sorted("vram"), ["7900", "4090", "9070", "b580", "unpriced", "old"]));

test("filters add up", () => {
  const found = (filters) => cards.filter((part) => matches(part, { ...NO_FILTERS, ...filters })).map(({ slug }) => slug);
  assert.equal(found({}).length, cards.length);
  assert.deepEqual(found({ maker: "AMD", vram: 24 }), ["7900"]);
  assert.deepEqual(makersIn(cards, { ...NO_FILTERS, vram: 16 }), [
    { name: "NVIDIA", count: 1 }, { name: "AMD", count: 2 }, { name: "Intel", count: 0 },
  ]);
});

const cpu = (brand, socket, cores) => ({ brand, cores, facts: { socket, memory: ["DDR4"] } });
const cpus = [cpu("AMD", "AM4", 6), cpu("AMD", "SP3", 32), cpu("Intel", "LGA2011-3", 14), cpu(null, null, null)];
const choicesOf = (id, chosen = {}) => filtersFor("cpu", cpus, chosen).find((filter) => filter.id === id)?.choices;

test("the choices come from the parts, in order", () => {
  assert.deepEqual(choicesOf("socket").map(({ label }) => label), ["AM4", "LGA2011-3", "SP3"]);
  assert.deepEqual(choicesOf("cores").map(({ label }) => label), ["6 cores or more", "14 cores or more", "32 cores or more"]);
});

test("a filter that changes nothing is not shown", () => {
  assert.equal(choicesOf("memory"), undefined);
  assert.deepEqual(filtersFor("cpu", [cpus[0]], {}), []);
  assert.deepEqual(filtersFor("monitor", cpus, {}), []);
});

test("filters add up, and a part without the value is left out", () => {
  const found = (chosen) => cpus.filter((part) => keeps("cpu", part, chosen)).length;
  assert.equal(found({}), 4);
  assert.equal(found({ brand: "AMD" }), 2);
  assert.equal(found({ brand: "AMD", cores: "14" }), 1);
  assert.equal(found({ cores: "6" }), 3);
});

test("across the categories, a socket or a price keeps the parts that have it", () => {
  const part = (slug, socket, memory, amount) =>
    ({ slug, brand: slug, facts: { socket, memory }, price: amount == null ? null : { amount, currency: "USD" } });
  const all = [
    part("board", "AM4", ["DDR4"], 150), part("cpu", "AM4", ["DDR4"], 300), part("stick", null, ["DDR4"], 60),
    part("case", null, [], null), part("included", "SP3", ["DDR4"], 0),
  ];
  const found = (chosen) => all.filter((one) => keeps(ALL, one, chosen)).map(({ slug }) => slug);
  assert.deepEqual(found({ socket: "AM4" }), ["board", "cpu"]);
  assert.deepEqual(found({ price: "200" }), ["board", "stick", "included"]);
  assert.equal(filtersFor(ALL, all, {}).find(({ id }) => id === "price").choices[0].label, "Up to $100");
});

test("a choice that would leave nothing is marked", () =>
  assert.deepEqual(choicesOf("socket", { brand: "AMD" }).map(({ empty }) => empty), [false, true, false]));

test("a filter that the others already settle is hidden, unless it is in use", () => {
  const board = (socket, type, boardSize) => ({ holds: {}, facts: { socket, memory: [type], boardSize } });
  const boards = [board("AM4", "DDR4", "ATX"), board("AM4", "DDR4", "mATX"), board("AM5", "DDR5", "ATX"), board("SP3", "DDR4", "ATX")];
  const shown = (chosen) => filtersFor("motherboard", boards, chosen).map(({ id }) => id);
  assert.deepEqual(shown({}), ["socket", "size", "memory"]);
  assert.deepEqual(shown({ socket: "AM4" }), ["socket", "size"]);
  assert.deepEqual(shown({ memory: "DDR4" }), ["socket", "size", "memory"]);
  assert.deepEqual(shown({ socket: "AM4", memory: "DDR4" }), ["socket", "size", "memory"]);
});
