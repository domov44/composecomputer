
import ComponentAdapter from '@/components/adapter/componentAdapter';
import { getPage } from '@/lib/requests/web_page';
import RootLayout from './layout';

export async function generateMetadata({ searchParams }) {
  const data = await getPage('home', searchParams);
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

export default async function Page({ searchParams }) {
  const data = await getPage('home', searchParams);
  const page = data?.page;
  const contentPage = page?.blocks?.content || [];

  console.log('page', page.blocks);

  return (
    <RootLayout>
      {contentPage.map((block, index) => (
        <ComponentAdapter
          key={index}
          typename={block.__typename}
          data={block}
        />
      ))}
    </RootLayout>
  );
}

export const dynamic = 'force-dynamic';