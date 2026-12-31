import type { ReactNode } from "react";
import styles from "../block/LocalAiIntro.module.css";

const SHADES = ["#1d4656", "#193c4c", "#245163", "#163543", "#29586a", "#1b4151"];
const TOPS = ["#3f7480", "#386a77", "#477d87"];
const COLUMNS = 7, ROWS = 4;

/** Height of the flat top of a rock, in its drawing of 700 by 900. */
export const GROUND = 560;

/** A rock in the water, that carries what is drawn in it. */
export default function Rock({ children, seed = 0 }: { children?: ReactNode; seed?: number }) {
  const noise = (index: number) => { const value = Math.sin((index + seed) * 127.1) * 43758.5453; return value - Math.floor(value); };
  /* each row is narrower than the one above, and the bottom is a rough point */
  const at = (row: number, column: number) => {
    const across = column / COLUMNS - 0.5, narrow = 1 - 0.72 * (row / ROWS) ** 1.6, rough = row ? 26 : 0;
    const x = 350 + across * 660 * narrow + rough * (noise(row * 11 + column) - 0.5) * 2;
    const y = GROUND + 18 + (row / ROWS) * (320 - 330 * Math.abs(across) ** 1.5) + rough * (noise(row * 7 + column + 50) - 0.5);
    return `${Math.round(x)},${Math.round(y)}`;
  };
  const faces = Array.from({ length: ROWS * COLUMNS }, (_, index) => {
    const row = Math.floor(index / COLUMNS), column = index % COLUMNS;
    return [[at(row, column), at(row, column + 1), at(row + 1, column)], [at(row, column + 1), at(row + 1, column + 1), at(row + 1, column)]];
  }).flat();
  const backs = Array.from({ length: COLUMNS + 1 }, (_, column) => `${Math.round(62 + column * 82.5)},${Math.round(GROUND - 16 + 10 * noise(column + 90))}`);
  return (
    <svg className={styles.rocks} viewBox="0 0 700 900" aria-hidden>
      {faces.map((face, index) => {
        const color = SHADES[Math.floor(noise(index + 200) * SHADES.length)];
        return <polygon key={index} points={face.join(" ")} fill={color} stroke={color} />;
      })}
      {backs.slice(1).map((back, column) => (
        <polygon key={column} points={`${backs[column]} ${back} ${at(0, column + 1)} ${at(0, column)}`} fill={TOPS[column % 3]} stroke={TOPS[column % 3]} />
      ))}
      {children}
    </svg>
  );
}
