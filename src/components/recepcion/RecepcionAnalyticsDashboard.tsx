"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Building2,
  Camera,
  Clock,
  Coffee,
  Cpu,
  Filter,
  Headphones,
  Info,
  Laptop,
  Layers,
  Package,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Speaker,
  Timer,
  Truck,
  Watch,
  X,
} from "lucide-react";
import type { RecepcionTicket } from "@/data/recepcionData";

export type DashboardViewMode = "TODOS" | "OPERATIVO" | "LOGISTICA";
export type DashboardBranchFilter = "ALL" | "CDE" | "ASU";
export type QcBucketKey =
  | "REPARADO"
  | "CAMBIO_NUEVO"
  | "SIN_DEFECTO"
  | "RMA"
  | "SIN_REPARO"
  | "PRESUPUESTO";
export type SlaBucketKey = "LT_15" | "D15_30" | "D31_60" | "D61_90" | "GT_90";
export type LogisticsStageKey =
  | "FALTA_INGRESAR"
  | "INGRESADO_CDE"
  | "EN_CAMINO"
  | "RECIBIDOS"
  | "ENTREGADAS";

export type AnalyticsCrossFilter =
  | { kind: "QC_POSITIVE"; label: string }
  | { kind: "QC"; value: QcBucketKey; label: string }
  | { kind: "SLA"; value: SlaBucketKey; label: string }
  | { kind: "STAGE"; value: LogisticsStageKey; label: string }
  | { kind: "BRAND"; value: string; label: string }
  | { kind: "COMPONENT"; value: string; label: string }
  | null;

export function classifyTicketQcBucket(t: RecepcionTicket): QcBucketKey | null {
  const msg = (t.mensaje || "").toLowerCase();
  const st = (t.estado || "").toLowerCase();
  const dt = t.dictamenTipo || "";

  if (
    dt === "CAMBIO_NUEVO" ||
    st.includes("cambio por nuevo") ||
    /\b(?:cambi[oa]\s+por\s+nuevo|cambio\s+de\s+equipo|reemplazo\s+por\s+nuevo|unidad\s+nueva|swap)\b/i.test(
      msg
    )
  ) {
    return "CAMBIO_NUEVO";
  }
  if (
    dt === "SIN_DEFECTO" ||
    /\b(?:sin\s+defecto(?:s)?|no\s+presenta\s+falla(?:s)?|funcionamiento\s+normal)\b/i.test(
      msg
    )
  ) {
    return "SIN_DEFECTO";
  }
  if (
    dt === "RMA_PROVEEDOR" ||
    dt === "NOTA_CREDITO" ||
    st.includes("nota de crédito") ||
    st.includes("rma") ||
    /\b(?:nota\s+de\s+credito|rma|en\s+tramite\s+proveedor)\b/i.test(msg)
  ) {
    return "RMA";
  }
  if (
    dt.includes("PRESUPUESTO") ||
    st.includes("presupuest") ||
    /\b(?:presupuesto|ptto)\b/i.test(msg)
  ) {
    return "PRESUPUESTO";
  }
  if (
    st.includes("sin reparo") ||
    dt.includes("SIN_REPARO") ||
    /\b(?:sin\s+reparo|no\s+reparable|no\s+reparado)\b/i.test(msg)
  ) {
    return "SIN_REPARO";
  }
  if (
    st.includes("reparada") ||
    st.includes("entregad") ||
    dt === "REPARADO_EXITO"
  ) {
    return "REPARADO";
  }
  return null;
}

export function getActiveTicketSlaDays(
  t: RecepcionTicket,
  getRetentionDate: (ticket: RecepcionTicket) => Date | null,
  now: Date = new Date()
): number | null {
  if ((t.estado || "").toLowerCase().includes("entregad")) return null;
  const refDate = getRetentionDate(t);
  if (!refDate) return null;
  return Math.max(
    0,
    Math.floor((now.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24))
  );
}

export function getSlaBucketFromDays(days: number | null): SlaBucketKey | null {
  if (days === null || Number.isNaN(days)) return null;
  if (days < 15) return "LT_15";
  if (days <= 30) return "D15_30";
  if (days <= 60) return "D31_60";
  if (days <= 90) return "D61_90";
  return "GT_90";
}

export function matchesDashboardBranch(
  t: RecepcionTicket,
  branch: DashboardBranchFilter,
  predicates: {
    isIngresadoCde: (ticket: RecepcionTicket) => boolean;
    isEnCamino: (ticket: RecepcionTicket) => boolean;
  }
): boolean {
  if (branch === "ALL") return true;
  if (branch === "CDE") {
    return (
      predicates.isIngresadoCde(t) ||
      predicates.isEnCamino(t) ||
      Boolean(t.idOrdenCde) ||
      /\bemap\b/i.test(t.tecnico || "")
    );
  }
  // ASU
  return !predicates.isIngresadoCde(t) && !predicates.isEnCamino(t);
}

export interface AnalyticsNameCount {
  name: string;
  count: number;
  pct: number;
}

export interface AnalyticsMetricsData {
  total: number;
  reparadoCount: number;
  cambioNuevoCount: number;
  sinDefectoCount: number;
  rmaCount: number;
  sinReparoCount: number;
  presupuestoCount: number;
  positivosQcCount: number;
  totalCerradosQc: number;
  tasaExitoQC: number;
  enCaminoCount: number;
  enCaminoPct: number;
  recibidosAsuCount: number;
  ingresadoCdeCount: number;
  faltaIngresarCount: number;
  entregadasTotalCount: number;
  bandMenor15: number;
  band15a30: number;
  band31a60: number;
  band61a90: number;
  bandMayor90: number;
  activeTotal: number;
  avgRetentionDays: number;
  topBrands: AnalyticsNameCount[];
  topCategories: AnalyticsNameCount[];
  topClients: AnalyticsNameCount[];
  danesaTotal: number;
  particularesTotal: number;
  danesaPct: number;
  particularesPct: number;
}

interface RecepcionAnalyticsDashboardProps {
  metrics: AnalyticsMetricsData;
  dashboardView: DashboardViewMode;
  onChangeDashboardView: (view: DashboardViewMode) => void;
  dashboardBranch: DashboardBranchFilter;
  onChangeDashboardBranch: (branch: DashboardBranchFilter) => void;
  scopeTotalCount: number;
  cdeBranchCount: number;
  asuBranchCount: number;
  analyticsFilter: AnalyticsCrossFilter;
  onChangeAnalyticsFilter: (filter: AnalyticsCrossFilter) => void;
  viewScope: "DANESA" | "CLIENTES_ASU" | "TODOS";
  onChangeViewScope: (scope: "DANESA" | "CLIENTES_ASU" | "TODOS") => void;
  searchTerm: string;
  onFilterByClient: (clientName: string) => void;
  onResetAll: () => void;
}

