import Link from "next/link";
import type { ComponentProps } from "react";
import type HeroModel from "../block/HeroModel";
import Landscape from "./Landscape";
import styles from "./Monument.module.css";

export default function Monument({
  headline, description, model, modelAlt, primaryLink, secondaryLink,
}: ComponentProps<typeof HeroModel>) {
  const url = model?.node?.mediaItemUrl;
  if (!url) return null;

  return (
    <section className={styles.hero}>
      <Landscape src={`/api/wordpress-media?url=${encodeURIComponent(url)}`} title={modelAlt || headline} />
      <div className={styles.copy}>
        <h1>{headline}</h1>
        {description && <p>{description}</p>}
        <div className={styles.links}>
          {[primaryLink, secondaryLink].map(link => link?.url && (
            <Link key={link.url} href={link.url} target={link.target || undefined}
              rel={link.target === "_blank" ? "noopener noreferrer" : undefined}>
              {link.title || link.url}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
