import type { ReactNode, RefObject } from "react";
import type { Model } from "@/lib/localAi";
import { Row } from "./Shelf";
import styles from "./Configurator.module.css";

/** GB of a model, by where they go. */
export type Room = { vram: number; ram: number; missing: number };
export type ModelOption = { model: Model; room: Room; summary?: string; checked: boolean; tone: "good" | "slow" | "misfit" };

/* Pixels between two dots, and across one. */
const PITCH = 8.6, DOT = 6.4;
/** Each dot turns by the golden angle from the previous one, which fills a disc evenly. */
const TURN = Math.PI * (3 - Math.sqrt(5));
/* Beyond this width, the dots shrink instead. */
const WIDEST = 116;
const radius = (count: number) => PITCH * 0.56 * Math.sqrt(count);

/** One dot per GB, from the fastest memory in the middle to what does not fit around it. */
function Dots({ room: { vram, ram, missing } }: { room: Room }) {
  const total = Math.max(1, Math.round(vram + ram + missing));
  const fitting = Math.min(Math.round(vram + ram), missing > 0 ? total - 1 : total);
  const inVram = Math.min(Math.round(vram), fitting);
  const line = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, index) => {
    const away = radius(from + index + 0.5), angle = (from + index) * TURN;
    return `M${(away * Math.cos(angle)).toFixed(1)} ${(away * Math.sin(angle)).toFixed(1)}h0`;
  }).join("");
  const half = radius(total) + DOT / 2, outside = line(fitting, total);
  return (
    <svg className={styles.weight} viewBox={`${-half} ${-half} ${2 * half} ${2 * half}`} width={Math.min(2 * half, WIDEST)} aria-hidden>
      <path data-in="vram" d={line(0, inVram)} strokeWidth={DOT} />
      <path data-in="ram" d={line(inVram, fitting)} strokeWidth={DOT} />
      {outside && <><path data-in="none" d={outside} strokeWidth={DOT - 0.8} /><path data-in="hole" d={outside} strokeWidth={DOT - 3.2} /></>}
    </svg>
  );
}

/** The AI models, chosen on a shelf like the parts. */
export default function ModelShelf({ heading, title, options, onChoose }: {
  heading: RefObject<HTMLHeadingElement | null>;
  title: ReactNode;
  options: ModelOption[];
  onChoose: (id: string) => void;
}) {
  return (
    <div className={`${styles.shelf} ${styles.models}`} role="radiogroup" aria-labelledby="ai-models" data-covers>
      <div className={styles.heading}>
        <h3 id="ai-models" ref={heading} tabIndex={-1}>{title}</h3>
        <ul className={styles.legend}>
          <li data-in="vram">1 GB in VRAM</li>
          <li data-in="ram">1 GB in RAM</li>
          <li data-in="none">1 GB too many</li>
        </ul>
      </div>
      <Row still>
        {options.map(({ model, room, summary, checked, tone }, index) => (
          <label key={model.id} className={styles.pick} data-tone={tone} style={{ animationDelay: `${300 + Math.min(index, 12) * 45}ms` }}>
            <input type="radio" name="ai-model" checked={checked} onChange={() => onChoose(model.id)} />
            <Dots room={room} />
            <span className={styles.tag}>
              <span className={styles.name}>{model.name}</span>
              <span className={styles.price}>{summary}</span>
            </span>
          </label>
        ))}
      </Row>
    </div>
  );
}
