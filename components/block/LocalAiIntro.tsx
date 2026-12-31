import { archivo, sofia } from "@/lib/fonts";
import { getCatalog } from "@/lib/requests/catalog";
import { mediaUrl } from "../configurator/Picture";
import LocalAiScene from "../depths/LocalAiScene";
import styles from "./LocalAiIntro.module.css";

/* Content of the block, until it has its own fields in WordPress. */
const CONTENT = {
  title: "What is local AI?",
  text: "Most AI runs in the cloud, on the servers of a company. Local AI runs on the graphics card of your own PC: you download a model once, and it answers without Internet.",
  /** Slug of the card. */
  card: "nvidia-geforce-rtx-3090-founders-edition",
  local: { title: "On your PC", text: "Your graphics card writes the answers. Your questions never leave the PC.", after: "Still answering. It does not need Internet." },
  cloud: { title: "In the cloud", text: "Your questions go to a data center, and the answers come back.", after: "No connection, no answer." },
  cut: "Cut the cable",
  plug: "Plug it back in",
  reasons: [
    { title: "It stays private", text: "What you write is not sent to anyone." },
    { title: "No subscription", text: "Once you have the PC, you only pay for its electricity." },
    { title: "It is yours", text: "It works without Internet, and the model only changes when you decide." },
  ],
};

/** Under the hero: what local AI is, and why it is worth a PC. */
export default async function LocalAiIntro() {
  const { title, text, card, local, cloud, cut, plug, reasons } = CONTENT;
  const part = (await getCatalog())?.steps.find(({ id }) => id === "gpu")?.parts.find(({ slug }) => slug === card);
  return (
    <section className={`${styles.root} ${archivo.variable} ${sofia.variable}`} aria-labelledby="local-ai">
      <LocalAiScene local={local} cloud={cloud} card={part?.model ? mediaUrl(part.model) : null} cutLabel={cut} plugLabel={plug}>
        <div className={styles.copy}>
          <h2 id="local-ai">{title}</h2>
          <p>{text}</p>
        </div>
      </LocalAiScene>
      <ul className={styles.reasons}>
        {reasons.map((reason) => <li key={reason.title}><h3>{reason.title}</h3><p>{reason.text}</p></li>)}
      </ul>
    </section>
  );
}
