import { formatPrice } from "@/lib/configurator";
import { placeOfCard, placeOfShoal } from "@/lib/depths";
import { archivo, sofia } from "@/lib/fonts";
import { cardPace, DEFAULTS, estimate, RESERVED } from "@/lib/localAi";
import { getCatalog } from "@/lib/requests/catalog";
import { mediaUrl } from "../configurator/Picture";
import Depths, { type DeepCard, type Shoal } from "../depths/Depths";
import styles from "./CardDepths.module.css";

type Entries = { nodes: { slug?: string | null }[] } | null;

type Props = {
  title: string;
  text?: string | null;
  /** Only their slugs: the figures come from the catalog. */
  cards?: Entries;
  firstCard?: Entries;
  models?: Entries;
  note?: string | null;
};

const slugsOf = (entries?: Entries) => new Set(entries?.nodes.flatMap(({ slug }) => slug ?? []));

/** "GeForce RTX 5090 32GB Founders Edition" is too long under a card. */
const shorten = (name: string) => name.replace(/^GeForce |\s(\d+\s?GB|PCIe|Blackwell).*$/g, "");

/** Graphics cards hang under the sea at the depth of their memory, among the AI models. */
export default async function CardDepths({ title, text, cards: chosenCards, firstCard, models: chosenModels, note }: Props) {
  const catalog = await getCatalog();
  if (!catalog) return null;
  const cardSlugs = slugsOf(chosenCards), modelSlugs = slugsOf(chosenModels), [first] = slugsOf(firstCard);

  const parts = (catalog.steps.find(({ id }) => id === "gpu")?.parts ?? [])
    .flatMap((part) => (cardSlugs.has(part.slug) && part.vram ? [{ part, vram: part.vram }] : []))
    .sort((a, b) => a.vram.capacity - b.vram.capacity);
  const deepest = parts.at(-1)?.vram.capacity ?? 0;
  const models = catalog.models.filter(({ id }) => modelSlugs.has(id)).map((model) => {
    const size = model.sizes[DEFAULTS.precision] + (model.cache * DEFAULTS.context) / 1e9;
    return { model, fish: Math.max(1, Math.round(size)), depth: size + RESERVED.vram };
  }).filter(({ depth }) => depth <= deepest).sort((a, b) => a.depth - b.depth);
  if (!models.length) return null;

  const cards = parts.map(({ part, vram }, rank): DeepCard => ({
    slug: part.slug, ...placeOfCard(rank), capacity: vram.capacity,
    name: shorten(part.name),
    price: part.price && formatPrice(part.price),
    src: part.model && mediaUrl(part.model),
    runs: models.map(({ model }) => {
      const { missing, tokensPerSecond } = estimate({
        model, ...DEFAULTS, mode: "vram", vram: { ...vram, pace: cardPace(vram.architecture, vram.type) }, ram: null, gpuWatts: 0, otherWatts: 0,
      });
      return { missing: missing.vram, speed: tokensPerSecond };
    }),
  }));
  const shoals = models.map(({ model: { id, name }, fish, depth }, rank): Shoal => ({ id, name, fish, depth, ...placeOfShoal(rank, fish) }));

  return (
    <section className={`${styles.root} ${archivo.variable} ${sofia.variable}`} aria-labelledby="card-depths">
      <Depths cards={cards} shoals={shoals} initial={first ?? cards[0].slug} note={note}>
        <h2 id="card-depths">{title}</h2>
        {text && <p>{text}</p>}
      </Depths>
    </section>
  );
}
