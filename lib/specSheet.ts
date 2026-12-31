/*
 * What the page of a part shows, and the WordPress fields it reads. A new ACF field only needs a line here: the query is
 * made from these lists. `gpuAi.` goes into the group of that name.
 */

/** Name of the field in GraphQL, label, and unit. A list of fields instead of the unit is a repeated row. */
type Field = readonly [name: string, label: string, more?: string | readonly Field[]];
type Section = { title: string; fields: readonly Field[] };
type Sheet = Record<string, unknown>;

/** The categories in full, for one part and for several: the names in WordPress are short. */
export const KINDS: Record<string, [one: string, several: string]> = {
  case: ["Case", "Cases"], motherboard: ["Motherboard", "Motherboards"], cpu: ["Processor", "Processors"], ram: ["Memory", "Memory"],
  "pcie-switch": ["PCIe switch", "PCIe switches"], gpu: ["Graphics card", "Graphics cards"], psu: ["Power supply", "Power supplies"],
};

const SOURCES = "Notes and sources";
const AI = "AI";

const AI_COMMON: Field[] = [
  ["gpuAi.aiAccelerationSupported", "AI acceleration"], ["gpuAi.aiArchitecture", "AI architecture"],
  ["gpuAi.aiComputeUnits", "AI compute units"], ["gpuAi.aiComputeUnitType", "Unit type"],
  ["gpuAi.aiAccelerationGeneration", "Generation"],
];
const AI_MEMORY: Field[] = [
  ["gpuAi.aiMemoryCapacityGb", "Memory for AI", "GB"], ["gpuAi.aiMemoryBandwidthGbs", "Memory bandwidth", "GB/s"],
  ["gpuAi.aiMemoryBandwidthType", "Bandwidth type"], ["gpuAi.aiCacheBandwidthGbs", "Cache bandwidth", "GB/s"],
  ["gpuAi.aiSharedMemoryKb", "Shared memory", "KB"], ["gpuAi.aiBandwidthSource", "Bandwidth source"],
];

