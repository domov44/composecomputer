/*
 * Frame rate of a build in games.
 * It cannot be worked out from the specs of a card, so it starts from an average measured by reviewers on a set of
 * games, kept in WordPress. The processor prepares every frame: the closer the card gets to what it can follow, the more it counts.
 * Memory speed, latency and channels change what the processor can follow. Capacity changes the whole game.
 */
export const RESOLUTIONS = [
  { id: "1080p", name: "1080p", width: 1920, height: 1080 },
  { id: "1440p", name: "1440p (2K)", width: 2560, height: 1440 },
  { id: "4k", name: "4K", width: 3840, height: 2160 },
] as const;
export type Resolution = (typeof RESOLUTIONS)[number]["id"];

export type Quality = "raster" | "rayTracing";
export type CardFps = Record<Quality, Record<Resolution, number | null>> & { source: string | null };

const MONITORS = [60, 75, 100, 120, 144, 165, 180, 240, 360, 480];

/** Memory of the build. Unknown values count as the memory used for the tests. */
export type Memory = { capacity: number | null; speed: number | null; cas: number | null; sticks: number };

/** Time to the first data in ns: a high CL at a high speed can be as quick as a low CL at a low speed. */
export const latency = (speed: number, cas: number) => (2000 * cas) / speed;

/* The memory the processor limits are given for: two sticks of DDR5-6000 CL30. */
const REFERENCE = { speed: 6000, latency: latency(6000, 30) };
/* AM5 halves its memory controller clock above this, and reviews find no steady gain there. */
const USEFUL_SPEED = 6400;
/* 3D V-Cache processors start at 96 MB. They read from memory less often, so slow memory costs them less. */
const LARGE_CACHE = 96;
/*
 * Fitted on reviews. DDR5-4800 CL40 against 6000 CL30: about 1.5% slower with a large cache (TechPowerUp, Tom's Hardware),
 * about 6% without (Tom's Hardware, TechPowerUp). One stick: 2.8% slower with a large cache, 8 to 11% without
 * (Tom's Hardware, 13 games).
 */
const MEMORY_EFFECT = {
  largeCache: { speed: 0.034, latency: 0.015, oneStick: 0.972 },
  standard: { speed: 0.13, latency: 0.06, oneStick: 0.91 },
};
/** Under this, in GB, recent games stutter, and no reviewer gives a usable average. */
const ENOUGH_TO_PLAY = 16;
/** From this, in GB, more memory brings nothing. */
const COMFORTABLE = 24;
/* Average of 8 games on an RTX 5090, 16 GB against 32 GB (PC Gamer). The slowest frames lose far more. */
const TIGHT_FACTOR = 0.97;

/* What the processor of the card tests (9800X3D) can follow: its `cpuGamingFps` in WordPress. */
const TEST_LIMIT = 203.8;
/*
 * The average mixes games held by the card and games held by the processor, so the switch from one to the other is
 * gradual. The higher this is, the sharper the switch. Fitted, together with the limit of the 7600X (164.5), on a duel
 * between the 9800X3D and the 7600X with four cards in three resolutions (TechSpot, 4 games, ultra): 2.2 points off on
 * average. https://www.techspot.com/review/3017-ryzen-9800x3d-vs-7600x-cpu-scaling/
 */
const SHARPNESS = 3.5;
const NOTICEABLE = 0.97;
/* Under this share of what the processor can follow, the card is clearly the limit. */
const CARD_LIMITS = 0.9;

function withLimit(measured: number, limit: number) {
  const missing = Math.max(0, limit ** -SHARPNESS - TEST_LIMIT ** -SHARPNESS);
  return (measured ** -SHARPNESS + missing) ** (-1 / SHARPNESS);
}

export function memoryFactor({ speed, cas, sticks }: Memory, cache: number | null) {
  const effect = cache != null && cache >= LARGE_CACHE ? MEMORY_EFFECT.largeCache : MEMORY_EFFECT.standard;
  const bandwidth = speed ? (Math.min(speed, USEFUL_SPEED) / REFERENCE.speed) ** effect.speed : 1;
  const delay = speed && cas ? (REFERENCE.latency / latency(speed, cas)) ** effect.latency : 1;
  return bandwidth * delay * (sticks === 1 ? effect.oneStick : 1);
}

export type Capacity = "short" | "tight" | "enough";
export function capacityOf({ capacity }: Memory): Capacity {
  if (capacity == null || capacity >= COMFORTABLE) return "enough";
  return capacity >= ENOUGH_TO_PLAY ? "tight" : "short";
}

export type FrameRate = {
  fps: number;
  /** What sets the limit: the card, the processor alone, or the memory that slows it down. Null when it is not clear. */
  limit: "gpu" | "cpu" | "ram" | null;
  /** Fastest common monitor this keeps busy, or null under 60 FPS. */
  monitor: number | null;
};

export function frameRate({ card, limit, cache = null, memory = null, quality, resolution }: {
  card: CardFps;
  /** Most FPS the processor can follow, or null when unknown. */
  limit: number | null;
  cache?: number | null;
  memory?: Memory | null;
  quality: Quality;
  resolution: Resolution;
}): FrameRate | null {
  const measured = card[quality][resolution];
  const capacity = memory ? capacityOf(memory) : "enough";
  // Without enough memory the average means nothing: the game keeps stopping to read from the drive.
  if (!measured || capacity === "short") return null;
  const alone = limit ?? TEST_LIMIT;
  const reached = withLimit(measured, alone * (memory ? memoryFactor(memory, cache) : 1));
  const fps = Math.round(reached * (capacity === "tight" ? TIGHT_FACTOR : 1));
  const floor = measured * NOTICEABLE;
  let heldBy: FrameRate["limit"] = null;
  if (reached < floor) heldBy = withLimit(measured, alone) < floor ? "cpu" : "ram";
  else if (limit != null && measured < limit * CARD_LIMITS) heldBy = "gpu";
  return { fps, limit: heldBy, monitor: MONITORS.findLast((rate) => rate <= fps) ?? null };
}
