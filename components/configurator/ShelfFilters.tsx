import FilterSelects, { ClearFilters } from "@/components/part/FilterSelects";
import type { Part, Step } from "@/lib/configurator";
import { isFiltered, makersIn, matches, VRAM_STEPS, type Chosen, type Filters, type Sort } from "@/lib/shelf";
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

function Search({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder="Search" aria-label="Search for a part" />;
}

/** Narrows down and orders the many graphics cards. */
export default function ShelfFilters({ parts, query, onSearch, onClear, filters, onChange }: {
  parts: Part[];
  query: string;
  onSearch: (query: string) => void;
  onClear: () => void;
  filters: Filters;
  onChange: (filters: Filters) => void;
}) {
  const makers = makersIn(parts, filters);
  const memory = parts.some(({ vram }) => vram);
  const count = (vram: number) => parts.filter((part) => matches(part, { ...filters, vram })).length;

  return (
    <div className={styles.filters}>
      <Search value={query} onChange={onSearch} />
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
      {(query || filters.maker || filters.vram > 0) && <ClearFilters className={styles.clear} onClear={onClear} />}
    </div>
  );
}

/** Without `sort`, the parts stay in the order of the site. */
export type StepChoice = { chosen: Chosen; sort: Sort | null };
export const NO_CHOICE: StepChoice = { chosen: {}, sort: null };

/** Narrows down and orders the parts of any other step. */
export function StepFilters({ step, query, onSearch, onClear, choice, onChange }: {
  step: Step;
  query: string;
  onSearch: (query: string) => void;
  onClear: () => void;
  choice: StepChoice;
  onChange: (choice: StepChoice) => void;
}) {
  return (
    <div className={styles.filters}>
      <Search value={query} onChange={onSearch} />
      <FilterSelects kind={step.id} parts={step.parts} chosen={choice.chosen} onChange={(chosen) => onChange({ ...choice, chosen })} />
      <select value={choice.sort ?? ""} onChange={(event) => onChange({ ...choice, sort: (event.target.value || null) as Sort | null })}
        aria-label="Sort" data-set={choice.sort ? true : undefined}>
        <option value="">Newest</option>
        <option value="cheapest">Lowest price</option>
        <option value="dearest">Highest price</option>
      </select>
      {(query || isFiltered(choice.chosen)) && <ClearFilters className={styles.clear} onClear={onClear} />}
    </div>
  );
}
