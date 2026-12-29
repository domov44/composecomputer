/*
 * Compatibility rules. Each WordPress sheet states facts about one part, and the rules compare them: a new part is
 * checked without listing what it works with. To add a rule, add an entry to RULES.
 */

/** What the rules need to know about a part. Null or empty when the WordPress field is not filled. */
export type Facts = {
  /** How many are in the build. */
  count: number;
  socket: string | null;
  /** DDR generations: supported by a processor or a motherboard, used by a memory stick. */
  memory: string[];
  /** Memory modules, such as UDIMM or RDIMM: taken by a motherboard, or the type of a stick. */
  modules: string[];
  /** Memory channels of a processor. */
  channels: number | null;
  boardSize: string | null;
  /** Motherboards taken by a case or a PCIe switch. */
  boardSizes: string[];
  /** Format of a power supply, or formats taken by a case. */
  psuSizes: string[];
  /** Height of a case, in mm. */
  height: number | null;
  /** A graphics card without a fan, cooled by the server around it. */
  passive: boolean | null;
  /** Expansion slots covered by a graphics card. */
  thickness: number | null;
  /** Graphics card or power supply, in mm. */
  length: number | null;
  /** Room in a case, in mm. */
  maxGpuLength: number | null;
  maxPsuLength: number | null;
  /** Watts a power supply gives, watts recommended for a PC with one graphics card, and watts the card draws. */
  power: number | null;
  recommendedPower: number | null;
  draw: number | null;
  /** MT/s: rated speed of a memory stick, or official limit of a processor. */
  memorySpeed: number | null;
  /** MT/s: official limit of a processor with two sticks per channel. */
  memorySpeedTwoPerChannel: number | null;
  xmp: boolean;
  expo: boolean;
};

type Level = "blocking" | "warning";
export type Issue = { level: Level | "unknown"; text: string };

/** The problem in one sentence, null when the parts work together, undefined when a fact is missing. */
type Verdict = string | null | undefined;
type Rule = { level: Level; between: [string, string]; check: (a: Facts, b: Facts) => Verdict };

/** Memory channels of all the processors, 0 when unknown. Each channel reads one stick at a time. */
const channelsOf = ({ channels, count }: Facts) => (channels ?? 0) * count;

const isAmd = (socket: string) => /^(AM\d|sTR|sWRX)/i.test(socket);

/** Two rack units, in mm. Under this, a graphics card lies flat against the lid, where a fan gets no air. */
export const FLAT = 89;

