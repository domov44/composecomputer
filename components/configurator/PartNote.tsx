import Link from "next/link";
import type { ReactNode } from "react";
import type { Issue } from "@/lib/compatibility";
import type { Option } from "./Shelf";
import styles from "./Configurator.module.css";

const ISSUE_LABELS: Record<Issue["level"], string> = { blocking: "Does not fit.", warning: "Good to know.", unknown: "" };

/** What to know about a part, tied to it by a line: the one in the PC, or the one being tried. */
export default function PartNote({ shown: { option, price, found, checked, impossible }, quantity, passing, next, onNext, onRemove }: {
  shown: Option;
  quantity: ReactNode;
  /** The next step is about to open by itself. */
  passing: boolean;
  /** Label of the button that goes on, when the build can. */
  next: string | null;
  onNext: () => void;
  onRemove: () => void;
}) {
  const issues = impossible ? found.slice(0, 1) : found;
  return (
    <div className={styles.note} data-note data-tone={impossible ? "misfit" : checked ? undefined : "trial"}>
      <p className={styles.noteHead}>
        <strong>{option.name}</strong>
        <span>{price}</span>
      </p>
      {option.specs.length > 0 && <small>{option.specs.join(", ")}</small>}
      {issues.length > 0 && (
        <div className={styles.issues}>
          {issues.map(({ level, text }) => (
            <p key={text} data-level={level}>
              {ISSUE_LABELS[level] && <strong>{ISSUE_LABELS[level]} </strong>}{text}
            </p>
          ))}
        </div>
      )}
      {checked && quantity}
      {checked && !passing && (
        <div className={styles.actions}>
          {next && <button type="button" className={styles.primary} onClick={onNext}>{next}</button>}
          <Link href={`/components/${option.slug}`}>Details</Link>
          <button type="button" className={styles.link} onClick={onRemove}>Remove</button>
        </div>
      )}
    </div>
  );
}