const GROUPS: Record<string, Section[]> = {
  componentGeneral: [
    { title: "Product", fields: [
      ["commercialName", "Trade name"], ["modelNumber", "Model number"], ["productFamily", "Family"], ["generation", "Generation"],
      ["releaseDate", "Release date"], ["marketStatus", "Availability"], ["manufacturerSku", "Manufacturer SKU"], ["ean", "EAN"],
      ["manufacturerUrl", "Manufacturer page"], ["shortDescription", "Overview"],
    ] },
  ],
  componentGpu: [
    { title: "Graphics chip", fields: [
      ["gpuArchitecture", "Architecture"], ["gpuMicroarchitecture", "Microarchitecture"], ["gpuCodename", "Codename"], ["gpuChip", "Chip"],
      ["gpuProcessNodeNm", "Process node", "nm"], ["gpuReleaseDate", "Chip release"],
    ] },
    { title: "Compute", fields: [
      ["shaderUnits", "Shader units"], ["computeUnits", "Compute units"], ["textureMappingUnits", "Texture units"],
      ["renderOutputUnits", "Render output units"], ["gpuBaseFrequencyMhz", "Base clock", "MHz"], ["gpuBoostFrequencyMhz", "Boost clock", "MHz"],
      ["fp32PerformanceTflops", "FP32 compute", "TFLOPS"], ["fp16PerformanceTflops", "FP16 compute", "TFLOPS"],
    ] },
    { title: "Video memory", fields: [
      ["vramCapacityGb", "Capacity", "GB"], ["vramType", "Type"], ["memoryBandwidthGbs", "Bandwidth", "GB/s"], ["memoryBusWidthBits", "Bus", "bits"],
      ["vramDataRateGbps", "Data rate per pin", "Gb/s"], ["vramFrequencyMhz", "Clock", "MHz"], ["gpuL2CacheMb", "L2 cache", "MB"],
    ] },
    { title: AI, fields: [] },
    { title: "Technologies", fields: [
      ["rayTracingSupported", "Ray tracing"], ["av1Encoding", "AV1 encoding"], ["av1Decoding", "AV1 decoding"], ["maxDirectxVersion", "DirectX"],
      ["maxVulkanVersion", "Vulkan"], ["maxOpenglVersion", "OpenGL"], ["maxOpenclVersion", "OpenCL"],
    ] },
    { title: "Power", fields: [
      ["gpuPowerW", "Power draw", "W"], ["totalBoardPowerW", "Total board power", "W"], ["gpuTdpW", "TDP", "W"],
      ["recommendedPsuW", "Recommended power supply", "W"], ["powerConnectors", "Connectors"], ["gpuPowerConnectorDetails", "Connector details"],
    ] },
    { title: "Size and cooling", fields: [
      ["gpuPcieInterface", "Interface"], ["gpuLengthMm", "Length", "mm"], ["gpuHeightMm", "Height", "mm"], ["gpuWidthMm", "Width", "mm"],
      ["gpuThicknessMm", "Thickness", "mm"], ["gpuSlotWidth", "Slots used"], ["gpuCoolingType", "Cooling"], ["gpuFanCount", "Fans"],
    ] },
  ],
  componentGpuNvidia: [
    { title: "Compute", fields: [["cudaCores", "CUDA cores"], ["rtCores", "RT cores"], ["tensorCores", "Tensor cores"]] },
    { title: AI, fields: [
      ...AI_COMMON, ["gpuAi.nvidiaTensorCores", "Tensor cores"], ["gpuAi.nvidiaTensorCoreGeneration", "Tensor core generation"],
      ["gpuAi.nvidiaTf32Tflops", "TF32 AI compute", "TFLOPS"], ["gpuAi.nvidiaFp16Tflops", "FP16 AI compute", "TFLOPS"], ["gpuAi.nvidiaBf16Tflops", "BF16 AI compute", "TFLOPS"],
      ["gpuAi.nvidiaFp8Tflops", "FP8 AI compute", "TFLOPS"], ["gpuAi.nvidiaFp4Tflops", "FP4 AI compute", "TFLOPS"], ["gpuAi.nvidiaInt8Tops", "INT8 AI compute", "TOPS"],
      ["gpuAi.nvidiaInt4Tops", "INT4 AI compute", "TOPS"], ...AI_MEMORY,
    ] },
    { title: "Technologies", fields: [["dlssSupported", "DLSS"]] },
  ],
  componentGpuAmd: [
    { title: "Compute", fields: [["streamProcessors", "Stream processors"]] },
    { title: "Video memory", fields: [["gpuInfinityCacheMb", "Infinity Cache", "MB"]] },
    { title: AI, fields: [
      ...AI_COMMON, ["gpuAi.amdAiAccelerators", "AI accelerators"], ["gpuAi.amdMatrixCores", "Matrix cores"], ["gpuAi.amdAiArchitecture", "Accelerator architecture"],
      ["gpuAi.amdFp16Tflops", "FP16 AI compute", "TFLOPS"], ["gpuAi.amdBf16Tflops", "BF16 AI compute", "TFLOPS"], ["gpuAi.amdFp8Tflops", "FP8 AI compute", "TFLOPS"],
      ["gpuAi.amdInt8Tops", "INT8 AI compute", "TOPS"], ["gpuAi.amdInt4Tops", "INT4 AI compute", "TOPS"], ...AI_MEMORY,
    ] },
    { title: "Technologies", fields: [["fsrSupported", "FSR"]] },
  ],
  componentGpuIntel: [
    { title: AI, fields: [
      ...AI_COMMON, ["gpuAi.intelXmxEngines", "XMX engines"], ["gpuAi.intelXmxArchitecture", "XMX architecture"],
      ["gpuAi.intelFp16Tflops", "FP16 AI compute", "TFLOPS"], ["gpuAi.intelBf16Tflops", "BF16 AI compute", "TFLOPS"], ["gpuAi.intelInt8Tops", "INT8 AI compute", "TOPS"],
      ["gpuAi.intelInt4Tops", "INT4 AI compute", "TOPS"], ...AI_MEMORY,
    ] },
    { title: "Technologies", fields: [["xessSupported", "XeSS"]] },
  ],
  componentCpu: [
    { title: "Identity", fields: [
      ["cpuModel", "Model"], ["cpuFamily", "Family"], ["cpuSeries", "Series"], ["cpuSegment", "Use"], ["cpuLaunchDate", "Launch"],
      ["cpuArchitecture", "Architecture"], ["cpuMicroarchitecture", "Microarchitecture"], ["cpuCodename", "Codename"], ["cpuStepping", "Revision"],
      ["cpuSocket", "Socket"], ["cpuPackageType", "Package"], ["cpuInstructionSet", "Instruction set"], ["cpuBitness", "Bit width", "bits"],
      ["cpuProcessNm", "Process node", "nm"], ["cpuFoundry", "Foundry"], ["cpuChipletCount", "Chiplets"], ["cpuCcdDieAreaMm2", "Compute die area", "mm²"],
      ["cpuTransistorCountBillion", "Transistors", "billion"],
    ] },
    { title: "Cores and clocks", fields: [
      ["cpuCoreCount", "Cores"], ["cpuThreadCount", "Threads"], ["cpuThreadsPerCore", "Threads per core"], ["cpuStandardCoreCount", "Standard cores"],
      ["cpuSmtSupported", "SMT or Hyper-Threading"], ["cpuSmtThreadsPerCore", "SMT threads per core"], ["cpuClusterCount", "Core clusters"],
      ["cpuBaseClockMhz", "Base clock", "MHz"], ["cpuBoostClockMhz", "Boost clock", "MHz"], ["cpuAllCoreBoostMhz", "All-core boost", "MHz"],
      ["cpuBaseClockBusMhz", "Reference clock", "MHz"], ["cpuBaseMultiplier", "Base multiplier"], ["cpuMaxMultiplier", "Maximum multiplier"],
      ["cpuUnlocked", "Unlocked multiplier"], ["cpuCoreTopologyNotes", "Core layout"], ["cpuClockNotes", "Clock conditions"],
      ["cpuOverclockingNotes", "Overclocking"],
    ] },
    { title: "Cache", fields: [
      ["cpuL1InstructionKbPerCore", "L1 instruction per core", "KB"], ["cpuL1DataKbPerCore", "L1 data per core", "KB"], ["cpuL1TotalKb", "L1 total", "KB"],
      ["cpuL2KbPerCore", "L2 per core", "KB"], ["cpuL2TotalMb", "L2 total", "MB"], ["cpuL3TotalMb", "L3 total", "MB"], ["cpuL4Mb", "L4 or system cache", "MB"],
      ["cpuCacheNotes", "Cache layout"],
    ] },
    { title: "Memory", fields: [
      ["cpuMemoryTypes", "Type"], ["cpuMemoryChannels", "Channels"], ["cpuMemoryBusBits", "Bus", "bits"], ["cpuMemoryMaxGb", "Maximum capacity", "GB"],
      ["cpuMemorySpeedMts", "Official speed", "MT/s"], ["cpuMemorySpeedTwoPerChannelMts", "Speed with 2 sticks per channel", "MT/s"],
      ["cpuMemoryBandwidthGbs", "Theoretical bandwidth", "GB/s"], ["cpuMemoryModuleTypes", "Supported sticks"], ["cpuEccSupported", "ECC"],
      ["cpuRegisteredMemorySupported", "Registered memory"], ["cpuMemorySpeedNotes", "Speed conditions"],
    ] },
    { title: "Power and temperature", fields: [
      ["cpuTdpW", "TDP", "W"], ["cpuCtdpMinW", "Configurable TDP, minimum", "W"], ["cpuCtdpMaxW", "Configurable TDP, maximum", "W"], ["cpuTjmaxC", "Maximum temperature", "°C"],
      ["cpuTcaseMaxC", "Maximum case temperature", "°C"], ["cpuVcoreMinV", "Minimum voltage", "V"], ["cpuVcoreNominalV", "Nominal voltage", "V"],
      ["cpuVcoreMaxV", "Maximum voltage", "V"], ["cpuSocVoltageV", "SoC voltage", "V"], ["cpuVidV", "Requested voltage (VID)", "V"],
      ["cpuStockCoolerIncluded", "Cooler included"], ["cpuCoolerName", "Cooler"], ["cpuCoolerMount", "Cooler mount"], ["cpuThermalDesignNotes", "Conditions"],
      ["cpuCoreVoltageReadings", "Measured voltage per core", [
        ["coreIndex", "Core"], ["coreType", "Type"], ["vidV", "VID", "V"], ["measuredVoltageV", "Measured", "V"], ["frequencyMhz", "Clock", "MHz"],
        ["measurementConditions", "Conditions"], ["measurementSource", "Source"],
      ]],
    ] },
    { title: "PCIe and connectivity", fields: [
      ["cpuPcieVersion", "Version"], ["cpuPcieLanesTotal", "PCIe lanes"], ["cpuPcieLanesUsable", "Usable lanes"], ["cpuPcieGraphicsLanes", "Lanes for the graphics card"],
      ["cpuPcieStorageLanes", "Lanes for storage"], ["cpuPcieBifurcation", "Lane bifurcation"], ["cpuChipsetLink", "Chipset link"],
      ["cpuUsbNativePorts", "USB ports"], ["cpuOtherIo", "Other"], ["cpuSupportedChipsets", "Compatible chipsets"],
    ] },
    { title: "Graphics and NPU", fields: [
      ["cpuIgpuPresent", "Integrated graphics"], ["cpuIgpuName", "Graphics chip"], ["cpuIgpuArchitecture", "Architecture"], ["cpuIgpuUnits", "Compute units"],
      ["cpuIgpuShaderCount", "Shader units"], ["cpuIgpuBaseMhz", "Base clock", "MHz"], ["cpuIgpuMaxMhz", "Maximum clock", "MHz"],
      ["cpuIgpuDisplayOutputs", "Display"], ["cpuNpuPresent", "NPU"], ["cpuNpuName", "NPU name"], ["cpuNpuTops", "NPU performance", "TOPS"], ["cpuNpuPrecision", "NPU precision"],
    ] },
    { title: "Features", fields: [
      ["cpuInstructionExtensions", "Extensions"], ["cpuVirtualization", "Virtualization"], ["cpuVirtualizationType", "Virtualization type"],
      ["cpuSecurityFeatures", "Security"], ["cpuOsSupport", "Supported systems"], ["cpuServerFeatures", "Server features"],
    ] },
    { title: "Measurements", fields: [
      ["cpuBenchmarkName", "Test"], ["cpuBenchmarkSingle", "Single-core score"], ["cpuBenchmarkMulti", "Multi-core score"], ["cpuBenchmarkSource", "Test source"],
    ] },
    { title: SOURCES, fields: [["cpuSpecSource", "Specifications"], ["cpuDatasheetUrl", "Datasheet"], ["cpuNotes", "Notes"]] },
  ],
  componentCpuAmd: [
    { title: "Identity", fields: [
      ["cpuCcdCount", "Compute dies (CCD)"], ["cpuCcdCoreCount", "Cores per CCD"], ["cpuIodProcessNm", "I/O die process node", "nm"], ["cpuIodDieAreaMm2", "I/O die area", "mm²"],
    ] },
    { title: "Cache", fields: [["cpuL3PerCcdMb", "L3 per CCD", "MB"], ["cpuStackedCache", "Stacked cache (3D V-Cache)"], ["cpuStackedCacheMb", "Added cache", "MB"]] },
    { title: "Memory", fields: [["cpuExpoSupported", "AMD EXPO profiles"]] },
    { title: "Power and temperature", fields: [["cpuPptW", "PPT limit", "W"], ["cpuTdcA", "TDC limit", "A"], ["cpuEdcA", "EDC limit", "A"]] },
  ],
  componentCpuIntel: [
    { title: "Cores and clocks", fields: [
      ["cpuPerformanceCoreCount", "P-cores"], ["cpuEfficientCoreCount", "E-cores"], ["cpuLowPowerCoreCount", "LP E-cores"], ["cpuPCoreBaseMhz", "P-cores, base", "MHz"],
      ["cpuPCoreBoostMhz", "P-cores, boost", "MHz"], ["cpuECoreBaseMhz", "E-cores, base", "MHz"], ["cpuECoreBoostMhz", "E-cores, boost", "MHz"],
      ["cpuLpCoreBaseMhz", "LP E-cores, base", "MHz"], ["cpuLpCoreBoostMhz", "LP E-cores, boost", "MHz"], ["cpuTurboBoostMaxMhz", "Turbo Boost Max", "MHz"],
      ["cpuThermalVelocityBoostMhz", "Thermal Velocity Boost", "MHz"],
    ] },
    { title: "Memory", fields: [["cpuXmpSupported", "Intel XMP profiles"]] },
    { title: "Power and temperature", fields: [
      ["cpuBasePowerW", "Base power", "W"], ["cpuMaxTurboPowerW", "Maximum turbo power", "W"], ["cpuPl1W", "PL1 limit", "W"], ["cpuPl2W", "PL2 limit", "W"],
      ["cpuTauS", "Turbo duration", "s"], ["cpuPCoreVoltageV", "P-core voltage", "V"], ["cpuECoreVoltageV", "E-core voltage", "V"],
    ] },
  ],
  componentMotherboard: [
    { title: "Platform", fields: [
      ["motherboardSegment", "Use"], ["motherboardFormFactor", "Form factor"], ["motherboardSocket", "Socket"], ["motherboardSocketCount", "Sockets"],
      ["motherboardChipset", "Chipset"], ["motherboardChipsetVendor", "Chipset vendor"], ["motherboardCpuFamilies", "Supported processors"],
      ["motherboardBiosMinimumNotes", "Required BIOS"], ["motherboardCpuSupportUrl", "Processor list"], ["motherboardPcbRevision", "Revision"],
    ] },
    { title: "Memory", fields: [
      ["motherboardMemoryType", "Type"], ["motherboardDimmCount", "Slots"], ["motherboardMemoryChannels", "Channels"], ["motherboardMemoryMaxGb", "Maximum capacity", "GB"],
      ["motherboardMemoryBaseMts", "JEDEC speed", "MT/s"], ["motherboardMemoryOcMts", "Maximum advertised speed", "MT/s"], ["motherboardEccUnbuffered", "ECC UDIMM"],
      ["motherboardEccRegistered", "RDIMM"], ["motherboardMemoryExpo", "AMD EXPO profiles"], ["motherboardMemoryXmp", "Intel XMP profiles"], ["motherboardMemoryCudimm", "CUDIMM"],
      ["motherboardMemoryTopology", "Memory topology"], ["motherboardMemorySpeedNotes", "Speed conditions"], ["motherboardMemoryQvlUrl", "Tested memory"],
    ] },
    { title: "PCIe", fields: [
      ["motherboardPcieX16Count", "x16 slots"], ["motherboardPcieX8Count", "x8 slots"], ["motherboardPcieX4Count", "x4 slots"], ["motherboardPcieX1Count", "x1 slots"],
      ["motherboardPcieBifurcation", "Lane bifurcation"], ["motherboardPcieSharing", "Shared lanes"],
      ["motherboardPcieSlots", "Slot details", [
        ["slotName", "Slot"], ["physicalWidth", "Size"], ["electricalWidth", "Lanes"], ["generation", "PCIe"], ["source", "Connected to"], ["notes", "Notes"],
      ]],
    ] },
    { title: "Storage", fields: [
      ["motherboardM2Count", "M.2 slots"], ["motherboardM2Pcie5Count", "PCIe 5.0 M.2"], ["motherboardM2Pcie4Count", "PCIe 4.0 M.2"], ["motherboardM2Pcie3Count", "PCIe 3.0 M.2"],
      ["motherboardM2SataSupport", "SATA M.2"], ["motherboardSataCount", "SATA ports"], ["motherboardSataSpeedGbps", "SATA speed", "Gb/s"], ["motherboardSataRaid", "SATA RAID"],
      ["motherboardNvmeRaid", "NVMe RAID"], ["motherboardSlimsasCount", "SlimSAS ports"], ["motherboardU2Count", "U.2 ports"], ["motherboardStorageSharing", "Shared lanes"],
      ["motherboardM2Slots", "M.2 details", [
        ["slotName", "Slot"], ["interface", "Interface"], ["generation", "PCIe"], ["lanes", "Lanes"], ["source", "Connected to"], ["lengths", "Lengths", "mm"],
        ["heatsink", "Heatsink"], ["notes", "Notes"],
      ]],
    ] },
    { title: "USB and connectivity", fields: [
      ["motherboardRearUsbA", "Rear USB-A"], ["motherboardRearUsbC", "Rear USB-C"], ["motherboardRearUsb2", "USB 2.0"], ["motherboardRearUsb5G", "USB 5 Gb/s"],
      ["motherboardRearUsb10G", "USB 10 Gb/s"], ["motherboardRearUsb20G", "USB 20 Gb/s"], ["motherboardRearUsb40G", "USB 40 Gb/s"], ["motherboardUsb4", "USB4"],
      ["motherboardThunderbolt", "Thunderbolt"], ["motherboardIntegratedIoShield", "Integrated I/O shield"], ["motherboardRearIoNotes", "Rear panel"],
      ["motherboardUsbHeaders", "Internal USB headers", [
        ["headerName", "Header"], ["type", "Type"], ["speedGbps", "Speed", "Gb/s"], ["portCount", "Ports"], ["headerCount", "Count"], ["notes", "Notes"],
      ]],
    ] },
    { title: "Network and audio", fields: [
      ["motherboardLanCount", "Ethernet ports"], ["motherboardLanSpeeds", "Ethernet speed"], ["motherboardLanController", "Ethernet controller"], ["motherboardWifiPresent", "Built-in Wi-Fi"],
      ["motherboardWifiStandard", "Wi-Fi standard"], ["motherboardWifiController", "Wi-Fi controller"], ["motherboardWifiStreams", "Wi-Fi streams"], ["motherboardBluetoothVersion", "Bluetooth"],
      ["motherboardAntennaConnector", "Antenna connector"], ["motherboardAudioCodec", "Audio codec"], ["motherboardAudioDac", "DAC"], ["motherboardAudioAmp", "Headphone amp"],
      ["motherboardAudioChannels", "Audio channels"], ["motherboardAudioRearJacks", "Audio jacks"], ["motherboardSpdif", "S/PDIF output"], ["motherboardAudioNotes", "Audio notes"],
    ] },
    { title: "Display", fields: [
      ["motherboardHdmiCount", "HDMI ports"], ["motherboardHdmiVersion", "HDMI version"], ["motherboardDisplayportCount", "DisplayPort ports"], ["motherboardDisplayportVersion", "DisplayPort version"],
      ["motherboardUsbCDp", "DisplayPort over USB-C"], ["motherboardDisplayNotes", "Conditions"], ["motherboardAdditionalControllers", "Other controllers"],
    ] },
    { title: "Power and VRM", fields: [
      ["motherboardVrmPhasesCpu", "Processor phases"], ["motherboardVrmPhasesSoc", "SoC phases"], ["motherboardVrmPhasesAux", "Auxiliary phases"], ["motherboardVrmTopology", "Topology"],
      ["motherboardVrmController", "PWM controller"], ["motherboardVrmPowerStage", "Power stages"], ["motherboardVrmStageCurrentA", "Current per stage", "A"],
      ["motherboardVrmHeatsink", "VRM heatsink"], ["motherboardVrmHeatpipe", "VRM heat pipe"], ["motherboardAtxPowerPins", "ATX connector", "pins"], ["motherboardEps8PinCount", "8-pin EPS"],
      ["motherboardEps4PinCount", "4-pin ATX12V"], ["motherboardAuxPower", "Other connectors"], ["motherboardVrmNotes", "Notes"],
    ] },
    { title: "Cooling and lighting", fields: [
      ["motherboardCpuFanHeaders", "CPU fan headers"], ["motherboardChassisFanHeaders", "Case fan headers"], ["motherboardPumpHeaders", "Pump headers"],
      ["motherboardFanHeaderLimitW", "Power per header", "W"], ["motherboardArgb5VHeaders", "5 V ARGB headers"], ["motherboardRgb12VHeaders", "12 V RGB headers"],
      ["motherboardOnboardRgb", "Built-in lighting"], ["motherboardCoolingNotes", "Notes"],
      ["motherboardFanHeaders", "Header details", [
        ["name", "Header"], ["type", "Type"], ["maxA", "Current", "A"], ["maxW", "Power", "W"], ["pwm", "PWM"], ["notes", "Notes"],
      ]],
    ] },
    { title: "BIOS and settings", fields: [
      ["motherboardBiosType", "BIOS"], ["motherboardBiosFlashback", "Update without a processor"], ["motherboardDualBios", "Dual BIOS"], ["motherboardDebugDisplay", "Debug code display"],
      ["motherboardDebugLeds", "Debug LEDs"], ["motherboardClearCmosButton", "Clear CMOS button"], ["motherboardOnboardButtons", "Buttons"], ["motherboardOverclocking", "Overclocking"],
      ["motherboardBiosFeatures", "BIOS features"], ["motherboardOsSupport", "Supported systems"], ["motherboardOsNotes", "Compatibility"],
    ] },
    { title: "Dimensions and mounting", fields: [
      ["motherboardDimensionsWidthMm", "Width", "mm"], ["motherboardDimensionsHeightMm", "Height", "mm"], ["motherboardPcbLayers", "PCB layers"], ["motherboardPcbColor", "Color"],
      ["motherboardSocketCoolerMount", "Cooler mount"], ["motherboardBackplate", "Backplate"], ["motherboardBackplateNotes", "Backplate details"], ["motherboardHeatsinkHeightMm", "Heatsink height", "mm"],
      ["motherboardM2Toolless", "Tool-free M.2"], ["motherboardPcieToolless", "Tool-free PCIe"], ["motherboardMountingNotes", "Mounting"], ["motherboardInternalHeaders", "Other internal headers"],
      ["motherboardIncludedAccessories", "Included accessories"],
    ] },
    { title: "Measurements", fields: [
      ["motherboardVrmTempC", "VRM temperature", "°C"], ["motherboardVrmTestConditions", "Test conditions"], ["motherboardIdlePowerW", "Idle power draw", "W"],
      ["motherboardLoadPowerW", "Power draw under load", "W"], ["motherboardPowerTestConditions", "Measurement conditions"], ["motherboardTestSource", "Test source"],
    ] },
    { title: SOURCES, fields: [["motherboardSpecSource", "Specifications"], ["motherboardManualUrl", "Manual"], ["motherboardNotes", "Notes"]] },
  ],
  componentRam: [
    { title: "Capacity", fields: [
      ["ramModel", "Model"], ["ramSeries", "Product line"], ["ramMemoryType", "Type"], ["ramFormFactor", "Form factor"], ["ramModuleCapacityGb", "Capacity per stick", "GB"],
      ["ramModuleCount", "Sticks in the kit"], ["ramKitCapacityGb", "Kit capacity", "GB"], ["ramRank", "Ranks"], ["ramIc", "Memory chips"], ["ramEcc", "Error correction (ECC)"],
    ] },
    { title: "Speed and latency", fields: [
      ["ramSpeedMts", "Advertised speed", "MT/s"], ["ramJedecSpeedMts", "Speed without a profile", "MT/s"], ["ramCasLatency", "CAS latency"], ["ramTrcd", "tRCD"], ["ramTrp", "tRP"], ["ramTras", "tRAS"],
      ["ramVoltageV", "Profile voltage", "V"], ["ramJedecVoltageV", "Voltage without a profile", "V"],
    ] },
    { title: "Profiles and compatibility", fields: [
      ["ramXmp", "Intel XMP"], ["ramXmpVersion", "XMP version"], ["ramExpo", "AMD EXPO"], ["ramProfileNotes", "Profiles"], ["ramCompatibilityNotes", "Compatibility"], ["ramQvlUrl", "Tested motherboards"],
    ] },
    { title: "Dimensions and style", fields: [
      ["ramLengthMm", "Length", "mm"], ["ramHeightMm", "Height", "mm"], ["ramThicknessMm", "Thickness", "mm"], ["ramHeatspreader", "Heatsink"], ["ramRgb", "RGB lighting"], ["ramColor", "Color"],
    ] },
    { title: "Measurements", fields: [
      ["ramMeasuredReadGbs", "Measured read speed", "GB/s"], ["ramMeasuredWriteGbs", "Measured write speed", "GB/s"], ["ramMeasuredLatencyNs", "Measured latency", "ns"], ["ramMeasurementConditions", "Conditions"],
    ] },
    { title: SOURCES, fields: [["ramNotes", "Notes"]] },
  ],
  componentCase: [
    { title: "Case", fields: [
      ["caseModel", "Model"], ["caseType", "Type"], ["caseMaterials", "Materials"], ["caseColor", "Color"], ["caseSideWindow", "Glass panel"],
    ] },
    { title: "Compatibility", fields: [
      ["caseMotherboardFormFactors", "Motherboards"], ["caseMaxGpuLengthMm", "Max. graphics card length", "mm"], ["caseMaxGpuSlots", "Expansion slots"],
      ["caseMaxCoolerHeightMm", "Max. cooler height", "mm"], ["casePsuFormFactors", "Power supplies"], ["casePsuCount", "Number of power supplies"],
      ["caseMaxPsuLengthMm", "Max. power supply length", "mm"], ["caseCompatibilityNotes", "Good to know"],
    ] },
    { title: "Cooling", fields: [
      ["caseFansIncluded", "Fans included"], ["caseFansFront", "Front fans"], ["caseFansTop", "Top fans"], ["caseFansRear", "Rear fans"],
      ["caseFansBottom", "Bottom fans"], ["caseRadiatorFrontMm", "Max. front radiator", "mm"], ["caseRadiatorTopMm", "Max. top radiator", "mm"], ["caseRadiatorRearMm", "Max. rear radiator", "mm"],
    ] },
    { title: "Storage and connectivity", fields: [["caseBays25", "2.5-inch bays"], ["caseBays35", "3.5-inch bays"], ["caseFrontIo", "Front panel"]] },
    { title: "Dimensions", fields: [["caseHeightMm", "Height", "mm"], ["caseWidthMm", "Width", "mm"], ["caseDepthMm", "Depth", "mm"], ["caseWeightKg", "Weight", "kg"]] },
    { title: SOURCES, fields: [["caseSpecSource", "Specifications"], ["caseNotes", "Notes"]] },
  ],
  componentPsu: [
    { title: "Power", fields: [
      ["psuModel", "Model"], ["psuPowerW", "Power", "W"], ["psuRail12vA", "Current on 12 V", "A"], ["psuFormFactor", "Form factor"], ["psuAtxVersion", "ATX version"], ["psuModularity", "Modular cables"],
    ] },
    { title: "Efficiency and noise", fields: [
      ["psuEfficiency", "80 PLUS rating"], ["psuCybeneticsEfficiency", "Cybenetics efficiency"], ["psuCybeneticsNoise", "Cybenetics noise"], ["psuFanMm", "Fan", "mm"],
      ["psuFanBearing", "Bearing"], ["psuHybridMode", "Fan stops at low load"],
    ] },
    { title: "Connectors", fields: [
      ["psuAtx24pinCount", "24-pin ATX"], ["psuEpsCount", "4+4-pin processor"], ["psuPcie8pinCount", "6+2-pin PCIe"], ["psuPcie16pinCount", "16-pin PCIe"],
      ["psuPcie16pinType", "16-pin type"], ["psuSataCount", "SATA"], ["psuMolexCount", "Molex"], ["psuConnectorNotes", "Details"],
    ] },
    { title: "Dimensions and warranty", fields: [
      ["psuLengthMm", "Length", "mm"], ["psuWidthMm", "Width", "mm"], ["psuHeightMm", "Height", "mm"], ["psuWeightKg", "Weight", "kg"], ["psuWarrantyYears", "Warranty", "years"],
    ] },
    { title: SOURCES, fields: [["psuSpecSource", "Specifications"], ["psuNotes", "Notes"]] },
  ],
  componentPcieSwitch: [
    { title: "Switch", fields: [
      ["pcieSwitchModel", "Model"], ["pcieSwitchChip", "Chip"], ["pcieSwitchPcieVersion", "PCIe version"], ["pcieSwitchLanes", "PCIe lanes"], ["pcieSwitchGpuPorts", "Ports for graphics cards"],
      ["pcieSwitchGpuPortLanes", "Lanes per card"], ["pcieSwitchUpstreamLanes", "Lanes to the processor"], ["pcieSwitchPowerW", "Power draw", "W"], ["pcieSwitchMotherboardFormFactors", "Motherboards"],
    ] },
    { title: "Dimensions", fields: [["pcieSwitchLengthMm", "Length", "mm"], ["pcieSwitchWidthMm", "Width", "mm"]] },
    { title: SOURCES, fields: [["pcieSwitchSpecSource", "Specifications"], ["pcieSwitchNotes", "Notes"]] },
  ],
};

