import type { Facts } from "./compatibility";
import type { Chip } from "./localAi";
import type { BuildComponent } from "./requests/component";

/** Parts that can be fitted more than once. */
export type Counts = { cpu: number; ram: number; gpu: number; psu: number };

export type Part = {
  slug: string;
  name: string;
  brand: string | null;
  specs: string[];
  /** 0 when the part is sold with another one. */
  price: { amount: number; currency: string } | null;
  /** The price is the one at launch: the current one is unknown. */
  launchPrice: boolean;
  model: string | null;
  facts: Omit<Facts, "count">;
  /** How many parts it takes: sockets and slots of a motherboard, ports of a PCIe switch, bays of a case. */
  holds: { [id in keyof Counts]?: number | null };
  /** Most memory a motherboard takes, in GB. */
  maxMemory: number | null;
  /** Expansion slots of a case. */
  expansionSlots: number | null;
  /** "Mid Tower", "Rackmount"… */
  enclosure: string | null;
  /** A server case: it lies flat and opens on top. */
  rack: boolean;
  watts: number | null;
  cores: number | null;
  /** 80 PLUS rating of a power supply. */
  efficiency: string | null;
  /** GB and GB/s. */
  vram: ({ capacity: number; bandwidth: number } & Chip) | null;
  /** RAM bandwidth of a processor in GB/s, all channels in use, and its limit in MT/s with two sticks per channel. */
  memoryBandwidth: { total: number; channels: number; twoPerChannel: number | null } | null;
  /** One memory stick: size in GB, speed in MT/s. */
  stick: { capacity: number | null; speed: number | null };
};

/**
 * One step per WordPress category that has at least one component. `id` is the category slug.
 * An optional step is never required, and only shows up with a motherboard one of its parts is made for.
 */
export type Step = { id: string; label: string; needs: string | null; optional: boolean; parts: Part[] };

export type Selection = Record<string, string>;

/* Assembly order. `needs` is the part it is physically mounted on. */
const STEPS: { id: string; label: string; needs?: string; optional?: boolean }[] = [
  { id: "case", label: "Case" },
  { id: "motherboard", label: "Motherboard", needs: "case" },
  { id: "cpu", label: "Processor", needs: "motherboard" },
  { id: "cooling", label: "Cooling", needs: "cpu" },
  { id: "ram", label: "Memory", needs: "motherboard" },
  { id: "storage", label: "Storage", needs: "motherboard" },
  { id: "pcie-switch", label: "PCIe switch", needs: "motherboard", optional: true },
  { id: "gpu", label: "Graphics card", needs: "motherboard" },
  { id: "psu", label: "Power supply", needs: "case" },
  { id: "fans", label: "Fans", needs: "case" },
  { id: "monitor", label: "Monitor" },
];

/** Memory modules a motherboard takes. Server boards only take registered memory, unless they also list unbuffered ECC. */
function modulesOf(board: BuildComponent["componentMotherboard"]) {
  // An unticked box is false on every sheet, so the memory type tells the motherboards apart.
  if (!board?.motherboardMemoryType?.length) return [];
  if (!board.motherboardEccRegistered) return ["UDIMM"];
  return board.motherboardEccUnbuffered ? ["RDIMM", "LRDIMM", "UDIMM"] : ["RDIMM", "LRDIMM"];
}

const several = (count: number | null | undefined, name: string) => count && count > 1 && `${count} ${name}`;

