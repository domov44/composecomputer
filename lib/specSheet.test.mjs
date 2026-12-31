import assert from "node:assert/strict";
import { test } from "node:test";
import { leadOf, SPEC_FIELDS, toDimensions, toMeasures, toSheet } from "./specSheet.ts";

const itemsOf = (sheet) => Object.fromEntries(sheet.flatMap(({ items }) => items.map(({ name, value }) => [name, value])));

test("the sheet only shows filled fields", () => {
  const items = itemsOf(toSheet({ componentGpu: { vramCapacityGb: 24, vramType: ["GDDR6"], gpuChip: "", rayTracingSupported: false, av1Decoding: true, powerConnectors: [] } }));
  assert.deepEqual(items, {
    vramCapacityGb: { kind: "text", text: "24\u00a0Go" }, vramType: { kind: "text", text: "GDDR6" }, av1Decoding: { kind: "text", text: "Oui" },
  });
});

test("dates, choices and links are readable", () => {
  const items = itemsOf(toSheet({
    componentGeneral: { releaseDate: "2021-06-08T00:00:00+00:00", marketStatus: ["discontinued"], manufacturerUrl: "https://www.msi.com/card" },
  }));
  assert.equal(items.releaseDate.text, "8 juin 2021");
  assert.equal(items.marketStatus.text, "Arrêté");
  assert.deepEqual(items.manufacturerUrl, { kind: "link", href: "https://www.msi.com/card", text: "msi.com" });
});

test("the groups of a brand complete the sections, and shared fields come once", () => {
  const gpuAi = { aiArchitecture: "Tensor" };
  const sheet = toSheet({ componentGpu: { shaderUnits: 10 }, componentGpuNvidia: { cudaCores: 10, gpuAi }, componentGpuAmd: { gpuAi } });
  assert.deepEqual(sheet.map(({ title, items }) => [title, items.length]), [["Calcul", 2], ["Intelligence artificielle", 1]]);
});

test("repeated rows lose their empty columns, and the sources close the sheet", () => {
  const sheet = toSheet({
    componentMotherboard: { motherboardNotes: "Source", motherboardPcieSlots: [{ slotName: "PCI_E1", physicalWidth: ["x16"], source: ["CPU"], notes: null }] },
  });
  assert.deepEqual(itemsOf(sheet).motherboardPcieSlots, { kind: "table", head: ["Port", "Taille", "Relié à"], rows: [["PCI_E1", "x16", "Processeur"]] });
  assert.equal(sheet.at(-1).title, "Notes et sources");
});

test("the query names each field once per group", () => {
  assert.equal(SPEC_FIELDS.match(/\bcpuModel\b/g).length, 1);
  assert.match(SPEC_FIELDS, /componentGpuNvidia \{[^}]*gpuAi \{ aiAccelerationSupported/);
  assert.match(SPEC_FIELDS, /motherboardPcieSlots \{ slotName/);
});

test("the short text stops before the prices and the sources", () => {
  assert.equal(leadOf("Carte RDNA 3.0. Elle fait 2,5 emplacements. Prix : 999 $. https://amd.com"), "Carte RDNA 3.0. Elle fait 2,5 emplacements.");
  assert.equal(leadOf("https://amd.com"), "");
  assert.equal(leadOf(`Un. ${"a".repeat(200)}.`), "Un.");
});

test("a missing size has no line", () => {
  assert.deepEqual(toDimensions("gpu", { componentGpu: { gpuLengthMm: 267, gpuHeightMm: null } }), [{ axis: "x", label: "Longueur", text: "267\u00a0mm" }]);
  assert.deepEqual(toDimensions("cpu", {}), []);
});

test("a part is compared with the others that have the value", () => {
  const gpu = (slug, vramCapacityGb) => ({ slug, title: slug, componentGpu: { vramCapacityGb } });
  const all = [gpu("a", 8), gpu("b", 16), gpu("c", 24), gpu("d", null)];
  const [vram] = toMeasures("gpu", all[1], all);
  assert.equal(vram.rank, "Dépasse 1 pièce sur 3");
  assert.deepEqual(vram.scale.points.map(({ at }) => at), [0, 0.5, 1]);
  assert.equal(toMeasures("gpu", all[2], all)[0].rank, "La valeur la plus haute sur 3 pièces");
  assert.equal(toMeasures("gpu", all[1], [all[1]])[0].scale, null);
  assert.deepEqual(toMeasures("gpu", all[3], all), []);
});
