/*
 * What the page of a part shows, and the WordPress fields it reads. A new ACF field only needs a line here: the query is
 * made from these lists. `gpuAi.` goes into the group of that name. Labels are in French, like the page.
 */

/** Name of the field in GraphQL, label, and unit. A list of fields instead of the unit is a repeated row. */
type Field = readonly [name: string, label: string, more?: string | readonly Field[]];
type Section = { title: string; fields: readonly Field[] };
type Sheet = Record<string, unknown>;

/** The categories in French, for one part and for several: the names in WordPress are short and in English. */
export const KINDS: Record<string, [one: string, several: string]> = {
  case: ["Boîtier", "Boîtiers"], motherboard: ["Carte mère", "Cartes mères"], cpu: ["Processeur", "Processeurs"], ram: ["Mémoire", "Mémoire"],
  "pcie-switch": ["Switch PCIe", "Switchs PCIe"], gpu: ["Carte graphique", "Cartes graphiques"], psu: ["Alimentation", "Alimentations"],
};

const SOURCES = "Notes et sources";
const AI = "Intelligence artificielle";

const AI_COMMON: Field[] = [
  ["gpuAi.aiAccelerationSupported", "Accélération IA"], ["gpuAi.aiArchitecture", "Architecture IA"],
  ["gpuAi.aiComputeUnits", "Unités de calcul IA"], ["gpuAi.aiComputeUnitType", "Type d’unités"],
  ["gpuAi.aiAccelerationGeneration", "Génération"],
];
const AI_MEMORY: Field[] = [
  ["gpuAi.aiMemoryCapacityGb", "Mémoire pour l’IA", "Go"], ["gpuAi.aiMemoryBandwidthGbs", "Débit mémoire", "Go/s"],
  ["gpuAi.aiMemoryBandwidthType", "Type de débit"], ["gpuAi.aiCacheBandwidthGbs", "Débit du cache", "Go/s"],
  ["gpuAi.aiSharedMemoryKb", "Mémoire partagée", "Ko"], ["gpuAi.aiBandwidthSource", "Source du débit"],
];

