import type { Part } from "@/lib/configurator";
import { filtersFor, type Chosen } from "@/lib/shelf";

/** The filters of a category, one list each. A choice that would leave nothing is disabled. */
export default function FilterSelects({ kind, parts, chosen, onChange }: {
  kind: string;
  parts: Part[];
  chosen: Chosen;
  onChange: (chosen: Chosen) => void;
}) {
  return filtersFor(kind, parts, chosen).map(({ id, label, any, choices }) => (
    <select key={`${kind}-${id}`} value={chosen[id] ?? ""} onChange={(event) => onChange({ ...chosen, [id]: event.target.value })}
      aria-label={label} data-set={chosen[id] ? true : undefined}>
      <option value="">{any}</option>
      {choices.map(({ value, label, empty }) => <option key={value} value={value} disabled={empty && value !== chosen[id]}>{label}</option>)}
    </select>
  ));
}

/** Clears the filters and the search. It leaves with them, so the first field takes the focus. */
export function ClearFilters({ onClear, className }: { onClear: () => void; className: string }) {
  return (
    <button type="button" className={className} onClick={(event) => {
      event.currentTarget.parentElement?.querySelector<HTMLElement>("select, [role=group] button")?.focus();
      onClear();
    }}>Clear filters</button>
  );
}
