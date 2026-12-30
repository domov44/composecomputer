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
    /** Bytes kept per token of context, for models that do not keep it in every layer. */
    aiModelCacheBytes: number | null;
    aiModelSparseAttention: boolean | null;
    aiModelMtp: boolean | null;
    /** What most published tests say about it. Empty without a test. */
    aiModelMtpAdvice: ("positive" | "mixed" | "negative")[] | null;
  } | null;
};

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
                aiModelCacheBytes
                aiModelSparseAttention
                aiModelMtp
                aiModelMtpAdvice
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