/** Choices of the ACF lists that need words. The others are shown as they are: "ATX", "AM5"… */
const CHOICES: Record<string, Record<string, string>> = {
  marketStatus: { announced: "Announced", available: "Available", discontinued: "Discontinued" },
  powerConnectors: { "6_pin": "6-pin", "8_pin": "8-pin", "12vhpwr": "12VHPWR", "12v_2x6": "12V-2x6" },
  gpuCoolingType: { air: "Air", liquid: "Liquid", hybrid: "Hybrid", passive: "Passive, no fan" },
  "gpuAi.aiComputeUnitType": {
    nvidia_tensor_cores: "Tensor cores", amd_ai_accelerators: "AMD AI accelerators", amd_matrix_cores: "AMD Matrix cores", intel_xmx: "Intel XMX", generic_ai_units: "AI units", other: "Other",
  },
  "gpuAi.aiMemoryBandwidthType": {
    vram_bandwidth: "Video memory", cache_bandwidth: "Cache", shared_memory_bandwidth: "Shared memory", dedicated_memory_bandwidth: "Dedicated memory",
    theoretical_bandwidth: "Theoretical", measured_bandwidth: "Measured",
  },
  cpuSegment: { desktop: "Desktop", laptop: "Laptop", workstation: "Workstation", server: "Server", embedded: "Embedded", soc: "SoC" },
  motherboardSegment: { desktop: "Desktop", workstation: "Workstation", server: "Server", embedded: "Embedded" },
  motherboardFormFactor: { other: "Other" },
  cpuPackageType: { other: "Other" },
  source: { CPU: "Processor" },
  type: { CPU: "Processor", Chassis: "Case" },
  caseType: {
    "Full Tower": "Full tower", "Mid Tower": "Mid tower", "Mini Tower": "Mini tower", "Small Form Factor": "Small form factor", "Open Frame": "Open frame", Rackmount: "Rack",
  },
  psuModularity: { full: "All", semi: "Some", none: "None" },
  ramEcc: { none: "None", "on-die": "On-die only", full: "Full" },
};

