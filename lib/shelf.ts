import type { Part } from "./configurator";

/** Order of the parts on the shelf. */
export type Sort = "cheapest" | "dearest" | "vram";
/** `maker` is the brand of the chip, `vram` the least memory in GB. */
export type Filters = { maker: string | null; vram: number; sort: Sort };

export const NO_FILTERS: Filters = { maker: null, vram: 0, sort: "cheapest" };
/** GB */
export const VRAM_STEPS = [12, 16, 24, 48];
/* fewer parts than this are quicker to look at than to filter */
const MANY = 12;

/*
 * WordPress only knows the brand of the card, and MSI or ASUS sell GeForce and Radeon cards. The architecture tells who
 * made the chip. A card that matches no line stays under "All".
 */
const MAKERS: [string, RegExp][] = [
  ["NVIDIA", /kepler|maxwell|pascal|volta|turing|ampere|ada lovelace|hopper|blackwell/i],
  ["AMD", /rdna|cdna|gcn/i],
  ["Intel", /\bxe/i],
];
export const makerOf = ({ vram }: Pick<Part, "vram">) => MAKERS.find(([, chips]) => chips.test(vram?.architecture ?? ""))?.[0] ?? null;

export const worthFiltering = (parts: Part[]) => parts.length > MANY;

export const matches = (part: Part, { maker, vram }: Filters) =>
  (!maker || makerOf(part) === maker) && (!vram || (part.vram?.capacity ?? 0) >= vram);

/** The brands to offer, with how many parts each has for the chosen memory. */
export const makersIn = (parts: Part[], filters: Filters) => MAKERS
  .filter(([name]) => parts.some((part) => makerOf(part) === name))
  .map(([name]) => ({ name, count: parts.filter((part) => matches(part, { ...filters, maker: name })).length }));

/** A launch price says little about what an old part costs now, so those parts come after the others. */
export function compare(a: Part, b: Part, sort: Sort) {
  const memory = sort === "vram" ? (b.vram?.capacity ?? 0) - (a.vram?.capacity ?? 0) : 0;
  if (memory) return memory;
  const known = (part: Part) => part.price !== null && !part.launchPrice;
  if (known(a) !== known(b)) return known(a) ? -1 : 1;
  if (!a.price || !b.price) return Number(!a.price) - Number(!b.price);
  return (a.price.amount - b.price.amount) * (sort === "dearest" ? -1 : 1);
}

/* ---- the filters of each category, on the page of all the parts and in the configurator ---- */

/** `any` is the choice that keeps every part. The other choices come from the parts themselves. */
type Filter = { id: string; label: string; any: string } & (
  | { valuesOf: (part: Part) => (string | null)[] }
  /** Keeps the parts that reach an amount. Without `steps`, the amounts of the parts are offered. */
  | { amountOf: (part: Part) => number | null | undefined; unit: string; steps?: number[] }
  /** Keeps the parts up to an amount in dollars. */
  | { costOf: (part: Part) => number | null | undefined; steps: number[] }
);
/** Chosen values, by filter. */
export type Chosen = Record<string, string>;

const socket: Filter = { id: "socket", label: "Socket", any: "All sockets", valuesOf: ({ facts }) => [facts.socket] };
const memory: Filter = { id: "memory", label: "Memory type", any: "All memory types", valuesOf: ({ facts }) => facts.memory };

const brand: Filter = { id: "brand", label: "Brand", any: "All brands", valuesOf: ({ brand }) => [brand] };

/** Every category at once. */
export const ALL = "all";