function getCategoryIcon(name: string) {
  const upper = (name || "").toUpperCase();
  if (/AURICULAR|HEAD|EAR|AIRPOD|BUDS|CASCO/.test(upper)) {
    return <Headphones className="w-5 h-5 shrink-0" />;
  }
  if (/RELOJ|WATCH|BAND|SMARTWATCH/.test(upper)) {
    return <Watch className="w-5 h-5 shrink-0" />;
  }
  if (/C[ÁA]MARA|CAMARA|FOTO|LENTE|GOPRO/.test(upper)) {
    return <Camera className="w-5 h-5 shrink-0" />;
  }
  if (/NOTEBOOK|LAPTOP|PORT[ÁA]TIL|MACBOOK/.test(upper)) {
    return <Laptop className="w-5 h-5 shrink-0" />;
  }
  if (/CAFETERA|COFFEE|ESPRESSO/.test(upper)) {
    return <Coffee className="w-5 h-5 shrink-0" />;
  }
  if (/CELULAR|PHONE|IPHONE|SMARTPHONE/.test(upper)) {
    return <Smartphone className="w-5 h-5 shrink-0" />;
  }
  if (/PARLANTE|SPEAKER|AUDIO|BARRA/.test(upper)) {
    return <Speaker className="w-5 h-5 shrink-0" />;
  }
  if (/PC|CPU|GPU|PLACA|RAM|SSD|DISCO|MONITOR/.test(upper)) {
    return <Cpu className="w-5 h-5 shrink-0" />;
  }
  return <Package className="w-5 h-5 shrink-0" />;
}

const DONUT_RADIUS = 68;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS; // ~427.2566

