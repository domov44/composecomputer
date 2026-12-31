import styles from "../block/LocalAiIntro.module.css";
import { GROUND } from "./Rock";

/* Left side, width and height of each tower, from the back to the front. */
const TOWERS = [
  [150, 74, 300], [262, 88, 420], [388, 70, 350], [500, 92, 390], [596, 60, 250],
  [104, 78, 190], [206, 84, 260], [330, 96, 215], [446, 74, 285], [548, 90, 180],
];
const FACES = ["#17384f", "#1b4059"], SIDES = ["#0f2a3d", "#123045"], ROOFS = ["#2c5a75", "#316580"];

/** The city that sends its light through the cable. */
export default function City() {
  return TOWERS.map(([x, width, height], tower) => {
    const near = tower > 4 ? 1 : 0, top = GROUND + near * 6 - height, side = width * 0.26, floors = Math.floor((height - 26) / 19);
    return (
      <g key={tower}>
        <path fill={FACES[near]} d={`M${x} ${top}h${width}v${height}h${-width}Z`} />
        <path fill={SIDES[near]} d={`M${x + width} ${top}l${side} ${-10}v${height}l${-side} 10Z`} />
        <path fill={ROOFS[near]} d={`M${x} ${top}l${side} -10h${width}l${-side} 10Z`} />
        {tower % 3 === 1 && <path className={styles.mast} d={`M${x + width * 0.6} ${top - 6}v-52`} />}
        {Array.from({ length: floors * 4 }, (_, index) => {
          const column = index % 4, floor = Math.floor(index / 4), step = (width - 12) / 4;
          /* some people sleep */
          if ((index * 7 + tower * 5 + floor * 3) % 11 < 4) return null;
          return (
            <rect key={index} className={styles.window} data-blinks={(index * 5 + tower) % 13 === 0 || undefined}
              style={{ animationDelay: `${-((index * 3 + tower) % 9)}s` }}
              x={(x + 8 + column * step).toFixed(1)} y={top + 14 + floor * 19} width={(step - 5).toFixed(1)} height="9" />
          );
        })}
      </g>
    );
  });
}
