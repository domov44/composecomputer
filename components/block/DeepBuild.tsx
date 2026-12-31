import Link from "next/link";
import { FLAT } from "@/lib/compatibility";
import { countOf, formatPrice, openSteps, parseConfig, partOf, quantities, readCounts, totals, writeCounts } from "@/lib/configurator";
import { archivo, sofia } from "@/lib/fonts";
import { cardPace, costPerMillion, DEFAULTS, estimate, KWH_PRICE, ramBandwidth, suggest } from "@/lib/localAi";
import { getCatalog } from "@/lib/requests/catalog";
import { mediaUrl } from "../configurator/Picture";
import type { Placement } from "../configurator/scene";
import Seabed from "../depths/Seabed";
import styles from "./DeepBuild.module.css";

type Props = {
  /** The texts can hold `{cost}`, `{model}`, `{speed}`, `{price}` and `{kwh}`. */
  title: string;
  text?: string | null;
  /** A link copied from the configurator. */
  buildLink: string;
  buttonLabel?: string | null;
  secondaryLink?: { url: string; title: string; target?: string | null } | null;
  note?: string | null;
};

const dollars = (amount: number) => formatPrice({ amount, currency: "USD" });

/** A whole PC on the seabed: it puts itself together, lights up, and gives the price of a million tokens. */
export default async function DeepBuild({ title, text, buildLink, buttonLabel, secondaryLink, note }: Props) {
  const catalog = await getCatalog();
  if (!catalog?.models.length) return null;
  const { steps, models } = catalog;
  const shared = Object.fromEntries(new URLSearchParams(buildLink.trim().split("?")[1] ?? ""));
  const selection = parseConfig(steps, shared.config ?? "");
  const { counts, linked, slotOf } = quantities(steps, selection, readCounts(shared));
  const items = steps.flatMap((step) => {
    const part = partOf(step, selection);
    return part ? [{ id: step.id, part, count: countOf(step.id, counts) }] : [];
  });
  const pick = (id: string) => items.find((item) => item.id === id)?.part;
  const enclosure = pick("case"), gpu = pick("gpu"), cpu = pick("cpu"), ram = pick("ram"), bridge = pick("pcie-switch");
  // Without all its parts, or their figures, the sentences would be wrong.
  const whole = openSteps(steps, selection).every(({ id, optional }) => optional || selection[id]);
  if (!whole || !gpu?.vram || !cpu?.memoryBandwidth || !ram?.stick.capacity) return null;

  /* the same as in `LocalAi.tsx` */
  const hardware = {
    vram: { ...gpu.vram, pace: cardPace(gpu.vram.architecture, gpu.vram.type) }, cards: counts.gpu, linked,
    ram: { capacity: ram.stick.capacity * counts.ram, bandwidth: ramBandwidth(cpu.memoryBandwidth, counts.ram / counts.cpu, ram.stick.speed) },
    gpuWatts: gpu.watts ?? 0, otherWatts: (cpu.watts ?? 0) * counts.cpu + (bridge?.watts ?? 0),
  };
  const model = suggest(models, hardware), result = estimate({ ...hardware, model, ...DEFAULTS });
  const cost = costPerMillion(result, KWH_PRICE);
  const values: Record<string, string> = {
    cost: cost < 0.995 ? `${Math.round(cost * 100)} cents` : dollars(Math.round(cost * 100) / 100),
    model: model.name,
    speed: String(Math.round(result.tokensPerSecond)),
    price: totals(items).map(({ amount, currency }) => formatPrice({ amount: Math.round(amount), currency })).join(" + "),
    kwh: dollars(KWH_PRICE),
  };
  const fill = (sentence: string) => sentence.replace(/\{(\w+)\}/g, (code, name) => values[name] ?? code);

  const params = new URLSearchParams();
  writeCounts(params, selection, counts);
  const href = `/build?config=${items.map(({ part }) => part.slug).join(",")}${params.size ? `&${params}` : ""}`;
  const parts = items.flatMap(({ id, part, count }): Placement[] => (part.model
    ? Array.from({ length: count }, (_, index) => ({ step: id, name: part.name, src: mediaUrl(part.model!), slot: slotOf(id, index), look: "real" }))
    : []));
  const rack = !enclosure?.rack ? null : enclosure.facts.height && enclosure.facts.height < FLAT ? "flat" : "tall";

  return (
    <section className={`${styles.root} ${archivo.variable} ${sofia.variable}`} aria-labelledby="deep-build">
      <Seabed parts={parts} rack={rack} label={`3D model of a PC with a ${gpu.name}`}>
        <h2 id="deep-build">{fill(title)}</h2>
        {text && <p>{fill(text)}</p>}
        <div className={styles.actions}>
          <Link href={href}>{buttonLabel || "Start from this PC"}</Link>
          {secondaryLink?.url && (
            <Link href={secondaryLink.url} target={secondaryLink.target || undefined}
              rel={secondaryLink.target === "_blank" ? "noopener noreferrer" : undefined}>
              {secondaryLink.title || secondaryLink.url}
            </Link>
          )}
        </div>
        {note && <small>{fill(note)}</small>}
      </Seabed>
    </section>
  );
}
