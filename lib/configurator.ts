import type { BuildComponent } from "./requests/component";

export type Part = {
  slug: string;
  name: string;
  /** Short facts from the ACF fields, ready to display. */
  specs: string[];
  price: { amount: number; currency: string } | null;
  model: string | null;
  socket: string | null;
  memory: string[];
  recommendedPsuW: number | null;
  watts: number | null;
  /** GB and GB/s. */
  vram: { capacity: number; bandwidth: number } | null;
  /** RAM bandwidth of a processor in GB/s, all channels in use. */
  memoryBandwidth: { total: number; channels: number } | null;
  /** One memory stick: size in GB, speed in MT/s. */
  stick: { capacity: number | null; speed: number | null };
};

/** One step per WordPress category that has at least one component. `id` is the category slug. */
export type Step = { id: string; label: string; needs: string | null; parts: Part[] };

/** Chosen part slug by step id. */
export type Selection = Record<string, string>;

/* Assembly order. `needs` is the part it is physically mounted on. */
const STEPS: { id: string; label: string; needs?: string }[] = [
  { id: "case", label: "Case" },
  { id: "motherboard", label: "Motherboard", needs: "case" },
  { id: "cpu", label: "Processor", needs: "motherboard" },
  { id: "cooling", label: "Cooling", needs: "cpu" },
  { id: "ram", label: "Memory", needs: "motherboard" },
  { id: "storage", label: "Storage", needs: "motherboard" },
  { id: "gpu", label: "Graphics card", needs: "motherboard" },
  { id: "psu", label: "Power supply", needs: "case" },
  { id: "fans", label: "Fans", needs: "case" },
  { id: "monitor", label: "Monitor" },
];

const list = (value: string | string[] | null | undefined) => (value ? [value].flat() : []);

function toPart(component: BuildComponent): Part {
  const { componentGeneral: general, componentCpu: cpu, componentMotherboard: board, componentGpu: gpu, componentRam: ram } = component;
  const amount = general?.currentPrice ?? general?.msrp;
  const currency = general?.currency?.[0];
  const socket = cpu?.cpuSocket || board?.motherboardSocket || null;
  const memory = [...list(cpu?.cpuMemoryTypes), ...list(board?.motherboardMemoryType)];
  const watts = cpu?.cpuTdpW ?? gpu?.gpuPowerW;

  return {
    slug: component.slug,
    name: general?.commercialName || component.title,
    specs: [
      general?.generation,
      socket && `Socket ${socket}`,
      ...memory,
      ...list(board?.motherboardFormFactor),
      gpu?.gpuLengthMm && `${gpu.gpuLengthMm} mm`,
      watts && `${watts} W`,
      ram?.ramModuleCapacityGb && `${ram.ramModuleCapacityGb} GB per stick`,
      ...list(ram?.ramMemoryType),
      ram?.ramSpeedMts && `${ram.ramSpeedMts} MT/s`,
      ram?.ramCasLatency && `CL${ram.ramCasLatency}`,
    ].filter((spec): spec is string => Boolean(spec)),
    price: amount != null && currency && /^[A-Z]{3}$/.test(currency) ? { amount, currency } : null,
    model: general?.model3dGlb?.node?.mediaItemUrl ?? null,
    socket,
    memory,
    recommendedPsuW: gpu?.recommendedPsuW ?? null,
    watts: watts ?? null,
    vram: gpu?.vramCapacityGb && gpu.memoryBandwidthGbs
      ? { capacity: gpu.vramCapacityGb, bandwidth: gpu.memoryBandwidthGbs }
      : null,
    memoryBandwidth: cpu?.cpuMemoryBandwidthGbs
      ? { total: cpu.cpuMemoryBandwidthGbs, channels: cpu.cpuMemoryChannels || 2 }
      : null,
    stick: { capacity: ram?.ramModuleCapacityGb || null, speed: ram?.ramSpeedMts || null },
  };
}

export function toSteps(components: BuildComponent[]): Step[] {
  const steps = new Map<string, Step>(STEPS.map(({ id, label, needs }) => [id, { id, label, needs: needs ?? null, parts: [] }]));
  for (const component of components) {
    const category = component.componentCategories?.nodes[0];
    if (!category) continue;
    if (!steps.has(category.slug)) {
      steps.set(category.slug, { id: category.slug, label: category.name, needs: null, parts: [] });
    }
    steps.get(category.slug)!.parts.push(toPart(component));
  }
  const filled = [...steps.values()].filter((step) => step.parts.length > 0);
  // A step cannot wait for a category that has nothing to offer.
  return filled.map((step) => ({ ...step, needs: filled.some(({ id }) => id === step.needs) ? step.needs : null }));
}

export const partOf = (step: Step | undefined, selection: Selection) =>
  step?.parts.find((part) => part.slug === selection[step.id]);

/** Drop parts whose support is missing: without a motherboard there is nowhere to put a processor. */
export function settle(steps: Step[], selection: Selection): Selection {
  const kept: Selection = {};
  for (const step of steps) {
    if (partOf(step, selection) && (!step.needs || kept[step.needs])) kept[step.id] = selection[step.id];
  }
  return kept;
}

/** How many memory sticks can be fitted. Two is the default, for dual channel. */
export const STICKS = [1, 2] as const;
export type Sticks = (typeof STICKS)[number];

/** Read a shared `?config=slug,slug` value. Unknown slugs are ignored. */
export function parseConfig(steps: Step[], config: string): Selection {
  const slugs = new Set(config.split(","));
  const found = steps.flatMap((step) => {
    const part = step.parts.find(({ slug }) => slugs.has(slug));
    return part ? [[step.id, part.slug]] : [];
  });
  return settle(steps, Object.fromEntries(found));
}

/** Why `part` would not work with the rest of the build. Fields left empty in WordPress are not judged. */
export function conflict(steps: Step[], selection: Selection, step: Step, part: Part): string | null {
  const otherId = { cpu: "motherboard", motherboard: "cpu" }[step.id];
  const otherStep = steps.find(({ id }) => id === otherId);
  const other = partOf(otherStep, selection);
  if (!otherStep || !other) return null;

  const label = otherStep.label.toLowerCase();
  if (part.socket && other.socket && part.socket !== other.socket) {
    return `Uses socket ${part.socket}, but your ${label} uses ${other.socket}.`;
  }
  if (part.memory.length && other.memory.length && !part.memory.some((type) => other.memory.includes(type))) {
    return `Uses ${part.memory.join("/")} memory, but your ${label} uses ${other.memory.join("/")}.`;
  }
  return null;
}

export function formatPrice({ amount, currency }: { amount: number; currency: string }) {
  return new Intl.NumberFormat("en", { style: "currency", currency, trailingZeroDisplay: "stripIfInteger" }).format(amount);
}

/** One total per currency: amounts in different currencies are never added together. */
export function totals(items: { part: Part; count: number }[]) {
  const sums = new Map<string, number>();
  for (const { part: { price }, count } of items) {
    if (price) sums.set(price.currency, (sums.get(price.currency) ?? 0) + price.amount * count);
  }
  return [...sums].map(([currency, amount]) => ({ currency, amount }));
}
