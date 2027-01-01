
import { fetchAPI } from "../fetchAPI";
import { BLOCK_CARD_DEPTHS, BLOCK_DEEP_BUILD, BLOCK_HERO_MODEL, BLOCK_LOCAL_AI_INTRO, BLOCK_SECTION_TEXT_TEXT } from "./block/fragments";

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


export async function getPage(slug: string, preview = false, previewData?: { page?: { id: number; slug: string; status: string } }) {
  const pagePreview = preview ? previewData?.page : undefined;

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
            __typename
            ${BLOCK_HERO_MODEL}
            ${BLOCK_SECTION_TEXT_TEXT}
            ${BLOCK_LOCAL_AI_INTRO}
            ${BLOCK_CARD_DEPTHS}
            ${BLOCK_DEEP_BUILD}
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

  if (isDraft && data.page) data.page.slug = pagePreview.id;

  return data;
}