/* ---- the query ---- */

function select(fields: readonly Field[]): string {
  const direct = new Set<string>(), nested = new Map<string, Set<string>>();
  for (const [name, , more] of fields) {
    const [head, tail] = name.split(".");
    if (tail) nested.set(head, (nested.get(head) ?? new Set()).add(tail));
    else direct.add(typeof more === "object" ? `${name} { ${select(more)} }` : name);
  }
  return [...direct, ...[...nested].map(([head, tails]) => `${head} { ${[...tails].join(" ")} }`)].join(" ");
}

/** Every technical field of a part, for a GraphQL query on a component. The general ones are asked for apart. */
export const SPEC_FIELDS = Object.entries(GROUPS)
  .filter(([group]) => group !== "componentGeneral")
  .map(([group, sections]) => `${group} { ${select(sections.flatMap(({ fields }) => fields))} }`).join("\n");

/* ---- the values ---- */

/** A value ready to show. Links keep their address, and rows their own cells. */
export type Value =
  | { kind: "text"; text: string }
  /** Several sentences: it takes the whole width. */
  | { kind: "note"; text: string }
  | { kind: "link"; href: string; text: string }
  | { kind: "table"; head: string[]; rows: string[][] };
export type SheetSection = { title: string; items: { name: string; label: string; value: Value }[] };

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const day = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });

