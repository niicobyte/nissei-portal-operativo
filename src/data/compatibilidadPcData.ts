// Motor Inteligente de Compatibilidad y Catálogo de Presupuestos de PC - NISSEI Taller de Montajes
import {
  CATALOGO_MONTAJE_PC,
  ComponenteMontaje,
  IncidenciaComponenteMontaje,
  detectCapacityGb,
  detectRamKitInfo,
  detectUnambiguousComponentCategory,
  type RamKitInfo,
} from "./montajesData";
import catalogoNisseiRaw from "./catalogoNisseiHardware.json";

export { detectRamKitInfo, type RamKitInfo };

export type SocketType = "LGA1700" | "LGA1851" | "AM4" | "AM5" | "LGA1200" | "LGA1151" | "UNIVERSAL";
export type MemoryType = "DDR4" | "DDR5" | "UNIVERSAL";
export type FormFactor = "ATX" | "MATX" | "ITX" | "EATX" | "UNIVERSAL";

export interface HardwarePresupuestoItem {
  sku: string;
  marca?: string;
  descripcion: string;
  categoria:
    | "PROCESADOR"
    | "PLACA_MADRE"
    | "RAM"
    | "GPU"
    | "ALMACENAMIENTO"
    | "FUENTE"
    | "GABINETE"
    | "REFRIGERACION"
    | "OTROS";
  precioUsd: number;
  precioPyg?: number;
  precioRegularPyg?: number;
  stockStatus?: "IN_STOCK" | "OUT_OF_STOCK";
  urlWeb?: string;
  nombreWeb?: string;
  verificadoWeb?: boolean;
  socket?: SocketType;
  ramType?: MemoryType;
  ramSticks?: number;
  ramPerStickGb?: number;
  ramKitLabel?: string;
  mbRamSlots?: number;
  tdpWatts?: number;
  hasIGpu?: boolean;
  includesCooler?: boolean;
  isCpuCooler?: boolean;
  esM2Nvme?: boolean;
  capacidadGb?: number;
  formFactor?: FormFactor;
  potenciaWatts?: number;
  recomendadoPsuWatts?: number;
  requiresPciePowerConnector?: boolean;
  isLowProfile?: boolean;
  isKitOficina?: boolean;
  fuenteIncluidaWatts?: number;
  maxRadiatorMm?: number;
  maxMbFormFactor?: FormFactor;
  radiatorSizeMm?: number;
  isAioLiquid?: boolean;
  perfilProductivo?: string;
  resumenTrabajo?: string;
  garantiaMeses: number;
  cantidad?: number;
}

const KNOWN_BRANDS = [
  "AMD", "INTEL", "ASUS", "ASROCK", "GIGABYTE", "MSI", "BIOSTAR", "MAXSUN",
  "CORSAIR", "KINGSTON", "CRUCIAL", "ADATA", "XPG", "PATRIOT", "TEAMGROUP", "LEXAR", "G.SKILL",
  "ZOTAC", "PNY", "PALIT", "SAPPHIRE", "XFX", "POWERCOLOR",
  "WESTERN DIGITAL", "WD", "SEAGATE", "SAMSUNG", "HIKSEMI", "SANDISK", "FTX",
  "COUGAR", "BE QUIET!", "BE QUIET", "THERMALTAKE", "COOLER MASTER", "DEEPCOOL",
  "NZXT", "LIAN LI", "GAMDIAS", "REDRAGON", "AIGO", "DARKFLASH", "SATE", "SATELLITE", "XTECH",
  "EVGA", "SEASONIC", "FSP", "ANTEC", "AEROCOOL", "THERMALRIGHT", "ARCTIC",
];

function detectBrandFromText(upperDesc: string): string | undefined {
  for (const b of KNOWN_BRANDS) {
    if (upperDesc.includes(b)) {
      if (b === "BE QUIET") return "BE QUIET!";
      if (b === "WD") return "WESTERN DIGITAL";
      if (b === "SATELLITE") return "SATE";
      return b;
    }
  }
  return undefined;
}

export interface GpuPowerSpecs {
  tdpWatts: number;
  recomendadoPsuWatts: number;
  requiresPciePowerConnector: boolean;
  isLowProfile: boolean;
}

/**
 * Clasifica consumo TDP, fuente recomendada, requerimiento de conector PCIe (6/8 pines)
 * y factor de forma Low Profile según el modelo exacto de tarjeta gráfica.
 */
export function detectGpuPowerSpecs(descripcion?: string | null): GpuPowerSpecs {
  const d = String(descripcion || "").toUpperCase();
  const isLowProfile =
    /\bLOW[\s-]*PROFILE\b/.test(d) ||
    /\bPERFIL\s+BAJO\b/.test(d) ||
    /\bLP\b/.test(d) ||
    /\bGV-[A-Z0-9]+-[0-9]+GL\b/.test(d);

  // 1. GPUs ultra-básicas y multimedia alimentadas únicamente por ranura PCIe x16 (<= 35W)
  if (
    /\b(GT\s*710|GT710|N710[A-Z0-9-]*|GT\s*705|GT705|HD\s*5450|HD\s*6450|R5\s*220|R5\s*230)\b/.test(
      d
    )
  ) {
    return {
      tdpWatts: 19,
      recomendadoPsuWatts: 300,
      requiresPciePowerConnector: false,
      isLowProfile,
    };
  }
  if (
    /\b(G\s*210|G210|GT\s*210|GT210|N210[A-Z0-9-]*|GT\s*520|GT\s*610|GT610|N610[A-Z0-9-]*|GT\s*620|GT\s*720|N720[A-Z0-9-]*)\b/.test(
      d
    )
  ) {
    return {
      tdpWatts: 25,
      recomendadoPsuWatts: 300,
      requiresPciePowerConnector: false,
      isLowProfile,
    };
  }
  if (
    /\b(GT\s*730|GT730|N730[A-Z0-9-]*|GT\s*1010|GT\s*1030|GT1030|N1030[A-Z0-9-]*|R7\s*240|R7\s*250|QUADRO\s*P400|QUADRO\s*P600|QUADRO\s*P620|QUADRO\s*T400|RTX\s*T400|T400|T600)\b/.test(
      d
    )
  ) {
    return {
      tdpWatts: 30,
      recomendadoPsuWatts: 300,
      requiresPciePowerConnector: false,
      isLowProfile,
    };
  }

  // 2. GPUs ligeras alimentadas 100% por slot PCIe x16 (35W - 75W, sin conector PCIe de 6/8 pines)
  if (
    /\b(RX\s*550|RX550|RX\s*6400|RX6400|QUADRO\s*T1000|T1000|RTX\s*A400|RTX\s*A1000|ARC\s*A310|A310)\b/.test(
      d
    )
  ) {
    return {
      tdpWatts: 53,
      recomendadoPsuWatts: 350,
      requiresPciePowerConnector: false,
      isLowProfile,
    };
  }

  const isRtx3050_6Gb =
    /\bRTX\s*3050\b|\b3050\b/.test(d) &&
    (/\b6\s*G(B|D)?\b/.test(d) ||
      /-6GD\b/.test(d) ||
      /96[\s-]*BIT/.test(d) ||
      d.includes("KALMX") ||
      /\bLP\b/.test(d) ||
      /LOW[\s-]*PROFILE/.test(d));
  if (isRtx3050_6Gb) {
    return {
      tdpWatts: 70,
      recomendadoPsuWatts: 350,
      requiresPciePowerConnector: false,
      isLowProfile,
    };
  }

  if (
    /\b(GTX\s*1630|GTX1630|GTX\s*1050(\s*TI)?|GTX1050(\s*TI)?|GTX\s*750(\s*TI)?|RX\s*560|RX560|ARC\s*A380|RTX\s*A2000)\b/.test(
      d
    ) ||
    (/\b(GTX\s*1650|GTX1650)\b/.test(d) && !/\bSUPER\b/.test(d))
  ) {
    return {
      tdpWatts: 75,
      recomendadoPsuWatts: 350,
      requiresPciePowerConnector: false,
      isLowProfile,
    };
  }

  // 3. GPUs con conector PCIe dedicado de 6 / 8 / 12+4 pines
  if (d.includes("5090")) {
    return { tdpWatts: 575, recomendadoPsuWatts: 1000, requiresPciePowerConnector: true, isLowProfile };
  }
  if (d.includes("4090")) {
    return { tdpWatts: 450, recomendadoPsuWatts: 1000, requiresPciePowerConnector: true, isLowProfile };
  }
  if (d.includes("5080") || d.includes("4080") || d.includes("7900 XTX")) {
    return { tdpWatts: 350, recomendadoPsuWatts: 850, requiresPciePowerConnector: true, isLowProfile };
  }
  if (
    d.includes("5070 TI") ||
    d.includes("4070 TI") ||
    d.includes("9070 XT") ||
    d.includes("7900 XT") ||
    d.includes("RTX A6000") ||
    d.includes("R9700")
  ) {
    return { tdpWatts: 285, recomendadoPsuWatts: 750, requiresPciePowerConnector: true, isLowProfile };
  }
  if (
    d.includes("5070") ||
    d.includes("4070") ||
    d.includes("3070 TI") ||
    d.includes("3070") ||
    d.includes("7800 XT") ||
    d.includes("9070")
  ) {
    return { tdpWatts: 240, recomendadoPsuWatts: 650, requiresPciePowerConnector: true, isLowProfile };
  }
  if (
    d.includes("5060 TI") ||
    d.includes("4060 TI") ||
    d.includes("3060 TI") ||
    d.includes("7700 XT") ||
    d.includes("9060 XT") ||
    d.includes("6750") ||
    d.includes("6700") ||
    d.includes("B580") ||
    d.includes("RX 580") ||
    d.includes("RX580")
  ) {
    return { tdpWatts: 180, recomendadoPsuWatts: 550, requiresPciePowerConnector: true, isLowProfile };
  }
  if (
    d.includes("5060") ||
    d.includes("4060") ||
    d.includes("3060") ||
    d.includes("2060") ||
    d.includes("7600") ||
    d.includes("6650") ||
    d.includes("6600") ||
    d.includes("B570") ||
    d.includes("RTX A4000")
  ) {
    return { tdpWatts: 150, recomendadoPsuWatts: 550, requiresPciePowerConnector: true, isLowProfile };
  }
  if (
    d.includes("5050") ||
    d.includes("3050") ||
    d.includes("9050") ||
    d.includes("6500") ||
    d.includes("1660") ||
    d.includes("1650 SUPER")
  ) {
    return { tdpWatts: 125, recomendadoPsuWatts: 450, requiresPciePowerConnector: true, isLowProfile };
  }

  return { tdpWatts: 150, recomendadoPsuWatts: 550, requiresPciePowerConnector: true, isLowProfile };
}

/**
 * Infiere cantidad de ranuras DIMM físicas de una placa madre (2 vs 4 slots).
 */
export function inferMotherboardRamSlots(descripcion?: string | null): number {
  const upper = String(descripcion || "").toUpperCase();
  if (!upper) return 4;
  if (/\b4\s*(?:X\s*)?(?:DDR[45]|DIMM)\b/.test(upper)) return 4;
  if (
    /\b2\s*(?:X\s*)?(?:DDR[45]|DIMM)\b/.test(upper) ||
    upper.includes("MINI-ITX") ||
    /\bITX\b/.test(upper) ||
    /\b(H410|H510|H610|H810|A320|A520|A620M-HDV|A620M-E|B650M-B|B650M-H)\b/.test(upper)
  ) {
    return 2;
  }
  return 4;
}