const FILTERS: Record<string, Filter[]> = {
  /* what several categories share: a socket brings the motherboards and the processors together */
  [ALL]: [
    brand,
    socket,
    memory,
    { id: "price", label: "Price", any: "Any price", costOf: ({ price }) => price?.amount, steps: [100, 200, 500, 1000, 2000] },
  ],
  case: [
    { id: "type", label: "Case type", any: "All case types", valuesOf: ({ enclosure }) => [enclosure] },
    { id: "board", label: "Motherboard it takes", any: "Any motherboard", valuesOf: ({ facts }) => facts.boardSizes },
    { id: "card", label: "Room for the graphics card", any: "Any card length", amountOf: ({ facts }) => facts.maxGpuLength, unit: "mm", steps: [300, 350, 400] },
  ],
  motherboard: [
    socket,
    { id: "size", label: "Format", any: "All formats", valuesOf: ({ facts }) => [facts.boardSize] },
    memory,
    { id: "slots", label: "PCIe x16 slots", any: "Any PCIe x16 slots", amountOf: ({ holds }) => holds.gpu, unit: "PCIe x16 slots" },
  ],
  cpu: [
    brand,
    socket,
    memory,
    { id: "cores", label: "Cores", any: "Any core count", amountOf: ({ cores }) => cores, unit: "cores" },
  ],
  ram: [
    memory,
    { id: "module", label: "Module", any: "All modules", valuesOf: ({ facts }) => facts.modules },
    { id: "capacity", label: "Capacity per stick", any: "Any capacity", amountOf: ({ stick }) => stick.capacity, unit: "GB" },
    { id: "speed", label: "Speed", any: "Any speed", amountOf: ({ stick }) => stick.speed, unit: "MT/s" },
  ],
  "pcie-switch": [{ id: "ports", label: "Graphics cards", any: "Any number of cards", amountOf: ({ holds }) => holds.gpu, unit: "graphics cards" }],
  gpu: [
    { id: "maker", label: "Chip brand", any: "All chips", valuesOf: (part) => [makerOf(part)] },
    { id: "vram", label: "Video memory", any: "Any memory", amountOf: ({ vram }) => vram?.capacity, unit: "GB", steps: VRAM_STEPS },
  ],
  psu: [
    { id: "power", label: "Power", any: "Any power", amountOf: ({ facts }) => facts.power, unit: "W" },
    { id: "efficiency", label: "80 PLUS rating", any: "All ratings", valuesOf: ({ efficiency }) => [efficiency] },
    { id: "size", label: "Format", any: "All formats", valuesOf: ({ facts }) => facts.psuSizes },
  ],
};

function passes(part: Part, filter: Filter, value: string | undefined) {
  if (!value) return true;
  if ("valuesOf" in filter) return filter.valuesOf(part).includes(value);
  if ("costOf" in filter) return (filter.costOf(part) ?? Infinity) <= Number(value);
  return (filter.amountOf(part) ?? 0) >= Number(value);
}

function labelOf(filter: Filter, value: string) {
  if ("valuesOf" in filter) return value;
  const amount = Number(value).toLocaleString("en");
  return "costOf" in filter ? `Up to $${amount}` : `${amount} ${filter.unit} or more`;
}

export const keeps = (kind: string, part: Part, chosen: Chosen) => (FILTERS[kind] ?? []).every((filter) => passes(part, filter, chosen[filter.id]));

export const isFiltered = (chosen: Chosen) => Object.values(chosen).some(Boolean);

/** The filters worth showing for these parts, with the choices that would leave nothing marked as empty. */
export function filtersFor(kind: string, parts: Part[], chosen: Chosen) {
  return (FILTERS[kind] ?? []).flatMap((filter) => {
    const order = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
    const found = "valuesOf" in filter ? parts.flatMap(filter.valuesOf) : "costOf" in filter ? filter.steps : filter.steps ?? parts.map(filter.amountOf);
    const values = [...new Set(found.filter((value) => value != null && value !== 0).map(String))].sort(order)
      // A choice that keeps nothing, or everything, is of no use.
      .filter((value) => { const kept = parts.filter((part) => passes(part, filter, value)).length; return kept > 0 && kept < parts.length; });
    // The other filters may already settle this one: every AM4 board takes DDR4.
    const left = parts.filter((part) => keeps(kind, part, { ...chosen, [filter.id]: "" }));
    const sorts = values.some((value) => { const kept = left.filter((part) => passes(part, filter, value)).length; return kept > 0 && kept < left.length; });
    if (!sorts && !chosen[filter.id]) return [];
    return [{
      id: filter.id, label: filter.label, any: filter.any,
      choices: values.map((value) => ({
        value,
        label: labelOf(filter, value),
        empty: !parts.some((part) => keeps(kind, part, { ...chosen, [filter.id]: value })),
      })),
    }];
  });
}