export function formatDate(value: unknown) {
  const date = typeof value === "string" ? new Date(value) : null;
  return date && !Number.isNaN(date.valueOf()) ? day.format(date) : null;
}

/** For a search: without accents or capitals. */
export const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** 0 when the part is sold with another one. */
export function formatPrice(amount: number, currency: string | undefined) {
  if (amount === 0) return "Included";
  return new Intl.NumberFormat("en-US", { ...(currency && { style: "currency", currency }), trailingZeroDisplay: "stripIfInteger" }).format(amount);
}

/** With a space that never breaks before the unit. */
export const formatNumber = (value: number, unit?: string) => number.format(value) + (unit ? `\u00a0${unit}` : "");

/** Null when the field is empty. An unticked box also is: WordPress does not tell a "no" from a box nobody looked at. */
function textOf(name: string, value: unknown, unit?: string): string | null {
  if (value === true) return "Yes";
  if (typeof value === "number") return formatNumber(value, unit);
  if (Array.isArray(value)) return value.map((one) => CHOICES[name]?.[one] ?? one).join(", ") || null;
  if (typeof value !== "string" || !value.trim()) return null;
  if (/^\d{4}-\d\d-\d\dT/.test(value)) return formatDate(value);
  return value.trim() + (unit ? `\u00a0${unit}` : "");
}

