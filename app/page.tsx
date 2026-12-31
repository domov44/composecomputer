
import ComponentAdapter, { type ContentBlock } from '@/components/adapter/componentAdapter';
import LocalAiIntro from '@/components/block/LocalAiIntro';
import TokenSpeed from '@/components/block/TokenSpeed';
import { getPage } from '@/lib/requests/web_page';
import type { Metadata } from 'next';
import { Fragment } from 'react';

export async function generateMetadata(): Promise<Metadata> {
  const data = await getPage('home');
  const page = data?.page;

  const title = page?.seo?.title || page?.title || 'Template';
  const description = page?.seo?.metaDesc || 'Hey im Ronan, come to see my portfolio made with love :D.';
  const ogImage = page?.featuredImage?.node?.sourceUrl || '/images/ronanscotet_website.png';

  return {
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

export default async function Page() {
  const contentPage: ContentBlock[] = (await getPage('home'))?.page?.blocks?.content || [];

  return (
    <main>
      {contentPage.map((block, index) => (
        <Fragment key={index}>
          <ComponentAdapter data={block} />
          {/* until they are blocks of their own in WordPress */}
          {index === 0 && <LocalAiIntro />}
          {index === 1 && <TokenSpeed />}
        </Fragment>
      ))}
    </main>
  );
}

export const dynamic = 'force-dynamic';