function toPart(component: BuildComponent): Part {
  const { componentGeneral: general, componentCpu: cpu, componentMotherboard: board, componentGpu: gpu, componentRam: ram } = component;
  const { componentCase: enclosure, componentPsu: psu, componentPcieSwitch: bridge } = component;
  const amount = general?.currentPrice ?? general?.msrp;
  const currency = general?.currency?.[0];
  const socket = cpu?.cpuSocket?.[0] ?? board?.motherboardSocket?.[0] ?? null;
  const memory = cpu?.cpuMemoryTypes ?? board?.motherboardMemoryType ?? ram?.ramMemoryType ?? [];
  const boardSize = board?.motherboardFormFactor?.[0] ?? null;
  const boardSizes = enclosure?.caseMotherboardFormFactors ?? bridge?.pcieSwitchMotherboardFormFactors ?? [];
  const watts = cpu?.cpuTdpW ?? gpu?.gpuPowerW ?? bridge?.pcieSwitchPowerW;

  return {
    slug: component.slug,
    name: general?.commercialName || component.title,
    brand: component.componentBrands?.nodes[0]?.name ?? null,
    specs: [
      general?.generation,
      socket && `Socket ${socket}`,
      ...memory,
      ram?.ramFormFactor?.[0],
      boardSize,
      several(board?.motherboardSocketCount, "processors"),
      several(board?.motherboardDimmCount, "memory slots"),
      several(board?.motherboardPcieX16Count, "PCIe x16 slots"),
      enclosure?.caseType?.[0],
      bridge?.pcieSwitchPcieVersion,
      several(bridge?.pcieSwitchGpuPorts, "graphics cards"),
      boardSizes.length > 0 && `${boardSizes.length > 1 ? "up to" : "for"} ${boardSizes[0]}`,
      several(enclosure?.casePsuCount, "power supplies"),
      psu?.psuPowerW && `${psu.psuPowerW} W`,
      psu?.psuEfficiency?.[0] && `80 PLUS ${psu.psuEfficiency[0]}`,
      gpu?.vramCapacityGb && `${gpu.vramCapacityGb} GB`,
      gpu?.gpuLengthMm && `${gpu.gpuLengthMm} mm`,
      watts && `${watts} W`,
      ram?.ramModuleCapacityGb && `${ram.ramModuleCapacityGb} GB per stick`,
      ram?.ramSpeedMts && `${ram.ramSpeedMts} MT/s`,
      ram?.ramCasLatency && `CL${ram.ramCasLatency}`,
    ].filter((spec): spec is string => Boolean(spec)),
    price: amount != null && currency && /^[A-Z]{3}$/.test(currency) ? { amount, currency } : null,
    launchPrice: general?.currentPrice == null,
    model: general?.model3dGlb?.node?.mediaItemUrl ?? null,
    facts: {
      socket,
      memory,
      modules: ram?.ramFormFactor ?? modulesOf(board),
      channels: cpu?.cpuMemoryChannels ?? null,
      boardSize,
      boardSizes,
      psuSizes: enclosure?.casePsuFormFactors ?? psu?.psuFormFactor ?? [],
      height: enclosure?.caseHeightMm ?? null,
      passive: gpu?.gpuCoolingType ? gpu.gpuCoolingType.includes("passive") : null,
      thickness: gpu?.gpuSlotWidth ?? null,
      length: gpu?.gpuLengthMm ?? psu?.psuLengthMm ?? null,
      maxGpuLength: enclosure?.caseMaxGpuLengthMm ?? null,
      maxPsuLength: enclosure?.caseMaxPsuLengthMm ?? null,
      power: psu?.psuPowerW ?? null,
      recommendedPower: gpu?.recommendedPsuW ?? null,
      draw: gpu?.gpuPowerW ?? null,
      memorySpeed: ram?.ramSpeedMts ?? cpu?.cpuMemorySpeedMts ?? null,
      memorySpeedTwoPerChannel: cpu?.cpuMemorySpeedTwoPerChannelMts ?? null,
      xmp: Boolean(ram?.ramXmp),
      expo: Boolean(ram?.ramExpo),
    },
    holds: {
      cpu: board?.motherboardSocketCount,
      ram: board?.motherboardDimmCount,
      gpu: board?.motherboardPcieX16Count ?? bridge?.pcieSwitchGpuPorts,
      psu: enclosure?.casePsuCount,
    },
    maxMemory: board?.motherboardMemoryMaxGb ?? null,
    expansionSlots: enclosure?.caseMaxGpuSlots ?? null,
    enclosure: enclosure?.caseType?.[0] ?? null,
    rack: Boolean(enclosure?.caseType?.includes("Rackmount")),
    watts: watts ?? null,
    cores: cpu?.cpuCoreCount ?? null,
    efficiency: psu?.psuEfficiency?.[0] ?? null,
    vram: gpu?.vramCapacityGb && gpu.memoryBandwidthGbs
      ? {
        capacity: gpu.vramCapacityGb, bandwidth: gpu.memoryBandwidthGbs,
        architecture: gpu.gpuArchitecture ?? null, codename: gpu.gpuCodename ?? null, type: gpu.vramType ?? null,
        shaders: gpu.shaderUnits || null, boost: gpu.gpuBoostFrequencyMhz || null,
      }
      : null,
    memoryBandwidth: cpu?.cpuMemoryBandwidthGbs
      ? { total: cpu.cpuMemoryBandwidthGbs, channels: cpu.cpuMemoryChannels || 2, twoPerChannel: cpu.cpuMemorySpeedTwoPerChannelMts || null }
      : null,
    stick: { capacity: ram?.ramModuleCapacityGb || null, speed: ram?.ramSpeedMts || null },
  };
}

