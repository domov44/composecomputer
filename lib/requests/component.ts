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

export type BuildComponent = {
  slug: string;
  title: string;
  componentCategories: { nodes: { name: string; slug: string }[] } | null;
  componentGeneral: {
    commercialName: string | null;
    generation: string | null;
    msrp: number | null;
    currentPrice: number | null;
    currency: string[] | null;
    model3dGlb: { node: { mediaItemUrl: string } | null } | null;
  } | null;
  /* ACF select fields come back as lists, even with a single choice. */
  componentCpu: {
    cpuSocket: string[] | null;
    cpuMemoryTypes: string[] | null;
    cpuMemorySpeedMts: number | null;
    cpuTdpW: number | null;
    cpuMemoryBandwidthGbs: number | null;
    cpuMemoryChannels: number | null;
    cpuGamingFps: number | null;
    cpuL3TotalMb: number | null;
  } | null;
  componentMotherboard: {
    motherboardSocket: string[] | null;
    motherboardSocketCount: number | null;
    motherboardFormFactor: string[] | null;
    motherboardMemoryType: string[] | null;
    motherboardDimmCount: number | null;
    motherboardMemoryMaxGb: number | null;
    motherboardEccUnbuffered: boolean | null;
    motherboardEccRegistered: boolean | null;
    motherboardPcieX16Count: number | null;
  } | null;
  componentGpu: {
    gpuCoolingType: string[] | null;
    gpuSlotWidth: number | null;
    gpuPowerW: number | null;
    gpuLengthMm: number | null;
    recommendedPsuW: number | null;
    vramCapacityGb: number | null;
    memoryBandwidthGbs: number | null;
    gamingFps1080p: number | null;
    gamingFps1440p: number | null;
    gamingFps4k: number | null;
    gamingRtFps1080p: number | null;
    gamingRtFps1440p: number | null;
    gamingRtFps4k: number | null;
    gamingFpsSource: string | null;
  } | null;
  componentRam: {
    ramMemoryType: string[] | null;
    ramFormFactor: string[] | null;
    /** One stick, not the kit. */
    ramModuleCapacityGb: number | null;
    ramSpeedMts: number | null;
    ramCasLatency: number | null;
    ramXmp: boolean | null;
    ramExpo: boolean | null;
  } | null;
  componentCase: {
    caseType: string[] | null;
    caseHeightMm: number | null;
    caseMotherboardFormFactors: string[] | null;
    caseMaxGpuLengthMm: number | null;
    /** All the expansion slots of the case. */
    caseMaxGpuSlots: number | null;
    casePsuFormFactors: string[] | null;
    casePsuCount: number | null;
    caseMaxPsuLengthMm: number | null;
  } | null;
  componentPcieSwitch: {
    pcieSwitchPcieVersion: string | null;
    pcieSwitchGpuPorts: number | null;
    pcieSwitchMotherboardFormFactors: string[] | null;
    pcieSwitchPowerW: number | null;
  } | null;
  componentPsu: {
    psuFormFactor: string[] | null;
    psuPowerW: number | null;
    psuLengthMm: number | null;
    psuEfficiency: string[] | null;
  } | null;
};

export async function getBuildComponents(): Promise<BuildComponent[]> {
  const components: BuildComponent[] = [];
  let after: string | null = null;

  // WPGraphQL returns 100 entries at most per request.
  do {
    const data = await fetchAPI(
      `
        query GetBuildComponents($after: String) {
          components(first: 100, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes {
              slug
              title
              componentCategories { nodes { name slug } }
              componentGeneral {
                commercialName
                generation
                msrp
                currentPrice
                currency
                model3dGlb { node { mediaItemUrl } }
              }
              componentCpu { cpuSocket cpuMemoryTypes cpuMemorySpeedMts cpuTdpW cpuMemoryBandwidthGbs cpuMemoryChannels cpuGamingFps cpuL3TotalMb }
              componentMotherboard { motherboardSocket motherboardSocketCount motherboardFormFactor motherboardMemoryType
                motherboardDimmCount motherboardMemoryMaxGb motherboardEccUnbuffered motherboardEccRegistered motherboardPcieX16Count
              }
              componentGpu { gpuCoolingType gpuSlotWidth gpuPowerW gpuLengthMm recommendedPsuW vramCapacityGb memoryBandwidthGbs
                gamingFps1080p gamingFps1440p gamingFps4k gamingRtFps1080p gamingRtFps1440p gamingRtFps4k gamingFpsSource
              }
              componentRam { ramMemoryType ramFormFactor ramModuleCapacityGb ramSpeedMts ramCasLatency ramXmp ramExpo }
              componentCase { caseType caseHeightMm caseMotherboardFormFactors caseMaxGpuLengthMm caseMaxGpuSlots casePsuFormFactors casePsuCount caseMaxPsuLengthMm }
              componentPcieSwitch { pcieSwitchPcieVersion pcieSwitchGpuPorts pcieSwitchMotherboardFormFactors pcieSwitchPowerW }
              componentPsu { psuFormFactor psuPowerW psuLengthMm psuEfficiency }
            }
          }
        }
      `,
      { variables: { after } },
    );
    components.push(...(data?.components?.nodes ?? []));
    const page: { hasNextPage: boolean; endCursor: string } | undefined = data?.components?.pageInfo;
    after = page?.hasNextPage ? page.endCursor : null;
  } while (after);

  return components;
}
