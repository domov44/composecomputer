import { cache } from "react";
import { fetchAPI } from "../fetchAPI";
import { MEASURE_FIELDS, SPEC_FIELDS, type Peer } from "../specSheet";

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

type Terms = { nodes: { name: string; slug: string }[] } | null;
type Image = { sourceUrl: string; altText: string | null };

/** Everything WordPress knows about a part. The technical groups are read by `lib/specSheet.ts`. */
export type ComponentSheet = Peer & {
  databaseId: number;
  date: string | null;
  modified: string | null;
  componentBrands: Terms;
  componentCategories: Terms;
  componentGeneral: {
    commercialName: string | null;
    msrp: number | null;
    currentPrice: number | null;
    currency: string[] | null;
    shortDescription: string | null;
    marketStatus: string[] | null;
    mainImage: { node: Image | null } | null;
    gallery: { nodes: Image[] } | null;
    model3dGlb: { node: { mediaItemUrl: string } | null } | null;
  } | null;
};

/* the page and its metadata ask for the same part */
export const getComponentBySlug = cache(async (slug: string): Promise<ComponentSheet | null> => {
  const data = await fetchAPI(
    `
      query GetComponentBySlug($slug: ID!) {
        component(id: $slug, idType: SLUG) {
          ${COMPONENT_FIELDS}
          componentGeneral {
            mainImage { node { sourceUrl altText } }
            gallery { nodes { sourceUrl altText } }
          }
          ${SPEC_FIELDS}
        }
      }
    `,
    { variables: { slug } },
  );
  return data?.component ?? null;
});

/** Every part with the values compared on its page. */
export async function getPeers(): Promise<(Peer & { componentCategories: Terms })[]> {
  return getAll("GetPeers", `slug title componentCategories { nodes { name slug } } ${MEASURE_FIELDS}`);
}

/** WPGraphQL returns 100 entries at most per request. */
async function getAll<Entry>(name: string, fields: string): Promise<Entry[]> {
  const entries: Entry[] = [];
  let after: string | null = null;
  do {
    const data = await fetchAPI(
      `query ${name}($after: String) {
        components(first: 100, after: $after) {
          pageInfo { hasNextPage endCursor }
          nodes { ${fields} }
        }
      }`,
      { variables: { after } },
    );
    entries.push(...(data?.components?.nodes ?? []));
    const page: { hasNextPage: boolean; endCursor: string } | undefined = data?.components?.pageInfo;
    after = page?.hasNextPage ? page.endCursor : null;
  } while (after);
  return entries;
}

export type BuildComponent = {
  slug: string;
  title: string;
  componentBrands: { nodes: { name: string }[] } | null;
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
    /** Four sticks on a desktop processor: the official speed is lower. */
    cpuMemorySpeedTwoPerChannelMts: number | null;
    cpuCoreCount: number | null;
    cpuTdpW: number | null;
    cpuMemoryBandwidthGbs: number | null;
    cpuMemoryChannels: number | null;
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
    gpuArchitecture: string | null;
    gpuCodename: string | null;
    shaderUnits: number | null;
    gpuBoostFrequencyMhz: number | null;
    vramType: string[] | null;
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

/** Every part with what the configurator needs. */
export async function getBuildComponents(): Promise<BuildComponent[]> {
  // `add-pc-parts` finds this query by its name, to add drafts.
  return getAll("GetBuildComponents", `
    slug
    title
    componentBrands { nodes { name } }
    componentCategories { nodes { name slug } }
    componentGeneral {
      commercialName
      generation
      msrp
      currentPrice
      currency
      model3dGlb { node { mediaItemUrl } }
    }
    componentCpu { cpuSocket cpuMemoryTypes cpuMemorySpeedMts cpuMemorySpeedTwoPerChannelMts cpuCoreCount cpuTdpW cpuMemoryBandwidthGbs cpuMemoryChannels }
    componentMotherboard { motherboardSocket motherboardSocketCount motherboardFormFactor motherboardMemoryType
      motherboardDimmCount motherboardMemoryMaxGb motherboardEccUnbuffered motherboardEccRegistered motherboardPcieX16Count
    }
    componentGpu { gpuCoolingType gpuSlotWidth gpuPowerW gpuLengthMm recommendedPsuW vramCapacityGb memoryBandwidthGbs gpuArchitecture gpuCodename vramType shaderUnits gpuBoostFrequencyMhz }
    componentRam { ramMemoryType ramFormFactor ramModuleCapacityGb ramSpeedMts ramCasLatency ramXmp ramExpo }
    componentCase { caseType caseHeightMm caseMotherboardFormFactors caseMaxGpuLengthMm caseMaxGpuSlots casePsuFormFactors casePsuCount caseMaxPsuLengthMm }
    componentPcieSwitch { pcieSwitchPcieVersion pcieSwitchGpuPorts pcieSwitchMotherboardFormFactors pcieSwitchPowerW }
    componentPsu { psuFormFactor psuPowerW psuLengthMm psuEfficiency }
  `);
}