export function detectarPerfilComponente(
  cat: HardwarePresupuestoItem["categoria"],
  d: string,
  marca?: string,
  socket?: SocketType,
  ramType?: MemoryType,
  tdpWatts?: number,
  isKitOficina?: boolean,
  radiatorSizeMm?: number,
  isAioLiquid?: boolean,
  capacidadGb?: number,
  potenciaWatts?: number
): { perfilProductivo: string; resumenTrabajo: string } {
  // 1. PROCESADOR
  if (cat === "PROCESADOR") {
    const esAmd = marca === "AMD" || d.includes("RYZEN") || d.includes("ATHLON") || d.includes("AM4") || d.includes("AM5");
    if (esAmd) {
      if (/\b(3200G|4600G|5600G|5600GE|5700G|8500G|8600G|8700G)\b/.test(d)) {
        return {
          perfilProductivo: "Oficina & Estudios (Gráficos Radeon Integrados)",
          resumenTrabajo: "Ideal para ofimática, facturación y juegos ligeros sin necesidad de placa de video dedicada.",
        };
      }
      if (/\b(7800X3D|9800X3D|5800X3D|7600X3D)\b/.test(d)) {
        return {
          perfilProductivo: "Gaming Competitivo Extremo (AMD 3D V-Cache)",
          resumenTrabajo: "Líder mundial indiscutido en FPS para esports y juegos AAA con memoria caché L3 3D apilada.",
        };
      }
      if (/\b(7950X|7900X|9950X|9900X|5950X|5900X)\b/.test(d)) {
        return {
          perfilProductivo: "Workstation, Render 3D & Arquitectura Pesada",
          resumenTrabajo: "12 a 16 núcleos físicos de alta potencia para Blender, V-Ray, AutoCAD, Revit y compilación rápida.",
        };
      }
      if (/\b(9600X|9700X|7600|7700|5600X|5700X)\b/.test(d)) {
        return {
          perfilProductivo: "Gaming 1440p & Creación Multimedia Balanceada",
          resumenTrabajo: "Excelente rendimiento para juegos modernos, streaming y diseño gráfico con bajo consumo.",
        };
      }
      return {
        perfilProductivo: "Gaming & Tareas Productivas Generales",
        resumenTrabajo: "Plataforma AMD confiable y eficiente para trabajo diario y gaming equilibrado.",
      };
    } else {
      // INTEL
      if (/\b(14900|13900|285K)\b/.test(d)) {
        return {
          perfilProductivo: "Workstation 4K/8K, Render Pesado & Productividad Extrema",
          resumenTrabajo: "24 núcleos (8P + 16E) para edición pesada de video, modelado 3D e ingeniería avanzada.",
        };
      }
      if (/\b(14700|13700|265K)\b/.test(d)) {
        return {
          perfilProductivo: "Render 3D, Arquitectura & Gaming Ultra (QuickSync)",
          resumenTrabajo: "20 núcleos de alto rendimiento con Intel QuickSync para edición acelerada en Adobe y DaVinci.",
        };
      }
      if (/\b(14600|13600|14400|13400|12600|245K)\b/.test(d)) {
        return {
          perfilProductivo: "Gaming 1440p & Multitarea Versátil",
          resumenTrabajo: "Arquitectura híbrida P-Cores + E-Cores para juegos exigentes y multitarea fluida sin tirones.",
        };
      }
      if (/\b(12400|14100|12100|13100)\b/.test(d)) {
        return {
          perfilProductivo: "Gaming 1080p Entrada & Oficina Ágil",
          resumenTrabajo: "Rendimiento fluido para gaming de 1080p, suites de oficina y navegación pesada.",
        };
      }
      return {
        perfilProductivo: "Ofimática & Tareas Comerciales",
        resumenTrabajo: "Procesador confiable para tareas diarias y sistemas administrativos.",
      };
    }
  }

  // 2. PLACA MADRE
  if (cat === "PLACA_MADRE") {
    if (socket === "AM5") {
      return {
        perfilProductivo: "AMD Socket AM5 (DDR5 & Futuro Asegurado)",
        resumenTrabajo: "Plataforma de última generación con soporte a futuro para Ryzen serie 7000, 8000 y 9000.",
      };
    }
    if (socket === "AM4") {
      return {
        perfilProductivo: "AMD Socket AM4 (DDR4 Máxima Economía)",
        resumenTrabajo: "La plataforma más vendida y económica para presupuestos accesibles de gran rendimiento.",
      };
    }
    if (socket === "LGA1700") {
      return {
        perfilProductivo: "Intel LGA1700 (12ª, 13ª y 14ª Generación)",
        resumenTrabajo: "Soporte para procesadores Intel Core i3, i5, i7 e i9 con arquitectura híbrida.",
      };
    }
    if (socket === "LGA1851") {
      return {
        perfilProductivo: "Intel LGA1851 (Core Ultra serie 200)",
        resumenTrabajo: "Plataforma moderna Intel Core Ultra con NPU dedicada para Inteligencia Artificial.",
      };
    }
    return {
      perfilProductivo: "Placa Madre Estándar",
      resumenTrabajo: "Conectividad esencial para componentes de escritorio.",
    };
  }

  // 3. TARJETA GRÁFICA (GPU)
  if (cat === "GPU") {
    if ((tdpWatts || 0) > 0 && (tdpWatts || 0) <= 40) {
      return {
        perfilProductivo: "Salida de Video Básica & Multimonitor (Alimentación Slot PCIe x16)",
        resumenTrabajo: "Ideal para agregar salidas HDMI/DVI/VGA y acelerar escritorio multimonitor sin requerir conector eléctrico adicional.",
      };
    }
    const esNvidia = marca === "NVIDIA" || d.includes("GEFORCE") || d.includes("RTX");
    if (esNvidia) {
      if (d.includes("4090") || d.includes("5090")) {
        return {
          perfilProductivo: "Inteligencia Artificial, Deep Learning & 4K Extremo",
          resumenTrabajo: "24GB VRAM, Tensor Cores de 4ª Gen y máxima aceleración CUDA para IA y modelado 3D.",
        };
      }
      if (d.includes("4080") || d.includes("5080") || d.includes("4070 TI") || d.includes("5070 TI")) {
        return {
          perfilProductivo: "Render 3D Pesado, Lumion, Unreal Engine & 4K Ultra",
          resumenTrabajo: "16GB VRAM con aceleración OptiX en Blender y máxima tasa de FPS en 4K.",
        };
      }
      if (d.includes("4070") || d.includes("5070")) {
        return {
          perfilProductivo: "Gaming 1440p Ultra & Streaming Profesional",
          resumenTrabajo: "12GB VRAM, DLSS 3.5 con Ray Tracing y codificador de video NVENC AV1.",
        };
      }
      if (d.includes("4060") || d.includes("5060") || d.includes("3060")) {
        return {
          perfilProductivo: "Gaming 1080p/1440p & Diseño Gráfico (AutoCAD/Revit)",
          resumenTrabajo: "El estándar para esports competitivos, renderizado básico y edición fotográfica.",
        };
      }
      return {
        perfilProductivo: "Gaming 1080p Entrada & Aceleración Gráfica",
        resumenTrabajo: "Aceleración gráfica para juegos ligeros y tareas multimedia multimonitor.",
      };
    } else {
      if (d.includes("7900") || d.includes("9070")) {
        return {
          perfilProductivo: "Gaming 4K Nativo & Alta VRAM (16GB - 24GB)",
          resumenTrabajo: "Gran ancho de banda de memoria para texturas ultra y renderizado abierto.",
        };
      }
      if (d.includes("7700") || d.includes("7800")) {
        return {
          perfilProductivo: "Gaming 1440p Ultra & Stream",
          resumenTrabajo: "12GB a 16GB de VRAM para juegos AAA exigentes con tecnología FSR.",
        };
      }
      return {
        perfilProductivo: "Gaming 1080p Máxima Relación Calidad/Precio",
        resumenTrabajo: "Excelente tasa de cuadros por segundo por Guaraní en juegos tradicionales.",
      };
    }
  }

  // 4. MEMORIA RAM
  if (cat === "RAM") {
    const cap = capacidadGb || 0;
    if (cap >= 64) {
      return {
        perfilProductivo: "Capacidad Extrema 64GB+ (Render 3D, IA & Virtualización)",
        resumenTrabajo: "Capacidad masiva para proyectos gigantes de arquitectura, edición 4K/8K y machine learning.",
      };
    }
    if (cap >= 32) {
      return {
        perfilProductivo: "Capacidad Óptima 32GB [Recomendado] (Gaming Moderno & Multitarea)",
        resumenTrabajo: "El estándar actual indispensable para evitar saturación en juegos pesados y software de arquitectura.",
      };
    }
    return {
      perfilProductivo: "Capacidad Básica 8GB - 16GB (Ofimática, Navegación & Juegos Estándar)",
      resumenTrabajo: "Ideal para tareas de oficina, estudios y juegos competitivos ligeros.",
    };
  }

  // 5. ALMACENAMIENTO
  if (cat === "ALMACENAMIENTO") {
    const cap = capacidadGb || 0;
    if (cap >= 2000) {
      return {
        perfilProductivo: "Capacidad Masiva NVMe 2TB+ (Librerías 3D & Juegos AAA)",
        resumenTrabajo: "Velocidades ultrarrápidas con espacio de sobra para no tener que desinstalar juegos o proyectos.",
      };
    }
    if (cap >= 960) {
      return {
        perfilProductivo: "Capacidad Recomendada NVMe 1TB (Windows + Juegos & Programas)",
        resumenTrabajo: "El equilibrio perfecto recomendado en tienda. Carga el sistema en segundos y aloja múltiples juegos.",
      };
    }
    return {
      perfilProductivo: "Capacidad Inicial NVMe 240GB - 500GB (Sistema Operativo & Utilitarios)",
      resumenTrabajo: "Velocidad de arranque rápida para oficina y programas esenciales de trabajo.",
    };
  }

  // 6. FUENTE DE PODER
  if (cat === "FUENTE") {
    const w = potenciaWatts || 0;
    if (w >= 850) {
      return {
        perfilProductivo: "Gama Alta Enthusiast 850W+ (RTX 4080/4090, i9 & Workstations)",
        resumenTrabajo: "Potencia de sobra con certificaciones de alta eficiencia para tarjetas gráficas de gama alta.",
      };
    }
    if (w >= 650) {
      return {
        perfilProductivo: "Gama Media Gamer 650W - 750W [Recomendado] (RTX 4060/4070, Ryzen 7)",
        resumenTrabajo: "Potencia ideal y balanceada para gaming moderno con amplio margen de seguridad eléctrica.",
      };
    }
    return {
      perfilProductivo: "Gama de Entrada 450W - 550W (Video Integrado / GPUs Ligeras)",
      resumenTrabajo: "Alimentación confiable para equipos de oficina y configuraciones de consumo moderado.",
    };
  }

  // 7. GABINETE
  if (cat === "GABINETE") {
    if (isKitOficina) {
      return {
        perfilProductivo: "Kit Comercial / Oficina (Fuente Integrada + Periféricos)",
        resumenTrabajo: "Chasis económico con teclado, mouse y fuente básica para empresas y mostradores comerciales.",
      };
    }
    if (d.includes("ACUARIO") || d.includes("VISION") || d.includes("PANORAMIC") || d.includes("TK-") || d.includes("DH80")) {
      return {
        perfilProductivo: "Gabinete Panorámico / Acuario (Vidrio Templado Continuo)",
        resumenTrabajo: "Estética visual premium para lucir componentes gaming con iluminación ARGB.",
      };
    }
    return {
      perfilProductivo: "Gabinete Gamer Airflow (Frente Mesh Ventilado)",
      resumenTrabajo: "Excelente flujo de aire continuo para refrigerar placas de video y procesadores de alta exigencia.",
    };
  }

  // 8. REFRIGERACIÓN
  if (cat === "REFRIGERACION") {
    if (radiatorSizeMm === 360) {
      return {
        perfilProductivo: "Refrigeración Líquida AIO 360mm (Máxima Disipación Térmica)",
        resumenTrabajo: "Radiador de 3 ventiladores de 120mm (~40 cm) para procesadores potentes (i7/i9, Ryzen 7/9).",
      };
    }
    if (radiatorSizeMm === 240) {
      return {
        perfilProductivo: "Refrigeración Líquida AIO 240mm (Refrigeración Líquida Compacta)",
        resumenTrabajo: "Gran capacidad térmica en formato de 2 ventiladores de 120mm para chasis medianos.",
      };
    }
    if (isAioLiquid) {
      return {
        perfilProductivo: "Refrigeración Líquida AIO",
        resumenTrabajo: "Disipación líquida silenciosa para estabilidad térmica constante.",
      };
    }
    return {
      perfilProductivo: "Cooler Torre de Aire (Silencioso, Durable & Cero Mantenimiento)",
      resumenTrabajo: "Disipación confiable con heatpipes de cobre y ventilador PWM para procesadores de 65W a 120W.",
    };
  }

  return {
    perfilProductivo: "Componente Estándar",
    resumenTrabajo: "Componente compatible para ensamble de PC.",
  };
}

/**
 * Determina el soporte máximo de radiador de refrigeración líquida (en mm) de un gabinete
 * según especificaciones técnicas oficiales de fabricante y pruebas de despeje real (evitando colisión con VRM/RAM).
 * 
 * Retorna:
 * - 0: Gabinetes de oficina, kits y gabinetes estándar económicos que NO admiten radiadores de agua (sólo cooler de aire).
 * - 240: Gabinetes que admiten radiadores de hasta 240mm (pero NO de 360mm).
 * - 360: Gabinetes amplios Mid-Tower / Full-Tower certificados para radiadores de 360mm (y 240mm).
 */