function valueOf([name, , more]: Field, value: unknown): Value | null {
  if (typeof more === "object") {
    const rows = Array.isArray(value) ? (value as Sheet[]) : [];
    const used = more.filter(([key]) => rows.some((row) => textOf(key, row[key]) !== null));
    if (!used.length) return null;
    return {
      kind: "table", head: used.map(([, label]) => label),
      rows: rows.map((row) => used.map(([key, , unit]) => textOf(key, row[key], unit as string | undefined) ?? "")),
    };
  }
  const text = textOf(name, value, more);
  if (text === null) return null;
  if (/^https?:\/\/\S+$/.test(text)) {
    const host = URL.parse(text)?.hostname.replace(/^www\./, "");
    return host ? { kind: "link", href: text, text: host } : { kind: "text", text };
  }
  return { kind: text.length > 70 ? "note" : "text", text };
}

const read = (group: unknown, name: string) =>
  name.split(".").reduce<unknown>((value, key) => (value as Sheet | null | undefined)?.[key], group);

/** The filled fields of a part, by section. The groups of a brand add to the sections of the category. */
export function toSheet(component: Sheet): SheetSection[] {
  const sections = new Map<string, SheetSection>();
  for (const [group, parts] of Object.entries(GROUPS)) {
    // A processor also has a "Memory" section: it must not set the order of a motherboard.
    if (!parts.some(({ fields }) => fields.some((field) => valueOf(field, read(component[group], field[0]))))) continue;
    for (const { title, fields } of parts) {
      const section = sections.get(title) ?? { title, items: [] };
      sections.set(title, section);
      for (const field of fields) {
        const [name, label] = field;
        const value = valueOf(field, read(component[group], name));
        // The AI fields shared by the three brands come back in each group.
        if (value && !section.items.some((item) => item.name === name)) section.items.push({ name, label, value });
      }
    }
  }
  const filled = [...sections.values()].filter(({ items }) => items.length > 0);
  // The sources close the sheet.
  return filled.sort((a, b) => Number(a.title === SOURCES) - Number(b.title === SOURCES));
}

