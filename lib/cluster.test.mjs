import assert from "node:assert/strict";
import test from "node:test";
import { cluster } from "./cluster.ts";

const at = (...places) => places.map((place, index) => ({ slug: String(index), at: place }));
const sizes = (points, width) => cluster(points, width, "0").map(({ points: { length } }) => length);

test("equal parts share a circle, distant ones do not", () => {
  assert.deepEqual(sizes(at(0, 0.5, 0.5, 1), 500), [1, 2, 1]);
  assert.equal(cluster(at(0, 0.5, 0.5, 1), 500, "0")[1].at, 0.5);
});

test("a narrow line has fewer circles", () => {
  const points = at(0, 0.1, 0.2, 0.6, 1);
  assert.deepEqual(sizes(points, 500), [1, 1, 1, 1, 1]);
  assert.deepEqual(sizes(points, 100), [3, 1, 1]);
});

test("no part is lost and no circle touches another", () => {
  const points = at(...Array.from({ length: 60 }, (_, index) => (index / 59) ** 2));
  for (const width of [250, 330, 500, 700]) {
    const clusters = cluster(points, width, "20");
    assert.deepEqual(clusters.flatMap((one) => one.points), points);
    clusters.slice(1).forEach((one, index) => {
      if (one.points.length > 1 && clusters[index].points.length > 1) assert.ok((one.at - clusters[index].at) * width >= 29);
    });
  }
});
