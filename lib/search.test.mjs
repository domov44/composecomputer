import assert from "node:assert/strict";
import { test } from "node:test";
import { search, searchFor } from "./search.ts";

test("every word must be there, in any order", () => {
  const text = "GeForce RTX 4070 SUPER 12\u00a0GB MSI";
  assert.ok(searchFor("")(text));
  assert.ok(searchFor("msi 4070")(text));
  assert.ok(!searchFor("msi 4080")(text));
});

test("spaces, accents and capitals do not matter", () => {
  assert.ok(searchFor("12gb")("RTX 4070 12\u00a0GB"));
  assert.ok(searchFor("rtx4070")("RTX 4070"));
  assert.ok(searchFor("memoire")("Mémoire"));
});

test("words side by side win over words apart", () => {
  const parts = ["Ryzen 7 5800X3D Zen 3", "Ryzen 5 7600X Zen 4", "Ryzen 7 9800X3D Zen 5"];
  const found = (query) => search(parts, query, (text) => text);
  assert.deepEqual(found("zen 5"), [parts[2]]);
  assert.deepEqual(found("ryzen x3d"), [parts[0], parts[2]]);
  assert.deepEqual(found(""), parts);
  assert.deepEqual(found("epyc"), []);
});
