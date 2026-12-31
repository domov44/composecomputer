import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Issue } from "@/lib/compatibility";
import type { Part, Step } from "@/lib/configurator";
import Picture from "./Picture";
import styles from "./Configurator.module.css";

export type Option = {
  option: Part;
  /** How many would go in. */
  count: number;
  price: string;
  found: Issue[];
  /** It is in the PC. */
  checked: boolean;
  impossible: boolean;
};

/** The parts of a step, lined up as 3D objects. The visitor clicks one, or carries it into the PC. */
export default function Shelf({ step, title, hint, heading, options, filters, order, onTry, onChoose }: {
  step: Step;
  title: ReactNode;
  hint: string;
  heading: RefObject<HTMLHeadingElement | null>;
  options: Option[];
  filters: ReactNode;
  /** Changes with the filters: the shelf goes back to its start. */
  order: object | null;
  /** Show a part in its place, before choosing it. */
  onTry: (slug: string | null) => void;
  /** `pointed` with the mouse or a finger: the arrow keys choose every part they go through. */
  onChoose: (slug: string, pointed: boolean) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const id = useId();
  const wish = useRef(0);
  const pointed = useRef(false);
  const [ends, setEnds] = useState({ start: true, end: true });

  /* crossing the shelf must not try every part on the way */
  function wishFor(slug: string | null) {
    clearTimeout(wish.current);
    wish.current = window.setTimeout(() => onTry(slug), slug ? 70 : 160);
  }

  useEffect(() => () => clearTimeout(wish.current), []);

  /* offer the arrows only when some parts are out of sight */
  useEffect(() => {
    const list = row.current;
    if (!list) return;
    list.scrollLeft = 0;
    const measure = () => {
      const { scrollLeft, clientWidth, scrollWidth } = list;
      const start = scrollLeft < 8, end = scrollLeft + clientWidth > scrollWidth - 8;
      setEnds((now) => (now.start === start && now.end === end ? now : { start, end }));
    };
    const resize = new ResizeObserver(measure);
    resize.observe(list);
    list.addEventListener("scroll", measure, { passive: true });
    return () => {
      resize.disconnect();
      list.removeEventListener("scroll", measure);
    };
  }, [order]);

  /* keep the chosen part in sight */
  useEffect(() => {
    const list = row.current, picked = list?.querySelector<HTMLElement>("label:has(:checked)");
    if (list && picked) list.scrollLeft = picked.offsetLeft - (list.clientWidth - picked.offsetWidth) / 2;
  }, []);

  const scroll = (way: number) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: "smooth" });

  return (
    <div className={styles.shelf} role="radiogroup" aria-labelledby={id} data-covers data-filtered={filters ? true : undefined}>
      <div className={styles.heading}>
        <h3 id={id} ref={heading} tabIndex={-1}>{title}</h3>
        <p>{hint}</p>
      </div>
      {filters}
      <div ref={row} className={styles.row} data-start={ends.start || undefined} data-end={ends.end || undefined}
        onPointerDown={() => { pointed.current = true; }} onKeyDown={() => { pointed.current = false; }}>
        {options.map(({ option, price, found, checked, impossible }, index) => (
          <label key={option.slug} className={styles.item} data-part={option.slug} data-misfit={impossible || undefined}
            style={{ animationDelay: `${Math.min(index, 12) * 45}ms` }}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") wishFor(option.slug); }}
            onPointerLeave={(event) => { if (event.pointerType === "mouse" && !event.currentTarget.dataset.held) wishFor(null); }}>
            <input type="radio" name={`build-${step.id}`} value={option.slug} checked={checked} aria-disabled={impossible || undefined}
              onFocus={(event) => { if (event.target.matches(":focus-visible")) wishFor(option.slug); }}
              onBlur={() => wishFor(null)}
              onChange={() => {
                clearTimeout(wish.current);
                if (impossible) onTry(option.slug);
                else onChoose(option.slug, pointed.current);
              }} />
            <Picture part={option} step={step.id} />
            <span className={styles.tag}>
              <span className={styles.name}>{option.name}</span>
              <span className={styles.price}>{impossible ? "Does not fit" : checked ? "In your PC" : price}</span>
              <span className={styles.srOnly}>
                {option.specs.join(", ")}. {impossible ? found[0].text : price}
              </span>
              {!option.model && <small>No 3D model for this part</small>}
            </span>
          </label>
        ))}
      </div>
      {/* the keyboard already moves from one part to the next */}
      <button type="button" className={styles.arrow} data-way="back" tabIndex={-1} aria-hidden hidden={ends.start} onClick={() => scroll(-1)}>
        <svg viewBox="0 0 24 24"><path d="M14.5 5 8 12l6.5 7" /></svg>
      </button>
      <button type="button" className={styles.arrow} data-way="on" tabIndex={-1} aria-hidden hidden={ends.end} onClick={() => scroll(1)}>
        <svg viewBox="0 0 24 24"><path d="M9.5 5 16 12l-6.5 7" /></svg>
      </button>
    </div>
  );
}
