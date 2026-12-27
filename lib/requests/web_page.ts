
import { fetchAPI } from "../fetchAPI";
import { BLOCK_SECTION_TEXT_TEXT } from "./block/fragments";

export async function getAllPagesWithSlug() {
  const data = await fetchAPI(`
      {
        pages(first: 10000) {
          edges {
            node {
              slug
            }
          }
        }
      }
    `);
  return data?.pages;
}

export async function getPreviewPage(id: string | number, idType: string = "DATABASE_ID") {
  const data = await fetchAPI(
    `
    query PreviewPage($id: ID!, $idType: PageIdType!) {
      page(id: $id, idType: $idType) {
        databaseId
        slug
        status
      }
    }
    `,
    {
      variables: { id, idType },
    }
  );
  return data?.page;
}


export async function getPage(slug: string, preview = false, previewData?: any) {
  const pagePreview = preview && previewData?.page;

  const isId = Number.isInteger(Number(slug));
  const isSamePage = isId
    ? pagePreview && Number(slug) === pagePreview.id
    : pagePreview && slug === pagePreview.slug;
  const isDraft = isSamePage && pagePreview?.status === "draft";

  const data = await fetchAPI(
    `
      fragment PageFields on Page {
        title
        slug
        date
        seo {
          title
          metaDesc
          fullHead
        }
        featuredImage {
          node {
            sourceUrl
            altText
          }
        }
        blocks {
          content {
            ${BLOCK_SECTION_TEXT_TEXT}
          }
        }
      }
      query PageBySlug($id: ID!, $idType: PageIdType!) {
        page(id: $id, idType: $idType) {
          ...PageFields
        }
      }
      `,
    {
      variables: {
        id: isDraft ? pagePreview.id : slug,
        idType: isDraft ? "DATABASE_ID" : "URI",
      },
    },
  );

  if (isDraft) data.page.slug = pagePreview.id;
console.log(
  'FULL PAGE:',
  JSON.stringify(data?.page, null, 2)
);

  return data;
}
