import { archivo, sofia } from "@/lib/fonts";
import { cardPace, DEFAULTS, estimate, ramBandwidth } from "@/lib/localAi";
import { getCatalog } from "@/lib/requests/catalog";
import { mediaUrl } from "../configurator/Picture";
import Currents from "../depths/Currents";
import styles from "./TokenSpeed.module.css";

/* Content of the block, until it has its own fields in WordPress. The figures come from the catalog. */
const CONTENT = {
  title: "Why is it fast, or slow?",
  text: "To write one token, about a short word, the PC reads the whole model again. So the speed depends on the bandwidth: how many GB its memory can read in one second.",
  card: "nvidia-geforce-rtx-5090-founders-edition",
  cpu: "amd-ryzen-5-9600x",
  ram: "corsair-vengeance-rgb-ddr5-6000-cl30",
  sticks: 2,
  model: "qwen3-8-27b",
  vramText: "The memory of the graphics card. Small, but very fast.",
  ramText: "The memory of the PC. It takes what does not fit in VRAM.",
  question: "Why does a model slow down in RAM?",
  answer: "Because I am read in full for every word I write. In VRAM, that takes a blink. In RAM, the same trip takes far longer. And if only a part of me is in RAM, each word still waits for that part. That is why it is better to choose a graphics card with enough memory for the whole model.",
};

/** What tokens per second depend on: the same model goes through the VRAM or the RAM, and an answer is written at the real speed. */
export default async function TokenSpeed() {
  const { title, text, card, cpu, ram, sticks, model: slug, vramText, ramText, question, answer } = CONTENT;
  const catalog = await getCatalog();
  const find = (step: string, part: string) => catalog?.steps.find(({ id }) => id === step)?.parts.find((item) => item.slug === part);
  const gpu = find("gpu", card), processor = find("cpu", cpu), stick = find("ram", ram)?.stick, model = catalog?.models.find(({ id }) => id === slug);
  // Without these figures, there is nothing true to show.
  if (!model || !gpu?.vram || !processor?.memoryBandwidth || !stick?.capacity) return null;

  const slow = ramBandwidth(processor.memoryBandwidth, sticks, stick.speed);
  const setup = {
    model, ...DEFAULTS, vram: { ...gpu.vram, pace: cardPace(gpu.vram.architecture, gpu.vram.type) },
    ram: { capacity: stick.capacity * sticks, bandwidth: slow }, gpuWatts: 0, otherWatts: 0,
  };
  const { needed, missing } = estimate(setup), fish = Math.round(needed);
  if (missing.vram || missing.ram) return null;
  /* one speed for each GB moved to the RAM */
  const speeds = Array.from({ length: fish + 1 }, (_, moved) => estimate({ ...setup, share: 1 - moved / fish }).tokensPerSecond);

  return (
    <section className={`${styles.root} ${archivo.variable} ${sofia.variable}`} aria-labelledby="token-speed">
      <Currents speeds={speeds} card={gpu.model && mediaUrl(gpu.model)} question={question} answer={answer}
        vram={{ name: "VRAM", bandwidth: gpu.vram.bandwidth, text: vramText }} ram={{ name: "RAM", bandwidth: slow, text: ramText }}
        note={`${model.name} in Q4 with an 8K context, on a ${gpu.name} and ${sticks} sticks of RAM. Speeds are estimates. The two shoals swim at the real ratio between the two bandwidths.`}>
        <h2 id="token-speed">{title}</h2>
        <p>{text}</p>
      </Currents>
    </section>
  );
}