/** The first sentences of a description. Some sheets go on with prices and sources, which stay in the full text. */
export function leadOf(text: string) {
  let lead = "";
  for (const sentence of text.trim().split(/(?<=[.!?])\s+/)) {
    if (/https?:|\$/.test(sentence) || (lead && lead.length + sentence.length > 190)) break;
    lead += (lead && " ") + sentence;
  }
  return lead;
}

/* ---- the 3D scene ---- */

/** Size of a part along an axis of its GLB file. */
export type Dimension = { axis: "x" | "y" | "z"; label: string; text: string };

const DIMENSIONS: Record<string, [axis: Dimension["axis"], group: string, name: string, label: string][]> = {
  case: [["x", "componentCase", "caseWidthMm", "Width"], ["y", "componentCase", "caseHeightMm", "Height"], ["z", "componentCase", "caseDepthMm", "Depth"]],
  motherboard: [["x", "componentMotherboard", "motherboardDimensionsWidthMm", "Width"], ["z", "componentMotherboard", "motherboardDimensionsHeightMm", "Height"]],
  ram: [["x", "componentRam", "ramLengthMm", "Length"], ["y", "componentRam", "ramHeightMm", "Height"], ["z", "componentRam", "ramThicknessMm", "Thickness"]],
  "pcie-switch": [["x", "componentPcieSwitch", "pcieSwitchLengthMm", "Length"], ["z", "componentPcieSwitch", "pcieSwitchWidthMm", "Width"]],
  gpu: [["x", "componentGpu", "gpuLengthMm", "Length"], ["y", "componentGpu", "gpuHeightMm", "Height"], ["z", "componentGpu", "gpuThicknessMm", "Thickness"]],
  psu: [["x", "componentPsu", "psuWidthMm", "Width"], ["y", "componentPsu", "psuHeightMm", "Height"], ["z", "componentPsu", "psuLengthMm", "Length"]],
};