const GROUPS: Record<string, Section[]> = {
  componentGeneral: [
    { title: "Produit", fields: [
      ["commercialName", "Nom commercial"], ["modelNumber", "Numéro de modèle"], ["productFamily", "Famille"], ["generation", "Génération"],
      ["releaseDate", "Date de sortie"], ["marketStatus", "Disponibilité"], ["manufacturerSku", "Référence fabricant"], ["ean", "EAN"],
      ["manufacturerUrl", "Page du fabricant"], ["shortDescription", "Présentation"],
    ] },
  ],
  componentGpu: [
    { title: "Puce graphique", fields: [
      ["gpuArchitecture", "Architecture"], ["gpuMicroarchitecture", "Microarchitecture"], ["gpuCodename", "Nom de code"], ["gpuChip", "Puce"],
      ["gpuProcessNodeNm", "Gravure", "nm"], ["gpuReleaseDate", "Sortie de la puce"],
    ] },
    { title: "Calcul", fields: [
      ["shaderUnits", "Unités de shader"], ["computeUnits", "Unités de calcul"], ["textureMappingUnits", "Unités de texture"],
      ["renderOutputUnits", "Unités de rendu"], ["gpuBaseFrequencyMhz", "Fréquence de base", "MHz"], ["gpuBoostFrequencyMhz", "Fréquence boost", "MHz"],
      ["fp32PerformanceTflops", "Calcul en FP32", "TFLOPS"], ["fp16PerformanceTflops", "Calcul en FP16", "TFLOPS"],
    ] },
    { title: "Mémoire vidéo", fields: [
      ["vramCapacityGb", "Capacité", "Go"], ["vramType", "Type"], ["memoryBandwidthGbs", "Débit", "Go/s"], ["memoryBusWidthBits", "Bus", "bits"],
      ["vramDataRateGbps", "Débit par broche", "Gb/s"], ["vramFrequencyMhz", "Fréquence", "MHz"], ["gpuL2CacheMb", "Cache L2", "Mo"],
    ] },
    { title: AI, fields: [] },
    { title: "Technologies", fields: [
      ["rayTracingSupported", "Ray tracing"], ["av1Encoding", "Encodage AV1"], ["av1Decoding", "Décodage AV1"], ["maxDirectxVersion", "DirectX"],
      ["maxVulkanVersion", "Vulkan"], ["maxOpenglVersion", "OpenGL"], ["maxOpenclVersion", "OpenCL"],
    ] },
    { title: "Alimentation", fields: [
      ["gpuPowerW", "Consommation", "W"], ["totalBoardPowerW", "Consommation de toute la carte", "W"], ["gpuTdpW", "TDP", "W"],
      ["recommendedPsuW", "Alimentation conseillée", "W"], ["powerConnectors", "Connecteurs"], ["gpuPowerConnectorDetails", "Détail des connecteurs"],
    ] },
    { title: "Format et refroidissement", fields: [
      ["gpuPcieInterface", "Interface"], ["gpuLengthMm", "Longueur", "mm"], ["gpuHeightMm", "Hauteur", "mm"], ["gpuWidthMm", "Largeur", "mm"],
      ["gpuThicknessMm", "Épaisseur", "mm"], ["gpuSlotWidth", "Emplacements occupés"], ["gpuCoolingType", "Refroidissement"], ["gpuFanCount", "Ventilateurs"],
    ] },
  ],
  componentGpuNvidia: [
    { title: "Calcul", fields: [["cudaCores", "Cœurs CUDA"], ["rtCores", "Cœurs RT"], ["tensorCores", "Cœurs Tensor"]] },
    { title: AI, fields: [
      ...AI_COMMON, ["gpuAi.nvidiaTensorCores", "Cœurs Tensor"], ["gpuAi.nvidiaTensorCoreGeneration", "Génération des cœurs Tensor"],
      ["gpuAi.nvidiaTf32Tflops", "IA en TF32", "TFLOPS"], ["gpuAi.nvidiaFp16Tflops", "IA en FP16", "TFLOPS"], ["gpuAi.nvidiaBf16Tflops", "IA en BF16", "TFLOPS"],
      ["gpuAi.nvidiaFp8Tflops", "IA en FP8", "TFLOPS"], ["gpuAi.nvidiaFp4Tflops", "IA en FP4", "TFLOPS"], ["gpuAi.nvidiaInt8Tops", "IA en INT8", "TOPS"],
      ["gpuAi.nvidiaInt4Tops", "IA en INT4", "TOPS"], ...AI_MEMORY,
    ] },
    { title: "Technologies", fields: [["dlssSupported", "DLSS"]] },
  ],
  componentGpuAmd: [
    { title: "Calcul", fields: [["streamProcessors", "Processeurs de flux"]] },
    { title: "Mémoire vidéo", fields: [["gpuInfinityCacheMb", "Infinity Cache", "Mo"]] },
    { title: AI, fields: [
      ...AI_COMMON, ["gpuAi.amdAiAccelerators", "Accélérateurs IA"], ["gpuAi.amdMatrixCores", "Cœurs Matrix"], ["gpuAi.amdAiArchitecture", "Architecture des accélérateurs"],
      ["gpuAi.amdFp16Tflops", "IA en FP16", "TFLOPS"], ["gpuAi.amdBf16Tflops", "IA en BF16", "TFLOPS"], ["gpuAi.amdFp8Tflops", "IA en FP8", "TFLOPS"],
      ["gpuAi.amdInt8Tops", "IA en INT8", "TOPS"], ["gpuAi.amdInt4Tops", "IA en INT4", "TOPS"], ...AI_MEMORY,
    ] },
    { title: "Technologies", fields: [["fsrSupported", "FSR"]] },
  ],
  componentGpuIntel: [
    { title: AI, fields: [
      ...AI_COMMON, ["gpuAi.intelXmxEngines", "Moteurs XMX"], ["gpuAi.intelXmxArchitecture", "Architecture XMX"],
      ["gpuAi.intelFp16Tflops", "IA en FP16", "TFLOPS"], ["gpuAi.intelBf16Tflops", "IA en BF16", "TFLOPS"], ["gpuAi.intelInt8Tops", "IA en INT8", "TOPS"],
      ["gpuAi.intelInt4Tops", "IA en INT4", "TOPS"], ...AI_MEMORY,
    ] },
    { title: "Technologies", fields: [["xessSupported", "XeSS"]] },
  ],
  componentCpu: [
    { title: "Identité", fields: [
      ["cpuModel", "Modèle"], ["cpuFamily", "Famille"], ["cpuSeries", "Série"], ["cpuSegment", "Usage"], ["cpuLaunchDate", "Lancement"],
      ["cpuArchitecture", "Architecture"], ["cpuMicroarchitecture", "Microarchitecture"], ["cpuCodename", "Nom de code"], ["cpuStepping", "Révision"],
      ["cpuSocket", "Socket"], ["cpuPackageType", "Boîtier de la puce"], ["cpuInstructionSet", "Jeu d’instructions"], ["cpuBitness", "Architecture", "bits"],
      ["cpuProcessNm", "Gravure", "nm"], ["cpuFoundry", "Fondeur"], ["cpuChipletCount", "Puces"], ["cpuCcdDieAreaMm2", "Surface de la puce de calcul", "mm²"],
      ["cpuTransistorCountBillion", "Transistors", "milliards"],
    ] },
    { title: "Cœurs et fréquences", fields: [
      ["cpuCoreCount", "Cœurs"], ["cpuThreadCount", "Threads"], ["cpuThreadsPerCore", "Threads par cœur"], ["cpuStandardCoreCount", "Cœurs standards"],
      ["cpuSmtSupported", "SMT ou Hyper-Threading"], ["cpuSmtThreadsPerCore", "Threads SMT par cœur"], ["cpuClusterCount", "Groupes de cœurs"],
      ["cpuBaseClockMhz", "Fréquence de base", "MHz"], ["cpuBoostClockMhz", "Fréquence boost", "MHz"], ["cpuAllCoreBoostMhz", "Boost sur tous les cœurs", "MHz"],
      ["cpuBaseClockBusMhz", "Horloge de référence", "MHz"], ["cpuBaseMultiplier", "Multiplicateur de base"], ["cpuMaxMultiplier", "Multiplicateur maximal"],
      ["cpuUnlocked", "Multiplicateur débloqué"], ["cpuCoreTopologyNotes", "Organisation des cœurs"], ["cpuClockNotes", "Conditions des fréquences"],
      ["cpuOverclockingNotes", "Overclocking"],
    ] },
    { title: "Cache", fields: [
      ["cpuL1InstructionKbPerCore", "L1 instructions par cœur", "Ko"], ["cpuL1DataKbPerCore", "L1 données par cœur", "Ko"], ["cpuL1TotalKb", "L1 total", "Ko"],
      ["cpuL2KbPerCore", "L2 par cœur", "Ko"], ["cpuL2TotalMb", "L2 total", "Mo"], ["cpuL3TotalMb", "L3 total", "Mo"], ["cpuL4Mb", "L4 ou cache système", "Mo"],
      ["cpuCacheNotes", "Organisation du cache"],
    ] },
    { title: "Mémoire", fields: [
      ["cpuMemoryTypes", "Type"], ["cpuMemoryChannels", "Canaux"], ["cpuMemoryBusBits", "Bus", "bits"], ["cpuMemoryMaxGb", "Capacité maximale", "Go"],
      ["cpuMemorySpeedMts", "Vitesse officielle", "MT/s"], ["cpuMemorySpeedTwoPerChannelMts", "Vitesse avec 2 barrettes par canal", "MT/s"],
      ["cpuMemoryBandwidthGbs", "Débit théorique", "Go/s"], ["cpuMemoryModuleTypes", "Barrettes acceptées"], ["cpuEccSupported", "ECC"],
      ["cpuRegisteredMemorySupported", "Mémoire registered"], ["cpuMemorySpeedNotes", "Conditions des vitesses"],
    ] },
    { title: "Puissance et température", fields: [
      ["cpuTdpW", "TDP", "W"], ["cpuCtdpMinW", "TDP réglable, minimum", "W"], ["cpuCtdpMaxW", "TDP réglable, maximum", "W"], ["cpuTjmaxC", "Température maximale", "°C"],
      ["cpuTcaseMaxC", "Température maximale du capot", "°C"], ["cpuVcoreMinV", "Tension minimale", "V"], ["cpuVcoreNominalV", "Tension nominale", "V"],
      ["cpuVcoreMaxV", "Tension maximale", "V"], ["cpuSocVoltageV", "Tension SoC", "V"], ["cpuVidV", "Tension demandée (VID)", "V"],
      ["cpuStockCoolerIncluded", "Ventirad fourni"], ["cpuCoolerName", "Ventirad"], ["cpuCoolerMount", "Fixation du ventirad"], ["cpuThermalDesignNotes", "Conditions"],
      ["cpuCoreVoltageReadings", "Tensions mesurées par cœur", [
        ["coreIndex", "Cœur"], ["coreType", "Type"], ["vidV", "VID", "V"], ["measuredVoltageV", "Mesure", "V"], ["frequencyMhz", "Fréquence", "MHz"],
        ["measurementConditions", "Conditions"], ["measurementSource", "Source"],
      ]],
    ] },
    { title: "PCIe et connectique", fields: [
      ["cpuPcieVersion", "Version"], ["cpuPcieLanesTotal", "Lignes PCIe"], ["cpuPcieLanesUsable", "Lignes utilisables"], ["cpuPcieGraphicsLanes", "Lignes pour la carte graphique"],
      ["cpuPcieStorageLanes", "Lignes pour le stockage"], ["cpuPcieBifurcation", "Partage des lignes"], ["cpuChipsetLink", "Lien avec le chipset"],
      ["cpuUsbNativePorts", "Ports USB"], ["cpuOtherIo", "Autres"], ["cpuSupportedChipsets", "Chipsets compatibles"],
    ] },
    { title: "Graphismes et NPU", fields: [
      ["cpuIgpuPresent", "Graphismes intégrés"], ["cpuIgpuName", "Puce graphique"], ["cpuIgpuArchitecture", "Architecture"], ["cpuIgpuUnits", "Unités de calcul"],
      ["cpuIgpuShaderCount", "Unités de shader"], ["cpuIgpuBaseMhz", "Fréquence de base", "MHz"], ["cpuIgpuMaxMhz", "Fréquence maximale", "MHz"],
      ["cpuIgpuDisplayOutputs", "Affichage"], ["cpuNpuPresent", "NPU"], ["cpuNpuName", "Nom du NPU"], ["cpuNpuTops", "Puissance du NPU", "TOPS"], ["cpuNpuPrecision", "Précision du NPU"],
    ] },
    { title: "Fonctions", fields: [
      ["cpuInstructionExtensions", "Extensions"], ["cpuVirtualization", "Virtualisation"], ["cpuVirtualizationType", "Type de virtualisation"],
      ["cpuSecurityFeatures", "Sécurité"], ["cpuOsSupport", "Systèmes pris en charge"], ["cpuServerFeatures", "Fonctions serveur"],
    ] },
    { title: "Mesures", fields: [
      ["cpuBenchmarkName", "Test"], ["cpuBenchmarkSingle", "Score sur un cœur"], ["cpuBenchmarkMulti", "Score sur tous les cœurs"], ["cpuBenchmarkSource", "Source du test"],
    ] },
    { title: SOURCES, fields: [["cpuSpecSource", "Caractéristiques"], ["cpuDatasheetUrl", "Fiche technique"], ["cpuNotes", "Notes"]] },
  ],
  componentCpuAmd: [
    { title: "Identité", fields: [
      ["cpuCcdCount", "Puces de calcul (CCD)"], ["cpuCcdCoreCount", "Cœurs par CCD"], ["cpuIodProcessNm", "Gravure de la puce d’E/S", "nm"], ["cpuIodDieAreaMm2", "Surface de la puce d’E/S", "mm²"],
    ] },
    { title: "Cache", fields: [["cpuL3PerCcdMb", "L3 par CCD", "Mo"], ["cpuStackedCache", "Cache empilé (3D V-Cache)"], ["cpuStackedCacheMb", "Cache ajouté", "Mo"]] },
    { title: "Mémoire", fields: [["cpuExpoSupported", "Profils AMD EXPO"]] },
    { title: "Puissance et température", fields: [["cpuPptW", "Limite PPT", "W"], ["cpuTdcA", "Limite TDC", "A"], ["cpuEdcA", "Limite EDC", "A"]] },
  ],
  componentCpuIntel: [
    { title: "Cœurs et fréquences", fields: [
      ["cpuPerformanceCoreCount", "Cœurs P"], ["cpuEfficientCoreCount", "Cœurs E"], ["cpuLowPowerCoreCount", "Cœurs LP-E"], ["cpuPCoreBaseMhz", "Cœurs P, base", "MHz"],
      ["cpuPCoreBoostMhz", "Cœurs P, boost", "MHz"], ["cpuECoreBaseMhz", "Cœurs E, base", "MHz"], ["cpuECoreBoostMhz", "Cœurs E, boost", "MHz"],
      ["cpuLpCoreBaseMhz", "Cœurs LP-E, base", "MHz"], ["cpuLpCoreBoostMhz", "Cœurs LP-E, boost", "MHz"], ["cpuTurboBoostMaxMhz", "Turbo Boost Max", "MHz"],
      ["cpuThermalVelocityBoostMhz", "Thermal Velocity Boost", "MHz"],
    ] },
    { title: "Mémoire", fields: [["cpuXmpSupported", "Profils Intel XMP"]] },
    { title: "Puissance et température", fields: [
      ["cpuBasePowerW", "Puissance de base", "W"], ["cpuMaxTurboPowerW", "Puissance turbo maximale", "W"], ["cpuPl1W", "Limite PL1", "W"], ["cpuPl2W", "Limite PL2", "W"],
      ["cpuTauS", "Durée du turbo", "s"], ["cpuPCoreVoltageV", "Tension des cœurs P", "V"], ["cpuECoreVoltageV", "Tension des cœurs E", "V"],
    ] },
  ],
  componentMotherboard: [
    { title: "Plateforme", fields: [
      ["motherboardSegment", "Usage"], ["motherboardFormFactor", "Format"], ["motherboardSocket", "Socket"], ["motherboardSocketCount", "Nombre de sockets"],
      ["motherboardChipset", "Chipset"], ["motherboardChipsetVendor", "Fabricant du chipset"], ["motherboardCpuFamilies", "Processeurs acceptés"],
      ["motherboardBiosMinimumNotes", "BIOS nécessaire"], ["motherboardCpuSupportUrl", "Liste des processeurs"], ["motherboardPcbRevision", "Révision"],
    ] },
    { title: "Mémoire", fields: [
      ["motherboardMemoryType", "Type"], ["motherboardDimmCount", "Emplacements"], ["motherboardMemoryChannels", "Canaux"], ["motherboardMemoryMaxGb", "Capacité maximale", "Go"],
      ["motherboardMemoryBaseMts", "Vitesse JEDEC", "MT/s"], ["motherboardMemoryOcMts", "Vitesse maximale annoncée", "MT/s"], ["motherboardEccUnbuffered", "ECC UDIMM"],
      ["motherboardEccRegistered", "RDIMM"], ["motherboardMemoryExpo", "Profils AMD EXPO"], ["motherboardMemoryXmp", "Profils Intel XMP"], ["motherboardMemoryCudimm", "CUDIMM"],
      ["motherboardMemoryTopology", "Tracé mémoire"], ["motherboardMemorySpeedNotes", "Conditions des vitesses"], ["motherboardMemoryQvlUrl", "Mémoires testées"],
    ] },
    { title: "PCIe", fields: [
      ["motherboardPcieX16Count", "Ports x16"], ["motherboardPcieX8Count", "Ports x8"], ["motherboardPcieX4Count", "Ports x4"], ["motherboardPcieX1Count", "Ports x1"],
      ["motherboardPcieBifurcation", "Répartition des lignes"], ["motherboardPcieSharing", "Lignes partagées"],
      ["motherboardPcieSlots", "Détail des ports", [
        ["slotName", "Port"], ["physicalWidth", "Taille"], ["electricalWidth", "Lignes"], ["generation", "PCIe"], ["source", "Relié à"], ["notes", "Notes"],
      ]],
    ] },
    { title: "Stockage", fields: [
      ["motherboardM2Count", "Emplacements M.2"], ["motherboardM2Pcie5Count", "M.2 en PCIe 5.0"], ["motherboardM2Pcie4Count", "M.2 en PCIe 4.0"], ["motherboardM2Pcie3Count", "M.2 en PCIe 3.0"],
      ["motherboardM2SataSupport", "M.2 SATA"], ["motherboardSataCount", "Ports SATA"], ["motherboardSataSpeedGbps", "Vitesse SATA", "Gb/s"], ["motherboardSataRaid", "RAID SATA"],
      ["motherboardNvmeRaid", "RAID NVMe"], ["motherboardSlimsasCount", "Ports SlimSAS"], ["motherboardU2Count", "Ports U.2"], ["motherboardStorageSharing", "Lignes partagées"],
      ["motherboardM2Slots", "Détail des M.2", [
        ["slotName", "Emplacement"], ["interface", "Interface"], ["generation", "PCIe"], ["lanes", "Lignes"], ["source", "Relié à"], ["lengths", "Longueurs", "mm"],
        ["heatsink", "Dissipateur"], ["notes", "Notes"],
      ]],
    ] },
    { title: "USB et connectique", fields: [
      ["motherboardRearUsbA", "USB-A à l’arrière"], ["motherboardRearUsbC", "USB-C à l’arrière"], ["motherboardRearUsb2", "USB 2.0"], ["motherboardRearUsb5G", "USB 5 Gb/s"],
      ["motherboardRearUsb10G", "USB 10 Gb/s"], ["motherboardRearUsb20G", "USB 20 Gb/s"], ["motherboardRearUsb40G", "USB 40 Gb/s"], ["motherboardUsb4", "USB4"],
      ["motherboardThunderbolt", "Thunderbolt"], ["motherboardIntegratedIoShield", "Cache des ports intégré"], ["motherboardRearIoNotes", "Panneau arrière"],
      ["motherboardUsbHeaders", "Connecteurs USB internes", [
        ["headerName", "Connecteur"], ["type", "Type"], ["speedGbps", "Vitesse", "Gb/s"], ["portCount", "Ports"], ["headerCount", "Nombre"], ["notes", "Notes"],
      ]],
    ] },
    { title: "Réseau et audio", fields: [
      ["motherboardLanCount", "Ports Ethernet"], ["motherboardLanSpeeds", "Vitesse Ethernet"], ["motherboardLanController", "Contrôleur Ethernet"], ["motherboardWifiPresent", "Wi-Fi intégré"],
      ["motherboardWifiStandard", "Norme Wi-Fi"], ["motherboardWifiController", "Contrôleur Wi-Fi"], ["motherboardWifiStreams", "Flux Wi-Fi"], ["motherboardBluetoothVersion", "Bluetooth"],
      ["motherboardAntennaConnector", "Prise d’antenne"], ["motherboardAudioCodec", "Puce audio"], ["motherboardAudioDac", "DAC"], ["motherboardAudioAmp", "Ampli casque"],
      ["motherboardAudioChannels", "Canaux audio"], ["motherboardAudioRearJacks", "Prises audio"], ["motherboardSpdif", "Sortie S/PDIF"], ["motherboardAudioNotes", "Notes audio"],
    ] },
    { title: "Affichage", fields: [
      ["motherboardHdmiCount", "Ports HDMI"], ["motherboardHdmiVersion", "Version HDMI"], ["motherboardDisplayportCount", "Ports DisplayPort"], ["motherboardDisplayportVersion", "Version DisplayPort"],
      ["motherboardUsbCDp", "DisplayPort par USB-C"], ["motherboardDisplayNotes", "Conditions"], ["motherboardAdditionalControllers", "Autres contrôleurs"],
    ] },
    { title: "Alimentation et VRM", fields: [
      ["motherboardVrmPhasesCpu", "Phases du processeur"], ["motherboardVrmPhasesSoc", "Phases du SoC"], ["motherboardVrmPhasesAux", "Phases auxiliaires"], ["motherboardVrmTopology", "Organisation"],
      ["motherboardVrmController", "Contrôleur PWM"], ["motherboardVrmPowerStage", "Étages de puissance"], ["motherboardVrmStageCurrentA", "Courant par étage", "A"],
      ["motherboardVrmHeatsink", "Dissipateur VRM"], ["motherboardVrmHeatpipe", "Caloduc VRM"], ["motherboardAtxPowerPins", "Connecteur ATX", "broches"], ["motherboardEps8PinCount", "EPS 8 broches"],
      ["motherboardEps4PinCount", "ATX12V 4 broches"], ["motherboardAuxPower", "Autres connecteurs"], ["motherboardVrmNotes", "Notes"],
    ] },
    { title: "Refroidissement et éclairage", fields: [
      ["motherboardCpuFanHeaders", "Prises ventilateur processeur"], ["motherboardChassisFanHeaders", "Prises ventilateur boîtier"], ["motherboardPumpHeaders", "Prises pompe"],
      ["motherboardFanHeaderLimitW", "Puissance par prise", "W"], ["motherboardArgb5VHeaders", "Prises ARGB 5 V"], ["motherboardRgb12VHeaders", "Prises RGB 12 V"],
      ["motherboardOnboardRgb", "Éclairage intégré"], ["motherboardCoolingNotes", "Notes"],
      ["motherboardFanHeaders", "Détail des prises", [
        ["name", "Prise"], ["type", "Type"], ["maxA", "Courant", "A"], ["maxW", "Puissance", "W"], ["pwm", "PWM"], ["notes", "Notes"],
      ]],
    ] },
    { title: "BIOS et réglages", fields: [
      ["motherboardBiosType", "BIOS"], ["motherboardBiosFlashback", "Mise à jour sans processeur"], ["motherboardDualBios", "Double BIOS"], ["motherboardDebugDisplay", "Afficheur de codes"],
      ["motherboardDebugLeds", "LED de diagnostic"], ["motherboardClearCmosButton", "Bouton Clear CMOS"], ["motherboardOnboardButtons", "Boutons"], ["motherboardOverclocking", "Overclocking"],
      ["motherboardBiosFeatures", "Fonctions du BIOS"], ["motherboardOsSupport", "Systèmes pris en charge"], ["motherboardOsNotes", "Compatibilité"],
    ] },
    { title: "Dimensions et montage", fields: [
      ["motherboardDimensionsWidthMm", "Largeur", "mm"], ["motherboardDimensionsHeightMm", "Hauteur", "mm"], ["motherboardPcbLayers", "Couches du circuit"], ["motherboardPcbColor", "Couleur"],
      ["motherboardSocketCoolerMount", "Fixation du ventirad"], ["motherboardBackplate", "Plaque arrière"], ["motherboardBackplateNotes", "Détail de la plaque"], ["motherboardHeatsinkHeightMm", "Hauteur des dissipateurs", "mm"],
      ["motherboardM2Toolless", "M.2 sans outil"], ["motherboardPcieToolless", "PCIe sans outil"], ["motherboardMountingNotes", "Montage"], ["motherboardInternalHeaders", "Autres connecteurs internes"],
      ["motherboardIncludedAccessories", "Accessoires fournis"],
    ] },
    { title: "Mesures", fields: [
      ["motherboardVrmTempC", "Température des VRM", "°C"], ["motherboardVrmTestConditions", "Conditions du test"], ["motherboardIdlePowerW", "Consommation au repos", "W"],
      ["motherboardLoadPowerW", "Consommation en charge", "W"], ["motherboardPowerTestConditions", "Conditions de la mesure"], ["motherboardTestSource", "Source du test"],
    ] },
    { title: SOURCES, fields: [["motherboardSpecSource", "Caractéristiques"], ["motherboardManualUrl", "Manuel"], ["motherboardNotes", "Notes"]] },
  ],
  componentRam: [
    { title: "Capacité", fields: [
      ["ramModel", "Modèle"], ["ramSeries", "Gamme"], ["ramMemoryType", "Type"], ["ramFormFactor", "Format"], ["ramModuleCapacityGb", "Capacité par barrette", "Go"],
      ["ramModuleCount", "Barrettes dans le kit"], ["ramKitCapacityGb", "Capacité du kit", "Go"], ["ramRank", "Rangs"], ["ramIc", "Puces mémoire"], ["ramEcc", "Correction d’erreurs (ECC)"],
    ] },
    { title: "Vitesse et latence", fields: [
      ["ramSpeedMts", "Vitesse annoncée", "MT/s"], ["ramJedecSpeedMts", "Vitesse sans profil", "MT/s"], ["ramCasLatency", "Latence CAS"], ["ramTrcd", "tRCD"], ["ramTrp", "tRP"], ["ramTras", "tRAS"],
      ["ramVoltageV", "Tension du profil", "V"], ["ramJedecVoltageV", "Tension sans profil", "V"],
    ] },
    { title: "Profils et compatibilité", fields: [
      ["ramXmp", "Intel XMP"], ["ramXmpVersion", "Version XMP"], ["ramExpo", "AMD EXPO"], ["ramProfileNotes", "Profils"], ["ramCompatibilityNotes", "Compatibilité"], ["ramQvlUrl", "Cartes mères testées"],
    ] },
    { title: "Dimensions et style", fields: [
      ["ramLengthMm", "Longueur", "mm"], ["ramHeightMm", "Hauteur", "mm"], ["ramThicknessMm", "Épaisseur", "mm"], ["ramHeatspreader", "Dissipateur"], ["ramRgb", "Éclairage RGB"], ["ramColor", "Couleur"],
    ] },
    { title: "Mesures", fields: [
      ["ramMeasuredReadGbs", "Lecture mesurée", "Go/s"], ["ramMeasuredWriteGbs", "Écriture mesurée", "Go/s"], ["ramMeasuredLatencyNs", "Latence mesurée", "ns"], ["ramMeasurementConditions", "Conditions"],
    ] },
    { title: SOURCES, fields: [["ramNotes", "Notes"]] },
  ],
  componentCase: [
    { title: "Boîtier", fields: [
      ["caseModel", "Modèle"], ["caseType", "Type"], ["caseMaterials", "Matériaux"], ["caseColor", "Couleur"], ["caseSideWindow", "Panneau en verre"],
    ] },
    { title: "Compatibilité", fields: [
      ["caseMotherboardFormFactors", "Cartes mères"], ["caseMaxGpuLengthMm", "Longueur max. de carte graphique", "mm"], ["caseMaxGpuSlots", "Équerres d’extension"],
      ["caseMaxCoolerHeightMm", "Hauteur max. de ventirad", "mm"], ["casePsuFormFactors", "Alimentations"], ["casePsuCount", "Nombre d’alimentations"],
      ["caseMaxPsuLengthMm", "Longueur max. d’alimentation", "mm"], ["caseCompatibilityNotes", "À savoir"],
    ] },
    { title: "Refroidissement", fields: [
      ["caseFansIncluded", "Ventilateurs fournis"], ["caseFansFront", "Ventilateurs avant"], ["caseFansTop", "Ventilateurs du haut"], ["caseFansRear", "Ventilateurs arrière"],
      ["caseFansBottom", "Ventilateurs du bas"], ["caseRadiatorFrontMm", "Radiateur avant max.", "mm"], ["caseRadiatorTopMm", "Radiateur du haut max.", "mm"], ["caseRadiatorRearMm", "Radiateur arrière max.", "mm"],
    ] },
    { title: "Stockage et connectique", fields: [["caseBays25", "Baies 2,5 pouces"], ["caseBays35", "Baies 3,5 pouces"], ["caseFrontIo", "Façade"]] },
    { title: "Dimensions", fields: [["caseHeightMm", "Hauteur", "mm"], ["caseWidthMm", "Largeur", "mm"], ["caseDepthMm", "Profondeur", "mm"], ["caseWeightKg", "Poids", "kg"]] },
    { title: SOURCES, fields: [["caseSpecSource", "Caractéristiques"], ["caseNotes", "Notes"]] },
  ],
  componentPsu: [
    { title: "Puissance", fields: [
      ["psuModel", "Modèle"], ["psuPowerW", "Puissance", "W"], ["psuRail12vA", "Courant sur le 12 V", "A"], ["psuFormFactor", "Format"], ["psuAtxVersion", "Version ATX"], ["psuModularity", "Câbles modulaires"],
    ] },
    { title: "Rendement et bruit", fields: [
      ["psuEfficiency", "Certification 80 PLUS"], ["psuCybeneticsEfficiency", "Rendement Cybenetics"], ["psuCybeneticsNoise", "Bruit Cybenetics"], ["psuFanMm", "Ventilateur", "mm"],
      ["psuFanBearing", "Roulement"], ["psuHybridMode", "Arrêt du ventilateur à faible charge"],
    ] },
    { title: "Connecteurs", fields: [
      ["psuAtx24pinCount", "ATX 24 broches"], ["psuEpsCount", "Processeur 4+4 broches"], ["psuPcie8pinCount", "PCIe 6+2 broches"], ["psuPcie16pinCount", "PCIe 16 broches"],
      ["psuPcie16pinType", "Type du 16 broches"], ["psuSataCount", "SATA"], ["psuMolexCount", "Molex"], ["psuConnectorNotes", "Détail"],
    ] },
    { title: "Dimensions et garantie", fields: [
      ["psuLengthMm", "Longueur", "mm"], ["psuWidthMm", "Largeur", "mm"], ["psuHeightMm", "Hauteur", "mm"], ["psuWeightKg", "Poids", "kg"], ["psuWarrantyYears", "Garantie", "ans"],
    ] },
    { title: SOURCES, fields: [["psuSpecSource", "Caractéristiques"], ["psuNotes", "Notes"]] },
  ],
  componentPcieSwitch: [
    { title: "Switch", fields: [
      ["pcieSwitchModel", "Modèle"], ["pcieSwitchChip", "Puce"], ["pcieSwitchPcieVersion", "Version PCIe"], ["pcieSwitchLanes", "Lignes PCIe"], ["pcieSwitchGpuPorts", "Ports pour cartes graphiques"],
      ["pcieSwitchGpuPortLanes", "Lignes par carte"], ["pcieSwitchUpstreamLanes", "Lignes vers le processeur"], ["pcieSwitchPowerW", "Consommation", "W"], ["pcieSwitchMotherboardFormFactors", "Cartes mères"],
    ] },
    { title: "Dimensions", fields: [["pcieSwitchLengthMm", "Longueur", "mm"], ["pcieSwitchWidthMm", "Largeur", "mm"]] },
    { title: SOURCES, fields: [["pcieSwitchSpecSource", "Caractéristiques"], ["pcieSwitchNotes", "Notes"]] },
  ],
};