export function determinarSoporteRadiadorGabinete(d: string, marca?: string): number {
  const upper = `${d} ${marca || ""}`.toUpperCase();

  // 1. Kits de oficina o teclado/fuente incluidos -> CERO soporte (0mm)
  if (
    upper.includes("KIT") ||
    upper.includes("TEC.ESP") ||
    upper.includes("TEC.POR") ||
    upper.includes("TECLADO") ||
    upper.includes("SPEAKER") ||
    /\b(K701|K731|K761|MKT2802|DK03)\b/.test(upper)
  ) {
    return 0;
  }

  // 2. Gabinetes económicos Satellite sin despeje ni anclaje para radiador -> CERO soporte (0mm)
  if (/\b(1100K|1101K|1102K|1103K|1200K|1300K|1430K|1600K|K8501|K8502|K883|K884)\b/.test(upper)) {
    return 0;
  }

  // 3. Gabinetes MTEK económicos / compactos sin anclaje de radiador -> CERO soporte (0mm)
  if (
    upper.includes("MTEK") &&
    (upper.includes("MK2603") ||
      upper.includes("MCG-AIR01") ||
      upper.includes("IB4500") ||
      upper.includes("MINI TOWER"))
  ) {
    return 0;
  }

  // 4. Jonsbo compactos/NAS/ITX sin radiador -> CERO soporte (0mm)
  if (
    /\b(BO400|BO400CG|N2|N3|N4|N6|T6|T7|T8|T9|TK-0|C6|C6-ITX|V12|HP-400S)\b/.test(upper)
  ) {
    return 0;
  }

  // 5. Modelos compactos específicos de otras marcas sin soporte de radiador -> CERO soporte (0mm)
  if (/\b(Q300L|MX110|CFV-235)\b/.test(upper)) {
    return 0;
  }

  // 6. Gabinetes certificados con soporte de radiador 360mm (y 240mm)
  const is360 =
    /\b(CORSAIR|BE QUIET|HYTE)\b/.test(upper) ||
    /\b(MX600|AIRFACE PRO|UNIFACE|DUOFACE PRO|FV150|FV270|CONQUER|DARKBLADER|GEMINI|CRATUS)\b/.test(
      upper
    ) ||
    /\b(LANCOOL|O11|011|VECTOR|DYNAMIC|V3000|SUP01|VISION|GR701|GT502|GT301|C201PI|C301|C500|C700)\b/.test(
      upper
    ) ||
    /\b(D400|D31|MOD-5|TK-2|TK-3|TK-4|X400)\b/.test(upper) ||
    /\b(K51|K879|K880|K881|K885|K887|K889|K896|K898|K904)\b/.test(upper) ||
    /\b(NESO|TALOS|CHIONE|APOLLO|PANO|FORGE 321R)\b/.test(upper) ||
    upper.includes("E-ATX") ||
    upper.includes("EATX") ||
    upper.includes("FULL TOWER") ||
    upper.includes("360MM");

  if (is360) return 360;

  // 7. Gabinetes certificados con soporte de radiador 240mm (anclaje superior o frontal)
  const is240 =
    /\b(ARCHON 2|AIRFACE|DUOFACE|PURITY|DUST 2|MB311L|MB320L|A3-MATX|A4-H2O|LIAN 217|MINI AIR|D300|D32|TK-1|Z20|MCG-DH80|MX220|MX230|MX330|MX360)\b/.test(
      upper
    ) ||
    /\b(ATHENA|AURA|ARGUS|FORGE 120A|FORGE M100A|ATLAS M3M|C102G|C102GI|C201P)\b/.test(
      upper
    ) ||
    upper.includes("MID TOWER") ||
    upper.includes("MID-TOWER");

  if (is240) return 240;

  // 8. Por defecto: Gabinete genérico/desconocido no certificado para líquida -> CERO soporte (0mm)
  return 0;
}

// Detección automática experta de especificaciones técnicas (Garantía oficial: 3 meses)
export function enriquecerComponente(
  c: ComponenteMontaje & { marca?: string }
): HardwarePresupuestoItem {
  const d = c.descripcion
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&")
    .toUpperCase();
  const detectedCat = detectUnambiguousComponentCategory(c.descripcion);
  const cat = (
    detectedCat && detectedCat !== "NOTEBOOK" ? detectedCat : c.categoria
  ) as HardwarePresupuestoItem["categoria"];

  let socket: SocketType | undefined;
  let ramType: MemoryType | undefined;
  let ramSticks: number | undefined;
  let ramPerStickGb: number | undefined;
  let ramKitLabel: string | undefined;
  let mbRamSlots: number | undefined;
  let tdpWatts = 0;
  let hasIGpu = true;
  let includesCooler = true;
  let isCpuCooler = false;
  let esM2Nvme = false;
  let capacidadGb = detectCapacityGb(d);
  let formFactor: FormFactor | undefined;
  let potenciaWatts = 0;
  let recomendadoPsuWatts = 500;
  let requiresPciePowerConnector: boolean | undefined;
  let isLowProfile: boolean | undefined;
  const precioUsd = 0; // Estricto: los precios provienen únicamente de https://nissei.com/py/
  const garantiaMeses = 3; // Garantía oficial de 3 meses
  const marca = c.marca || detectBrandFromText(d);

  // 1. PROCESADORES
  if (cat === "PROCESADOR") {
    // 1.1 Detectar Socket y tipo de memoria RAM
    if (d.includes("1851") || d.includes("ULTRA 5") || d.includes("ULTRA 7") || d.includes("ULTRA 9") || d.includes("CORE ULTRA")) {
      socket = "LGA1851";
      ramType = "DDR5";
      tdpWatts = d.includes("285K") ? 250 : 125;
    } else if (
      d.includes("LGA1200") ||
      d.includes("LGA 1200") ||
      /\b(10100|10100F|10400|10400F|10700|11400|11400F|11700)\b/.test(d)
    ) {
      socket = "LGA1200";
      ramType = "DDR4";
      tdpWatts = 65;
    } else if (
      d.includes("LGA1151") ||
      d.includes("LGA 1151") ||
      /\b(9100|9400|9700|8100|8400|7100|7400)\b/.test(d)
    ) {
      socket = "LGA1151";
      ramType = "DDR4";
      tdpWatts = 65;
    } else if (
      d.includes("LGA1700") ||
      d.includes("LGA 1700") ||
      d.includes("1700") ||
      /\b(12100|12400|12500|12600|12700|12900|13100|13400|13600|13700|13900|14100|14400|14600|14700|14900)[A-Z]*\b/.test(d)
    ) {
      socket = "LGA1700";
      ramType = "UNIVERSAL"; // Soporta placas LGA1700 DDR4 o DDR5
      tdpWatts =
        d.includes("14700") || d.includes("14900") || d.includes("13900") || d.includes("12900")
          ? 220
          : d.includes("12700") || d.includes("12600") || d.includes("13600") || d.includes("14600")
          ? 125
          : 65;
    } else if (
      d.includes("AM5") ||
      /\b(7500F|7600|7600X|7600X3D|7700|7700X|7700X3D|7800X3D|7900|7900X|7900X3D|7950X|7950X3D|8400F|8500G|8600G|8700F|8700G|9600X|9700X|9800X3D|9850X3D|9900X|9900X3D|9950X|9950X3D)\b/.test(d)
    ) {
      socket = "AM5";
      ramType = "DDR5";
      tdpWatts =
        d.includes("9900") || d.includes("9950") || d.includes("9800") || d.includes("9850") || d.includes("7800") || d.includes("7900") || d.includes("7950")
          ? 120
          : d.includes("7700") || d.includes("7600X")
          ? 105
          : 65;
    } else if (
      d.includes("AM4") ||
      /\b(3200G|3400G|3600|4100|4500|4600G|5300G|5500|5600|5600G|5600GE|5600X|5700|5700G|5700X|5700X3D|5800X|5800XT|5800X3D|5900X|5900XT|5950X)\b/.test(d)
    ) {
      socket = "AM4";
      ramType = "DDR4";
      tdpWatts = d.includes("5800") || d.includes("5900") || d.includes("5950") ? 105 : 65;
    }

    // 1.2 Detectar si tiene gráficos integrados (hasIGpu) con precisión quirúrgica
    if (socket === "AM4") {
      // En AM4 SOLO los procesadores terminados en G o GE tienen gráficos integrados Radeon
      hasIGpu = /\b(3000G|3200G|3400G|4300G|4600G|4700G|5300G|5600G|5600GE|5600GT|5700G)\b/.test(d);
    } else if (socket === "AM5") {
      // En AM5 los 7500F, 8400F y 8700F NO tienen gráficos integrados; el resto (7000/9000/8000G) sí tienen RDNA2/RDNA3
      hasIGpu = !/\b(7500F|8400F|8700F)\b/.test(d);
    } else {
      // En Intel (LGA1200, LGA1700, LGA1851), los terminados en F o KF NO tienen gráficos integrados
      hasIGpu = !/\b(\d{3,5}K?F)\b/.test(d);
    }

    // 1.3 Detectar si incluye Cooler de fábrica en la caja
    if (
      d.includes("SIN COOLER") ||
      d.includes("S/COOLER") ||
      d.includes("S/ COOLER") ||
      d.includes("SIN CAJA") ||
      d.includes("S/CAJA") ||
      d.includes("S/ CAJA") ||
      d.includes("BULK") ||
      d.includes("TRAY") ||
      d.includes("WOF") ||
      /\b(12600K|12600KF|12700K|12700KF|12900K|12900KF|13600K|13600KF|13700K|13700KF|13900K|13900KF|14600K|14600KF|14700K|14700KF|14900K|14900KF|245K|245KF|250KF|265K|265KF|285K)\b/.test(d) ||
      /\b(5700X|5700X3D|5800X|5800X3D|5900X|5900XT|5950X|7600X|7600X3D|7700X|7700X3D|7800X3D|7900X|7950X|9600X|9700X|9800X3D|9850X3D|9900X|9900X3D|9950X|9950X3D)\b/.test(d)
    ) {
      includesCooler = false;
    }
  }

  // 2. PLACAS MADRE
  if (cat === "PLACA_MADRE") {
    mbRamSlots = inferMotherboardRamSlots(d);
    if (d.includes("E-ATX") || d.includes("EATX")) {
      formFactor = "EATX";
    } else if (d.includes("MINI-ITX") || d.includes("ITX")) {
      formFactor = "MATX";
    } else if (
      d.includes("MICRO ATX") ||
      d.includes("MICRO-ATX") ||
      d.includes("M-ATX") ||
      d.includes("MATX") ||
      /\b[A-Z0-9]+M\b/.test(d)
    ) {
      formFactor = "MATX";
    } else if (d.includes("ATX")) {
      formFactor = "ATX";
    } else {
      formFactor = "MATX";
    }

    if (d.includes("1851") || /\b(H810|B860|Z890)[A-Z0-9-]*\b/.test(d)) {
      socket = "LGA1851";
      ramType = "DDR5";
    } else if (d.includes("LGA 1200") || d.includes("LGA1200") || /\b(H410|B460|Z490|H510|B560|Z590)[A-Z0-9-]*\b/.test(d)) {
      socket = "LGA1200";
      ramType = "DDR4";
    } else if (d.includes("LGA 1151") || d.includes("LGA1151") || /\b(H310|B360|B365|H370|Z390|H110)[A-Z0-9-]*\b/.test(d)) {
      socket = "LGA1151";
      ramType = "DDR4";
    } else if (d.includes("1700") || /\b(H610|B660|H670|Z690|B760|H770|Z790)[A-Z0-9-]*\b/.test(d)) {
      socket = "LGA1700";
      if (d.includes("DDR5") || d.includes("/D5") || d.includes(" D5") || d.includes("-D5")) {
        ramType = "DDR5";
      } else if (d.includes("DDR4") || d.includes("/D4") || d.includes(" D4") || d.includes("-D4") || d.includes("H610")) {
        ramType = "DDR4";
      } else {
        // Las placas B760 / Z790 de nueva generación que no llevan sufijo D4 utilizan DDR5
        ramType = d.includes("Z790") || d.includes("WIFI") ? "DDR5" : "DDR4";
      }
    } else if (
      d.includes("AM5") ||
      /\b(A620|B650|B650E|X670|X670E|B840|B850|X870|X870E)[A-Z0-9-]*\b/.test(d)
    ) {
      socket = "AM5";
      ramType = "DDR5";
    } else if (
      d.includes("AM4") ||
      /\b(A320|B350|X370|B450|X470|A520|B550|X570)[A-Z0-9-]*\b/.test(d)
    ) {
      socket = "AM4";
      ramType = "DDR4";
    }
  }

  // 3. MEMORIA RAM
  if (cat === "RAM") {
    if (d.includes("DDR5") || d.includes("D5") || /\b(4800|5200|5600|6000|6400|6800|7200)\s*MHZ\b/.test(d)) {
      ramType = "DDR5";
    } else {
      ramType = "DDR4";
    }
    const kitInfo = detectRamKitInfo(d);
    if (kitInfo) {
      ramSticks = kitInfo.sticks;
      ramPerStickGb = kitInfo.perStickGb;
      ramKitLabel = kitInfo.label;
      capacidadGb = kitInfo.totalGb;
    }
  }

  // 4. TARJETAS DE VIDEO (GPU)
  if (cat === "GPU") {
    const gpuSpecs = detectGpuPowerSpecs(d);
    tdpWatts = gpuSpecs.tdpWatts;
    recomendadoPsuWatts = gpuSpecs.recomendadoPsuWatts;
    requiresPciePowerConnector = gpuSpecs.requiresPciePowerConnector;
    isLowProfile = gpuSpecs.isLowProfile;
  }

  // 5. ALMACENAMIENTO (SSD / HDD)
  if (cat === "ALMACENAMIENTO") {
    esM2Nvme =
      d.includes("M.2") ||
      d.includes("NVME") ||
      d.includes("PCIE") ||
      d.includes("PCI-E") ||
      d.includes("GEN4") ||
      d.includes("GEN3") ||
      d.includes("GEN5");
  }

  // 6. FUENTES DE PODER
  if (cat === "FUENTE") {
    const matchW = d.match(/\b(1600|1300|1200|1050|1000|900|850|800|750|700|650|600|550|500|450|400)\s*W\b/);
    if (matchW) {
      potenciaWatts = Number(matchW[1]);
    } else {
      potenciaWatts = 0; // Si no especifica watts reales, no asumir 500W
    }
  }

  // 7. GABINETES
  let isKitOficina = false;
  let fuenteIncluidaWatts = 0;
  let maxRadiatorMm = 0;
  let maxMbFormFactor: FormFactor = "ATX";

  if (cat === "GABINETE") {
    const esKit =
      d.includes("KIT") ||
      d.includes("TEC.ESP") ||
      d.includes("TEC.POR") ||
      d.includes("TECLADO") ||
      d.includes("SPEAKER") ||
      /\b(K701|K731|K761|MKT2802|DK03)\b/.test(d);

    if (esKit) {
      isKitOficina = true;
      maxRadiatorMm = 0; // Cero soporte para refrigeración líquida
      maxMbFormFactor = d.includes("ITX") && !d.includes("ATX") ? "MATX" : "ATX";
      const matchW = d.match(/FUENTE\s*(?:\((\d+)\s*W\)?|(\d+)\s*W)/i) || d.match(/(\d+)\s*W/i);
      if (matchW) {
        fuenteIncluidaWatts = Number(matchW[1] || matchW[2]);
      } else {
        fuenteIncluidaWatts = 200;
      }
      formFactor = "ATX";
    } else {
      if (d.includes("E-ATX") || d.includes("EATX")) {
        maxMbFormFactor = "EATX";
        formFactor = "EATX";
      } else if (
        (d.includes("MINI-ITX") || d.includes("ITX")) &&
        !d.includes("ATX")
      ) {
        maxMbFormFactor = "ITX";
        formFactor = "MATX";
      } else if (
        d.includes("M-ATX") ||
        d.includes("MATX") ||
        d.includes("MICRO ATX") ||
        d.includes("MICRO TOWER") ||
        d.includes("MINI TOWER")
      ) {
        if (!d.includes("ATX/") && !d.includes("MID TOWER") && !d.includes("/ATX")) {
          maxMbFormFactor = "MATX";
          formFactor = "MATX";
        } else {
          maxMbFormFactor = "ATX";
          formFactor = "ATX";
        }
      } else {
        maxMbFormFactor = "ATX";
        formFactor = "ATX";
      }

      // Evaluación estricta basada en especificaciones técnicas de fabricante
      maxRadiatorMm = determinarSoporteRadiadorGabinete(d, marca);
    }
  }

  // 8. REFRIGERACIÓN
  let radiatorSizeMm = 0;
  let isAioLiquid = false;

  if (cat === "REFRIGERACION") {
    socket = "UNIVERSAL";
    isAioLiquid =
      d.includes("WATER") ||
      d.includes("LIQUIDO") ||
      d.includes("LÍQUIDO") ||
      d.includes("LIQUID") ||
      d.includes("AIO") ||
      d.includes("PURE LOOP") ||
      d.includes("LIGHT LOOP") ||
      d.includes("SILENT LOOP") ||
      d.includes("AURA GL") ||
      d.includes("CHIONE");

    if (d.includes("360MM") || d.includes("360 MM") || /\b360\b/.test(d)) {
      radiatorSizeMm = 360;
      isAioLiquid = true;
    } else if (d.includes("240MM") || d.includes("240 MM") || /\b240\b/.test(d)) {
      radiatorSizeMm = 240;
      isAioLiquid = true;
    } else if (d.includes("280MM") || d.includes("280 MM") || /\b280\b/.test(d)) {
      radiatorSizeMm = 280;
      isAioLiquid = true;
    } else if (d.includes("120MM") || d.includes("120 MM") || /\b120\b/.test(d)) {
      radiatorSizeMm = 120;
      isAioLiquid = true;
    } else if (d.includes("420MM") || d.includes("420 MM") || /\b420\b/.test(d)) {
      radiatorSizeMm = 420;
      isAioLiquid = true;
    }

    isCpuCooler =
      isAioLiquid ||
      d.includes("PARA CPU") ||
      d.includes("P/ CPU") ||
      d.includes("P/CPU") ||
      d.includes("CPU COOLER") ||
      d.includes("COOLER CPU") ||
      d.includes("ASSASSIN") ||
      d.includes("PURE ROCK") ||
      d.includes("DARK ROCK") ||
      d.includes("AK400") ||
      d.includes("AK500") ||
      d.includes("AK620") ||
      d.includes("AG400") ||
      d.includes("FROZN") ||
      d.includes("PEERLESS") ||
      d.includes("PHANTOM SPIRIT") ||
      d.includes("THERMALRIGHT") ||
      d.includes("DISIPADOR");
  }

  const { perfilProductivo, resumenTrabajo } = detectarPerfilComponente(
    cat,
    d,
    marca,
    socket,
    ramType,
    tdpWatts,
    isKitOficina,
    radiatorSizeMm,
    isAioLiquid,
    capacidadGb,
    potenciaWatts
  );

  return {
    sku: c.sku,
    marca,
    descripcion: c.descripcion,
    categoria: cat,
    precioUsd,
    socket,
    ramType,
    ramSticks,
    ramPerStickGb,
    ramKitLabel,
    mbRamSlots,
    tdpWatts,
    hasIGpu,
    includesCooler,
    isCpuCooler,
    esM2Nvme,
    capacidadGb,
    formFactor,
    potenciaWatts,
    recomendadoPsuWatts,
    requiresPciePowerConnector,
    isLowProfile,
    isKitOficina,
    fuenteIncluidaWatts,
    maxRadiatorMm,
    maxMbFormFactor,
    radiatorSizeMm,
    isAioLiquid,
    perfilProductivo,
    resumenTrabajo,
    garantiaMeses,
    cantidad: 1,
  };
}

