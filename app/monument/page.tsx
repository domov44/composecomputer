import { notFound } from "next/navigation";
import type { ContentBlock } from "@/components/adapter/componentAdapter";
import Monument from "@/components/monument/Monument";
import { getPage } from "@/lib/requests/web_page";

import Worlds from "@/components/monument/worlds/Worlds";
import { fonts } from "@/components/monument/worlds/fonts";

export const dynamic = "force-dynamic";
export const metadata = { title: "Monument — 3D preview", robots: { index: false } };

export default async function MonumentPage({ searchParams }: PageProps<"/monument">) {
  const { page } = await getPage("home");
  const blocks: ContentBlock[] = page?.blocks?.content ?? [];
  const hero = blocks.find(block => block.__typename === "BlocksContentHeroModelLayout");
  if (!hero?.model?.node?.mediaItemUrl) notFound();

  if ((await searchParams).variant === "original") return <main><Monument {...hero} /></main>;

  return (
    <main className={fonts}>
      <Worlds {...hero} />
    </main>
  );
}
