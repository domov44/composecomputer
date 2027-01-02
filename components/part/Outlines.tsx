import { standOf } from "@/components/configurator/stands";

type Point = [x: number, y: number, z: number];
type Size = Point;
/** Places a point of a face, from its centre. */
type Face = (across: number, up: number) => Point;

const RADIANS = Math.PI / 180;

const line = (points: Point[], closed = false) => ({ points, closed });
const rect = (face: Face, left: number, bottom: number, width: number, height: number) =>
  line([face(left, bottom), face(left + width, bottom), face(left + width, bottom + height), face(left, bottom + height)], true);
const circle = (face: Face, across: number, up: number, radius: number) =>
  line(Array.from({ length: 28 }, (_, index) => {
    const angle = (index / 28) * 2 * Math.PI;
    return face(across + radius * Math.cos(angle), up + radius * Math.sin(angle));
  }), true);
type Line = ReturnType<typeof line>;

/* Usual sizes in millimetres, as the part stands before it turns: x to the right, y up, z towards the visitor. */
const SHAPES: Record<string, { size: Size; details: (size: Size) => Line[] }> = {
  case: {
    size: [220, 470, 450],
    details: ([x, , z]) => {
      const side: Face = (across, up) => [-x / 2, up, across], front: Face = (across, up) => [across, up, z / 2];
      return [
        rect(side, -205, -115, 410, 330), rect(side, -205, -215, 410, 80),
        ...[130, 0, -130].flatMap((up) => [circle(front, 0, up, 58), circle(front, 0, up, 16)]),
      ];
    },
  },
  rack: {
    size: [440, 88, 650],
    details: ([, y, z]) => {
      const top: Face = (across, up) => [across, y / 2, -up], front: Face = (across, up) => [across, up, z / 2];
      return [rect(top, -205, -60, 410, 365), ...[-200, -98, 4, 106].map((left) => rect(front, left, -30, 94, 60))];
    },
  },
  motherboard: {
    size: [244, 305, 30],
    details: ([, , z]) => {
      const front: Face = (across, up) => [across, up, z / 2];
      return [
        rect(front, -48, 32, 72, 72), rect(front, -34, 46, 44, 44),
        ...[50, 62, 74, 86].map((left) => rect(front, left, 0, 5, 132)),
        rect(front, -114, 30, 34, 112),
        ...[-38, -78, -118].map((bottom) => rect(front, -72, bottom, 90, 8)),
        rect(front, 44, -126, 62, 62),
      ];
    },
  },
  cpu: {
    size: [40, 40, 4],
    details: ([, , z]) => {
      const front: Face = (across, up) => [across, up, z / 2];
      return [
        line([front(-13, -17), front(13, -17), front(17, -13), front(17, 13), front(13, 17), front(-13, 17), front(-17, 13), front(-17, -13)], true),
        line([front(-20, -15), front(-15, -20)]), rect(front, -12, -11, 7, 7), line([front(-12, 4), front(12, 4)]), line([front(-12, 8), front(6, 8)]),
      ];
    },
  },
  ram: {
    size: [133, 40, 7],
    details: ([, , z]) => {
      const front: Face = (across, up) => [across, up, z / 2];
      return [
        line([front(-66, -13), front(66, -13)]), line([front(-60, 14), front(-20, 14), front(-10, 6), front(60, 6)]),
        line([front(-60, -7), front(10, -7), front(20, 0), front(60, 0)]),
        ...Array.from({ length: 12 }, (_, index) => line([front(-60 + index * 11, -19), front(-60 + index * 11, -14)])),
      ];
    },
  },
  "pcie-switch": {
    size: [420, 12, 84],
    details: ([, y]) => {
      const top: Face = (across, up) => [across, y / 2, -up];
      return [rect(top, -34, -30, 60, 60), ...[-140, -108, -76, 66, 98, 130].map((left) => rect(top, left, -35, 10, 70))];
    },
  },
  gpu: {
    size: [270, 112, 42],
    details: ([x, y, z]) => {
      const front: Face = (across, up) => [across, up, z / 2];
      return [
        ...[-68, 68].flatMap((across) => [circle(front, across, 0, 46), circle(front, across, 0, 14)]),
        line([front(-22, y / 2), front(-4, 0), front(-22, -y / 2)]), line([front(22, y / 2), front(4, 0), front(22, -y / 2)]),
        /* the bracket, then the connector */
        line([[-x / 2, y / 2, z / 2], [-x / 2, y / 2 + 8, z / 2], [-x / 2 - 12, y / 2 + 8, z / 2]]),
        line([[-x / 2, -y / 2, z / 2], [-x / 2, -y / 2 - 18, z / 2]]),
        line([[-80, -y / 2, 0], [-80, -y / 2 - 8, 0], [8, -y / 2 - 8, 0], [8, -y / 2, 0]]),
      ];
    },
  },
  psu: {
    size: [150, 86, 140],
    details: ([, y, z]) => {
      const top: Face = (across, up) => [across, y / 2, up], back: Face = (across, up) => [across, up, -z / 2];
      return [
        circle(top, 0, 0, 60), circle(top, 0, 0, 40), circle(top, 0, 0, 16),
        rect(back, -62, -22, 30, 40), rect(back, -22, -12, 20, 24), rect(back, 12, -28, 50, 20), rect(back, 12, 4, 50, 20),
      ];
    },
  },
};
/* a category the site does not know yet */
const BOX: (typeof SHAPES)[string] = { size: [200, 130, 200], details: () => [] };

