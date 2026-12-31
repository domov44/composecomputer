"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { SheetSection, Value } from "@/lib/specSheet";
import styles from "./Part.module.css";

/** Addresses in a note become links. */
function Linked({ text }: { text: string }) {
  return text.split(/(https?:\/\/[^\s)]+[^\s).,;:])/).map((piece, index) => {
    if (index % 2 === 0) return piece;
    return <a key={index} href={piece} target="_blank" rel="noopener noreferrer">{URL.parse(piece)?.hostname.replace(/^www\./, "") ?? piece}</a>;
  });
}

function Show({ value }: { value: Value }) {
  if (value.kind === "link") return <a href={value.href} target="_blank" rel="noopener noreferrer">{value.text}</a>;
  if (value.kind !== "table") return <Linked text={value.text} />;
  return (
    <div className={styles.table} tabIndex={0}>
      <table>
        <thead><tr>{value.head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
        <tbody>{value.rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const wordsOf = (value: Value) => (value.kind === "table" ? [value.head, ...value.rows].flat().join(" ") : value.text);
const idOf = (title: string) => `fiche-${plain(title).replace(/[^a-z0-9]+/g, "-")}`;

/** Everything WordPress knows about the part, with a search. */
export default function Specs({ sections }: { sections: SheetSection[] }) {
  const [query, setQuery] = useState("");
  const root = useRef<HTMLElement>(null);
  const words = plain(query).split(/\s+/).filter(Boolean);
  const found = sections.flatMap(({ title, items }) => {
    const kept = items.filter(({ label, value }) => {
      const text = plain(`${title} ${label} ${wordsOf(value)}`);
      return words.every((word) => text.includes(word));
    });
    return kept.length ? [{ title, items: kept }] : [];
  });
  const count = found.reduce((sum, { items }) => sum + items.length, 0);

  function search(text: string) {
    const below = root.current!.getBoundingClientRect().top < 0;
    // The results are at the top, even for a visitor who is already far down.
    flushSync(() => setQuery(text));
    if (below) root.current!.scrollIntoView();
  }

  return (
    <section ref={root} className={styles.sheet} aria-labelledby="fiche">
      <div className={styles.index}>
        <h2 id="fiche">Fiche technique</h2>
        <label>
          <span>Chercher dans la fiche</span>
          <input type="search" value={query} onChange={(event) => search(event.target.value)} />
        </label>
        <p role="status">{count === 0 ? "Aucun résultat" : `${count} ${count > 1 ? "informations" : "information"}`}</p>
        <nav aria-label="Sections de la fiche">
          {found.map(({ title }) => <a key={title} href={`#${idOf(title)}`}>{title}</a>)}
        </nav>
      </div>
      <div className={styles.sections}>
        {found.map(({ title, items }) => (
          <section key={title} id={idOf(title)}>
            <h3>{title}</h3>
            <dl>
              {items.map(({ name, label, value }) => (
                <div key={name} data-wide={value.kind === "note" || value.kind === "table" || undefined}>
                  <dt>{label}</dt>
                  <dd><Show value={value} /></dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </section>
  );
}
