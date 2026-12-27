import Link from "next/link";
import { useId } from "react";
import ModelViewer from "../ModelViewer";
import styles from "./HeroModel.module.css";

type HeroLink = { url: string; title: string; target?: string | null };

type Props = {
  eyebrow?: string | null;
  headline: string;
  description?: string | null;
  model?: { node?: { mediaItemUrl?: string | null } | null } | null;
  rotationHint?: string | null;
  modelAlt?: string | null;
  primaryLink?: HeroLink | null;
  secondaryLink?: HeroLink | null;
};

// Vary the control points so each ribbon folds over itself behind the model.
const upperRibbon = Array.from({ length: 32 }, (_, i) =>
  `M0 ${380 + 8*i} C340 ${270 - 14*i} 480 ${780 + 4*i} 730 ${374 - 5*i} S970 ${128 + 9*i} 1200 ${20 + 7*i}`
).join(" ");

const lowerRibbon = Array.from({ length: 26 }, (_, i) =>
  `M0 ${900 - 6*i} C400 ${960 - 11*i} 450 ${140 + 6*i} 790 ${570 + 6*i} S1090 ${340 - 10*i} 1200 ${270 + 4*i}`
).join(" ");

function LightTrails() {
  const gradient = useId();
  return (
    <svg className={styles.trails} viewBox="0 0 1200 1000" preserveAspectRatio="none"
      aria-hidden="true" fill="none">
      <defs>
        <linearGradient id={gradient} x1="0%" y1="65%" x2="100%" y2="35%">
          <stop stopColor="#ff347d" stopOpacity="0" />
          <stop offset=".29" stopColor="#ff5089" />
          <stop offset=".52" stopColor="#856fff" />
          <stop offset=".84" stopColor="#68ecff" />
          <stop offset="1" stopColor="#5484ff" />
        </linearGradient>
      </defs>
      <g stroke={`url(#${gradient})`}>
        <path d={upperRibbon} strokeOpacity=".53" />
        <path d={lowerRibbon} strokeOpacity=".38" />
      </g>
    </svg>
  );
}

export default function HeroModel({
  eyebrow, headline, description, model, modelAlt, rotationHint, primaryLink, secondaryLink,
}: Props) {
  const sourceUrl = model?.node?.mediaItemUrl;

  return (
    <section className={styles.hero} lang="en">
      <div className={styles.copy}>
        {eyebrow && <p className={styles.label}>{eyebrow}</p>}
        <h1>{headline}</h1>
        {description && <p className={styles.description}>{description}</p>}
        <div className={styles.actions}>
          {[primaryLink, secondaryLink].map((link, index) => link?.url && (
            <Link key={index} href={link.url} target={link.target || undefined}
              rel={link.target === "_blank" ? "noopener noreferrer" : undefined}>
              {link.title || link.url}
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                <path d="M3 12h17m-7-7 7 7-7 7" />
              </svg>
            </Link>
          ))}
        </div>
      </div>
      {sourceUrl && (
        <div className={styles.stage}>
          <LightTrails />
          <ModelViewer
            key={sourceUrl}
            model={{ sourceUrl, title: modelAlt || eyebrow || headline }}
            hero
          />
          <div className={styles.hint}>
            <svg width="32" height="22" viewBox="0 0 32 22" fill="none" stroke="currentColor" aria-hidden="true">
              <path d="M15 17C7 17 2 14 2 11s6-6 14-6 14 3 14 6c0 2-3 4-7 5M11 13l4 4-4 4" />
            </svg>
            {rotationHint?.trim() || "Drag to rotate"}
          </div>
        </div>
      )}
    </section>
  );
}