// Catálogo base enriquecido a partir de la base de datos oficial de NISSEI y CATALOGO_MONTAJE_PC
const skusNissei = new Set((catalogoNisseiRaw as HardwarePresupuestoItem[]).map((i) => i.sku));
const montajesAdicionales = CATALOGO_MONTAJE_PC
  .filter((c) => !skusNissei.has(c.sku))
  .map(enriquecerComponente);

export const CATALOGO_PRESUPUESTO_OFICIAL: HardwarePresupuestoItem[] = [
  ...(catalogoNisseiRaw as unknown as HardwarePresupuestoItem[]).map((item) => {
    const kitInfo =
      item.categoria === "RAM" ? detectRamKitInfo(item.descripcion) : null;
    const mbRamSlots =
      item.categoria === "PLACA_MADRE"
        ? item.mbRamSlots || inferMotherboardRamSlots(item.descripcion)
        : item.mbRamSlots;
    const gpuSpecs =
      item.categoria === "GPU" ? detectGpuPowerSpecs(item.descripcion) : null;
    return {
      ...item,
      ...(kitInfo
        ? {
            ramSticks: kitInfo.sticks,
            ramPerStickGb: kitInfo.perStickGb,
            ramKitLabel: kitInfo.label,
            capacidadGb: kitInfo.totalGb,
          }
        : {}),
      ...(mbRamSlots ? { mbRamSlots } : {}),
      ...(gpuSpecs
        ? {
            tdpWatts: gpuSpecs.tdpWatts,
            recomendadoPsuWatts: gpuSpecs.recomendadoPsuWatts,
            requiresPciePowerConnector: gpuSpecs.requiresPciePowerConnector,
            isLowProfile: gpuSpecs.isLowProfile,
          }
        : {}),
      garantiaMeses: 3,
    };
  }),
  ...montajesAdicionales,
  // Cooler stock estándar (incluido en caja con procesadores que traen cooler de fábrica)
  {
    sku: "STOCK-COOLER",
    marca: "ORIGINAL",
    descripcion: "COOLER DE FÁBRICA / STOCK (INCLUIDO CON PROCESADOR)",
    categoria: "REFRIGERACION",
    precioUsd: 0,
    precioPyg: 0,
    stockStatus: "IN_STOCK",
    verificadoWeb: true,
    isCpuCooler: true,
    socket: "UNIVERSAL",
    garantiaMeses: 3,
    cantidad: 1,
  },
];

// Reglas de compatibilidad en tiempo real y detección defensiva contra errores de venta
export type AlertaTipo = "ERROR" | "WARNING" | "INFO" | "SUGGESTION";

export interface AlertaCompatibilidad {
  tipo: AlertaTipo;
  titulo: string;
  detalle: string;
  categoriaTarget?: HardwarePresupuestoItem["categoria"];
  accionSugerida?: string;
  accionTipo?:
    | "CAMBIAR_TAB"
    | "DUPLICAR_RAM"
    | "AGREGAR_COOLER"
    | "AUTO_UPGRADE_NVME"
    | "AUTO_UPGRADE_SSD_1TB"
    | "AUTO_UPGRADE_RAM_32GB"
    | "AUTO_UPGRADE_PSU"
    | "AUTO_FIX_GABINETE"
    | "AUTO_FIX_MB";
}

export interface ChecklistPC {
  cpu: boolean;
  mb: boolean;
  ram: boolean;
  storage: boolean;
  gpu: boolean; // tiene tarjeta gráfica o procesador con iGPU
  psu: boolean;
  gabinete: boolean;
  cooler: boolean;
}

export interface ComponenteFaltantePC {
  key: keyof ChecklistPC;
  label: string;
  categoria: HardwarePresupuestoItem["categoria"];
  detalle: string;
}

export interface ResultadoCompatibilidad {
  compatible: boolean;
  alertas: AlertaCompatibilidad[];
  consumoTotalWatts: number;
  fuenteRecomendadaWatts: number;
  tieneVideo: boolean;
  checklist: ChecklistPC;
  componentesFaltantes: ComponenteFaltantePC[];
  totalErrores: number;
  totalWarnings: number;
  totalSugerencias: number;
  porcentajeCompletitud: number;
}

