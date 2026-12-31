/** Place in % of the width: `x` on a large screen, `narrow` on a small one. */
export type Place = { x: number; narrow: number };

/* Three cards side by side. Each new row moves a little, so its pots are not right under the ones above. */
const COLUMNS = [12.5, 29.5, 46.5], ROWS = [0, 1.5, -1.5], NARROW = [25, 26, 27];

/** Place of a graphics card, from its rank by memory. */
export const placeOfCard = (rank: number): Place =>
  ({ x: COLUMNS[rank % 3] + ROWS[Math.floor(rank / 3) % 3], narrow: NARROW[rank % 3] });

/** Place of a shoal, from its rank by size: left and right in turn. The wider it is, the closer to the middle. */
export function placeOfShoal(rank: number, fish: number): Place {
  /* half of its width, in % of a 1440 pixels screen and of a phone */
  const half = 1.14 * Math.sqrt(fish), narrow = 2.5 * Math.sqrt(fish);
  return rank % 2
    ? { x: 79.5 - half, narrow: Math.min(78, 97 - narrow) }
    : { x: 57 + half, narrow: Math.min(66, 97 - narrow) };
}
