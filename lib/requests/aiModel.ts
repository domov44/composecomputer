import { fetchAPI } from "../fetchAPI";

export type AiModelEntry = {
  slug: string;
  title: string;
  aiModelSpecs: {
    aiModelParametersB: number | null;
    /* ACF select fields come back as lists, even with a single choice. */
    aiModelArchitecture: string[] | null;
    aiModelActiveParametersB: number | null;
    aiModelQ4SizeGb: number | null;
    aiModelQ8SizeGb: number | null;
    aiModelFp16SizeGb: number | null;
    aiModelMaxContext: number | null;
    aiModelLayers: number | null;
    aiModelKvHeads: number | null;
    aiModelHeadDim: number | null;
  } | null;
};

/** Every published AI model, with only the fields the speed estimate needs. */
export async function getAiModels(): Promise<AiModelEntry[]> {
  const models: AiModelEntry[] = [];
  let after: string | null = null;

  // WPGraphQL returns 100 entries at most per request.
  do {
    const data = await fetchAPI(
      `
        query GetAiModels($after: String) {
          aiModels(first: 100, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes {
              slug
              title
              aiModelSpecs {
                aiModelParametersB
                aiModelArchitecture
                aiModelActiveParametersB
                aiModelQ4SizeGb
                aiModelQ8SizeGb
                aiModelFp16SizeGb
                aiModelMaxContext
                aiModelLayers
                aiModelKvHeads
                aiModelHeadDim
              }
            }
          }
        }
      `,
      { variables: { after } },
    );
    models.push(...(data?.aiModels?.nodes ?? []));
    const page: { hasNextPage: boolean; endCursor: string } | undefined = data?.aiModels?.pageInfo;
    after = page?.hasNextPage ? page.endCursor : null;
  } while (after);

  return models;
}
