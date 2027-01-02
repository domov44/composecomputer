export type Stand = { span: number; tilt: number; turn: number; upright?: boolean };

/*
 * How each part poses, in degrees. `span` is the width of the picture in metres: the parts of a step share it, so a
 * small graphics card looks small next to a big one.
 */
const STANDS: Record<string, Stand> = {
  case: { span: 0.5, tilt: 18, turn: 52 },
  motherboard: { span: 0.36, tilt: 6, turn: -24, upright: true },
  cpu: { span: 0.06, tilt: -12, turn: -24 },
  ram: { span: 0.15, tilt: 8, turn: -24 },
  "pcie-switch": { span: 0.45, tilt: 50, turn: -18 },
  gpu: { span: 0.34, tilt: 14, turn: -28 },
  psu: { span: 0.24, tilt: 24, turn: 215 },
};
const RACK: Stand = { span: 0.5, tilt: 34, turn: 40 };
const OTHER: Stand = { span: 0, tilt: 20, turn: 35 };
/** A server case is flat: it shows its top. */
export const standOf = (step: string, { x, y }: { x: number; y: number }) => (step === "case" && y < x / 2 ? RACK : STANDS[step] ?? OTHER);
