import { fetchAPI } from "../fetchAPI";

export type ComponentModel = {
  id: number;
  slug: string;
  title: string;
  sourceUrl: string;
  mimeType: string;
};

const COMPONENT_FIELDS = `
  id
  databaseId
  slug
  title
  uri
  date
  modified
  componentBrands {
    nodes {
      name
      slug
    }
  }
  componentCategories {
    nodes {
      name
      slug
    }
  }
  componentGeneral {
    modelNumber
    commercialName
    productFamily
    generation
    releaseDate
    msrp
    currentPrice
    currency
    shortDescription
    manufacturerUrl
    manufacturerSku
    ean
    marketStatus
    model3dGlb {
      node {
        databaseId
        slug
        title
        mediaItemUrl
        mimeType
      }
    }
  }
`;

export async function getComponents() {
  const data = await fetchAPI(`
    query GetComponents {
      components(first: 100) {
        nodes {
          ${COMPONENT_FIELDS}
        }
      }
    }
  `);

  return data?.components?.nodes ?? [];
}

export async function getComponentBySlug(slug: string) {
  const data = await fetchAPI(
    `
      query GetComponentBySlug($slug: ID!) {
        component(id: $slug, idType: SLUG) {
          ${COMPONENT_FIELDS}
        }
      }
    `,
    { variables: { slug } },
  );

  const component = data?.component;
  if (!component) return null;

  const selectedModel = component.componentGeneral?.model3dGlb?.node;
  const models: ComponentModel[] = selectedModel
    ? [{
        id: selectedModel.databaseId,
        slug: selectedModel.slug,
        title: selectedModel.title || selectedModel.slug,
        sourceUrl: selectedModel.mediaItemUrl,
        mimeType: selectedModel.mimeType,
      }]
    : [];

  return { ...component, models };
}
