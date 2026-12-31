import styles from "../block/LocalAiIntro.module.css";
import { GROUND } from "./Rock";

/** Fed by the cable of the city. It stands on the drawing of a rock. */
export default function StreetLamp() {
  return (
    <g color="#0c2331">
      <path className={styles.cone} d={`M560 ${GROUND - 246} 486 ${GROUND}H650L588 ${GROUND - 246}Z`} />
      <path fill="none" stroke="currentColor" strokeWidth="9" d={`M620 ${GROUND}V${GROUND - 268}L574 ${GROUND - 278}`} />
      <path fill="currentColor" d={`M604 ${GROUND + 4}H636L630 ${GROUND - 26}H610ZM544 ${GROUND - 252} 560 ${GROUND - 284}H588L604 ${GROUND - 252}Z`} />
      <path className={styles.bulb} d={`M554 ${GROUND - 252}H594L584 ${GROUND - 238}H564Z`} />
    </g>
  );
}
