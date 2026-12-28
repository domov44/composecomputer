import type { Facts } from "./compatibility";
import type { CardFps } from "./gaming";
import type { BuildComponent } from "./requests/component";

export type Part = {
  slug: string;
  name: string;
  specs: string[];
  price: { amount: number; currency: string } | null;
  model: string | null;
  facts: Facts;
  watts: number | null;
  /** GB and GB/s. */
  vram: { capacity: number; bandwidth: number } | null;
  /** RAM bandwidth of a processor in GB/s, all channels in use. */
  memoryBandwidth: { total: number; channels: number } | null;
  /** One memory stick: size in GB, speed in MT/s, CAS latency in cycles. */
  stick: { capacity: number | null; speed: number | null; cas: number | null };
  fps: CardFps | null;
  /** Most FPS a processor can follow in the same tests. */
  fpsLimit: number | null;
  /** L3 cache of a processor in MB. */
  cache: number | null;
};

/** One step per WordPress category that has at least one component. `id` is the category slug. */
export type Step = { id: string; label: string; needs: string | null; parts: Part[] };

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

function toPart(component: BuildComponent): Part {
  const { componentGeneral: general, componentCpu: cpu, componentMotherboard: board, componentGpu: gpu, componentRam: ram } = component;
  const { componentCase: enclosure, componentPsu: psu } = component;
  const amount = general?.currentPrice ?? general?.msrp;
  const currency = general?.currency?.[0];
  const socket = cpu?.cpuSocket?.[0] ?? board?.motherboardSocket?.[0] ?? null;
  const memory = cpu?.cpuMemoryTypes ?? board?.motherboardMemoryType ?? ram?.ramMemoryType ?? [];
  const boardSize = board?.motherboardFormFactor?.[0] ?? null;
  const watts = cpu?.cpuTdpW ?? gpu?.gpuPowerW;

  return {
    slug: component.slug,
    name: general?.commercialName || component.title,
    specs: [
      general?.generation,
      socket && `Socket ${socket}`,
      ...memory,
      boardSize,
      enclosure?.caseMotherboardFormFactors?.length && `Up to ${enclosure.caseMotherboardFormFactors[0]}`,
      psu?.psuPowerW && `${psu.psuPowerW} W`,
      psu?.psuEfficiency?.[0] && `80 PLUS ${psu.psuEfficiency[0]}`,
      gpu?.gpuLengthMm && `${gpu.gpuLengthMm} mm`,
      watts && `${watts} W`,
      ram?.ramModuleCapacityGb && `${ram.ramModuleCapacityGb} GB per stick`,
      ram?.ramSpeedMts && `${ram.ramSpeedMts} MT/s`,
      ram?.ramCasLatency && `CL${ram.ramCasLatency}`,
    ].filter((spec): spec is string => Boolean(spec)),
    price: amount != null && currency && /^[A-Z]{3}$/.test(currency) ? { amount, currency } : null,
    model: general?.model3dGlb?.node?.mediaItemUrl ?? null,
    facts: {
      socket,
      memory,
      boardSize,
      boardSizes: enclosure?.caseMotherboardFormFactors ?? [],
      length: gpu?.gpuLengthMm ?? psu?.psuLengthMm ?? null,
      maxGpuLength: enclosure?.caseMaxGpuLengthMm ?? null,
      maxPsuLength: enclosure?.caseMaxPsuLengthMm ?? null,
      power: psu?.psuPowerW ?? null,
      recommendedPower: gpu?.recommendedPsuW ?? null,
      memorySpeed: ram?.ramSpeedMts ?? cpu?.cpuMemorySpeedMts ?? null,
      xmp: Boolean(ram?.ramXmp),
      expo: Boolean(ram?.ramExpo),
    },
    watts: watts ?? null,
    vram: gpu?.vramCapacityGb && gpu.memoryBandwidthGbs
      ? { capacity: gpu.vramCapacityGb, bandwidth: gpu.memoryBandwidthGbs }
      : null,
    memoryBandwidth: cpu?.cpuMemoryBandwidthGbs
      ? { total: cpu.cpuMemoryBandwidthGbs, channels: cpu.cpuMemoryChannels || 2 }
      : null,
    stick: { capacity: ram?.ramModuleCapacityGb || null, speed: ram?.ramSpeedMts || null, cas: ram?.ramCasLatency || null },
    fps: gpu
      ? {
          raster: { "1080p": gpu.gamingFps1080p, "1440p": gpu.gamingFps1440p, "4k": gpu.gamingFps4k },
          rayTracing: { "1080p": gpu.gamingRtFps1080p, "1440p": gpu.gamingRtFps1440p, "4k": gpu.gamingRtFps4k },
          source: gpu.gamingFpsSource,
        }
      : null,
    fpsLimit: cpu?.cpuGamingFps || null,
    cache: cpu?.cpuL3TotalMb || null,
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

/** Facts of the chosen parts by category, with `part` in place of the current choice of its step when given. */
export function factsOf(steps: Step[], selection: Selection, step?: Step, part?: Part) {
  return Object.fromEntries(steps.flatMap((item) => {
    const chosen = part && item === step ? part : partOf(item, selection);
    return chosen ? [[item.id, chosen.facts]] : [];
  }));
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
