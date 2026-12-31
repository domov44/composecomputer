import { cache } from "react";
import { toSteps } from "../configurator";
import { toModels } from "../localAi";
import { getAiModels } from "./aiModel";
import { getBuildComponents } from "./component";

/** The parts and the AI models, shared by the blocks of a page. Null when WordPress does not answer: the page goes on without them. */
export const getCatalog = cache(async () => {
  try {
    const [components, models] = await Promise.all([getBuildComponents(), getAiModels()]);
    return { steps: toSteps(components), models: toModels(models) };
  } catch (error) {
    console.error("Catalog:", error);
    return null;
  }
});
