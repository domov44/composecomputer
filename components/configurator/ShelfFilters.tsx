import type { Part } from "@/lib/configurator";
import { makersIn, matches, VRAM_STEPS, type Filters, type Sort } from "@/lib/shelf";
import styles from "./Configurator.module.css";

const SORTS: { value: Sort; label: string; name: string }[] = [
  { value: "cheapest", label: "Price ↑", name: "Lowest price first" },
  { value: "dearest", label: "Price ↓", name: "Highest price first" },
  { value: "vram", label: "VRAM ↓", name: "Most VRAM first" },
];

/** Choices side by side. One that would leave the shelf empty is disabled. */
function Choices<T>({ label, shown, list, value, onChange }: {
  label: string;
  shown?: boolean;
  list: { value: T; label: string; name?: string; count?: number; empty?: boolean }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className={styles.choices} role="group" aria-label={label}>
      {shown && <span aria-hidden>{label}</span>}
      {list.map((item) => (
        <button key={item.label} type="button" aria-pressed={item.value === value} aria-label={item.name} disabled={item.empty}
          onClick={() => onChange(item.value)}>
          {item.label}{item.count !== undefined && <small>{item.count}</small>}
        </button>
      ))}
    </div>
  );
}

/** Narrows down and orders a shelf with many parts. */
export default function ShelfFilters({ parts, filters, onChange }: {
  parts: Part[];
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  const makers = makersIn(parts, filters);
  const memory = parts.some(({ vram }) => vram);
  const count = (vram: number) => parts.filter((part) => matches(part, { ...filters, vram })).length;

  return (
    <div className={styles.filters}>
      {makers.length > 1 && (
        <Choices label="Chip" value={filters.maker} onChange={(maker) => onChange({ ...filters, maker })} list={[
          { value: null, label: "All", count: parts.filter((part) => matches(part, { ...filters, maker: null })).length },
          ...makers.map(({ name, count }) => ({ value: name, label: name, count, empty: !count })),
        ]} />
      )}
      {memory && (
        <Choices label="VRAM" shown value={filters.vram} onChange={(vram) => onChange({ ...filters, vram })} list={[
          { value: 0, label: "Any" },
          ...VRAM_STEPS.map((size) => ({ value: size, label: `${size} GB+`, name: `${size} GB or more`, empty: !count(size) })),
        ]} />
      )}
      <Choices label="Sort" shown value={filters.sort} onChange={(sort) => onChange({ ...filters, sort })}
        list={SORTS.filter(({ value }) => memory || value !== "vram")} />
    </div>
  );
}