export function toSteps(components: BuildComponent[]): Step[] {
  const steps = new Map<string, Step>(STEPS.map(({ id, label, needs, optional }) =>
    [id, { id, label, needs: needs ?? null, optional: Boolean(optional), parts: [] }]));
  for (const component of components) {
    const category = component.componentCategories?.nodes[0];
    if (!category) continue;
    if (!steps.has(category.slug)) {
      steps.set(category.slug, { id: category.slug, label: category.name, needs: null, optional: false, parts: [] });
    }
    steps.get(category.slug)!.parts.push(toPart(component));
  }
  // The first case is the outline shown before any choice: a tower, not a server.
  steps.get("case")!.parts.sort((a, b) => Number(a.rack) - Number(b.rack));
  // Cards without a fan overheat in a tower. In a flat server they still come first, because the others do not fit.
  steps.get("gpu")!.parts.sort((a, b) => Number(a.facts.passive) - Number(b.facts.passive));
  const filled = [...steps.values()].filter((step) => step.parts.length > 0);
  // A step cannot wait for a category that has nothing to offer.
  return filled.map((step) => ({ ...step, needs: filled.some(({ id }) => id === step.needs) ? step.needs : null }));
}

export const partOf = (step: Step | undefined, selection: Selection) =>
  step?.parts.find((part) => part.slug === selection[step.id]);

const partIn = (steps: Step[], id: string, selection: Selection) => partOf(steps.find((step) => step.id === id), selection);

const madeFor = (part: Part, board: Part | undefined) =>
  Boolean(board?.facts.boardSize && part.facts.boardSizes.includes(board.facts.boardSize));

/** The steps to show for a build. */
export function openSteps(steps: Step[], selection: Selection) {
  const board = partIn(steps, "motherboard", selection);
  return steps.filter(({ optional, parts }) => !optional || parts.some((part) => madeFor(part, board)));
}

/** Drop parts whose support is missing: without a motherboard there is nowhere to put a processor. */
export function settle(steps: Step[], selection: Selection): Selection {
  const kept: Selection = {};
  for (const step of steps) {
    const part = partOf(step, selection);
    if (!part || (step.needs && !kept[step.needs])) continue;
    if (step.optional && !madeFor(part, partIn(steps, "motherboard", kept))) continue;
    kept[step.id] = part.slug;
  }
  return kept;
}

/**
 * A whole PC to draw around the chosen parts: the first part of each missing step that goes with the others.
 * `fits` tells whether the part of one step has a place in a selection.
 */
export function draft(steps: Step[], selection: Selection, fits: (selection: Selection, id: string) => boolean): Selection {
  let plan = selection;
  for (const step of steps) {
    if (plan[step.id] || step.optional) continue;
    for (const part of step.parts) {
      const next = settle(steps, { ...plan, [step.id]: part.slug });
      if (!next[step.id] || !fits(next, step.id)) continue;
      plan = next;
      break;
    }
  }
  return plan;
}

/** A whole PC with a given part, or null when no case and motherboard of the site take it. */
export function around(steps: Step[], id: string, slug: string, fits: (selection: Selection, id: string) => boolean): Selection | null {
  const slugs = (step: string) => (step === id ? [slug] : steps.find((item) => item.id === step)?.parts.map((part) => part.slug) ?? []);
  for (const enclosure of slugs("case")) for (const motherboard of slugs("motherboard")) {
    const picked = settle(steps, { case: enclosure, motherboard, [id]: slug });
    if (!picked[id] || Object.keys(picked).some((step) => !fits(picked, step))) continue;
    const plan = draft(steps, picked, fits);
    if (openSteps(steps, plan).every((step) => step.optional || plan[step.id])) return plan;
  }
  return null;
}

/** Two memory sticks, for dual channel. */
export const DEFAULT_COUNTS: Counts = { cpu: 1, ram: 2, gpu: 1, psu: 1 };
/* Names in a shared link. */
const PARAMS = { cpu: "cpus", ram: "sticks", gpu: "gpus", psu: "psus" };
const KINDS = Object.keys(PARAMS) as (keyof Counts)[];

