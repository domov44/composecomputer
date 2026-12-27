import Link from "next/link";
import { Bodoni_Moda, Sofia_Sans } from "next/font/google";
import Lighthouse from "../lighthouse/Lighthouse";
import styles from "./HeroModel.module.css";

const bodoni = Bodoni_Moda({ subsets: ["latin"], style: "italic", axes: ["opsz"], variable: "--font-bodoni" });
const sofia = Sofia_Sans({ subsets: ["latin"], variable: "--font-sofia" });

type HeroLink = { url: string; title: string; target?: string | null };

type Props = {
  eyebrow?: string | null;
  headline: string;
  description?: string | null;
  model?: { node?: { mediaItemUrl?: string | null } | null } | null;
  modelAlt?: string | null;
  primaryLink?: HeroLink | null;
  secondaryLink?: HeroLink | null;
};

export default function HeroModel({
  eyebrow, headline, description, model, modelAlt, primaryLink, secondaryLink,
}: Props) {
  const sourceUrl = model?.node?.mediaItemUrl;
  // `data-ink` marks the text that turns dark when the sun passes behind it.
  const copy = (
    <>
      {eyebrow && <p className={styles.eyebrow} data-ink>{eyebrow}</p>}
      <h1 data-ink>{headline}</h1>
      {description && <p className={styles.description} data-ink>{description}</p>}
      <div className={styles.actions}>
        {[primaryLink, secondaryLink].map((link, index) => link?.url && (
          <Link key={index} href={link.url} target={link.target || undefined}
            rel={link.target === "_blank" ? "noopener noreferrer" : undefined}>
            {link.title || link.url}
          </Link>
        ))}
      </div>
    </>
  );

  return (
    <section className={`${styles.root} ${bodoni.variable} ${sofia.variable}`}>
      {sourceUrl
        ? <Lighthouse key={sourceUrl} sourceUrl={sourceUrl} label={modelAlt || headline}>{copy}</Lighthouse>
        : <div className={styles.hero}><div className={styles.copy}>{copy}</div></div>}
    </section>
  );
}