const RULES: Rule[] = [
  {
    level: "blocking",
    between: ["cpu", "motherboard"],
    check: (cpu, board) => {
      if (!cpu.socket || !board.socket) return undefined;
      return cpu.socket === board.socket ? null : `The processor uses socket ${cpu.socket}, the motherboard ${board.socket}.`;
    },
  },
  {
    level: "blocking",
    between: ["cpu", "motherboard"],
    check: (cpu, board) => {
      if (!cpu.memory.length || !board.memory.length) return undefined;
      return cpu.memory.some((type) => board.memory.includes(type))
        ? null
        : `The processor supports ${cpu.memory.join(" or ")}, the motherboard takes ${board.memory.join(" or ")}.`;
    },
  },
  {
    level: "blocking",
    between: ["ram", "motherboard"],
    check: (ram, board) => {
      if (!ram.memory.length || !board.memory.length) return undefined;
      return ram.memory.some((type) => board.memory.includes(type))
        ? null
        : `The memory is ${ram.memory.join("/")}, the motherboard takes ${board.memory.join(" or ")}.`;
    },
  },
  {
    level: "blocking",
    between: ["ram", "motherboard"],
    check: (ram, board) => {
      if (!ram.modules.length || !board.modules.length) return undefined;
      return ram.modules.some((type) => board.modules.includes(type))
        ? null
        : `The memory is ${ram.modules.join("/")}, the motherboard takes ${board.modules.join(" or ")}.`;
    },
  },
  {
    level: "blocking",
    between: ["motherboard", "case"],
    check: (board, enclosure) => {
      if (!board.boardSize || !enclosure.boardSizes.length) return undefined;
      return enclosure.boardSizes.includes(board.boardSize)
        ? null
        : `The motherboard is ${board.boardSize}, the case takes ${enclosure.boardSizes.join(", ")}.`;
    },
  },
  {
    level: "blocking",
    between: ["pcie-switch", "motherboard"],
    check: (bridge, board) => {
      if (!board.boardSize || !bridge.boardSizes.length) return undefined;
      return bridge.boardSizes.includes(board.boardSize)
        ? null
        : `The motherboard is ${board.boardSize}, the switch is made for ${bridge.boardSizes.join(", ")}.`;
    },
  },
  {
    level: "blocking",
    between: ["gpu", "case"],
    check: (gpu, enclosure) => tooLong("graphics card", gpu.length, enclosure.maxGpuLength),
  },
  {
    level: "blocking",
    between: ["gpu", "case"],
    check: (gpu, enclosure) => {
      if (gpu.passive == null || !enclosure.height) return undefined;
      return gpu.passive || enclosure.height >= FLAT
        ? null
        : "This flat case only takes graphics cards without fans.";
    },
  },
  {
    level: "warning",
    between: ["gpu", "case"],
    check: (gpu, enclosure) => {
      if (gpu.passive == null || !enclosure.height) return undefined;
      return gpu.passive && enclosure.height >= FLAT
        ? "The graphics card has no fan: it overheats in this case unless you add a fan that blows through it."
        : null;
    },
  },
  {
    level: "warning",
    between: ["gpu", "motherboard"],
    check: (gpu) => {
      if (gpu.count === 1) return null;
      if (!gpu.thickness) return undefined;
      // Two PCIe x16 slots are at least two slots apart, often three or four.
      return gpu.thickness > 2
        ? `Each graphics card covers ${gpu.thickness} slots: check that the motherboard leaves enough space between them.`
        : null;
    },
  },
  {
    level: "blocking",
    between: ["psu", "case"],
    // Only the ATX format leaves the length free: the others also set it.
    check: (psu, enclosure) => (psu.psuSizes.length && !psu.psuSizes.includes("ATX")
      ? null
      : tooLong("power supply", psu.length, enclosure.maxPsuLength)),
  },
  {
    level: "blocking",
    between: ["psu", "case"],
    check: (psu, enclosure) => {
      if (!psu.psuSizes.length || !enclosure.psuSizes.length) return undefined;
      return psu.psuSizes.some((size) => enclosure.psuSizes.includes(size))
        ? null
        : `The power supply is ${psu.psuSizes.join("/")}, the case takes ${enclosure.psuSizes.join(" or ")}.`;
    },
  },
  {
    level: "warning",
    between: ["psu", "gpu"],
    check: (psu, gpu) => {
      if (!psu.power || !gpu.recommendedPower || (gpu.count > 1 && !gpu.draw)) return undefined;
      const needed = gpu.recommendedPower + (gpu.count - 1) * (gpu.draw ?? 0);
      return psu.power >= needed
        ? null
        : `The power supply gives ${psu.power} W, ${needed} W is recommended for ${gpu.count > 1 ? `${gpu.count} graphics cards` : "the graphics card"}.`;
    },
  },
  {
    level: "warning",
    between: ["ram", "cpu"],
    check: (ram, cpu) => {
      const channels = channelsOf(cpu);
      if (!channels) return undefined;
      return ram.count < channels
        ? `The ${cpu.count > 1 ? "processors read" : "processor reads"} ${channels} sticks at once: with ${ram.count}, the memory runs at ${Math.round((100 * ram.count) / channels)}% of its speed.`
        : null;
    },
  },
  {
    level: "warning",
    between: ["ram", "cpu"],
    check: (ram, cpu) => {
      if (!ram.memorySpeed || !cpu.memorySpeed) return undefined;
      const channels = channelsOf(cpu), slowed = channels > 0 && ram.count > channels && cpu.memorySpeedTwoPerChannel;
      if (ram.memorySpeed <= (slowed || cpu.memorySpeed)) return null;
      return slowed
        ? `With more than ${channels} sticks, the processor is rated for ${slowed} MT/s instead of ${cpu.memorySpeed}: ${ram.memorySpeed} MT/s is an overclock, so full speed is not guaranteed.`
        : `${ram.memorySpeed} MT/s is an overclock: the processor is rated for ${cpu.memorySpeed} MT/s, so full speed is not guaranteed.`;
    },
  },
  {
    level: "warning",
    between: ["ram", "cpu"],
    check: (ram, cpu) => {
      const channels = channelsOf(cpu);
      if (!ram.modules.length || !channels) return undefined;
      // The rule above gives the exact speed, when the sheet of the processor has it.
      if (cpu.memorySpeedTwoPerChannel) return null;
      // AMD rates the 9800X3D for DDR5-5600 with two sticks, and DDR5-3600 with four. Registered memory is made for this.
      // https://www.amd.com/en/products/processors/desktops/ryzen/9000-series/amd-ryzen-7-9800x3d.html
      return ram.modules.includes("UDIMM") && ram.count > channels
        ? `${ram.count} sticks often have to run slower than ${channels}. Check the memory list of the motherboard.`
        : null;
    },
  },
  {
    level: "warning",
    between: ["ram", "cpu"],
    check: (ram, cpu) => {
      if (!cpu.socket) return undefined;
      // Without any profile ticked, the sheet may simply be incomplete. Up to the official speed, no profile is needed.
      if (!ram.xmp && !ram.expo) return ram.memorySpeed && cpu.memorySpeed && ram.memorySpeed <= cpu.memorySpeed ? null : undefined;
      return ram.xmp && !ram.expo && isAmd(cpu.socket)
        ? "The memory has an Intel XMP profile but no AMD EXPO profile, so its speed may need manual settings."
        : null;
    },
  },
];

function tooLong(name: string, length: number | null, room: number | null): Verdict {
  if (!length || !room) return undefined;
  return length <= room ? null : `The ${name} is ${length} mm long, the case has room for ${room} mm.`;
}

const ORDER = { blocking: 0, warning: 1, unknown: 2 };

/**
 * Problems in a build, worst first. `parts` holds the facts by category slug.
 * With `only`, keep the rules that involve this category.
 */
export function findIssues(parts: Partial<Record<string, Facts>>, only?: string): Issue[] {
  const issues: Issue[] = [];
  const unchecked = new Set<string>();
  for (const { level, between, check } of RULES) {
    const [a, b] = between.map((id) => parts[id]);
    if (!a || !b || (only && !between.includes(only))) continue;
    const verdict = check(a, b);
    if (verdict) issues.push({ level, text: verdict });
    if (verdict === undefined) unchecked.add(between.map((id) => NAMES[id]).join(" and "));
  }
  // A missing fact is said once per pair, and never passes for compatible.
  for (const pair of unchecked) issues.push({ level: "unknown", text: `Not fully checked: ${pair} (missing data).` });
  return issues.sort((x, y) => ORDER[x.level] - ORDER[y.level]);
}

const NAMES: Record<string, string> = {
  case: "case", motherboard: "motherboard", cpu: "processor", ram: "memory", "pcie-switch": "PCIe switch", gpu: "graphics card",
  psu: "power supply",
};
