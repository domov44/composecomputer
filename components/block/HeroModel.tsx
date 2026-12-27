import ModelViewer from "../ModelViewer";
import styles from "./HeroModel.module.css";

type HeroLink = { url: string; title: string; target?: string | null };

type Props = {
  eyebrow?: string | null;
  headline: string;
  description?: string | null;
  model?: { node?: { mediaItemUrl?: string | null } | null } | null;
  modelAlt?: string | null;
  autoRotate?: boolean | null;
  primaryLink?: HeroLink | null;
  secondaryLink?: HeroLink | null;
};

export default function HeroModel({
  eyebrow, headline, description, model, modelAlt, autoRotate, primaryLink, secondaryLink,
}: Props) {
  const sourceUrl = model?.node?.mediaItemUrl;

  return (
    <section className={styles.hero} lang="fr">
      <div className={styles.copy}>
        {eyebrow && <p className={styles.label}>{eyebrow}</p>}
        <h1>{headline}</h1>
        {description && <p className={styles.description}>{description}</p>}
        <div className={styles.actions}>
          {[primaryLink, secondaryLink].map((link, index) => link?.url && (
            <a key={index} href={link.url} target={link.target || undefined}
              rel={link.target === "_blank" ? "noopener noreferrer" : undefined}>
              {link.title || link.url}
              <span aria-hidden="true">↗</span>
            </a>
          ))}
        </div>
      </div>
      {sourceUrl && (
        <div className={styles.stage}>
          <div className={styles.frame} aria-hidden="true" />
          <ModelViewer
            key={sourceUrl}
            model={{ sourceUrl, title: modelAlt || eyebrow || headline }}
            hero
            autoRotate={autoRotate ?? true}
          />
        </div>
      )}
    </section>
  );
}
