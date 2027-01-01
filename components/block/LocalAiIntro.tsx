import { archivo, sofia } from "@/lib/fonts";
import { getCatalog } from "@/lib/requests/catalog";
import { mediaUrl } from "../configurator/Picture";
import LocalAiScene, { type Side } from "../depths/LocalAiScene";
import styles from "./LocalAiIntro.module.css";

type Props = {
  title: string;
  text?: string | null;
  /** Only its slug: its 3D model comes from the catalog. */
  card?: { nodes: { slug?: string | null }[] } | null;
  local: Side;
  cloud: Side;
  offLabel: string;
  onLabel: string;
  reasons?: { title: string; text?: string | null }[] | null;
};

/** Under the hero: what local AI is, and why it is worth a PC. */
export default async function LocalAiIntro({ title, text, card, local, cloud, offLabel, onLabel, reasons }: Props) {
  const slug = card?.nodes[0]?.slug;
  const part = slug && (await getCatalog())?.steps.find(({ id }) => id === "gpu")?.parts.find((gpu) => gpu.slug === slug);
  return (
    <section className={`${styles.root} ${archivo.variable} ${sofia.variable}`} aria-labelledby="local-ai">
      <LocalAiScene local={local} cloud={cloud} card={part && part.model ? mediaUrl(part.model) : null} offLabel={offLabel} onLabel={onLabel}>
        <h2 id="local-ai">{title}</h2>
        {text && <p>{text}</p>}
      </LocalAiScene>
      <div className={styles.why}>
        {!!reasons?.length && (
          <ul className={styles.reasons}>
            {reasons.map((reason) => <li key={reason.title}><h3>{reason.title}</h3>{reason.text && <p>{reason.text}</p>}</li>)}
          </ul>
        )}
      </div>
    </section>
  );
}