export function verificarCompatibilidadPC(
  items: HardwarePresupuestoItem[]
): ResultadoCompatibilidad {
  const alertas: AlertaCompatibilidad[] = [];

  const cpu = items.find((i) => i.categoria === "PROCESADOR");
  const mb = items.find((i) => i.categoria === "PLACA_MADRE");
  const rams = items.filter((i) => i.categoria === "RAM");
  const gpus = items.filter((i) => i.categoria === "GPU");
  const psu = items.find((i) => i.categoria === "FUENTE");
  const gabinete = items.find((i) => i.categoria === "GABINETE");
  const cooler = items.find((i) => i.categoria === "REFRIGERACION");
  const ssds = items.filter((i) => i.categoria === "ALMACENAMIENTO");

  // =========================================================================
  // 1. COMPATIBILIDAD CRÍTICA DE SOCKET (CPU vs PLACA MADRE)
  // =========================================================================
  if (cpu && mb) {
    if (cpu.socket && mb.socket && cpu.socket !== "UNIVERSAL" && mb.socket !== "UNIVERSAL") {
      if (cpu.socket !== mb.socket) {
        alertas.push({
          tipo: "ERROR",
          titulo: "Incompatibilidad Crítica de Socket (CPU vs Placa Madre)",
          detalle: `El procesador requiere socket ${cpu.socket}, pero la placa madre tiene socket ${mb.socket}. Físicamente no pueden ensamblarse.`,
          categoriaTarget: "PLACA_MADRE",
          accionSugerida: `Ver placas madre con socket ${cpu.socket}`,
          accionTipo: "CAMBIAR_TAB",
        });
      }
    }
  }

  // =========================================================================
  // 2. COMPATIBILIDAD CRÍTICA DE MEMORIA RAM (DDR4 vs DDR5)
  // =========================================================================
  if (rams.length > 0) {
    const mbRamReq =
      mb?.ramType && mb.ramType !== "UNIVERSAL" ? mb.ramType : undefined;
    const cpuRamReq =
      cpu?.ramType && cpu.ramType !== "UNIVERSAL" ? cpu.ramType : undefined;

    if (mbRamReq) {
      for (const r of rams) {
        if (r.ramType && r.ramType !== "UNIVERSAL" && r.ramType !== mbRamReq) {
          alertas.push({
            tipo: "ERROR",
            titulo: "Incompatibilidad de Generación de RAM (DDR4 vs DDR5)",
            detalle: `La placa madre requiere memoria ${mbRamReq}, pero el módulo en la orden (${r.nombreWeb || r.descripcion}) es ${r.ramType}. La ranura física es diferente y no encajará.`,
            categoriaTarget: "RAM",
            accionSugerida: `Ver memorias RAM ${mbRamReq}`,
            accionTipo: "CAMBIAR_TAB",
          });
          break;
        }
      }
    }

    if (cpuRamReq && cpuRamReq !== mbRamReq) {
      for (const r of rams) {
        if (r.ramType && r.ramType !== "UNIVERSAL" && r.ramType !== cpuRamReq) {
          alertas.push({
            tipo: "ERROR",
            titulo: `Incompatibilidad de RAM con Procesador (${cpuRamReq} vs ${r.ramType})`,
            detalle: `El procesador (${cpu?.nombreWeb || cpu?.descripcion}) exige memoria ${cpuRamReq}, pero el equipo cuenta con memoria ${r.ramType} (${r.nombreWeb || r.descripcion}).`,
            categoriaTarget: "RAM",
            accionSugerida: `Ver memorias RAM ${cpuRamReq}`,
            accionTipo: "CAMBIAR_TAB",
          });
          break;
        }
      }
    }

    // Verificar si se mezclaron tipos de RAM
    const hasDdr4 = rams.some((r) => r.ramType === "DDR4");
    const hasDdr5 = rams.some((r) => r.ramType === "DDR5");
    if (hasDdr4 && hasDdr5) {
      alertas.push({
        tipo: "ERROR",
        titulo: "Mezcla de Tecnologías de RAM Incompatible",
        detalle: "Se han agregado módulos DDR4 y DDR5 al mismo tiempo. Una placa madre solo admite una tecnología de memoria.",
        categoriaTarget: "RAM",
        accionSugerida: "Homogeneizar tipo de memoria RAM",
        accionTipo: "CAMBIAR_TAB",
      });
    }

    // Verificar si la cantidad de sticks físicos (considerando kits 2x/4x) excede las ranuras DIMM de la placa madre
    const totalPhysicalSticks = rams.reduce(
      (acc, r) =>
        acc +
        (r.ramSticks || detectRamKitInfo(r.descripcion)?.sticks || 1) *
          (r.cantidad || 1),
      0
    );
    const mbSlots =
      mb?.mbRamSlots || (mb ? inferMotherboardRamSlots(mb.descripcion) : undefined);
    if (mb && mbSlots && totalPhysicalSticks > mbSlots) {
      alertas.push({
        tipo: "ERROR",
        titulo: `Exceso de Sticks de RAM (${totalPhysicalSticks} módulos vs ${mbSlots} ranuras)`,
        detalle: `Se seleccionaron ${totalPhysicalSticks} sticks físicos de memoria RAM (incluyendo kits), pero la placa madre (${mb.nombreWeb || mb.descripcion}) dispone únicamente de ${mbSlots} ranuras DIMM físicas.`,
        categoriaTarget: "RAM",
        accionSugerida: `Ajustar RAM o elegir placa de 4 ranuras`,
        accionTipo: "CAMBIAR_TAB",
      });
    }
  }

  // =========================================================================
  // 3. SALIDA DE VIDEO OBLIGATORIA (ERROR CLÁSICO DE VENTA)
  // =========================================================================
  let tieneVideo = false;
  if (gpus.length > 0) {
    tieneVideo = true;
  } else if (cpu && cpu.hasIGpu !== false) {
    tieneVideo = true;
  } else if (cpu && cpu.hasIGpu === false) {
    alertas.push({
      tipo: "ERROR",
      titulo: "PC Sin Salida de Video (Error Crítico de Venta)",
      detalle: `El procesador (${cpu.nombreWeb || cpu.descripcion}) NO posee gráficos integrados. Es OBLIGATORIO agregar una Placa de Video (GPU); de lo contrario, la computadora no dará imagen.`,
      categoriaTarget: "GPU",
      accionSugerida: "Ver Placas de Video compatibles",
      accionTipo: "CAMBIAR_TAB",
    });
  }

  // =========================================================================
  // 4. VERIFICACIÓN DE REFRIGERACIÓN Y COOLER DE CPU
  // =========================================================================
  if (cpu) {
    if (cpu.includesCooler === false) {
      if (!cooler || cooler.sku === "STOCK-COOLER") {
        alertas.push({
          tipo: "ERROR",
          titulo: "Procesador vendido SIN Cooler de Fábrica (Riesgo Térmico)",
          detalle: `El procesador (${cpu.nombreWeb || cpu.descripcion}) viene de fábrica sin disipador en caja. Es obligatorio cotizar un Cooler por aire o Líquida AIO para que el equipo pueda encender sin sobrecalentarse.`,
          categoriaTarget: "REFRIGERACION",
          accionSugerida: "Ver Coolers de CPU / AIO",
          accionTipo: "CAMBIAR_TAB",
        });
      } else if (cooler.isCpuCooler === false) {
        alertas.push({
          tipo: "ERROR",
          titulo: "Ventilador de Gabinete en lugar de Cooler de CPU",
          detalle: `Se seleccionó un ventilador de chasis (${cooler.nombreWeb || cooler.descripcion}), pero este procesador requiere un disipador térmico para socket ${cpu.socket || "CPU"}.`,
          categoriaTarget: "REFRIGERACION",
          accionSugerida: "Ver Coolers para CPU",
          accionTipo: "CAMBIAR_TAB",
        });
      }
    }
  }

  // =========================================================================
  // 5. CONSUMO ELÉCTRICO Y FUENTE DE PODER
  // =========================================================================
  const cpuWatts = cpu?.tdpWatts || 65;
  const gpuWatts = gpus.reduce(
    (acc, g) => acc + (g.tdpWatts ?? detectGpuPowerSpecs(g.descripcion).tdpWatts),
    0
  );
  const baseWatts = 50; // Placa madre + RAMs + SSDs + Fans
  const consumoTotalWatts = cpuWatts + gpuWatts + baseWatts;

  const gpuRequiringPcieConnector = gpus.find((g) =>
    g.requiresPciePowerConnector !== undefined
      ? g.requiresPciePowerConnector
      : detectGpuPowerSpecs(g.descripcion).requiresPciePowerConnector
  );
  const maxGpuRecPsu =
    gpus.length > 0
      ? Math.max(
          ...gpus.map(
            (g) =>
              g.recomendadoPsuWatts ?? detectGpuPowerSpecs(g.descripcion).recomendadoPsuWatts
          )
        )
      : 300;
  const fuenteRecomendadaWatts = Math.max(
    Math.ceil((consumoTotalWatts * 1.3) / 50) * 50,
    maxGpuRecPsu
  );

  if (psu) {
    const psuPotencia = psu.potenciaWatts || 0;
    if (psuPotencia < consumoTotalWatts) {
      alertas.push({
        tipo: "ERROR",
        titulo: "Potencia de Fuente Insuficiente (Riesgo de Apagado)",
        detalle: `La fuente seleccionada (${psuPotencia}W) no cubre la demanda eléctrica del equipo (${consumoTotalWatts}W). Seleccione una fuente ATX de al menos ${fuenteRecomendadaWatts}W.`,
        categoriaTarget: "FUENTE",
        accionSugerida: `Ver Fuentes de ${fuenteRecomendadaWatts}W+`,
        accionTipo: "CAMBIAR_TAB",
      });
    } else if (psuPotencia < fuenteRecomendadaWatts) {
      alertas.push({
        tipo: "WARNING",
        titulo: "Margen de Fuente Ajustado para Picos de Carga",
        detalle: `La fuente (${psuPotencia}W) cubre el consumo nominal (${consumoTotalWatts}W), pero para picos de exigencia en juegos o render se recomienda ${fuenteRecomendadaWatts}W+.`,
        categoriaTarget: "FUENTE",
        accionSugerida: `Ver Fuentes de ${fuenteRecomendadaWatts}W+`,
        accionTipo: "CAMBIAR_TAB",
      });
    }
  } else if (gabinete && gabinete.isKitOficina && gabinete.fuenteIncluidaWatts) {
    // Si no seleccionó fuente independiente pero tiene un gabinete kit con fuente integrada (ej. 200W)
    if (gpuRequiringPcieConnector) {
      alertas.push({
        tipo: "ERROR",
        titulo: "Fuente de Kit Insuficiente para Placa de Video Dedicada",
        detalle: `El gabinete kit (${gabinete.nombreWeb || gabinete.descripcion}) incluye una fuente genérica de ${gabinete.fuenteIncluidaWatts}W sin conectores PCIe de 6 u 8 pines. La placa de video (${gpuRequiringPcieConnector.nombreWeb || gpuRequiringPcieConnector.descripcion}) requiere alimentación dedicada y una fuente certificada de al menos ${fuenteRecomendadaWatts}W. Debe agregar una fuente ATX certificada.`,
        categoriaTarget: "FUENTE",
        accionSugerida: `Ver Fuentes de ${fuenteRecomendadaWatts}W+`,
        accionTipo: "CAMBIAR_TAB",
      });
    } else if (consumoTotalWatts > gabinete.fuenteIncluidaWatts) {
      alertas.push({
        tipo: "ERROR",
        titulo: `Consumo del Equipo (${consumoTotalWatts}W) Supera la Fuente del Kit (${gabinete.fuenteIncluidaWatts}W)`,
        detalle: `El consumo estimado (${consumoTotalWatts}W) supera la capacidad máxima de la fuente de ${gabinete.fuenteIncluidaWatts}W incluida en el kit. Riesgo inminente de sobrecalentamiento, apagado o daño eléctrico. Se requiere una fuente ATX de al menos ${fuenteRecomendadaWatts}W.`,
        categoriaTarget: "FUENTE",
        accionSugerida: `Ver Fuentes de ${fuenteRecomendadaWatts}W+`,
        accionTipo: "CAMBIAR_TAB",
      });
    } else if (gpus.length > 0 && consumoTotalWatts > Math.round(gabinete.fuenteIncluidaWatts * 0.85)) {
      alertas.push({
        tipo: "WARNING",
        titulo: "Margen Eléctrico Ajustado en Fuente de Kit",
        detalle: `La placa de video (${gpus[0].nombreWeb || gpus[0].descripcion}) se alimenta desde la ranura PCIe x16 sin conectores de 6/8 pines, pero el consumo total (~${consumoTotalWatts}W) se acerca al límite de la fuente incluida (${gabinete.fuenteIncluidaWatts}W). Considere sumar una fuente ATX certificada de ${fuenteRecomendadaWatts}W+ para mayor estabilidad.`,
        categoriaTarget: "FUENTE",
        accionSugerida: `Ver Fuentes de ${fuenteRecomendadaWatts}W+`,
        accionTipo: "CAMBIAR_TAB",
      });
    }
  }

  // =========================================================================
  // 6. BALANCE TÉRMICO / VRM THROTTLING (CPU GAMA ALTA vs PLACA BÁSICA)
  // =========================================================================
  if (cpu && mb) {
    const descCpu = (cpu.nombreWeb || cpu.descripcion).toUpperCase();
    const descMb = (mb.nombreWeb || mb.descripcion).toUpperCase();

    const esCpuGamaAlta =
      descCpu.includes("I7") ||
      descCpu.includes("I9") ||
      descCpu.includes("RYZEN 9") ||
      descCpu.includes("7800X3D") ||
      descCpu.includes("9800X3D") ||
      descCpu.includes("ULTRA 7") ||
      descCpu.includes("ULTRA 9");

    const esPlacaEntrada =
      descMb.includes("H610") ||
      descMb.includes("H510") ||
      descMb.includes("H410") ||
      descMb.includes("H810") ||
      descMb.includes("A520") ||
      descMb.includes("A320") ||
      descMb.includes("A620M-HDV") ||
      descMb.includes("A620M-E");

    if (esCpuGamaAlta && esPlacaEntrada) {
      alertas.push({
        tipo: "WARNING",
        titulo: "Desbalance de Placa Madre (VRM Throttling)",
        detalle: `Este procesador de alto consumo sobrecalentará las fases de poder (VRMs) de una placa madre básica de entrada, provocando caídas de FPS por limitación térmica. Se sugiere cotizar una placa chipset B o Z (B760 / B650 / Z790) con disipador en VRMs.`,
        categoriaTarget: "PLACA_MADRE",
        accionSugerida: "Ver Placas con disipador en VRM",
        accionTipo: "CAMBIAR_TAB",
      });
    }
  }

  // =========================================================================
  // 7. DESBALANCE DE CUELLO DE BOTELLA (CPU vs GPU DE ALTO RENDIMIENTO)
  // =========================================================================
  if (cpu && gpus.length > 0) {
    const gpu = gpus[0];
    const descGpu = (gpu.nombreWeb || gpu.descripcion).toUpperCase();
    const descCpu = (cpu.nombreWeb || cpu.descripcion).toUpperCase();

    const esGpuMuyPotente =
      descGpu.includes("4070") ||
      descGpu.includes("4080") ||
      descGpu.includes("4090") ||
      descGpu.includes("5070") ||
      descGpu.includes("5080") ||
      descGpu.includes("5090") ||
      descGpu.includes("3080") ||
      descGpu.includes("7800 XT") ||
      descGpu.includes("7900");

    const esCpuGamaBaja =
      descCpu.includes("I3") ||
      descCpu.includes("10100") ||
      descCpu.includes("12100") ||
      descCpu.includes("14100") ||
      descCpu.includes("RYZEN 3") ||
      descCpu.includes("3200G") ||
      descCpu.includes("4500");

    if (esGpuMuyPotente && esCpuGamaBaja) {
      alertas.push({
        tipo: "WARNING",
        titulo: "Cuello de Botella Severo (CPU Limitando a la GPU)",
        detalle: `La placa de video de alto rendimiento (${gpu.nombreWeb || gpu.descripcion}) estará severamente limitada por el procesador ${cpu.nombreWeb || cpu.descripcion}. Para aprovechar los FPS al 100%, se recomienda subir a un Core i5 13ª/14ª Gen o Ryzen 5 7600/7700.`,
        categoriaTarget: "PROCESADOR",
        accionSugerida: "Ver Procesadores recomendados",
        accionTipo: "CAMBIAR_TAB",
      });
    }
  }

  // =========================================================================
  // 8. SUGERENCIA PRO: DUAL CHANNEL Y CAPACIDAD ÓPTIMA EN MEMORIA RAM
  // =========================================================================
  if (rams.length > 0) {
    const totalModulos = rams.reduce(
      (acc, r) =>
        acc +
        (r.ramSticks || detectRamKitInfo(r.descripcion)?.sticks || 1) *
          (r.cantidad || 1),
      0
    );
    const totalRamGb = rams.reduce(
      (acc, r) => acc + (r.capacidadGb || 8) * (r.cantidad || 1),
      0
    );
    const firstRamDesc = `${rams[0].descripcion} ${rams[0].nombreWeb || ""}`;
    const isAlreadyDualKit =
      totalModulos >= 2 ||
      Boolean(detectRamKitInfo(firstRamDesc)?.isKit);

    if (totalModulos === 1 && !isAlreadyDualKit) {
      alertas.push({
        tipo: "SUGGESTION",
        titulo: "💡 Oportunidad de Rendimiento: Activar Dual Channel en RAM",
        detalle: `Actualmente hay 1 solo módulo (${totalRamGb}GB en Single Channel). Duplicar a 2 módulos activa el bus Dual Channel de 128 bits, incrementando entre +15% y +25% los FPS mínimos y la fluidez general.`,
        categoriaTarget: "RAM",
        accionSugerida: `Duplicar a 2 módulos (${totalRamGb * 2}GB Dual Channel)`,
        accionTipo: "DUPLICAR_RAM",
      });
    } else if (gpus.length > 0 && totalRamGb <= 16) {
      const gpuDesc = `${gpus[0].descripcion} ${gpus[0].nombreWeb || ""}`.toUpperCase();
      const cpuDesc = cpu ? `${cpu.descripcion} ${cpu.nombreWeb || ""}`.toUpperCase() : "";
      const esHardwareGamaMediaAlta =
        /\b(4060\s*TI|5060\s*TI|4070|5070|4080|5080|7700\s*XT|7800\s*XT)\b/.test(gpuDesc) ||
        /\b(RYZEN\s*[79]|7800X3D|9800X3D|CORE\s*I[79]|ULTRA\s*[79])\b/.test(cpuDesc);

      if (esHardwareGamaMediaAlta) {
        alertas.push({
          tipo: "SUGGESTION",
          titulo: "💡 Salto a 32GB de RAM Recomendado para esta Gama",
          detalle: `Para acompañar la potencia de este procesador/placa gráfica en juegos AAA modernos, streaming, arquitectura 3D o IA sin saturar memoria, se recomienda subir a 32GB en Dual Channel.`,
          categoriaTarget: "RAM",
          accionSugerida: "Subir a 32GB Dual Channel automáticamente",
          accionTipo: "AUTO_UPGRADE_RAM_32GB",
        });
      }
    }
  }

  // =========================================================================
  // 9. SUGERENCIA PRO: TECNOLOGÍA M.2 NVMe Y CAPACIDAD DE ALMACENAMIENTO SSD
  // =========================================================================
  if (ssds.length > 0) {
    const totalCapacidad = ssds.reduce(
      (acc, s) => acc + (s.capacidadGb || 0) * (s.cantidad || 1),
      0
    );
    const hasNvme = ssds.some((s) => s.esM2Nvme);

    if (!hasNvme) {
      alertas.push({
        tipo: "SUGGESTION",
        titulo: "💡 Salto de Velocidad: Cambiar SSD SATA a M.2 NVMe PCIe",
        detalle: `El disco seleccionado es SATA tradicional (~500 MB/s). Un SSD M.2 NVMe PCIe directo a la placa madre alcanza entre 3.500 y 7.000 MB/s (hasta 10 veces más rápido) por un valor muy similar.`,
        categoriaTarget: "ALMACENAMIENTO",
        accionSugerida: "Cambiar a SSD M.2 NVMe automáticamente",
        accionTipo: "AUTO_UPGRADE_NVME",
      });
    } else if (gpus.length > 0 && totalCapacidad > 0 && totalCapacidad < 480) {
      alertas.push({
        tipo: "SUGGESTION",
        titulo: "💡 Almacenamiento Ajustado para Juegos Actuales",
        detalle: `240GB se saturan rápidamente (Windows ocupa ~50GB y los juegos modernos pesan de 70GB a 150GB c/u). Se recomienda subir a un SSD M.2 NVMe de 500GB o 1TB.`,
        categoriaTarget: "ALMACENAMIENTO",
        accionSugerida: "Subir a SSD 1TB M.2 NVMe automáticamente",
        accionTipo: "AUTO_UPGRADE_SSD_1TB",
      });
    } else if (gpus.length > 0 && totalCapacidad >= 480 && totalCapacidad < 900) {
      const gpuDesc = `${gpus[0].descripcion} ${gpus[0].nombreWeb || ""}`.toUpperCase();
      if (/\b(RTX\s*3060|RTX\s*4060|RTX\s*5060|RTX\s*4070|RTX\s*5070|RX\s*7600|RX\s*6600)\b/.test(gpuDesc)) {
        alertas.push({
          tipo: "SUGGESTION",
          titulo: "💡 Espacio Recomendado para Gaming AAA & Trabajo: 1TB NVMe",
          detalle: `Con 500GB caben 2 a 3 juegos AAA actuales además del sistema operativo. Subir a 1TB M.2 NVMe duplica la capacidad de almacenamiento con excelente relación precio/GB.`,
          categoriaTarget: "ALMACENAMIENTO",
          accionSugerida: "Subir a 1TB M.2 NVMe en 1 clic",
          accionTipo: "AUTO_UPGRADE_SSD_1TB",
        });
      }
    }
  }

  // =========================================================================
  // 10. SUGERENCIA PRO: REFRIGERACIÓN DEDICADA Y PROTECCIÓN 80 PLUS
  // =========================================================================
  if (cpu) {
    const descCpu = (cpu.nombreWeb || cpu.descripcion).toUpperCase();
    const esCpuMuyCaliente =
      (cpu.tdpWatts || 0) >= 120 ||
      descCpu.includes("14700") ||
      descCpu.includes("13700") ||
      descCpu.includes("14900") ||
      descCpu.includes("13900") ||
      descCpu.includes("7800X3D") ||
      descCpu.includes("9800X3D") ||
      descCpu.includes("7900X") ||
      descCpu.includes("7950X");

    if (esCpuMuyCaliente) {
      const esAioLiquid =
        cooler &&
        (/240|360|LIQUID|WATER|AIO/i.test(cooler.descripcion) ||
          /240|360|LIQUID|WATER|AIO/i.test(cooler.nombreWeb || ""));
      if (!esAioLiquid) {
        alertas.push({
          tipo: "SUGGESTION",
          titulo: "💡 Refrigeración Líquida AIO Recomendada",
          detalle: `Este procesador trabaja a temperaturas elevadas bajo carga plena. Una Refrigeración Líquida AIO de 240mm o 360mm mantendrá frecuencias Boost máximas y operación silenciosa.`,
          categoriaTarget: "REFRIGERACION",
          accionSugerida: "Aplicar Cooler Líquido AIO compatible",
          accionTipo: "AGREGAR_COOLER",
        });
      }
    } else if (cooler?.sku === "STOCK-COOLER" && (Boolean(gpuRequiringPcieConnector) || gpuWatts >= 70)) {
      alertas.push({
        tipo: "SUGGESTION",
        titulo: "💡 Mejora Térmica & Silencio: Cooler de CPU Dedicado",
        detalle: `Para sesiones prolongadas de Gaming o Render, un disipador de torre o líquido dedicado reduce entre 12°C y 18°C la temperatura respecto al cooler básico de fábrica.`,
        categoriaTarget: "REFRIGERACION",
        accionSugerida: "Agregar Cooler CPU dedicado en 1 clic",
        accionTipo: "AGREGAR_COOLER",
      });
    }
  }

  if ((Boolean(gpuRequiringPcieConnector) || gpuWatts >= 70) && psu) {
    const psuDesc = `${psu.descripcion} ${psu.nombreWeb || ""}`;
    const is80Plus = /80\s*PLUS|80PLUS|BRONZE|BRONCE|GOLD|SILVER|PLATINUM|CYBENETICS/i.test(psuDesc);
    if (!is80Plus) {
      alertas.push({
        tipo: "SUGGESTION",
        titulo: "💡 Protección Eléctrica: Fuente Certificada 80 Plus",
        detalle: `Al contar con placa de video dedicada, se sugiere una fuente con certificación 80 Plus (Bronze o Gold) para mayor eficiencia energética y protección ante variaciones de tensión.`,
        categoriaTarget: "FUENTE",
        accionSugerida: "Cambiar a Fuente 80 Plus compatible",
        accionTipo: "AUTO_UPGRADE_PSU",
      });
    }
  }

  // =========================================================================
  // 11. INCOMPATIBILIDAD FÍSICA: COOLER / WATER COOLER vs GABINETE
  // =========================================================================
  if (cooler && cooler.sku !== "STOCK-COOLER" && gabinete) {
    const coolerDesc = cooler.nombreWeb || cooler.descripcion;
    const gabineteDesc = gabinete.nombreWeb || gabinete.descripcion;
    const isLiquid = Boolean(cooler.isAioLiquid || /WATER|LIQUID|L[IÍ]QUIDO|AIO|360|240/i.test(coolerDesc));
    const is360 = Boolean(cooler.radiatorSizeMm === 360 || /360\s*MM|\b360\b/i.test(coolerDesc));
    const is240 = Boolean(cooler.radiatorSizeMm === 240 || /240\s*MM|\b240\b/i.test(coolerDesc));

    const caseRad = gabinete.maxRadiatorMm ?? 0;

    // Caso A: Refrigeración Líquida (AIO) en Gabinete sin soporte de radiador (0mm) o Kit de Oficina
    if (isLiquid && (gabinete.isKitOficina || caseRad === 0)) {
      alertas.push({
        tipo: "ERROR",
        titulo: "Incompatibilidad Física Absoluta: Cooler Líquido en Gabinete sin Soporte de Radiadores",
        detalle: `El ${coolerDesc} es una refrigeración líquida que requiere anclajes y despeje superior/frontal para radiador (${is360 ? "360mm" : is240 ? "240mm" : "AIO"}). El gabinete seleccionado (${gabineteDesc}) es un modelo estándar que según su ficha técnica oficial de fabricante NO admite radiadores de agua por falta de espacio y rejilla superior (colisión directa con placa madre, disipadores VRM y RAM). Debe cambiar a un Gabinete Gamer certificado para Water Cooling (ej: Cougar Airface/Uniface, Corsair 3000D/4000D, be quiet!) o usar un disipador de aire convencional como Thermalright Assassin X 120.`,
        categoriaTarget: "GABINETE",
        accionSugerida: "Ver Gabinetes Gamer Compatibles",
        accionTipo: "CAMBIAR_TAB",
      });
    }
    // Caso B: Radiador de 360mm en Gabinete que solo admite hasta 240mm
    else if (is360 && caseRad < 360) {
      alertas.push({
        tipo: "ERROR",
        titulo: "Incompatibilidad Física: Radiador de 360mm No Cabe en este Gabinete",
        detalle: `El Cooler Líquido (${coolerDesc}) posee un radiador de 360mm (~40 cm de largo con 3 ventiladores de 120mm) que no entra físicamente en el gabinete (${gabineteDesc}). Este gabinete según su ficha técnica oficial solo admite coolers de aire o radiadores de hasta 240mm. Seleccione un gabinete Mid-Tower amplio o Full-Tower con soporte de 360mm (ej: Cougar MX600 / Airface Pro, Lian Li Lancool / O11, Corsair 4000D/5000D, be quiet! Pure Base 500DX/501).`,
        categoriaTarget: "GABINETE",
        accionSugerida: "Ver Gabinetes con Soporte 360mm",
        accionTipo: "CAMBIAR_TAB",
      });
    }
    // Caso C: Radiador de 240mm en Gabinete con soporte inferior a 240mm
    else if (is240 && caseRad < 240) {
      alertas.push({
        tipo: "ERROR",
        titulo: "Incompatibilidad Física: Radiador de 240mm No Compatible con Gabinete",
        detalle: `El gabinete seleccionado (${gabineteDesc}) no admite la instalación del radiador de 240mm del ${coolerDesc} según ficha técnica oficial.`,
        categoriaTarget: "GABINETE",
        accionSugerida: "Ver Gabinetes Compatibles",
        accionTipo: "CAMBIAR_TAB",
      });
    }
  }

  // =========================================================================
  // 12. INCOMPATIBILIDAD FÍSICA: PLACA MADRE vs GABINETE (FACTOR DE FORMA)
  // =========================================================================
  if (mb && gabinete) {
    const mbDesc = mb.nombreWeb || mb.descripcion;
    const gabineteDesc = gabinete.nombreWeb || gabinete.descripcion;
    if (mb.formFactor === "ATX" && (gabinete.maxMbFormFactor === "MATX" || gabinete.maxMbFormFactor === "ITX")) {
      alertas.push({
        tipo: "ERROR",
        titulo: "Incompatibilidad de Tamaño: Placa Madre ATX en Gabinete Micro-ATX / ITX",
        detalle: `La placa madre (${mbDesc}) es de tamaño ATX estándar (305x244 mm) y no cabe físicamente dentro del gabinete (${gabineteDesc}), que solo admite placas compactas Micro-ATX o Mini-ITX. Debe cambiar a una Placa Micro-ATX o a un Gabinete compatible con ATX.`,
        categoriaTarget: "GABINETE",
        accionSugerida: "Ver Gabinetes ATX",
        accionTipo: "CAMBIAR_TAB",
      });
    } else if (mb.formFactor === "EATX" && gabinete.maxMbFormFactor !== "EATX") {
      alertas.push({
        tipo: "ERROR",
        titulo: "Placa Madre E-ATX Requiere Gabinete Full-Tower E-ATX",
        detalle: `La placa madre (${mbDesc}) es de formato extendido E-ATX y requiere un gabinete espacioso certificado para E-ATX.`,
        categoriaTarget: "GABINETE",
        accionSugerida: "Ver Gabinetes E-ATX",
        accionTipo: "CAMBIAR_TAB",
      });
    }
  }

  // =========================================================================
  // 13. CHECKLIST DE COMPLETITUD DE LA COMPUTADORA
  // =========================================================================
  const tienePsuAdecuada = Boolean(
    psu ||
    (gabinete?.isKitOficina &&
     gabinete.fuenteIncluidaWatts &&
     !gpuRequiringPcieConnector &&
     consumoTotalWatts <= gabinete.fuenteIncluidaWatts)
  );

  const checklist: ChecklistPC = {
    cpu: Boolean(cpu),
    mb: Boolean(mb),
    ram: rams.length > 0,
    storage: ssds.length > 0,
    gpu: tieneVideo,
    psu: tienePsuAdecuada,
    gabinete: Boolean(gabinete),
    cooler: Boolean(cooler || (cpu && cpu.includesCooler)),
  };

  const componentesFaltantes: ComponenteFaltantePC[] = [];
  if (!checklist.cpu) {
    componentesFaltantes.push({
      key: "cpu",
      label: "Procesador (CPU)",
      categoria: "PROCESADOR",
      detalle: "Falta cargar el procesador del equipo",
    });
  }
  if (!checklist.mb) {
    componentesFaltantes.push({
      key: "mb",
      label: "Placa Madre",
      categoria: "PLACA_MADRE",
      detalle: "Falta cargar la placa madre",
    });
  }
  if (!checklist.ram) {
    componentesFaltantes.push({
      key: "ram",
      label: "Memoria RAM",
      categoria: "RAM",
      detalle: "Falta cargar al menos un módulo RAM",
    });
  }
  if (!checklist.storage) {
    componentesFaltantes.push({
      key: "storage",
      label: "Almacenamiento SSD/NVMe",
      categoria: "ALMACENAMIENTO",
      detalle: "Falta cargar la unidad de almacenamiento",
    });
  }
  if (!checklist.gpu) {
    componentesFaltantes.push({
      key: "gpu",
      label: "Placa de Video (GPU)",
      categoria: "GPU",
      detalle: "CPU sin gráficos integrados: requiere placa de video",
    });
  }
  if (!checklist.cooler) {
    componentesFaltantes.push({
      key: "cooler",
      label: "Cooler de CPU",
      categoria: "REFRIGERACION",
      detalle:
        cpu && cpu.includesCooler === false
          ? "Obligatorio: CPU sin disipador de fábrica"
          : "Falta cargar refrigeración de CPU",
    });
  }
  if (!checklist.gabinete) {
    componentesFaltantes.push({
      key: "gabinete",
      label: "Gabinete",
      categoria: "GABINETE",
      detalle: "Falta cargar el gabinete / chasis",
    });
  }
  if (!checklist.psu) {
    componentesFaltantes.push({
      key: "psu",
      label: "Fuente de Poder",
      categoria: "FUENTE",
      detalle: gabinete?.isKitOficina
        ? `Requiere fuente ATX certificada de ${fuenteRecomendadaWatts}W+`
        : "Falta cargar fuente ATX (o Gabinete Kit compatible)",
    });
  }

  const checksKeys = Object.keys(checklist) as Array<keyof ChecklistPC>;
  const completados = checksKeys.filter((k) => checklist[k]).length;
  const porcentajeCompletitud = Math.round((completados / checksKeys.length) * 100);

  const totalErrores = alertas.filter((a) => a.tipo === "ERROR").length;
  const totalWarnings = alertas.filter((a) => a.tipo === "WARNING").length;
  const totalSugerencias = alertas.filter((a) => a.tipo === "SUGGESTION").length;

  return {
    compatible: totalErrores === 0,
    alertas,
    consumoTotalWatts,
    fuenteRecomendadaWatts,
    tieneVideo,
    checklist,
    componentesFaltantes,
    totalErrores,
    totalWarnings,
    totalSugerencias,
    porcentajeCompletitud,
  };
}

