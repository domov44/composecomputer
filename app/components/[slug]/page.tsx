import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { mediaUrl } from "@/components/configurator/Picture";
import Scale from "@/components/part/Scale";
import Show from "@/components/part/Show";
import Specs from "@/components/part/Specs";
import styles from "@/components/part/Part.module.css";
import { findIssues } from "@/lib/compatibility";
import { around, DEFAULT_COUNTS, factsOf, quantities, toSteps, type Selection, type Step } from "@/lib/configurator";
import { archivo, sofia } from "@/lib/fonts";
import { getBuildComponents, getComponentBySlug, getPeers, type ComponentSheet } from "@/lib/requests/component";
import { formatDate, formatPrice, KINDS, leadOf, toDimensions, toMeasures, toSheet, type SheetSection } from "@/lib/specSheet";

type Props = PageProps<"/components/[slug]">;

// seconds, as in lib/fetchAPI.ts: Next.js only reads a literal here
export const revalidate = 300;

/** Each page is made on its first visit, then kept: making them all at once would send WordPress a request per part, and its host blocks Vercel when there are too many. */
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const component = await getComponentBySlug((await params).slug);
  return {
    title: component ? `${component.title} | Compose Computer` : "Part not found",
    description: leadOf(component?.componentGeneral?.shortDescription ?? "") || undefined,
  };
}

/** A link to a whole PC with this part, without a warning if there is one. */
function linkToBuild(steps: Step[], id: string, slug: string) {
  const fitsWith = (levels: string[]) => (selection: Selection, step: string) =>
    !findIssues(factsOf(steps, selection, quantities(steps, selection, DEFAULT_COUNTS).counts), step).some(({ level }) => levels.includes(level));
  const plan = around(steps, id, slug, fitsWith(["blocking", "warning"])) ?? around(steps, id, slug, fitsWith(["blocking"]));
  return plan && `/build?config=${Object.values(plan).join(",")}`;
}

/** What the page knows besides the ACF fields. */
function toRecord({ slug, databaseId, date, modified }: ComponentSheet, model: string | null | undefined): SheetSection {
  const text = (name: string, label: string, value: string | null) => (value ? [{ name, label, value: { kind: "text" as const, text: value } }] : []);
  return {
    title: "About this page",
    items: [
      ...(model ? [{ name: "glb", label: "3D model", value: { kind: "link" as const, href: mediaUrl(model), text: "Download the GLB file" } }] : []),
      ...text("date", "Published", formatDate(date)), ...text("modified", "Updated", formatDate(modified)),
      ...text("slug", "Slug", slug), ...text("databaseId", "WordPress ID", String(databaseId)),
    ],
  };
}

export default async function ComponentPage({ params }: Props) {
  const { slug } = await params;
  // The page still works without the comparison and the link to the configurator.
  const optional = <Entry,>(request: Promise<Entry[]>) => request.catch((error) => {
    console.error("Part:", error);
    return [] as Entry[];
  });
  const [component, peers, parts] = await Promise.all([getComponentBySlug(slug), optional(getPeers()), optional(getBuildComponents())]);
  if (!component) notFound();

  const { title, componentGeneral: general } = component;
  const category = component.componentCategories?.nodes[0];
  const step = category?.slug ?? "";
  const kind = category && (KINDS[step]?.[0] ?? category.name);
  const brand = component.componentBrands?.nodes.map(({ name }) => name).join(", ");
  const model = general?.model3dGlb?.node?.mediaItemUrl;
  const currency = general?.currency?.[0];
  const price = general?.currentPrice ?? general?.msrp;
  const dimensions = toDimensions(step, component);
  const measures = toMeasures(step, component, peers.filter((peer) => peer.componentCategories?.nodes[0]?.slug === step));
  const build = parts.length > 0 ? linkToBuild(toSteps(parts), step, slug) : null;
  const photos = [general?.mainImage?.node, ...(general?.gallery?.nodes ?? [])].filter((image) => image != null);

  const money = (name: "currentPrice" | "msrp", label: string) => {
    const amount = general?.[name];
    return amount == null ? [] : [{ name, label, value: { kind: "text" as const, text: formatPrice(amount, currency) } }];
  };
  const lead = leadOf(general?.shortDescription ?? "");
  const [first, ...rest] = toSheet(component);
  const product: SheetSection = {
    title: "Product",
    items: [
      ...(brand ? [{ name: "brand", label: "Brand", value: { kind: "text" as const, text: brand } }] : []),
      ...(category ? [{ name: "category", label: "Category", value: { kind: "text" as const, text: kind ?? category.name } }] : []),
      ...money("currentPrice", "Current price"), ...money("msrp", "Launch price"),
      ...(first?.title === "Product" ? first.items : []),
    ],
  };
  const sections = [product, ...(first && first.title !== "Product" ? [first] : []), ...rest, toRecord(component, model)];
  const status = first?.items.find(({ name }) => name === "marketStatus")?.value;
  const cta = <Link className={styles.primary} href={build ?? "/build"}>{build ? "See it in a full PC" : "Open the configurator"}</Link>;

  return (
    <main className={`${styles.root} ${archivo.variable} ${sofia.variable}`}>
      <Show key={slug} src={model ? mediaUrl(model) : null} step={step} title={title} dimensions={dimensions}>
        <section className={styles.chapter} data-chapter="hero">
          <div className={`${styles.pin} ${styles.hero}`} data-pin>
            <p className={styles.top}>
              <Link href="/components">All parts</Link>
              <span>{[kind, brand].filter(Boolean).join(", ")}</span>
            </p>
            <div className={styles.seat} data-seat />
            {lead && <p className={styles.description}>{lead}</p>}
            <div className={styles.offer}>
              <p>
                <strong>{price == null ? "No price yet" : formatPrice(price, currency)}</strong>
                <small>
                  {[price ? (general?.currentPrice == null ? "at launch" : null) : null, status?.kind === "text" ? status.text : null].filter(Boolean).join(", ")}
                </small>
              </p>
              {cta}
            </div>
          </div>
        </section>

        {dimensions.length > 0 && (
          <section className={styles.chapter} data-chapter="plan">
            <div className={`${styles.pin} ${styles.plan}`} data-pin>
              <div className={styles.seat} data-seat />
              <div className={styles.words}>
                <h2>Its real size</h2>
                <dl>{dimensions.map(({ axis, label, text }) => <div key={axis}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
              </div>
            </div>
          </section>
        )}

        {measures.length > 0 && (
          <section className={styles.chapter} data-chapter="night">
            <div className={`${styles.pin} ${styles.night}`} data-pin>
              <div className={styles.seat} data-seat />
              <div className={styles.words}>
                <h2>{measures.some(({ scale }) => scale) ? "Against the others" : "In numbers"}</h2>
                {measures.map(({ label, text, rank, note, scale }) => (
                  <div key={label} className={styles.measure}>
                    <h3>{label}</h3>
                    <strong>{text}</strong>
                    {(rank || note) && <small>{[rank, note].filter(Boolean).join(". ")}</small>}
                    {scale && <Scale slug={slug} label={label} scale={scale} />}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </Show>

      {photos.length > 0 && (
        <div className={styles.photos}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the size of the photos is unknown */}
          {photos.map(({ sourceUrl, altText }) => <img key={sourceUrl} src={sourceUrl} alt={altText || title} loading="lazy" />)}
        </div>
      )}
      <Specs sections={sections} />
      <footer className={styles.end}>
        <p>How about a full PC?</p>
        {cta}
      </footer>
    </main>
  );
}