export const toDimensions = (category: string, component: Sheet): Dimension[] =>
  (DIMENSIONS[category] ?? []).flatMap(([axis, group, name, label]) => {
    const value = read(component[group], name);
    return typeof value === "number" && value > 0 ? [{ axis, label, text: formatNumber(value, "mm") }] : [];
  });

/* ---- the comparison ---- */

const IPC = "ipc";

const MEASURES: Record<string, [group: string, name: string, label: string, unit?: string][]> = {
  gpu: [
    ["componentGpu", "vramCapacityGb", "Video memory", "GB"], ["componentGpu", "memoryBandwidthGbs", "Memory bandwidth", "GB/s"],
    ["componentGpu", "fp32PerformanceTflops", "FP32 compute", "TFLOPS"], ["componentGpu", "gpuPowerW", "Power draw", "W"],
  ],
  cpu: [
    ["componentCpu", "cpuCoreCount", "Cores"], ["componentCpu", "cpuBoostClockMhz", "Boost clock", "MHz"],
    ["componentCpu", IPC, "IPC (estimate)", "pts/GHz"],
    ["componentCpu", "cpuL3TotalMb", "L3 cache", "MB"], ["componentCpu", "cpuMemoryBandwidthGbs", "Memory bandwidth", "GB/s"],
  ],
  motherboard: [
    ["componentMotherboard", "motherboardMemoryMaxGb", "Maximum memory", "GB"], ["componentMotherboard", "motherboardDimmCount", "Memory slots"],
    ["componentMotherboard", "motherboardPcieX16Count", "PCIe x16 slots"], ["componentMotherboard", "motherboardM2Count", "M.2 slots"],
  ],
  ram: [
    ["componentRam", "ramModuleCapacityGb", "Capacity per stick", "GB"], ["componentRam", "ramSpeedMts", "Speed", "MT/s"], ["componentRam", "ramCasLatency", "CAS latency"],
  ],
  case: [
    ["componentCase", "caseMaxGpuLengthMm", "Room for the graphics card", "mm"], ["componentCase", "caseMaxGpuSlots", "Expansion slots"],
    ["componentCase", "caseMaxCoolerHeightMm", "Room for the cooler", "mm"], ["componentCase", "caseFansIncluded", "Fans included"],
  ],
  psu: [
    ["componentPsu", "psuPowerW", "Power", "W"], ["componentPsu", "psuPcie8pinCount", "6+2-pin PCIe connectors"], ["componentPsu", "psuSataCount", "SATA connectors"],
  ],
  "pcie-switch": [
    ["componentPcieSwitch", "pcieSwitchGpuPorts", "Graphics cards"], ["componentPcieSwitch", "pcieSwitchLanes", "PCIe lanes"],
    ["componentPcieSwitch", "pcieSwitchGpuPortLanes", "Lanes per card"],
  ],
};

/** The fields compared between parts, for a GraphQL query on every component. */
export const MEASURE_FIELDS = Object.values(MEASURES)
  .map((measures) => `${measures[0][0]} { ${measures.map(([, name]) => (name === IPC ? "cpuBenchmarkName cpuBenchmarkSingle" : name)).join(" ")} }`).join("\n");

/**
 * No maker publishes the IPC: it is estimated with a single-core score, divided by the boost clock in GHz. A processor that
 * does not hold its boost clock during the test looks a little worse than it is.
 */
function readMeasure(group: unknown, name: string) {
  if (name !== IPC) return read(group, name);
  const score = read(group, "cpuBenchmarkSingle"), clock = read(group, "cpuBoostClockMhz");
  return typeof score === "number" && score > 0 && typeof clock === "number" && clock > 0 && read(group, "cpuBenchmarkName") ? Math.round(score / (clock / 1000)) : null;
}

export type Measure = {
  label: string;
  value: number;
  text: string;
  /** Where the part stands, in one sentence. Null when there is nothing to compare. */
  rank: string | null;
  /** How the value is obtained, when it is not on the sheet. */
  note: string | null;
  /** The parts of the category with this value filled, this one included, from 0 to 1 between the lowest and the highest. */
  scale: { low: string; high: string; points: { slug: string; name: string; text: string; at: number }[] } | null;
};
export type Peer = Sheet & { slug: string; title: string };

export function toMeasures(category: string, component: Peer, peers: Peer[]): Measure[] {
  return (MEASURES[category] ?? []).flatMap(([group, name, label, unit]): Measure[] => {
    const value = readMeasure(component[group], name);
    if (typeof value !== "number") return [];
    // The scores of two different tests do not compare.
    const test = name === IPC ? String(read(component[group], "cpuBenchmarkName")) : null;
    const note = test && `${test} per GHz`;
    const others = peers.flatMap((peer) => {
      if (test && peer.slug !== component.slug && String(read(peer[group], "cpuBenchmarkName")) !== test) return [];
      const other = peer.slug === component.slug ? value : readMeasure(peer[group], name);
      return typeof other === "number" ? [{ slug: peer.slug, name: peer.title, other }] : [];
    }).sort((a, b) => a.other - b.other || a.name.localeCompare(b.name, "en", { numeric: true }));
    const low = others[0]?.other, high = others.at(-1)?.other;
    const text = formatNumber(value, unit);
    if (low === undefined || high === undefined || low === high) return [{ label, value, text, rank: null, note, scale: null }];
    const below = others.filter(({ other }) => other < value).length;
    const rank = value === high ? `The highest of ${others.length} parts`
      : value === low ? `The lowest of ${others.length} parts`
        : `Higher than ${below} of ${others.length} parts`;
    return [{
      label, value, text, rank, note,
      scale: {
        low: formatNumber(low, unit), high: formatNumber(high, unit),
        points: others.map(({ slug, name: title, other }) => ({ slug, name: title, text: formatNumber(other, unit), at: (other - low) / (high - low) })),
      },
    }];
  });
}
