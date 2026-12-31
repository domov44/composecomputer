import styles from "../block/LocalAiIntro.module.css";

/** The one who cuts the cable. */
export default function Crab() {
  return (
    <g className={styles.crab}>
      <path className={styles.legs} d="M-22-6-36 6-32 16M-16-2-26 12-22 20M22-6 36 6 32 16M16-2 26 12 22 20" />
      <path fill="#e2603c" d="M-28-14-16-28H16L28-14 18 0H-18Z" />
      <path fill="#f07f52" d="M-28-14-16-28H16L4-16Z" />
      <path className={styles.legs} d="M-9-27V-37M9-27V-37" />
      <circle cx="-9" cy="-39" r="4.5" fill="#fff" /><circle cx="9" cy="-39" r="4.5" fill="#fff" />
      <circle cx="-8" cy="-39" r="2" fill="#0d2233" /><circle cx="10" cy="-39" r="2" fill="#0d2233" />
      {["left", "right"].map((side) => (
        <g key={side} transform={side === "left" ? "scale(-1 1)" : undefined}>
          <g className={styles.claw}>
            <path className={styles.legs} d="M24-14 38-22" />
            <path fill="#e2603c" d="M34-20 36-40 46-48 45-34 50-30 58-40 58-24 46-14Z" />
          </g>
        </g>
      ))}
    </g>
  );
}