/** Choices of the ACF lists that need words. The others are shown as they are: "ATX", "AM5"… */
const CHOICES: Record<string, Record<string, string>> = {
  marketStatus: { announced: "Annoncé", available: "Disponible", discontinued: "Arrêté" },
  powerConnectors: { "6_pin": "6 broches", "8_pin": "8 broches", "12vhpwr": "12VHPWR", "12v_2x6": "12V-2x6" },
  gpuCoolingType: { air: "À air", liquid: "Liquide", hybrid: "Hybride", passive: "Passif, sans ventilateur" },
  "gpuAi.aiComputeUnitType": {
    nvidia_tensor_cores: "Cœurs Tensor", amd_ai_accelerators: "Accélérateurs IA AMD", amd_matrix_cores: "Cœurs Matrix AMD", intel_xmx: "Intel XMX", generic_ai_units: "Unités IA", other: "Autre",
  },
  "gpuAi.aiMemoryBandwidthType": {
    vram_bandwidth: "Mémoire vidéo", cache_bandwidth: "Cache", shared_memory_bandwidth: "Mémoire partagée", dedicated_memory_bandwidth: "Mémoire dédiée",
    theoretical_bandwidth: "Théorique", measured_bandwidth: "Mesuré",
  },
  cpuSegment: { desktop: "PC de bureau", laptop: "Portable", workstation: "Station de travail", server: "Serveur", embedded: "Embarqué", soc: "SoC" },
  motherboardSegment: { desktop: "PC de bureau", workstation: "Station de travail", server: "Serveur", embedded: "Embarqué" },
  motherboardFormFactor: { other: "Autre" },
  cpuPackageType: { other: "Autre" },
  source: { CPU: "Processeur", Other: "Autre" },
  interface: { "PCIe and SATA": "PCIe et SATA", Other: "Autre" },
  type: { CPU: "Processeur", Chassis: "Boîtier", Pump: "Pompe", Other: "Autre" },
  caseType: {
    "Full Tower": "Grande tour", "Mid Tower": "Moyenne tour", "Mini Tower": "Mini tour", "Small Form Factor": "Petit format", "Open Frame": "Châssis ouvert", Rackmount: "Rack",
  },
  psuModularity: { full: "Tous", semi: "Une partie", none: "Aucun" },
  ramEcc: { none: "Aucune", "on-die": "Dans la puce seulement", full: "Complète" },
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

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 });
const day = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" });

