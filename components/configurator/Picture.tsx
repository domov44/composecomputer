import type { Part } from "@/lib/configurator";
import styles from "./Configurator.module.css";

/** WordPress does not allow other sites to read its files, so they go through ours. */
export const mediaUrl = (file: string) => `/api/wordpress-media?url=${encodeURIComponent(file)}`;

/** A picture of a part, drawn by the 3D scene (`pictures.ts`). */
export default function Picture({ part, step, look, fit }: {
  part: Part | undefined;
  step: string;
  look?: "real" | "sketch";
  fit?: "round";
}) {
  if (!part?.model) return null;
  return <canvas className={styles.picture} data-model={mediaUrl(part.model)} data-step={step} data-look={look} data-fit={fit} aria-hidden />;
}
