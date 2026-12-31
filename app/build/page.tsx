import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Configurator from "@/components/configurator/Configurator";
import { parseConfig, readCounts, toSteps } from "@/lib/configurator";
import { toModels } from "@/lib/localAi";
import { getAiModels } from "@/lib/requests/aiModel";
import { getBuildComponents } from "@/lib/requests/component";

export const metadata: Metadata = {
  title: "Make your build | Compose Computer",
  description: "Put a PC or a server together in 3D, then see how fast it runs AI at home.",
};

export default async function BuildPage({ searchParams }: PageProps<"/build">) {
  const [components, aiModels, params] = await Promise.all([
    getBuildComponents(),
    // A build can still be made without the AI results.
    getAiModels().catch((error) => {
      console.error("AI models:", error);
      return [];
    }),
    searchParams,
  ]);
  const steps = toSteps(components);
  if (!steps.length) notFound();

  return (
    <main>
      <Configurator
        steps={steps}
        models={toModels(aiModels)}
        initial={typeof params.config === "string" ? parseConfig(steps, params.config) : {}}
        initialCounts={readCounts(params)}
      />
    </main>
  );
}
