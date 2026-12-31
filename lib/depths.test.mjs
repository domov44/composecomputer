import assert from "node:assert/strict";
import test from "node:test";
import { placeOfCard, placeOfShoal } from "./depths.ts";

test("cards next to each other in depth are not in the same column", () => {
  for (let rank = 0; rank < 8; rank++) assert.ok(Math.abs(placeOfCard(rank).x - placeOfCard(rank + 1).x) > 8);
});

test("shoals stay on the right of the cards and inside the screen", () => {
  for (const fish of [1, 6, 24, 95]) for (const rank of [0, 1]) {
    const { x, narrow } = placeOfShoal(rank, fish);
    assert.ok(x - 1.14 * Math.sqrt(fish) > 55 && x + 1.14 * Math.sqrt(fish) < 82);
    assert.ok(narrow + 2.5 * Math.sqrt(fish) <= 97);
  }
});
