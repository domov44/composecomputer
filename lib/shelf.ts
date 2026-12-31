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
