
import ComponentAdapter, { type ContentBlock } from '@/components/adapter/componentAdapter';
import { getPage } from '@/lib/requests/web_page';
import Configurator from '@/components/configurator/Configurator';
import { parseConfig, readCounts, toSteps } from '@/lib/configurator';
import { toModels } from '@/lib/localAi';
import { getAiModels } from '@/lib/requests/aiModel';
import { getBuildComponents } from '@/lib/requests/component';
import { Fragment } from 'react';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const data = await getPage('home');
  const page = data?.page;

  const title = page?.seo?.title || page?.title || 'Template';
  const description = page?.seo?.metaDesc || 'Hey im Ronan, come to see my portfolio made with love :D.';
  const ogImage = page?.featuredImage?.node?.sourceUrl || '/images/ronanscotet_website.png';

  return {
    metadataBase: new URL('https://www.template.ronanscotet.com'),
    title,
    description,
    openGraph: {
      title,
      description,
      images: [
        {
          url: ogImage,
          alt: page?.featuredImage?.node?.altText || 'Template de site par Ronan Scotet',
        },
      ],
    },
  };
}

export default async function Page({ searchParams }: PageProps<'/'>) {
  const [data, components, aiModels, params] = await Promise.all([
    getPage('home'),
    // The page still works without the configurator.
    getBuildComponents().catch((error) => {
      console.error('Configurator:', error);
      return [];
    }),
    getAiModels().catch((error) => {
      console.error('AI models:', error);
      return [];
    }),
    searchParams,
  ]);
  const page = data?.page;
  const contentPage: ContentBlock[] = page?.blocks?.content || [];
  const hero = contentPage.findIndex((block) => block.__typename === 'BlocksContentHeroModelLayout');
  const steps = toSteps(components);
  const configurator = steps.length > 0 && (
    <Configurator
      steps={steps}
      models={toModels(aiModels)}
      initial={typeof params.config === 'string' ? parseConfig(steps, params.config) : {}}
      initialCounts={readCounts(params)}
    />
  );

  return (
    <main>
      {hero < 0 && configurator}
      {contentPage.map((block, index) => (
        <Fragment key={index}>
          <ComponentAdapter data={block} />
          {index === hero && configurator}
        </Fragment>
      ))}
    </main>
  );
}

export const dynamic = 'force-dynamic';