export function formatDate(value: unknown) {
  const date = typeof value === "string" ? new Date(value) : null;
  return date && !Number.isNaN(date.valueOf()) ? day.format(date) : null;
}

/** For a search: without accents or capitals. */
export const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** 0 when the part is sold with another one. */
export function formatPrice(amount: number, currency: string | undefined) {
  if (amount === 0) return "Inclus";
  return new Intl.NumberFormat("fr-FR", { ...(currency && { style: "currency", currency }), trailingZeroDisplay: "stripIfInteger" }).format(amount);
}

/** With a space that never breaks before the unit. */
export const formatNumber = (value: number, unit?: string) => number.format(value) + (unit ? `\u00a0${unit}` : "");

/** Null when the field is empty. An unticked box also is: WordPress does not tell a "no" from a box nobody looked at. */
function textOf(name: string, value: unknown, unit?: string): string | null {
  if (value === true) return "Oui";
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
    // A processor also has a "Mémoire" section: it must not set the order of a motherboard.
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
  case: [["x", "componentCase", "caseWidthMm", "Largeur"], ["y", "componentCase", "caseHeightMm", "Hauteur"], ["z", "componentCase", "caseDepthMm", "Profondeur"]],
  motherboard: [["x", "componentMotherboard", "motherboardDimensionsWidthMm", "Largeur"], ["z", "componentMotherboard", "motherboardDimensionsHeightMm", "Hauteur"]],
  ram: [["x", "componentRam", "ramLengthMm", "Longueur"], ["y", "componentRam", "ramHeightMm", "Hauteur"], ["z", "componentRam", "ramThicknessMm", "Épaisseur"]],
  "pcie-switch": [["x", "componentPcieSwitch", "pcieSwitchLengthMm", "Longueur"], ["z", "componentPcieSwitch", "pcieSwitchWidthMm", "Largeur"]],
  gpu: [["x", "componentGpu", "gpuLengthMm", "Longueur"], ["y", "componentGpu", "gpuHeightMm", "Hauteur"], ["z", "componentGpu", "gpuThicknessMm", "Épaisseur"]],
  psu: [["x", "componentPsu", "psuWidthMm", "Largeur"], ["y", "componentPsu", "psuHeightMm", "Hauteur"], ["z", "componentPsu", "psuLengthMm", "Longueur"]],
};