export function RecepcionAnalyticsDashboard({
  metrics,
  dashboardView,
  onChangeDashboardView,
  dashboardBranch,
  onChangeDashboardBranch,
  scopeTotalCount,
  cdeBranchCount,
  asuBranchCount,
  analyticsFilter,
  onChangeAnalyticsFilter,
  viewScope,
  onChangeViewScope,
  searchTerm,
  onFilterByClient,
  onResetAll,
}: RecepcionAnalyticsDashboardProps) {
  const [hoveredQc, setHoveredQc] = useState<{
    valueText: string;
    labelText: string;
  } | null>(null);

  const safeTotal = metrics.total || 1;
  const safeActive = metrics.activeTotal || 1;

  const pctOf = (count: number, denom: number) =>
    denom > 0 ? Math.round((count / denom) * 1000) / 10 : 0;

  const showLogisticsFlow =
    dashboardView === "TODOS" || dashboardView === "LOGISTICA";
  const showSlaAging = true; // visible in TODOS, OPERATIVO, LOGISTICA
  const showQcResolutions = true; // visible in TODOS, OPERATIVO, LOGISTICA
  const showTopBrands =
    dashboardView === "TODOS" || dashboardView === "OPERATIVO";
  const showComponents =
    dashboardView === "TODOS" || dashboardView === "OPERATIVO";
  const showClientOrigin =
    dashboardView === "TODOS" || dashboardView === "LOGISTICA";

  const visiblePanelCount = [
    showLogisticsFlow,
    showSlaAging,
    showQcResolutions,
    showTopBrands,
    showComponents,
    showClientOrigin,
  ].filter(Boolean).length;

  // Dynamic col-span per view so every row cleanly sums to 12 columns
  const colSpans = {
    logistics: "lg:col-span-7",
    sla: "lg:col-span-5",
    qc: dashboardView === "TODOS" ? "lg:col-span-6" : "lg:col-span-7",
    brands: dashboardView === "TODOS" ? "lg:col-span-6" : "lg:col-span-5",
    components: "lg:col-span-7",
    origin: "lg:col-span-5",
  };

  // Pipeline stage items
  const pipelineStages: Array<{
    key: LogisticsStageKey;
    label: string;
    shortTitle: string;
    count: number;
    pct: number;
    dotClass: string;
    barClass: string;
    cardClass: string;
    countClass: string;
  }> = [
    {
      key: "FALTA_INGRESAR",
      label: "Pendientes envío a CDE",
      shortTitle: "Pendientes Envío CDE",
      count: metrics.faltaIngresarCount,
      pct: pctOf(metrics.faltaIngresarCount, safeTotal),
      dotClass: "bg-zinc-600",
      barClass: "bg-zinc-600",
      cardClass: "bg-[#FAF6EE] hover:bg-[#FFD23F]/30",
      countClass: "text-black",
    },
    {
      key: "INGRESADO_CDE",
      label: "En Lab. Técnico CDE",
      shortTitle: "Lab. Técnico CDE",
      count: metrics.ingresadoCdeCount,
      pct: pctOf(metrics.ingresadoCdeCount, safeTotal),
      dotClass: "bg-amber-600",
      barClass: "bg-amber-600",
      cardClass: "bg-[#FAF6EE] hover:bg-[#FFD23F]/35",
      countClass: "text-black",
    },
    {
      key: "EN_CAMINO",
      label: "En tránsito desde CDE",
      shortTitle: "En Tránsito CDE→ASU",
      count: metrics.enCaminoCount,
      pct: pctOf(metrics.enCaminoCount, safeTotal),
      dotClass: "bg-[#1D4ED8]",
      barClass: "bg-[#1D4ED8]",
      cardClass: "bg-sky-100 hover:bg-sky-200",
      countClass: "text-[#1D4ED8]",
    },
    {
      key: "RECIBIDOS",
      label: "Recibidos Depósito ASU",
      shortTitle: "Recibidos Depósito ASU",
      count: metrics.recibidosAsuCount,
      pct: pctOf(metrics.recibidosAsuCount, safeTotal),
      dotClass: "bg-[#2A9D8F]",
      barClass: "bg-[#2A9D8F]",
      cardClass: "bg-[#FAF6EE] hover:bg-[#2A9D8F]/20",
      countClass: "text-[#17635A]",
    },
    {
      key: "ENTREGADAS",
      label: "Entregas efectivas",
      shortTitle: "Entregas al Cliente",
      count: metrics.entregadasTotalCount,
      pct: pctOf(metrics.entregadasTotalCount, safeTotal),
      dotClass: "bg-black",
      barClass: "bg-black",
      cardClass: "bg-[#FFD23F]/65 hover:bg-[#FFD23F]",
      countClass: "text-black",
    },
  ];

  // SLA Histogram buckets
  const slaBuckets: Array<{
    key: SlaBucketKey;
    label: string;
    filterLabel: string;
    count: number;
    pct: number;
    barClass: string;
    isCritical?: boolean;
  }> = [
    {
      key: "LT_15",
      label: "<15d",
      filterLabel: "< 15 días (Óptimo)",
      count: metrics.bandMenor15,
      pct: pctOf(metrics.bandMenor15, safeActive),
      barClass: "bg-[#2A9D8F]",
    },
    {
      key: "D15_30",
      label: "15-30d",
      filterLabel: "15-30 días (Regular)",
      count: metrics.band15a30,
      pct: pctOf(metrics.band15a30, safeActive),
      barClass: "bg-[#1D4ED8]",
    },
    {
      key: "D31_60",
      label: "31-60d",
      filterLabel: "31-60 días (Atención)",
      count: metrics.band31a60,
      pct: pctOf(metrics.band31a60, safeActive),
      barClass: "bg-[#FFD23F]",
    },
    {
      key: "D61_90",
      label: "61-90d",
      filterLabel: "61-90 días (Demora)",
      count: metrics.band61a90,
      pct: pctOf(metrics.band61a90, safeActive),
      barClass: "bg-amber-600",
    },
    {
      key: "GT_90",
      label: ">90d",
      filterLabel: "> 90 días (Vencido SATI)",
      count: metrics.bandMayor90,
      pct: pctOf(metrics.bandMayor90, safeActive),
      barClass: "bg-[#E76F51]",
      isCritical: true,
    },
  ];
  const maxSlaCount = Math.max(1, ...slaBuckets.map((b) => b.count));

  // QC Resolutions & Donut slices
  const qcItems: Array<{
    key: QcBucketKey;
    label: string;
    shortLabel: string;
    count: number;
    pct: number;
    dotClass: string;
    strokeColor: string;
  }> = [
    {
      key: "REPARADO",
      label: "Reparado con Éxito",
      shortLabel: "Reparado",
      count: metrics.reparadoCount,
      pct: pctOf(metrics.reparadoCount, safeTotal),
      dotClass: "bg-[#2A9D8F]",
      strokeColor: "#2A9D8F",
    },
    {
      key: "CAMBIO_NUEVO",
      label: "Cambio por Nuevo (Garantía)",
      shortLabel: "Cambio Nuevo",
      count: metrics.cambioNuevoCount,
      pct: pctOf(metrics.cambioNuevoCount, safeTotal),
      dotClass: "bg-[#1D4ED8]",
      strokeColor: "#1D4ED8",
    },
    {
      key: "SIN_DEFECTO",
      label: "Sin Defectos / Normal",
      shortLabel: "Sin Defectos",
      count: metrics.sinDefectoCount,
      pct: pctOf(metrics.sinDefectoCount, safeTotal),
      dotClass: "bg-[#FFD23F]",
      strokeColor: "#FFD23F",
    },
    {
      key: "RMA",
      label: "Derivado a RMA / Proveedor",
      shortLabel: "RMA / Prov.",
      count: metrics.rmaCount,
      pct: pctOf(metrics.rmaCount, safeTotal),
      dotClass: "bg-amber-600",
      strokeColor: "#D97706",
    },
    {
      key: "SIN_REPARO",
      label: "Sin Reparo / Irreparable",
      shortLabel: "Sin Reparo",
      count: metrics.sinReparoCount,
      pct: pctOf(metrics.sinReparoCount, safeTotal),
      dotClass: "bg-[#E76F51]",
      strokeColor: "#E76F51",
    },
    {
      key: "PRESUPUESTO",
      label: "Presupuesto / En Gestión",
      shortLabel: "Presupuesto",
      count: metrics.presupuestoCount,
      pct: pctOf(metrics.presupuestoCount, safeTotal),
      dotClass: "bg-zinc-600",
      strokeColor: "#52525B",
    },
  ];

  const donutSegments = useMemo(() => {
    const sum = qcItems.reduce((acc, it) => acc + it.count, 0);
    if (sum <= 0) return [];
    let offset = 0;
    return qcItems
      .filter((it) => it.count > 0)
      .map((it) => {
        const dash = (it.count / sum) * DONUT_CIRCUMFERENCE;
        const seg = {
          ...it,
          dashArray: `${dash.toFixed(2)} ${DONUT_CIRCUMFERENCE.toFixed(2)}`,
          dashOffset: `${(-offset).toFixed(2)}`,
        };
        offset += dash;
        return seg;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    metrics.reparadoCount,
    metrics.cambioNuevoCount,
    metrics.sinDefectoCount,
    metrics.rmaCount,
    metrics.sinReparoCount,
    metrics.presupuestoCount,
  ]);

  const activeQcCenter = (() => {
    if (hoveredQc) return hoveredQc;
    if (analyticsFilter?.kind === "QC") {
      const matched = qcItems.find((q) => q.key === analyticsFilter.value);
      if (matched) {
        return {
          valueText: String(matched.count),
          labelText: matched.shortLabel,
        };
      }
    }
    return {
      valueText: `${metrics.tasaExitoQC}%`,
      labelText: "Positiva",
    };
  })();

  const maxBrandCount = Math.max(
    1,
    ...(metrics.topBrands || []).map((b) => b.count)
  );
  const bandMayor90Pct = pctOf(metrics.bandMayor90, safeActive);

  const toggleFilter = (next: Exclude<AnalyticsCrossFilter, null>) => {
    if (!analyticsFilter) {
      onChangeAnalyticsFilter(next);
      return;
    }
    const isSame =
      analyticsFilter.kind === next.kind &&
      (next.kind === "QC_POSITIVE" ||
        ("value" in analyticsFilter &&
          "value" in next &&
          analyticsFilter.value === next.value));
    onChangeAnalyticsFilter(isSame ? null : next);
  };

  const hasActiveFilterBar =
    analyticsFilter !== null || dashboardBranch !== "ALL";

  const activeFilterSummaryLabel = analyticsFilter
    ? analyticsFilter.label
    : `Sede: ${dashboardBranch === "CDE" ? "Matriz CDE" : "Sucursal ASU"}`;

  const cat1 = metrics.topCategories[0];
  const cat2 = metrics.topCategories[1];
  const cat3 = metrics.topCategories[2];
  const cat4 = metrics.topCategories[3];
  const cat5 = metrics.topCategories[4];

  const brandBarShades = [
    "bg-black",
    "bg-zinc-700",
    "bg-zinc-600",
    "bg-zinc-500",
    "bg-zinc-400",
  ];

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0">
      {/* Cabecera Principal & Controles de Navegación */}
      <header className="bg-[#FFFDF9] border-2 border-black rounded-xl p-4 sm:p-5 2xl:p-6 shadow-[4px_4px_0px_#000] space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-lg bg-[#FFD23F] text-black border-2 border-black shadow-[2px_2px_0px_#000] flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5 text-black" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading font-extrabold text-lg sm:text-xl text-black leading-tight">
                  Tableros de Analítica &amp; Rendimiento Operativo
                </h2>
                <span
                  role="status"
                  className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFD23F] text-black border border-black shadow-[1px_1px_0px_#000] font-mono text-[11px] font-bold whitespace-nowrap"
                >
                  {dashboardView === "TODOS"
                    ? "6 Paneles"
                    : `${visiblePanelCount} Paneles activos`}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-neutral-700 font-medium">
                Métricas en tiempo real: marcas, componentes, dictámenes QC, permanencia y logística SATI (Matriz CDE ⇄ Sucursal ASU).
              </p>
            </div>
          </div>

          {/* Tabs de Vista */}
          <div
            role="tablist"
            aria-label="Vistas del tablero"
            className="grid grid-cols-1 sm:grid-cols-3 xl:inline-flex items-stretch xl:items-center gap-1.5 p-1 rounded-lg bg-[#FAF6EE] border-2 border-black shadow-[2px_2px_0px_#000] shrink-0 w-full xl:w-auto"
          >
            {(
              [
                {
                  key: "TODOS" as DashboardViewMode,
                  label: "Ver Todos (6)",
                  icon: <Layers className="w-3.5 h-3.5 shrink-0" />,
                },
                {
                  key: "OPERATIVO" as DashboardViewMode,
                  label: "Operativo & Calidad (4)",
                  icon: <Activity className="w-3.5 h-3.5 shrink-0" />,
                },
                {
                  key: "LOGISTICA" as DashboardViewMode,
                  label: "Logística & Cuentas (4)",
                  icon: <Truck className="w-3.5 h-3.5 shrink-0" />,
                },
              ] as const
            ).map((tab) => {
              const isActive = dashboardView === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onChangeDashboardView(tab.key)}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-heading whitespace-nowrap transition-all cursor-pointer ${
                    isActive
                      ? "bg-black text-[#FFD23F] border-2 border-black font-extrabold shadow-[1px_1px_0px_#000]"
                      : "bg-[#FFFDF9] text-black border-2 border-transparent font-bold hover:bg-[#FFD23F] hover:border-black"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Barra Secundaria: Selector de Sede / Flujo + Pill Filtro Activo + Restablecer */}
        <div className="pt-3.5 border-t-2 border-dashed border-black/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-black">
              Sede / Flujo:
            </span>
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#FAF6EE] border-2 border-black">
              {(
                [
                  {
                    key: "ALL" as DashboardBranchFilter,
                    label: `Todas (${scopeTotalCount.toLocaleString()})`,
                  },
                  {
                    key: "CDE" as DashboardBranchFilter,
                    label: `Matriz CDE (${cdeBranchCount.toLocaleString()})`,
                  },
                  {
                    key: "ASU" as DashboardBranchFilter,
                    label: `Sucursal ASU (${asuBranchCount.toLocaleString()})`,
                  },
                ] as const
              ).map((b) => {
                const isSelected = dashboardBranch === b.key;
                return (
                  <button
                    key={b.key}
                    type="button"
                    onClick={() => onChangeDashboardBranch(b.key)}
                    className={`px-2.5 py-1 rounded-md font-mono text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? "bg-[#FFD23F] text-black border border-black shadow-[1px_1px_0px_#000] font-extrabold"
                        : "text-black border border-transparent hover:bg-[#FFFDF9] hover:border-black/40"
                    }`}
                  >
                    {b.label}
                  </button>
                );
              })}
            </div>

            {hasActiveFilterBar && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFD23F] text-black border-2 border-black shadow-[2px_2px_0px_#000]">
                <Filter className="w-3.5 h-3.5 text-black shrink-0" />
                <span className="font-mono text-[11px] font-extrabold whitespace-nowrap">
                  {activeFilterSummaryLabel}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onChangeAnalyticsFilter(null);
                    if (!analyticsFilter && dashboardBranch !== "ALL") {
                      onChangeDashboardBranch("ALL");
                    }
                  }}
                  aria-label="Limpiar filtro activo"
                  className="inline-flex items-center justify-center rounded-full hover:bg-white p-0.5 transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3 text-black stroke-[3]" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-xs font-bold text-neutral-700 tabular-nums">
              Auditoría SATI Activa · {metrics.total.toLocaleString()} registros
            </span>
            <button
              type="button"
              onClick={onResetAll}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDF9] hover:bg-[#FFD23F] text-black border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none font-heading font-extrabold text-xs transition-all cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Restablecer</span>
            </button>
          </div>
        </div>
      </header>

      {/* Tira Superior de 4 KPIs Interactivos */}
      <section
        aria-label="Indicadores clave de rendimiento"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4"
      >
        {/* KPI 1: Total Equipos en Flujo */}
        <button
          type="button"
          onClick={() => onChangeAnalyticsFilter(null)}
          className={`text-left bg-[#FFFDF9] border-2 border-black rounded-xl p-4 shadow-[4px_4px_0px_#000] hover:bg-[#FAF6EE] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#000] flex flex-col justify-between gap-2 transition-all cursor-pointer min-w-0 ${
            !analyticsFilter ? "ring-2 ring-black ring-offset-2 ring-offset-[#FAF6EE]" : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-black truncate">
              Total Equipos en Flujo
            </span>
            <Package className="w-4 h-4 text-black shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap w-full">
            <span className="font-heading font-extrabold text-3xl sm:text-4xl text-black tabular-nums leading-none">
              {metrics.total.toLocaleString()}
            </span>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FFD23F] text-black border border-black shadow-[1px_1px_0px_#000] tabular-nums whitespace-nowrap">
              {metrics.danesaPct}% Danesa
            </span>
          </div>
          <span className="font-mono text-xs text-neutral-700 font-bold truncate w-full">
            Stock propio: {metrics.danesaTotal} · Particulares: {metrics.particularesTotal}
          </span>
        </button>

        {/* KPI 2: Resolución Positiva QC */}
        <button
          type="button"
          onClick={() =>
            toggleFilter({
              kind: "QC_POSITIVE",
              label: `Resolución Positiva QC (${metrics.tasaExitoQC}%)`,
            })
          }
          className={`text-left bg-[#FFFDF9] border-2 border-black rounded-xl p-4 shadow-[4px_4px_0px_#000] hover:bg-[#FAF6EE] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#000] flex flex-col justify-between gap-2 transition-all cursor-pointer min-w-0 ${
            analyticsFilter?.kind === "QC_POSITIVE"
              ? "ring-2 ring-[#2A9D8F] ring-offset-2 ring-offset-[#FAF6EE]"
              : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-black truncate">
              Resolución Positiva QC
            </span>
            <ShieldCheck className="w-4 h-4 text-[#2A9D8F] shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap w-full">
            <span className="font-heading font-extrabold text-3xl sm:text-4xl text-[#2A9D8F] tabular-nums leading-none">
              {metrics.tasaExitoQC}%
            </span>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#2A9D8F]/20 text-black border border-black shadow-[1px_1px_0px_#000] tabular-nums whitespace-nowrap">
              {metrics.positivosQcCount.toLocaleString()} casos
            </span>
          </div>
          <span className="font-mono text-xs text-neutral-700 font-bold truncate w-full">
            {metrics.reparadoCount} reparados + {metrics.cambioNuevoCount} cambios
          </span>
        </button>

        {/* KPI 3: En Tránsito CDE ⇄ ASU */}
        <button
          type="button"
          onClick={() =>
            toggleFilter({
              kind: "STAGE",
              value: "EN_CAMINO",
              label: `En Tránsito CDE ⇄ ASU (${metrics.enCaminoCount})`,
            })
          }
          className={`text-left bg-[#FFFDF9] border-2 border-black rounded-xl p-4 shadow-[4px_4px_0px_#000] hover:bg-[#FAF6EE] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#000] flex flex-col justify-between gap-2 transition-all cursor-pointer min-w-0 ${
            analyticsFilter?.kind === "STAGE" &&
            analyticsFilter.value === "EN_CAMINO"
              ? "ring-2 ring-[#1D4ED8] ring-offset-2 ring-offset-[#FAF6EE]"
              : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-black truncate">
              En Tránsito CDE ⇄ ASU
            </span>
            <Truck className="w-4 h-4 text-[#1D4ED8] shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap w-full">
            <span className="font-heading font-extrabold text-3xl sm:text-4xl text-[#1D4ED8] tabular-nums leading-none">
              {metrics.enCaminoCount.toLocaleString()}
            </span>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-200 text-black border border-black shadow-[1px_1px_0px_#000] tabular-nums whitespace-nowrap">
              {metrics.enCaminoPct}%
            </span>
          </div>
          <span className="font-mono text-xs text-neutral-700 font-bold truncate w-full">
            {metrics.recibidosAsuCount} recibidos en Depósito ASU
          </span>
        </button>

        {/* KPI 4: Vencido Depósito SATI (> 90d) */}
        <button
          type="button"
          onClick={() =>
            toggleFilter({
              kind: "SLA",
              value: "GT_90",
              label: `SLA Crítico > 90 días (${metrics.bandMayor90})`,
            })
          }
          className={`text-left bg-[#FFFDF9] border-2 border-black rounded-xl p-4 shadow-[4px_4px_0px_#000] hover:bg-[#FAF6EE] active:translate-x-[1px] active:translate-y-[1px] active:shadow-[2px_2px_0px_#000] flex flex-col justify-between gap-2 transition-all cursor-pointer min-w-0 ${
            analyticsFilter?.kind === "SLA" && analyticsFilter.value === "GT_90"
              ? "ring-2 ring-[#E76F51] ring-offset-2 ring-offset-[#FAF6EE]"
              : ""
          }`}
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-black truncate">
              Vencido Depósito SATI (&gt; 90d)
            </span>
            <Clock className="w-4 h-4 text-[#E76F51] shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap w-full">
            <span className="font-heading font-extrabold text-3xl sm:text-4xl text-[#E76F51] tabular-nums leading-none">
              {metrics.bandMayor90.toLocaleString()}
            </span>
            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E76F51]/25 text-black border border-black shadow-[1px_1px_0px_#000] tabular-nums whitespace-nowrap">
              {bandMayor90Pct}% SLA
            </span>
          </div>
          <span className="font-mono text-xs text-neutral-700 font-bold truncate w-full">
            Promedio ~{metrics.avgRetentionDays}d · Límite 90d
          </span>
        </button>
      </section>

      {/* Grilla Principal Bento de 12 Columnas */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* PANEL 1: Flujo Logístico & Retornos CDE ⇄ ASU */}
        {showLogisticsFlow && (
          <article
            className={`${colSpans.logistics} bg-[#FFFDF9] border-2 border-black rounded-xl p-4 sm:p-5 2xl:p-6 shadow-[4px_4px_0px_#000] flex flex-col justify-between gap-4 min-w-0`}
          >
            <header className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-[#FAF6EE] border-2 border-black shadow-[2px_2px_0px_#000] flex items-center justify-center shrink-0">
                  <ArrowLeftRight className="w-4 h-4 text-black" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-black leading-tight">
                    Flujo Logístico &amp; Retornos CDE ⇄ ASU
                  </h3>
                  <p className="text-xs text-neutral-700 font-medium">
                    Trazabilidad física por etapa entre Casa Matriz CDE y Sucursal Asunción
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFD23F] text-black border border-black shadow-[1px_1px_0px_#000] font-mono text-[11px] font-bold shrink-0 whitespace-nowrap">
                Inter-Sucursal
              </span>
            </header>

            <div className="space-y-3.5">
              {/* Barra apilada proporcional */}
              <div className="w-full h-4 rounded-full bg-[#FAF6EE] border-2 border-black overflow-hidden flex shadow-[1px_1px_0px_#000]">
                {pipelineStages.map((stage, idx) =>
                  stage.pct > 0 ? (
                    <div
                      key={stage.key}
                      className={`h-full ${stage.barClass} ${
                        idx < pipelineStages.length - 1
                          ? "border-r border-black"
                          : ""
                      } transition-all duration-300`}
                      style={{ width: `${Math.max(1, stage.pct)}%` }}
                      title={`${stage.label}: ${stage.count} (${stage.pct}%)`}
                    />
                  ) : null
                )}
              </div>

              {/* 5 Tarjetas de Etapa Interactivas */}
              <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-5 gap-2">
                {pipelineStages.map((stage) => {
                  const isActive =
                    analyticsFilter?.kind === "STAGE" &&
                    analyticsFilter.value === stage.key;
                  return (
                    <button
                      key={stage.key}
                      type="button"
                      onClick={() =>
                        toggleFilter({
                          kind: "STAGE",
                          value: stage.key,
                          label: stage.shortTitle,
                        })
                      }
                      className={`text-left p-2.5 rounded-lg border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex flex-col justify-between gap-1.5 transition-all cursor-pointer min-w-0 ${
                        stage.cardClass
                      } ${isActive ? "ring-2 ring-black ring-offset-1" : ""}`}
                    >
                      <div className="flex items-center justify-between w-full gap-1">
                        <span
                          className={`w-2.5 h-2.5 rounded-full border border-black shrink-0 ${stage.dotClass}`}
                        />
                        <span className="font-mono text-[10px] font-bold text-neutral-800 tabular-nums">
                          {stage.pct}%
                        </span>
                      </div>
                      <span
                        className={`font-heading font-extrabold text-xl sm:text-2xl tabular-nums leading-none ${stage.countClass}`}
                      >
                        {stage.count.toLocaleString()}
                      </span>
                      <span className="text-[11px] font-semibold text-black leading-tight">
                        {stage.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <footer className="pt-3 border-t-2 border-dashed border-black/30 flex flex-wrap items-center justify-between gap-2 font-mono text-xs font-bold">
              <span className="text-[#1D4ED8] tabular-nums">
                En camino activo: {metrics.enCaminoCount.toLocaleString()} equipos
              </span>
              <span className="text-black tabular-nums">
                Recibidos en ASU: {metrics.recibidosAsuCount} · Entregas:{" "}
                {metrics.entregadasTotalCount}
              </span>
            </footer>
          </article>
        )}

        {/* PANEL 2: Permanencia & Plazos SLA */}
        {showSlaAging && (
          <article
            className={`${colSpans.sla} bg-[#FFFDF9] border-2 border-black rounded-xl p-4 sm:p-5 2xl:p-6 shadow-[4px_4px_0px_#000] flex flex-col justify-between gap-4 min-w-0`}
          >
            <header className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-[#FFF1EE] border-2 border-black shadow-[2px_2px_0px_#000] flex items-center justify-center shrink-0">
                  <Timer className="w-4 h-4 text-[#E76F51]" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-black leading-tight">
                    Permanencia &amp; Plazos SLA
                  </h3>
                  <p className="text-xs text-neutral-700 font-medium">
                    Antigüedad de equipos activos en taller / sucursal
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFD23F] text-black border border-black shadow-[1px_1px_0px_#000] font-mono text-[11px] font-bold shrink-0 whitespace-nowrap">
                SLA &amp; Plazos
              </span>
            </header>

            <div className="pt-2 space-y-2">
              <div className="grid grid-cols-5 gap-2 items-end h-44 px-1 border-b-2 border-black">
                {slaBuckets.map((bucket) => {
                  const isActive =
                    analyticsFilter?.kind === "SLA" &&
                    analyticsFilter.value === bucket.key;
                  const heightStyle =
                    bucket.count > 0
                      ? `${Math.max(10, Math.round((bucket.count / maxSlaCount) * 100))}%`
                      : "3px";
                  return (
                    <button
                      key={bucket.key}
                      type="button"
                      onClick={() =>
                        toggleFilter({
                          kind: "SLA",
                          value: bucket.key,
                          label: bucket.filterLabel,
                        })
                      }
                      title={`${bucket.filterLabel}: ${bucket.count} equipos (${bucket.pct}%)`}
                      className={`group flex flex-col items-center justify-end h-full gap-1 cursor-pointer rounded-t-md transition-opacity ${
                        isActive ? "ring-2 ring-black ring-offset-1" : ""
                      }`}
                    >
                      <span
                        className={`font-mono text-xs font-extrabold tabular-nums ${
                          bucket.isCritical ? "text-[#E76F51]" : "text-black"
                        }`}
                      >
                        {bucket.count}
                      </span>
                      <div
                        className={`w-full max-w-[46px] rounded-t-md border-2 border-b-0 border-black transition-all duration-300 group-hover:opacity-85 ${bucket.barClass}`}
                        style={{ height: heightStyle }}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-5 gap-2 text-center px-1">
                {slaBuckets.map((bucket) => (
                  <div key={bucket.key} className="flex flex-col leading-tight">
                    <span
                      className={`font-mono text-[11px] font-bold ${
                        bucket.isCritical ? "text-[#E76F51]" : "text-black"
                      }`}
                    >
                      {bucket.label}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-semibold tabular-nums ${
                        bucket.isCritical ? "text-[#E76F51]" : "text-neutral-600"
                      }`}
                    >
                      {bucket.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <footer className="pt-3 border-t-2 border-dashed border-black/30 flex flex-wrap items-center justify-between gap-2 font-mono text-xs font-bold">
              <span className="text-black tabular-nums">
                Promedio: ~{metrics.avgRetentionDays} días
              </span>
              <span className="text-[#E76F51] tabular-nums underline decoration-2">
                Límite retiro: 90 días
              </span>
            </footer>
          </article>
        )}

        {/* PANEL 3: Distribución de Resoluciones & Dictamen QC (Donut SVG) */}
        {showQcResolutions && (
          <article
            className={`${colSpans.qc} bg-[#FFFDF9] border-2 border-black rounded-xl p-4 sm:p-5 2xl:p-6 shadow-[4px_4px_0px_#000] flex flex-col justify-between gap-4 min-w-0`}
          >
            <header className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-[#EFFAF8] border-2 border-black shadow-[2px_2px_0px_#000] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-[#2A9D8F]" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-black leading-tight">
                    Distribución de Resoluciones &amp; Dictamen QC
                  </h3>
                  <p className="text-xs text-neutral-700 font-medium">
                    Efectividad de cierre técnico y dictámenes de garantía ({metrics.totalCerradosQc.toLocaleString()} cerrados)
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#2A9D8F] text-white border border-black shadow-[1px_1px_0px_#000] font-mono text-[11px] font-bold shrink-0 whitespace-nowrap">
                QC Efectivo
              </span>
            </header>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              {/* SVG Donut Ring */}
              <div className="sm:col-span-5 flex items-center justify-center relative">
                <svg
                  viewBox="0 0 180 180"
                  className="w-44 h-44"
                  role="img"
                  aria-label="Gráfico de anillo de resoluciones QC"
                >
                  <circle
                    cx="90"
                    cy="90"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke="#FAF6EE"
                    strokeWidth="22"
                  />
                  {donutSegments.map((seg) => (
                    <circle
                      key={seg.key}
                      cx="90"
                      cy="90"
                      r={DONUT_RADIUS}
                      fill="none"
                      stroke={seg.strokeColor}
                      strokeWidth="22"
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      transform="rotate(-90 90 90)"
                      className="cursor-pointer transition-opacity hover:opacity-80"
                      onMouseEnter={() =>
                        setHoveredQc({
                          valueText: String(seg.count),
                          labelText: seg.shortLabel,
                        })
                      }
                      onMouseLeave={() => setHoveredQc(null)}
                      onClick={() =>
                        toggleFilter({
                          kind: "QC",
                          value: seg.key,
                          label: seg.label,
                        })
                      }
                    />
                  ))}
                  <circle
                    cx="90"
                    cy="90"
                    r="79"
                    fill="none"
                    stroke="#111111"
                    strokeWidth="2"
                  />
                  <circle
                    cx="90"
                    cy="90"
                    r="57"
                    fill="none"
                    stroke="#111111"
                    strokeWidth="2"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
                  <span className="font-heading font-extrabold text-2xl text-black tabular-nums leading-none">
                    {activeQcCenter.valueText}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-neutral-700 mt-1 truncate max-w-[92px]">
                    {activeQcCenter.labelText}
                  </span>
                </div>
              </div>

              {/* Interactive Legend */}
              <div className="sm:col-span-7 flex flex-col gap-1">
                {qcItems.map((item) => {
                  const isActive =
                    analyticsFilter?.kind === "QC" &&
                    analyticsFilter.value === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onMouseEnter={() =>
                        setHoveredQc({
                          valueText: String(item.count),
                          labelText: item.shortLabel,
                        })
                      }
                      onMouseLeave={() => setHoveredQc(null)}
                      onClick={() =>
                        toggleFilter({
                          kind: "QC",
                          value: item.key,
                          label: item.label,
                        })
                      }
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border-2 text-left transition-all cursor-pointer ${
                        isActive
                          ? "bg-[#FFD23F]/45 border-black shadow-[1px_1px_0px_#000]"
                          : "border-transparent hover:border-black hover:bg-[#FAF6EE]"
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2.5 h-2.5 rounded-full border border-black shrink-0 ${item.dotClass}`}
                        />
                        <span className="text-xs font-semibold text-black truncate">
                          {item.label}
                        </span>
                      </span>
                      <span className="font-mono text-xs font-bold text-black tabular-nums shrink-0">
                        {item.count} ({item.pct}%)
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <footer className="pt-3 border-t-2 border-dashed border-black/30 flex flex-wrap items-center justify-between gap-2 font-mono text-xs font-bold">
              <span className="text-[#2A9D8F] tabular-nums">
                Tasa de resolución positiva: {metrics.tasaExitoQC}%
              </span>
              <span className="text-neutral-700">Garantía SATI Oficial</span>
            </footer>
          </article>
        )}

        {/* PANEL 4: Top Marcas de Equipos en Recepción */}
        {showTopBrands && (
          <article
            className={`${colSpans.brands} bg-[#FFFDF9] border-2 border-black rounded-xl p-4 sm:p-5 2xl:p-6 shadow-[4px_4px_0px_#000] flex flex-col justify-between gap-4 min-w-0`}
          >
            <header className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-[#FAF6EE] border-2 border-black shadow-[2px_2px_0px_#000] flex items-center justify-center shrink-0">
                  <BarChart3 className="w-4 h-4 text-black" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-black leading-tight">
                    Top Marcas de Equipos en Recepción
                  </h3>
                  <p className="text-xs text-neutral-700 font-medium">
                    Distribución según marcas con mayor flujo de servicio técnico
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFD23F] text-black border border-black shadow-[1px_1px_0px_#000] font-mono text-[11px] font-bold shrink-0 whitespace-nowrap">
                Sucursal CDE
              </span>
            </header>

            <div className="flex flex-col gap-2">
              {metrics.topBrands.length > 0 ? (
                metrics.topBrands.map((brand, idx) => {
                  const isActive =
                    analyticsFilter?.kind === "BRAND" &&
                    analyticsFilter.value.toUpperCase() ===
                      brand.name.toUpperCase();
                  const relWidth = Math.max(
                    4,
                    Math.round((brand.count / maxBrandCount) * 100)
                  );
                  return (
                    <button
                      key={brand.name}
                      type="button"
                      onClick={() =>
                        toggleFilter({
                          kind: "BRAND",
                          value: brand.name,
                          label: `Marca: ${brand.name}`,
                        })
                      }
                      className={`text-left flex flex-col gap-1.5 p-2 rounded-lg border-2 transition-all cursor-pointer ${
                        isActive
                          ? "bg-[#FFD23F]/45 border-black shadow-[1px_1px_0px_#000]"
                          : "border-transparent hover:border-black hover:bg-[#FAF6EE]"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full gap-2">
                        <span className="font-mono text-xs font-extrabold text-black truncate">
                          {idx + 1}. {brand.name}
                        </span>
                        <span className="font-mono text-xs font-bold text-neutral-800 tabular-nums shrink-0">
                          {brand.count} equipos · {brand.pct}%
                        </span>
                      </div>
                      <div className="w-full h-3 rounded-full bg-[#FAF6EE] border-2 border-black overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            brandBarShades[idx] || "bg-zinc-500"
                          }`}
                          style={{ width: `${relWidth}%` }}
                        />
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="p-4 rounded-lg bg-[#FAF6EE] border-2 border-dashed border-black/30 text-xs font-mono text-neutral-600 text-center">
                  Sin registros de marcas en este filtro.
                </div>
              )}
            </div>

            <footer className="pt-3 border-t-2 border-dashed border-black/30 flex flex-wrap items-center justify-between gap-2 font-mono text-xs font-bold">
              <span className="text-black">
                Mayor flujo de garantía:{" "}
                <strong>{metrics.topBrands[0]?.name || "N/A"}</strong>
              </span>
              <span className="text-neutral-700">Auditoría SATI Activa</span>
            </footer>
          </article>
        )}

        {/* PANEL 5: Volumen por Tipo de Componente (Treemap / Bento Blocks) */}
        {showComponents && (
          <article
            className={`${colSpans.components} bg-[#FFFDF9] border-2 border-black rounded-xl p-4 sm:p-5 2xl:p-6 shadow-[4px_4px_0px_#000] flex flex-col justify-between gap-4 min-w-0`}
          >
            <header className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-[#FAF6EE] border-2 border-black shadow-[2px_2px_0px_#000] flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4 text-black" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-black leading-tight">
                    Volumen por Tipo de Componente
                  </h3>
                  <p className="text-xs text-neutral-700 font-medium">
                    Carga operativa ingresada por familia de producto (Top 5 categorías)
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFD23F] text-black border border-black shadow-[1px_1px_0px_#000] font-mono text-[11px] font-bold shrink-0 whitespace-nowrap">
                Carga Operativa
              </span>
            </header>

            {metrics.topCategories.length > 0 ? (
              <div className="grid grid-cols-12 gap-2.5 min-h-[195px]">
                {/* Bloque #1 Principal */}
                {cat1 && (
                  <button
                    type="button"
                    onClick={() =>
                      toggleFilter({
                        kind: "COMPONENT",
                        value: cat1.name,
                        label: `Categoría: ${cat1.name}`,
                      })
                    }
                    className={`col-span-12 sm:col-span-5 p-3.5 rounded-lg bg-[#FFD23F] text-black border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex flex-col justify-between text-left hover:bg-[#FACC15] transition-all cursor-pointer min-w-0 ${
                      analyticsFilter?.kind === "COMPONENT" &&
                      analyticsFilter.value.toUpperCase() ===
                        cat1.name.toUpperCase()
                        ? "ring-2 ring-black ring-offset-1"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="font-mono text-xs font-extrabold truncate">
                        {cat1.name}
                      </span>
                      {getCategoryIcon(cat1.name)}
                    </div>
                    <div className="pt-4">
                      <span className="font-heading font-extrabold text-3xl sm:text-4xl text-black tabular-nums leading-none block">
                        {cat1.count.toLocaleString()}
                      </span>
                      <span className="font-mono text-xs font-bold text-black/80 tabular-nums mt-1 block">
                        {cat1.pct}% del total
                      </span>
                    </div>
                  </button>
                )}

                {/* Sub-grilla derecha (#2, #3, #4, #5) */}
                <div className="col-span-12 sm:col-span-7 grid grid-cols-2 gap-2.5 min-w-0">
                  {cat2 && (
                    <button
                      type="button"
                      onClick={() =>
                        toggleFilter({
                          kind: "COMPONENT",
                          value: cat2.name,
                          label: `Categoría: ${cat2.name}`,
                        })
                      }
                      className={`col-span-2 p-3 rounded-lg bg-sky-100 hover:bg-sky-200 text-black border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex items-center justify-between gap-2 text-left transition-all cursor-pointer min-w-0 ${
                        analyticsFilter?.kind === "COMPONENT" &&
                        analyticsFilter.value.toUpperCase() ===
                          cat2.name.toUpperCase()
                          ? "ring-2 ring-black ring-offset-1"
                          : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-xs font-extrabold block truncate">
                          {cat2.name}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-neutral-700 tabular-nums">
                          {cat2.pct}% de carga
                        </span>
                      </div>
                      <span className="font-heading font-extrabold text-2xl sm:text-3xl text-black tabular-nums shrink-0">
                        {cat2.count.toLocaleString()}
                      </span>
                    </button>
                  )}

                  {cat3 && (
                    <button
                      type="button"
                      onClick={() =>
                        toggleFilter({
                          kind: "COMPONENT",
                          value: cat3.name,
                          label: `Categoría: ${cat3.name}`,
                        })
                      }
                      className={`col-span-2 ${
                        cat4 || cat5 ? "sm:col-span-1" : "sm:col-span-2"
                      } p-2.5 rounded-lg bg-[#FAF6EE] hover:bg-[#FFD23F]/40 text-black border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex flex-col justify-between gap-2 text-left transition-all cursor-pointer min-w-0 ${
                        analyticsFilter?.kind === "COMPONENT" &&
                        analyticsFilter.value.toUpperCase() ===
                          cat3.name.toUpperCase()
                          ? "ring-2 ring-black ring-offset-1"
                          : ""
                      }`}
                    >
                      <span className="font-mono text-[11px] font-extrabold truncate">
                        {cat3.name}
                      </span>
                      <div className="flex items-baseline justify-between gap-1 w-full">
                        <span className="font-heading font-extrabold text-xl text-black tabular-nums">
                          {cat3.count}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-neutral-700 tabular-nums">
                          {cat3.pct}%
                        </span>
                      </div>
                    </button>
                  )}

                  {(cat4 || cat5) && (
                    <div className="col-span-2 sm:col-span-1 grid grid-rows-2 gap-2 min-w-0">
                      {[cat4, cat5].filter(Boolean).map((item) => {
                        const c = item!;
                        const isActive =
                          analyticsFilter?.kind === "COMPONENT" &&
                          analyticsFilter.value.toUpperCase() ===
                            c.name.toUpperCase();
                        return (
                          <button
                            key={c.name}
                            type="button"
                            onClick={() =>
                              toggleFilter({
                                kind: "COMPONENT",
                                value: c.name,
                                label: `Categoría: ${c.name}`,
                              })
                            }
                            className={`px-2.5 py-1.5 rounded-lg bg-[#FFFDF9] hover:bg-[#FAF6EE] text-black border-2 border-black shadow-[1.5px_1.5px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none flex items-center justify-between gap-2 text-left transition-all cursor-pointer min-w-0 ${
                              isActive ? "ring-2 ring-black bg-[#FFD23F]/40" : ""
                            }`}
                          >
                            <span className="font-mono text-[11px] font-extrabold truncate">
                              {c.name}
                            </span>
                            <span className="font-mono text-[11px] font-bold text-neutral-800 tabular-nums shrink-0">
                              {c.count} · {c.pct}%
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-6 rounded-lg bg-[#FAF6EE] border-2 border-dashed border-black/30 text-xs font-mono text-neutral-600 text-center">
                Sin registros de categorías en este filtro.
              </div>
            )}

            <footer className="pt-3 border-t-2 border-dashed border-black/30 flex flex-wrap items-center justify-between gap-2 font-mono text-xs font-bold">
              <span className="text-black">
                Líder en volumen:{" "}
                <strong>{metrics.topCategories[0]?.name || "N/A"}</strong>
              </span>
              <span className="text-[#2A9D8F] tabular-nums">
                Tasa de resolución: {metrics.tasaExitoQC}%
              </span>
            </footer>
          </article>
        )}

        {/* PANEL 6: Origen & Tipo de Cliente */}
        {showClientOrigin && (
          <article
            className={`${colSpans.origin} bg-[#FFFDF9] border-2 border-black rounded-xl p-4 sm:p-5 2xl:p-6 shadow-[4px_4px_0px_#000] flex flex-col justify-between gap-4 min-w-0`}
          >
            <header className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-[#FAF6EE] border-2 border-black shadow-[2px_2px_0px_#000] flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4 text-black" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-heading font-extrabold text-base sm:text-lg text-black leading-tight">
                    Origen &amp; Tipo de Cliente
                  </h3>
                  <p className="text-xs text-neutral-700 font-medium">
                    Carga asignada a particulares vs stock interno Danesa S.A.
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFD23F] text-black border border-black shadow-[1px_1px_0px_#000] font-mono text-[11px] font-bold shrink-0 whitespace-nowrap">
                Cartera SATI
              </span>
            </header>

            <div className="space-y-4">
              {/* Danesa S.A. */}
              <button
                type="button"
                onClick={() =>
                  onChangeViewScope(viewScope === "DANESA" ? "TODOS" : "DANESA")
                }
                className="w-full text-left space-y-1.5 group cursor-pointer"
                title="Hacer clic para filtrar por Stock Propio Danesa SA"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-extrabold text-black group-hover:underline">
                    Stock Propio (Danesa S.A.)
                  </span>
                  <span className="font-mono text-xs font-bold text-black tabular-nums shrink-0">
                    {metrics.danesaTotal.toLocaleString()} · {metrics.danesaPct}%
                  </span>
                </div>
                <div className="w-full h-4 rounded-full bg-[#FAF6EE] border-2 border-black overflow-hidden shadow-[1px_1px_0px_#000]">
                  <div
                    className="h-full bg-[#FFD23F] transition-all duration-300"
                    style={{ width: `${Math.min(100, metrics.danesaPct)}%` }}
                  />
                </div>
              </button>

              {/* Particulares Asunción */}
              <button
                type="button"
                onClick={() =>
                  onChangeViewScope(
                    viewScope === "CLIENTES_ASU" ? "TODOS" : "CLIENTES_ASU"
                  )
                }
                className="w-full text-left space-y-1.5 group cursor-pointer"
                title="Hacer clic para filtrar por Clientes Particulares ASU"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-extrabold text-black group-hover:underline">
                    Clientes Particulares Asunción
                  </span>
                  <span className="font-mono text-xs font-bold text-neutral-700 tabular-nums shrink-0">
                    {metrics.particularesTotal.toLocaleString()} ·{" "}
                    {metrics.particularesPct}%
                  </span>
                </div>
                <div className="w-full h-3.5 rounded-full bg-[#FAF6EE] border-2 border-black overflow-hidden shadow-[1px_1px_0px_#000]">
                  <div
                    className="h-full bg-[#2A9D8F] transition-all duration-300"
                    style={{
                      width: `${Math.min(100, metrics.particularesPct)}%`,
                    }}
                  />
                </div>
              </button>

              {/* Top Clientes o Estado Vacío */}
              {metrics.topClients.length === 0 ? (
                <div className="p-3 rounded-lg bg-[#FAF6EE] border-2 border-black shadow-[1.5px_1.5px_0px_#000] flex items-center gap-2.5">
                  <Info className="w-4 h-4 text-black shrink-0" />
                  <span className="text-xs font-medium text-black leading-snug">
                    Top Clientes Particulares Frecuentes: sin ingresos particulares registrados en el corte actual.
                  </span>
                </div>
              ) : (
                <div className="pt-2 border-t-2 border-dashed border-black/30 space-y-2">
                  <span className="font-mono text-[11px] font-extrabold text-black uppercase tracking-wider block">
                    Top Clientes Particulares Frecuentes
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {metrics.topClients.slice(0, 4).map((cli) => {
                      const isActive =
                        searchTerm.trim().toLowerCase() ===
                        cli.name.trim().toLowerCase();
                      return (
                        <button
                          key={cli.name}
                          type="button"
                          onClick={() => onFilterByClient(cli.name)}
                          className={`text-left p-2.5 rounded-lg border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer min-w-0 ${
                            isActive
                              ? "bg-[#FFD23F]"
                              : "bg-[#FAF6EE] hover:bg-[#FFD23F]"
                          }`}
                          title={`Filtrar por ${cli.name}`}
                        >
                          <div className="text-xs font-heading font-extrabold text-black truncate">
                            {cli.name}
                          </div>
                          <div className="text-[11px] font-mono font-bold text-neutral-800 tabular-nums mt-0.5">
                            {cli.count} órdenes registradas
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <footer className="pt-3 border-t-2 border-dashed border-black/30 flex flex-wrap items-center justify-between gap-2 font-mono text-xs font-bold">
              <span className="text-black">
                Canal predominante:{" "}
                <strong>
                  {metrics.danesaTotal >= metrics.particularesTotal
                    ? "Danesa S.A."
                    : "Particulares"}
                </strong>
              </span>
              <span className="text-[#2A9D8F]">Trazabilidad SATI 100%</span>
            </footer>
          </article>
        )}
      </section>
    </div>
  );
}
