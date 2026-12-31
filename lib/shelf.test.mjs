import assert from "node:assert/strict";
import { test } from "node:test";
import { compare, makerOf, makersIn, matches, NO_FILTERS } from "./shelf.ts";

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