export const toDimensions = (category: string, component: Sheet): Dimension[] =>
  (DIMENSIONS[category] ?? []).flatMap(([axis, group, name, label]) => {
    const value = read(component[group], name);
    return typeof value === "number" && value > 0 ? [{ axis, label, text: formatNumber(value, "mm") }] : [];
  });

/* ---- the comparison ---- */

const MEASURES: Record<string, [group: string, name: string, label: string, unit?: string][]> = {
  gpu: [
    ["componentGpu", "vramCapacityGb", "Mémoire vidéo", "Go"], ["componentGpu", "memoryBandwidthGbs", "Débit de la mémoire", "Go/s"],
    ["componentGpu", "fp32PerformanceTflops", "Calcul en FP32", "TFLOPS"], ["componentGpu", "gpuPowerW", "Consommation", "W"],
  ],
  cpu: [
    ["componentCpu", "cpuCoreCount", "Cœurs"], ["componentCpu", "cpuBoostClockMhz", "Fréquence boost", "MHz"],
    ["componentCpu", "cpuL3TotalMb", "Cache L3", "Mo"], ["componentCpu", "cpuMemoryBandwidthGbs", "Débit de la mémoire", "Go/s"],
  ],
  motherboard: [
    ["componentMotherboard", "motherboardMemoryMaxGb", "Mémoire maximale", "Go"], ["componentMotherboard", "motherboardDimmCount", "Emplacements mémoire"],
    ["componentMotherboard", "motherboardPcieX16Count", "Ports PCIe x16"], ["componentMotherboard", "motherboardM2Count", "Emplacements M.2"],
  ],
  ram: [
    ["componentRam", "ramModuleCapacityGb", "Capacité par barrette", "Go"], ["componentRam", "ramSpeedMts", "Vitesse", "MT/s"], ["componentRam", "ramCasLatency", "Latence CAS"],
  ],
  case: [
    ["componentCase", "caseMaxGpuLengthMm", "Place pour la carte graphique", "mm"], ["componentCase", "caseMaxGpuSlots", "Équerres d’extension"],
    ["componentCase", "caseMaxCoolerHeightMm", "Place pour le ventirad", "mm"], ["componentCase", "caseFansIncluded", "Ventilateurs fournis"],
  ],
  psu: [
    ["componentPsu", "psuPowerW", "Puissance", "W"], ["componentPsu", "psuPcie8pinCount", "Prises PCIe 6+2 broches"], ["componentPsu", "psuSataCount", "Prises SATA"],
  ],
  "pcie-switch": [
    ["componentPcieSwitch", "pcieSwitchGpuPorts", "Cartes graphiques"], ["componentPcieSwitch", "pcieSwitchLanes", "Lignes PCIe"],
    ["componentPcieSwitch", "pcieSwitchGpuPortLanes", "Lignes par carte"],
  ],
};