/** Read the counts of a shared link. `quantities` then limits them to what the build takes. */
export function readCounts(params: Record<string, string | string[] | undefined>): Counts {
  const read = (id: keyof Counts) => Math.max(0, Math.floor(Number(params[PARAMS[id]]))) || DEFAULT_COUNTS[id];
  return { cpu: read("cpu"), ram: read("ram"), gpu: read("gpu"), psu: read("psu") };
}

export function writeCounts(params: URLSearchParams, selection: Selection, counts: Counts) {
  for (const id of KINDS) {
    if (selection[id] && counts[id] !== DEFAULT_COUNTS[id]) params.set(PARAMS[id], String(counts[id]));
    else params.delete(PARAMS[id]);
  }
}

export const countOf = (id: string, counts: Counts) => counts[id as keyof Counts] ?? 1;

/**
 * How many of each part are in, and how many can be. On a motherboard with several sockets, each processor brings its
 * own share of the memory and graphics card slots, and the memory is spread evenly between the processors.
 */
export function quantities(steps: Step[], selection: Selection, wanted: Counts) {
  const pick = (id: string) => partIn(steps, id, selection);
  const enclosure = pick("case"), board = pick("motherboard"), bridge = pick("pcie-switch");
  const stick = pick("ram")?.stick.capacity, thickness = pick("gpu")?.facts.thickness;
  const expansion = enclosure?.expansionSlots;

  const sockets = board?.holds.cpu || 1;
  const cpus = selection.cpu ? Math.min(wanted.cpu, sockets) : 1;
  const slots = { ram: board?.holds.ram || DEFAULT_COUNTS.ram, gpu: board?.holds.gpu || 1 };
  // Slots are numbered in turn between the sockets: out of seven, the first processor has four and the second three.
  const reached = (count: number, processors = cpus) =>
    Math.max(1, Math.floor(count / sockets) * processors + Math.min(count % sockets, processors));
  const evenly = (count: number) => Math.max(1, Math.floor(count / cpus)) * cpus;

  const sticks = stick && board?.maxMemory ? board.maxMemory / stick : Infinity;
  // A card that is 2.5 slots thick blocks 3 of them.
  const cards = (processors: number) => {
    const room = thickness && expansion ? Math.floor(reached(expansion, processors) / Math.ceil(thickness)) : Infinity;
    return Math.max(1, Math.min(bridge?.holds.gpu || reached(slots.gpu, processors), room));
  };
  const limits: Counts = {
    cpu: sockets,
    ram: evenly(Math.min(reached(slots.ram), sticks)),
    gpu: cards(bridge ? sockets : cpus),
    psu: enclosure?.holds.psu || 1,
  };
  const counts: Counts = {
    cpu: cpus,
    ram: evenly(Math.min(wanted.ram, limits.ram)),
    gpu: Math.min(wanted.gpu, limits.gpu),
    psu: Math.min(wanted.psu, limits.psu),
  };
  return {
    counts,
    limits,
    /** Slots that only work with one more processor. */
    asleep: { ram: slots.ram - reached(slots.ram), gpu: bridge ? 0 : slots.gpu - reached(slots.gpu) },
    /** Slot 2 is next to the second processor. A server without expansion slots holds the cards itself, side by side. */
    slotOf: (id: string, index: number) =>
      (id === "ram" || (id === "gpu" && expansion && !bridge) ? Math.floor(index / cpus) * sockets + (index % cpus) : index),
    /** Graphics cards that exchange data without going from one processor to another. */
    linked: cards(bridge ? sockets : 1),
  };
}

/** Read a shared `?config=slug,slug` value. Unknown slugs are ignored. */
export function parseConfig(steps: Step[], config: string): Selection {
  const slugs = new Set(config.split(","));
  const found = steps.flatMap((step) => {
    const part = step.parts.find(({ slug }) => slugs.has(slug));
    return part ? [[step.id, part.slug]] : [];
  });
  return settle(steps, Object.fromEntries(found));
}

/** Facts of the chosen parts, by category. */
export function factsOf(steps: Step[], selection: Selection, counts: Counts) {
  return Object.fromEntries(steps.flatMap((step) => {
    const part = partOf(step, selection);
    return part ? [[step.id, { ...part.facts, count: countOf(step.id, counts) }]] : [];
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
