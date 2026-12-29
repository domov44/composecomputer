import { useMemo } from "react";
import { findIssues, FLAT } from "@/lib/compatibility";
import { countOf, draft, factsOf, partOf, quantities, settle, type Counts, type Selection, type Step } from "@/lib/configurator";
import { mediaUrl } from "./Picture";
import type { Build, Look, Placement } from "./scene";

/** What the 3D scene shows: the chosen parts, with the missing ones and the one being tried drawn around them. */
export function useBuild({ steps, selection, wanted, focus, tried, misfit }: {
  steps: Step[];
  selection: Selection;
  wanted: Counts;
  /** Current step. Null once the PC is complete. */
  focus: string | null;
  /** A part shown in its place before it is chosen, and whether it does not fit there. */
  tried: string | undefined;
  misfit: boolean;
}) {
  /* a whole PC, with a part for each step */
  const plan = useMemo(() => {
    const fits = (picked: Selection, id: string) =>
      findIssues(factsOf(steps, picked, quantities(steps, picked, wanted).counts), id)[0]?.level !== "blocking";
    return draft(steps, focus && tried && !misfit ? settle(steps, { ...selection, [focus]: tried }) : selection, fits);
  }, [steps, selection, wanted, focus, tried, misfit]);

  const build = useMemo<Build>(() => {
    const place = (picked: Selection, id: string, look: Look): Placement[] => {
      const part = partOf(steps.find((step) => step.id === id), picked);
      if (!part?.model) return [];
      const { counts, slotOf } = quantities(steps, picked, wanted), src = mediaUrl(part.model);
      return Array.from({ length: countOf(id, counts) }, (_, index) => ({ step: id, name: part.name, src, slot: slotOf(id, index), look }));
    };
    const enclosure = partOf(steps.find(({ id }) => id === "case"), selection);
    const rack = !enclosure?.rack ? null : enclosure.facts.height && enclosure.facts.height < FLAT ? "flat" : "tall";
    const parts = steps.flatMap(({ id }) => place(selection, id, "real"));
    if (focus) for (const { id, optional, parts: [first] } of steps) {
      if (id === focus && tried) parts.push(...place({ ...selection, [id]: tried }, id, misfit ? "misfit" : "sketch"));
      else if (id === focus && optional && !selection[id]) parts.push(...place({ ...selection, [id]: first.slug }, id, "sketch"));
      else if (!selection[id]) parts.push(...place(plan, id, "sketch"));
    }
    // The power supply of a tower is behind a cover: the case turns into a drawing to show it.
    if (focus === "psu" && !rack) parts.push(...place(selection, "case", "sketch"));
    return { parts, focus, rack, complete: focus === null };
  }, [steps, selection, wanted, focus, plan, tried, misfit]);

  return { plan, build };
}