/** The fields compared between parts, for a GraphQL query on every component. */
export const MEASURE_FIELDS = Object.values(MEASURES)
  .map((measures) => `${measures[0][0]} { ${measures.map(([, name]) => name).join(" ")} }`).join("\n");

export type Measure = {
  label: string;
  value: number;
  text: string;
  /** Where the part stands, in one sentence. Null when there is nothing to compare. */
  rank: string | null;
  /** The parts of the category with this value filled, this one included, from 0 to 1 between the lowest and the highest. */
  scale: { low: string; high: string; points: { slug: string; name: string; text: string; at: number }[] } | null;
};
export type Peer = Sheet & { slug: string; title: string };

export function toMeasures(category: string, component: Peer, peers: Peer[]): Measure[] {
  return (MEASURES[category] ?? []).flatMap(([group, name, label, unit]): Measure[] => {
    const value = read(component[group], name);
    if (typeof value !== "number") return [];
    const others = peers.flatMap((peer) => {
      const other = peer.slug === component.slug ? value : read(peer[group], name);
      return typeof other === "number" ? [{ slug: peer.slug, name: peer.title, other }] : [];
    }).sort((a, b) => a.other - b.other);
    const low = others[0]?.other, high = others.at(-1)?.other;
    const text = formatNumber(value, unit);
    if (low === undefined || high === undefined || low === high) return [{ label, value, text, rank: null, scale: null }];
    const below = others.filter(({ other }) => other < value).length;
    const rank = value === high ? `La valeur la plus haute sur ${others.length} pièces`
      : value === low ? `La valeur la plus basse sur ${others.length} pièces`
        : `Dépasse ${below} ${below > 1 ? "pièces" : "pièce"} sur ${others.length}`;
    return [{
      label, value, text, rank,
      scale: {
        low: formatNumber(low, unit), high: formatNumber(high, unit),
        points: others.map(({ slug, name: title, other }) => ({ slug, name: title, text: formatNumber(other, unit), at: (other - low) / (high - low) })),
      },
    }];
  });
}