/** The three faces of a box turned to the visitor, then its details. */
function outline(id: string) {
  const { size, details } = SHAPES[id] ?? BOX, [x, y, z] = size.map((side) => side / 2);
  const { span, tilt, turn } = standOf(id === "rack" ? "case" : id, { x, y });
  const sin = Math.sin(turn * RADIANS), cos = Math.cos(turn * RADIANS), lean = Math.sin(tilt * RADIANS), rise = Math.cos(tilt * RADIANS);
  const width = x * 2 * Math.abs(cos) + z * 2 * Math.abs(sin);
  const height = y * 2 * rise + (x * 2 * Math.abs(sin) + z * 2 * Math.abs(cos)) * Math.abs(lean);
  const scale = 100 / Math.max(span * 1000, width);

  const project = ([px, py, pz]: Point) => {
    const away = pz * cos - px * sin;
    return `${((px * cos + pz * sin) * scale).toFixed(1)} ${((away * lean - py * rise) * scale).toFixed(1)}`;
  };
  const side = -Math.sign(sin) * x, cap = Math.sign(lean) * y, front = Math.sign(cos) * z;
  const faces: Line[] = [
    line([[-x, -y, front], [x, -y, front], [x, y, front], [-x, y, front]], true),
    line([[side, -y, -z], [side, -y, z], [side, y, z], [side, y, -z]], true),
    line([[-x, cap, -z], [x, cap, -z], [x, cap, z], [-x, cap, z]], true),
  ];
  return {
    viewBox: [-50, (-height * scale) / 2, 100, height * scale].map((value) => value.toFixed(1)).join(" "),
    paths: [...faces, ...details(size)].map(({ points, closed }) => `M${points.map(project).join("L")}${closed ? "Z" : ""}`),
  };
}

/** One of these drawings, outside of the list. */
export function Outline({ id }: { id: string }) {
  const { viewBox, paths } = outline(id);
  return <svg viewBox={viewBox}>{paths.map((d) => <path key={d} d={d} pathLength={1} />)}</svg>;
}

/** A line drawing of each kind of part, posed like its 3D models. The pictures of `Catalog.tsx` refer to them, so that each one is in the page only once. */
export default function Outlines({ steps }: { steps: string[] }) {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      {[...steps, "rack"].map((id) => {
        const { viewBox, paths } = outline(id);
        return (
          <symbol key={id} id={`outline-${id}`} viewBox={viewBox} overflow="visible">
            {paths.map((d) => <path key={d} d={d} pathLength={1} />)}
          </symbol>
        );
      })}
    </svg>
  );
}
