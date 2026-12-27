
import ComponentAdapter from '@/components/adapter/componentAdapter';
import { getPage } from '@/lib/requests/web_page';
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

export default async function Page() {
  const data = await getPage('home');
  const page = data?.page;
  const contentPage = page?.blocks?.content || [];

  return (
    <main>
      {contentPage.map((block: any, index: number) => (
        <ComponentAdapter
          key={index}
          typename={block.__typename}
          data={block}
        />
      ))}
    </main>
  );
}

export const dynamic = 'force-dynamic';