// Tipo de cambio referencial bancario / casas de cambio en Paraguay (USD a Guaraníes)
export const TIPO_CAMBIO_PYG_DEFECTO = 6800;

// ============================================================================
// EVALUACIÓN DE COMPATIBILIDAD EN INCIDENCIAS Y CAMBIOS DE TALLER
// ============================================================================

export type CatalogSkuLookupMap = Map<
  string,
  { descripcion: string; categoria: ComponenteMontaje["categoria"] }
>;

const SAME_MODEL_ONLY_REGEX =
  /^(?:se\s+(?:le\s+)?cambi[oó]\s+)?(?:por\s+)?(?:el\s+|la\s+|un[oa]?\s+)?(?:mismo\s+modelo|misma\s+pieza|misma\s+unidad|otr[oa]\s+igual|otr[oa]\s+unidad|unidad\s+nueva|pieza\s+nueva|nuevo\s+sellado|nueva\s+sellada|mismo\s+producto|reemplazo\s+directo|garant[ií]a)(?:\s+nuev[oa]|\s+sellad[oa]|\s+igual)?[\s.,!]*$/i;

const HARDWARE_MODEL_TOKEN_REGEX =
  /\b(RYZEN|INTEL|CORE|ULTRA|ATHLON|PENTIUM|CELERON|THREADRIPPER|I[3579][-\s]?\d{3,5}[A-Z]*|R[3579][-\s]?\d{4}[A-Z0-9]*|\d{4}X3D|\d{4}[GXTFK]{1,2}|AM4|AM5|LGA\s*\d{4}|H[345678]10[A-Z0-9-]*|B[345678][56]0[A-Z0-9-]*|Z[345678]90[A-Z0-9-]*|X[34568]70[A-Z0-9-]*|A[356]20[A-Z0-9-]*|DDR[45]|RTX\s*\d{4}|GTX\s*\d{3,4}|RX\s*\d{3,4}|GT\s*\d{3,4}|ARC\s*A\d{3}|SSD|NVME|M\.2|\d{3,4}\s*W|\d{2,3}\s*MM|E-?ATX|M-?ATX|MICRO[\s-]*ATX|MINI[\s-]*ITX)\b/i;

