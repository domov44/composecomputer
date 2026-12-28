/*
 * Compatibility rules. Each WordPress sheet states facts about one part, and the rules compare them: a new part is
 * checked without listing what it works with. To add a rule, add an entry to RULES.
 */

/** What the rules need to know about a part. Null or empty when the WordPress field is not filled. */
export type Facts = {
  socket: string | null;
  /** DDR generations: supported by a processor or a motherboard, used by a memory stick. */
  memory: string[];
  /** Motherboard size, and sizes a case accepts. */
  boardSize: string | null;
  boardSizes: string[];
  /** Graphics card or power supply, in mm. */
  length: number | null;
  /** Room in a case, in mm. */
  maxGpuLength: number | null;
  maxPsuLength: number | null;
  /** Watts a power supply gives, and watts recommended for a graphics card. */
  power: number | null;
  recommendedPower: number | null;
  /** MT/s: rated speed of a memory stick, or official limit of a processor. */
  memorySpeed: number | null;
  xmp: boolean;
  expo: boolean;
};

type Level = "blocking" | "warning";
export type Issue = { level: Level | "unknown"; text: string };

/** The problem in one sentence, null when the parts work together, undefined when a fact is missing. */
type Verdict = string | null | undefined;
type Rule = { level: Level; between: [string, string]; check: (a: Facts, b: Facts) => Verdict };

const isAmd = (socket: string) => /^(AM\d|sTR|sWRX)/i.test(socket);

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
    between: ["gpu", "case"],
    check: (gpu, enclosure) => tooLong("graphics card", gpu.length, enclosure.maxGpuLength),
  },
  {
    level: "blocking",
    between: ["psu", "case"],
    check: (psu, enclosure) => tooLong("power supply", psu.length, enclosure.maxPsuLength),
  },
  {
    level: "warning",
    between: ["psu", "gpu"],
    check: (psu, gpu) => {
      if (!psu.power || !gpu.recommendedPower) return undefined;
      return psu.power >= gpu.recommendedPower
        ? null
        : `The power supply gives ${psu.power} W, ${gpu.recommendedPower} W is recommended for the graphics card.`;
    },
  },
  {
    level: "warning",
    between: ["ram", "cpu"],
    check: (ram, cpu) => {
      if (!ram.memorySpeed || !cpu.memorySpeed) return undefined;
      return ram.memorySpeed <= cpu.memorySpeed
        ? null
        : `${ram.memorySpeed} MT/s is an overclock: the processor is rated for ${cpu.memorySpeed} MT/s, so full speed is not guaranteed.`;
    },
  },
  {
    level: "warning",
    between: ["ram", "cpu"],
    check: (ram, cpu) => {
      if (!cpu.socket) return undefined;
      // Without any profile ticked, the sheet may simply be incomplete.
      if (!ram.xmp && !ram.expo) return undefined;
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
  case: "case", motherboard: "motherboard", cpu: "processor", ram: "memory", gpu: "graphics card", psu: "power supply",
};
