import ModelViewer from "../ModelViewer";
import styles from "./HeroModel.module.css";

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
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d="M3 12h17m-7-7 7 7-7 7" />
              </svg>
            </a>
          ))}
        </div>
      </div>
      {sourceUrl && (
        <div className={styles.stage}>
          <div className={styles.panel} aria-hidden="true">
            <div className={styles.orbit} />
          </div>
          <ModelViewer
            key={sourceUrl}
            model={{ sourceUrl, title: modelAlt || eyebrow || headline }}
            hero
          />
          <div className={styles.hint}>
            <svg width="32" height="22" viewBox="0 0 32 22" fill="none" stroke="currentColor" aria-hidden="true">
              <path d="M15 17C7 17 2 14 2 11s6-6 14-6 14 3 14 6c0 2-3 4-7 5M11 13l4 4-4 4" />
            </svg>
            Glissez pour tourner
          </div>
        </div>
      )}
    </section>
  );
}