export interface ResolvedReplacementSpec {
  component: ComponenteMontaje;
  source: "TEXTO_MODELO" | "CATALOGO_SKU";
}

const VALID_COMP_CATEGORIES = new Set<ComponenteMontaje["categoria"]>([
  "PROCESADOR",
  "PLACA_MADRE",
  "RAM",
  "GPU",
  "ALMACENAMIENTO",
  "FUENTE",
  "GABINETE",
  "REFRIGERACION",
  "NOTEBOOK",
  "OTROS",
]);

function normalizeToCompCategoria(raw?: string | null): ComponenteMontaje["categoria"] {
  const up = String(raw || "").trim().toUpperCase() as ComponenteMontaje["categoria"];
  return VALID_COMP_CATEGORIES.has(up) ? up : "OTROS";
}

/**
 * Interpreta el texto de reemplazo y/o el Nuevo SKU de una incidencia de taller
 * para determinar qué componente efectivo queda instalado tras el cambio.
 * Si el texto dice únicamente "mismo modelo / unidad nueva" sin cambiar de modelo, retorna null.
 */
export function extractReplacementHardwareSpec(params: {
  origComp?: ComponenteMontaje | null;
  categoriaFallback?: string | null;
  reemplazoText?: string | null;
  nuevoSku?: string | null;
  nuevoSerial?: string | null;
  catalogLookup?: CatalogSkuLookupMap;
}): ResolvedReplacementSpec | null {
  const rawReemplazo = String(params.reemplazoText || "")
    .replace(/\s*\r?\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  const cleanedModelText = rawReemplazo
    .replace(
      /^(?:se\s+(?:le\s+)?(?:cambi[oó]|reemplaz[oó])\s+(?:por\s+)?(?:un[oa]?\s+)?|reemplazo\s*:?\s*|cambio\s+por\s*:?\s*|modelo\s+nuevo\s*:?\s*)/i,
      ""
    )
    .trim();

  const nuevoSkuClean = String(params.nuevoSku || "").trim();
  const origSkuClean = String(params.origComp?.sku || "").trim();
  const skuChanged = Boolean(
    nuevoSkuClean &&
      nuevoSkuClean.toLowerCase() !== origSkuClean.toLowerCase()
  );

  const isSameModelText =
    !cleanedModelText ||
    SAME_MODEL_ONLY_REGEX.test(cleanedModelText) ||
    (/\bmismo\s+modelo\b/i.test(cleanedModelText) &&
      !HARDWARE_MODEL_TOKEN_REGEX.test(cleanedModelText));

  // 1. Prioridad: si el técnico escribió explícitamente un modelo de hardware en "Reemplazo"
  if (!isSameModelText) {
    const upper = cleanedModelText.toUpperCase();
    const detectedCat = detectUnambiguousComponentCategory(cleanedModelText);
    const hasBrand = KNOWN_BRANDS.some((b) => upper.includes(b));
    const hasModelTokens =
      Boolean(detectedCat) ||
      HARDWARE_MODEL_TOKEN_REGEX.test(cleanedModelText) ||
      (hasBrand && /\d/.test(cleanedModelText));

    if (hasModelTokens) {
      const fallbackCat = normalizeToCompCategoria(params.categoriaFallback);
      const baseCat =
        params.origComp?.categoria && params.origComp.categoria !== "OTROS"
          ? params.origComp.categoria
          : fallbackCat !== "OTROS"
          ? fallbackCat
          : undefined;
      const effectiveCat =
        detectedCat && detectedCat !== "NOTEBOOK"
          ? detectedCat
          : baseCat || detectedCat || "OTROS";

      // Si además cambió el SKU y está en catálogo con una descripción más completa del mismo tipo, enriquecer
      const catEntry =
        skuChanged && params.catalogLookup
          ? params.catalogLookup.get(nuevoSkuClean.toLowerCase())
          : undefined;
      const finalDesc =
        catEntry &&
        (!detectedCat || catEntry.categoria === effectiveCat) &&
        catEntry.descripcion.length > cleanedModelText.length &&
        cleanedModelText.length < 12
          ? catEntry.descripcion
          : cleanedModelText;

      return {
        source: "TEXTO_MODELO",
        component: {
          sku: nuevoSkuClean || origSkuClean || "REEMPLAZO",
          descripcion: finalDesc,
          seriales:
            String(params.nuevoSerial || "").trim() ||
            params.origComp?.seriales ||
            "N/A",
          categoria: effectiveCat,
        },
      };
    }
  }

  // 2. Fallback por Nuevo SKU cuando existe en el catálogo oficial / MySQL
  if (nuevoSkuClean && params.catalogLookup) {
    const found = params.catalogLookup.get(nuevoSkuClean.toLowerCase());
    if (
      found &&
      (skuChanged ||
        (params.origComp &&
          found.descripcion.toLowerCase() !==
            params.origComp.descripcion.toLowerCase()))
    ) {
      return {
        source: "CATALOGO_SKU",
        component: {
          sku: nuevoSkuClean,
          descripcion: found.descripcion,
          seriales:
            String(params.nuevoSerial || "").trim() ||
            params.origComp?.seriales ||
            "N/A",
          categoria:
            found.categoria !== "NOTEBOOK"
              ? found.categoria
              : params.origComp?.categoria || "OTROS",
        },
      };
    }
  }

  return null;
}

function findMatchingComponentIndex(
  list: ComponenteMontaje[],
  inc: Pick<
    IncidenciaComponenteMontaje,
    "sku" | "nuevoSku" | "categoria" | "descripcionComponente"
  >,
  fallbackCategory: ComponenteMontaje["categoria"]
): number {
  const incSku = String(inc.sku || "").trim().toLowerCase();
  const incNewSku = String(inc.nuevoSku || "").trim().toLowerCase();
  const incDesc = String(inc.descripcionComponente || "").trim().toLowerCase();
  const targetCat =
    inc.categoria && inc.categoria !== "OTROS" ? inc.categoria : fallbackCategory;

  if (incDesc) {
    const byExactDescAndSku = list.findIndex(
      (c) =>
        c.descripcion.trim().toLowerCase() === incDesc &&
        (!incSku ||
          c.sku.trim().toLowerCase() === incSku ||
          (incNewSku && c.sku.trim().toLowerCase() === incNewSku))
    );
    if (byExactDescAndSku !== -1) return byExactDescAndSku;
  }

  if (incSku) {
    const bySkuAndCat = list.findIndex(
      (c) =>
        c.sku.trim().toLowerCase() === incSku &&
        (!targetCat || targetCat === "OTROS" || c.categoria === targetCat)
    );
    if (bySkuAndCat !== -1) return bySkuAndCat;
  }

  if (incNewSku) {
    const byNewSkuAndCat = list.findIndex(
      (c) =>
        c.sku.trim().toLowerCase() === incNewSku &&
        (!targetCat || targetCat === "OTROS" || c.categoria === targetCat)
    );
    if (byNewSkuAndCat !== -1) return byNewSkuAndCat;
  }

  if (targetCat && targetCat !== "OTROS") {
    const byCat = list.findIndex((c) => c.categoria === targetCat);
    if (byCat !== -1) return byCat;
  }

  return -1;
}

export interface AppliedReplacementMeta {
  incId: string;
  compIndex: number;
  fromDescripcion: string;
  toDescripcion: string;
  categoria: ComponenteMontaje["categoria"];
}

/**
 * Construye la lista efectiva de componentes de una orden aplicando en orden cronológico
 * los reemplazos registrados en `incidenciasComponentes`.
 */
export function buildEffectiveOrderComponents(
  baseComponentes: ComponenteMontaje[],
  incidencias?: IncidenciaComponenteMontaje[],
  catalogLookup?: CatalogSkuLookupMap
): {
  components: ComponenteMontaje[];
  appliedReplacements: AppliedReplacementMeta[];
} {
  const working = baseComponentes.map((c) => ({ ...c }));
  const appliedReplacements: AppliedReplacementMeta[] = [];

  if (!Array.isArray(incidencias) || incidencias.length === 0) {
    return { components: working, appliedReplacements };
  }

  for (const inc of incidencias) {
    if (!inc) continue;
    if (inc.tipo !== "CAMBIO_POR_FALLO" && inc.tipo !== "GOLPEADO_ROTO") {
      continue;
    }

    const tempIdx = findMatchingComponentIndex(
      working,
      inc,
      normalizeToCompCategoria(inc.categoria)
    );
    const origComp = tempIdx >= 0 ? working[tempIdx] : null;
    const resolved = extractReplacementHardwareSpec({
      origComp,
      categoriaFallback: inc.categoria,
      reemplazoText: inc.reemplazo,
      nuevoSku: inc.nuevoSku,
      nuevoSerial: inc.nuevoSerial,
      catalogLookup,
    });

    if (!resolved) continue;

    const matchIdx =
      tempIdx >= 0
        ? tempIdx
        : findMatchingComponentIndex(working, inc, resolved.component.categoria);

    if (matchIdx >= 0) {
      const prevDesc = working[matchIdx].descripcion;
      working[matchIdx] = resolved.component;
      appliedReplacements.push({
        incId: inc.id,
        compIndex: matchIdx,
        fromDescripcion: prevDesc,
        toDescripcion: resolved.component.descripcion,
        categoria: resolved.component.categoria,
      });
    } else if (resolved.component.categoria !== "OTROS") {
      working.push(resolved.component);
      appliedReplacements.push({
        incId: inc.id,
        compIndex: working.length - 1,
        fromDescripcion: inc.descripcionComponente || "Componente agregado",
        toDescripcion: resolved.component.descripcion,
        categoria: resolved.component.categoria,
      });
    }
  }

  return { components: working, appliedReplacements };
}

function alertInvolvesCategory(
  alert: AlertaCompatibilidad,
  cat: ComponenteMontaje["categoria"]
): boolean {
  const t = alert.titulo.toUpperCase();
  if (cat === "PROCESADOR") {
    return (
      t.includes("SOCKET") ||
      t.includes("RAM CON PROCESADOR") ||
      t.includes("VRM") ||
      t.includes("CUELLO DE BOTELLA")
    );
  }
  if (cat === "PLACA_MADRE") {
    return (
      t.includes("SOCKET") ||
      t.includes("GENERACIÓN DE RAM") ||
      t.includes("STICKS DE RAM") ||
      t.includes("PLACA MADRE") ||
      t.includes("VRM")
    );
  }
  if (cat === "RAM") {
    return t.includes("RAM");
  }
  if (cat === "GPU") {
    return (
      t.includes("FUENTE") ||
      t.includes("CONSUMO") ||
      t.includes("CUELLO DE BOTELLA") ||
      t.includes("VIDEO")
    );
  }
  if (cat === "FUENTE") {
    return t.includes("FUENTE") || t.includes("CONSUMO");
  }
  if (cat === "REFRIGERACION") {
    return t.includes("COOLER") || t.includes("RADIADOR") || t.includes("VENTILADOR");
  }
  if (cat === "GABINETE") {
    return (
      t.includes("GABINETE") ||
      t.includes("RADIADOR") ||
      t.includes("FUENTE DE KIT") ||
      t.includes("CONSUMO DEL EQUIPO")
    );
  }
  return alert.categoriaTarget === cat;
}

export interface EvaluacionCambioIncidencia {
  resolvedReplacement: ResolvedReplacementSpec | null;
  enrichedReplacement: HardwarePresupuestoItem | null;
  resultadoConCambio: ResultadoCompatibilidad;
  erroresDelCambio: AlertaCompatibilidad[];
  warningsDelCambio: AlertaCompatibilidad[];
}

/**
 * Evalúa si un reemplazo puntual (en borrador o ya guardado en una incidencia)
 * introduce errores físicos, eléctricos o térmicos de compatibilidad con el resto de la orden.
 */
export function evaluarCambioComponenteEnOrden(params: {
  componentesPrevios: ComponenteMontaje[];
  compIndex: number; // -1 si es GENERAL o búsqueda automática
  origComp?: ComponenteMontaje | null;
  categoriaFallback?: string | null;
  reemplazoText?: string | null;
  nuevoSku?: string | null;
  nuevoSerial?: string | null;
  catalogLookup?: CatalogSkuLookupMap;
}): EvaluacionCambioIncidencia {
  const beforeEnriched = params.componentesPrevios.map((c) => enriquecerComponente(c));
  const beforeResult = verificarCompatibilidadPC(beforeEnriched);

  const origComp =
    params.origComp ??
    (params.compIndex >= 0 && params.compIndex < params.componentesPrevios.length
      ? params.componentesPrevios[params.compIndex]
      : null);

  const resolved = extractReplacementHardwareSpec({
    origComp,
    categoriaFallback: params.categoriaFallback,
    reemplazoText: params.reemplazoText,
    nuevoSku: params.nuevoSku,
    nuevoSerial: params.nuevoSerial,
    catalogLookup: params.catalogLookup,
  });

  if (!resolved) {
    return {
      resolvedReplacement: null,
      enrichedReplacement: null,
      resultadoConCambio: beforeResult,
      erroresDelCambio: [],
      warningsDelCambio: [],
    };
  }

  const afterList = params.componentesPrevios.map((c) => ({ ...c }));
  let targetIdx = params.compIndex;
  if (targetIdx < 0 || targetIdx >= afterList.length) {
    targetIdx = afterList.findIndex((c) => c.categoria === resolved.component.categoria);
  }
  if (targetIdx >= 0 && targetIdx < afterList.length) {
    afterList[targetIdx] = resolved.component;
  } else {
    afterList.push(resolved.component);
  }

  const enrichedReplacement = enriquecerComponente(resolved.component);
  const afterEnriched = afterList.map((c) => enriquecerComponente(c));
  const afterResult = verificarCompatibilidadPC(afterEnriched);

  const beforeKeys = new Set(
    beforeResult.alertas.map((a) => `${a.tipo}:::${a.titulo}:::${a.detalle}`)
  );
  const beforeTitles = new Set(beforeResult.alertas.map((a) => `${a.tipo}:::${a.titulo}`));

  const targetCat = resolved.component.categoria;

  const erroresDelCambio = afterResult.alertas.filter((a) => {
    if (a.tipo !== "ERROR") return false;
    const isNewExact = !beforeKeys.has(`${a.tipo}:::${a.titulo}:::${a.detalle}`);
    const isNewTitle = !beforeTitles.has(`${a.tipo}:::${a.titulo}`);
    const isMissingVideoOrCooler =
      a.titulo.includes("Sin Salida de Video") ||
      a.titulo.includes("SIN Cooler de Fábrica");
    if (isMissingVideoOrCooler) {
      return isNewTitle;
    }
    return isNewExact || alertInvolvesCategory(a, targetCat);
  });

  const warningsDelCambio = afterResult.alertas.filter((a) => {
    if (a.tipo !== "WARNING") return false;
    const isNewExact = !beforeKeys.has(`${a.tipo}:::${a.titulo}:::${a.detalle}`);
    return isNewExact || alertInvolvesCategory(a, targetCat);
  });

  return {
    resolvedReplacement: resolved,
    enrichedReplacement,
    resultadoConCambio: afterResult,
    erroresDelCambio,
    warningsDelCambio,
  };
}
