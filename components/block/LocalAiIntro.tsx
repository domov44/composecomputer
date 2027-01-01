import { archivo, sofia } from "@/lib/fonts";
import { getCatalog } from "@/lib/requests/catalog";
import { mediaUrl } from "../configurator/Picture";
import LocalAiScene from "../depths/LocalAiScene";
import styles from "./LocalAiIntro.module.css";

/* Content of the block, until it has its own fields in WordPress. */
const CONTENT = {
  title: "What is local AI?",
  text: "Most AI assistants run on the servers of a company. Local AI does the same work at home: you download a model once, and the graphics card of your PC runs it.",
  /** Slug of the card. */
  card: "nvidia-geforce-rtx-3090-founders-edition",
  local: { title: "On your PC", text: "Your graphics card writes the answer. Your questions stay with you.", after: "Still answering. It does not need the Internet." },
  cloud: { title: "In the cloud", text: "Your question goes to a data center, and the answer comes back.", after: "No connection, no answer." },
  off: "Turn off the Internet",
  on: "Turn the Internet back on",
  reasons: [
    { title: "It is private", text: "What you write stays on your PC." },
    { title: "No subscription", text: "Open models are free to download. You pay for the PC and its electricity." },
    { title: "It works offline", text: "No Internet, no account, and no limit on messages." },
  ],
};

/** Under the hero: what local AI is, and why it is worth a PC. */
export default async function LocalAiIntro() {
  const { title, text, card, local, cloud, off, on, reasons } = CONTENT;
  const part = (await getCatalog())?.steps.find(({ id }) => id === "gpu")?.parts.find(({ slug }) => slug === card);
  return (
    <section className={`${styles.root} ${archivo.variable} ${sofia.variable}`} aria-labelledby="local-ai">
      <LocalAiScene local={local} cloud={cloud} card={part?.model ? mediaUrl(part.model) : null} offLabel={off} onLabel={on}>
        <h2 id="local-ai">{title}</h2>
        <p>{text}</p>
      </LocalAiScene>
      <div className={styles.why}>
        <ul className={styles.reasons}>
          {reasons.map((reason) => <li key={reason.title}><h3>{reason.title}</h3><p>{reason.text}</p></li>)}
        </ul>
      </div>
    </section>
  );
}
