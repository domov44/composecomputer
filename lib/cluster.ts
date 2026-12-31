export type Cluster<Point> = { points: Point[]; at: number };

/** Radius in px of a lone circle, of the one of the page, and of a group with its number. Same sizes in Part.module.css. */
const RADIUS = { one: 5, own: 9, group: 13 };
const GAP = 3;

/** Merges the points, sorted by `at`, whose circles would touch on a line of this width in px. */
export function cluster<Point extends { slug: string; at: number }>(points: Point[], width: number, own: string): Cluster<Point>[] {
  const radius = ({ points: [first, ...rest] }: Cluster<Point>) => (rest.length > 0 ? RADIUS.group : first.slug === own ? RADIUS.own : RADIUS.one);
  const clusters: Cluster<Point>[] = [];
  for (const point of points) {
    let last: Cluster<Point> = { points: [point], at: point.at };
    // A merged circle is larger and moves, so it can touch the one before.
    for (let before = clusters.at(-1); before && (last.at - before.at) * width < radius(before) + radius(last) + GAP; before = clusters.at(-1)) {
      clusters.pop();
      last = { points: [...before.points, ...last.points], at: (before.points[0].at + point.at) / 2 };
    }
    clusters.push(last);
  }
  return clusters;
}
