"use client";

import Link from "next/link";
import { useCurtain } from "@/components/curtain/Curtain";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from "react";
import { cluster } from "@/lib/cluster";
import type { Measure } from "@/lib/specSheet";
import styles from "./Part.module.css";

/** Every part of the category on one line. A lone circle opens the page of its part, a numbered one opens the list of its parts. */
export default function Scale({ slug, label, scale: { low, high, points } }: { slug: string; label: string; scale: NonNullable<Measure["scale"]> }) {
  const visit = useCurtain();
  const root = useRef<HTMLDivElement>(null), line = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null), list = useRef<HTMLUListElement>(null);
  const [width, setWidth] = useState(440);
  const clusters = useMemo(() => cluster(points, width, slug), [points, width, slug]);
  const [seen, setSeen] = useState<number | null>(null);
  const [opened, setOpened] = useState<{ index: number; above: boolean } | null>(null);
  const near = seen === null ? undefined : clusters[seen];
  const shown = opened ? clusters[opened.index] : undefined;
  const holdsOwn = (index: number) => clusters[index].points.some((one) => one.slug === slug);

  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => {
      // The circles are not the same at another width.
      setWidth((before) => {
        if (before !== contentRect.width) { setSeen(null); setOpened(null); }
        return contentRect.width;
      });
    });
    observer.observe(track.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!opened) return;
    const own = list.current?.querySelector<HTMLElement>("[data-own]");
    if (own) list.current!.scrollTop = own.offsetTop - list.current!.clientHeight / 2;
    const outside = ({ target }: Event) => { if (!root.current?.contains(target as Node)) setOpened(null); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [opened]);

  function point({ clientX }: PointerEvent<HTMLElement>) {
    const { left, width: size } = track.current!.getBoundingClientRect(), at = (clientX - left) / size;
    let best = 0;
    clusters.forEach((one, index) => { if (Math.abs(one.at - at) < Math.abs(clusters[best].at - at)) best = index; });
    setSeen(best);
  }
  function open() {
    if (seen === null || !near) return;
    if (near.points.length > 1) {
      const { top, bottom } = line.current!.getBoundingClientRect();
      setOpened(opened?.index === seen ? null : { index: seen, above: top > innerHeight - bottom });
    } else if (near.points[0].slug !== slug) visit(`/components/${near.points[0].slug}`);
  }
  function key(event: KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (move) {
      event.preventDefault();
      setOpened(null);
      setSeen(Math.min(clusters.length - 1, Math.max(0, (seen ?? clusters.findIndex((_, index) => holdsOwn(index))) + move)));
    } else if (event.key === "Enter") open();
  }
  function leave({ relatedTarget }: FocusEvent) {
    if (root.current?.contains(relatedTarget)) return;
    setSeen(null);
    // A click on the list itself takes the focus away without giving it to another element.
    if (relatedTarget) setOpened(null);
  }

  return (
    <div ref={root} className={styles.compare} onBlur={leave}
      onKeyDown={(event) => { if (event.key === "Escape" && opened) { setOpened(null); line.current?.focus(); } }}>
      <div ref={line} className={styles.scale} role="group" tabIndex={0}
        aria-label={`${label}: the other parts of the site, from ${low} to ${high}. Arrow keys to browse, Enter to open.`}
        onPointerMove={point} onPointerDown={point} onPointerLeave={() => setSeen(null)} onKeyDown={key}
        onClick={open} data-open={(near && (near.points.length > 1 || near.points[0].slug !== slug)) || undefined}>
        <div ref={track} className={styles.track}>
          {clusters.map((one, index) => (
            <i key={one.points[0].slug} style={{ "--at": one.at } as CSSProperties} data-group={one.points.length > 1 || undefined}
              data-own={holdsOwn(index) || undefined} data-seen={index === seen || index === opened?.index || undefined}>
              {one.points.length > 1 && one.points.length}
            </i>
          ))}
          {near && !opened && (
            <p className={styles.tip} style={{ "--at": near.at } as CSSProperties} role="status">
              {near.points.length > 1 ? <><strong>{near.points.length} parts</strong> {rangeOf(near.points)}</> : <><strong>{near.points[0].text}</strong> {near.points[0].name}</>}
            </p>
          )}
        </div>
        <p className={styles.ends} aria-hidden><span>{low}</span><span>{high}</span></p>
      </div>
      {opened && shown && (
        <ul ref={list} className={styles.group} style={{ "--at": shown.at } as CSSProperties} data-above={opened.above || undefined}
          aria-label={`${label}: ${shown.points.length} parts, ${rangeOf(shown.points)}`}>
          {shown.points.map((one) => (
            <li key={one.slug} data-own={one.slug === slug || undefined}>
              {one.slug === slug
                ? <span aria-current="page"><strong>{one.text}</strong> {one.name}</span>
                : <Link href={`/components/${one.slug}`} prefetch={false}><strong>{one.text}</strong> {one.name}</Link>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function rangeOf(points: { text: string }[]) {
  const first = points[0].text, last = points[points.length - 1].text;
  return first === last ? first : `${first} to ${last}`;
}
