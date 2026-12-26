"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { HeaderActions } from "@/components/common/HeaderActions";
import { AuthGuard } from "@/components/common/AuthGuard";
import {
  Printer,
  Eye,
  RotateCcw,
  Cpu,
  Laptop,
  CheckCircle2,
  Search,
  Filter,
  ShoppingBag,
  UserCheck,
  Building2,
  Globe,
  MessageCircle,
  Layers,
  ArrowRight,
  Plus,
  X,
  Send,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  SlidersHorizontal,
  Info,
  Wrench,
  Image as ImageIcon,
  Film,
  Paperclip,
  Play,
  ChevronDown,
  ChevronUp,
  PackageCheck,
  Clock,
  ShieldCheck,
  ShieldAlert,
  Zap,
} from "lucide-react";
import {
  getStoredMontajes,
  fetchMontajesFromMySQL,
  getStoredSkuCatalog,
  fetchSkuCatalogFromMySQL,
  updateMontajeStage,
  updateMontajeTecnico,
  updateMontajeEstado,
  updateMontajeIncidenciasAsync,
  uploadIncidenciaMediaAsync,
  fetchIncidenciaMediaDataUrl,
  deleteIncidenciaMediaAsync,
  cacheIncidenciaMediaDataUrl,
  resetMontajes,
  LISTA_TECNICOS_MONTAJE,
  getStoredTecnicos,
  MONTAJES_WHATSAPP_GROUP_ID,
  formatMontajeWhatsAppMessage,
  formatMontajeIncidenciasWhatsAppMessage,
  formatMontajeListoRetiroWhatsAppMessage,
  formatearNombreComponenteBasico,
  OrdenMontajeReal,
  IncidenciaComponenteMontaje,
  IncidenciaMediaAttachment,
  TipoIncidenciaComponente,
  isIncidenciaConReemplazo,
  ComponenteMontaje,
  SkuCatalogItem,
} from "@/data/montajesData";
import { getActiveUser } from "@/data/authData";
import {
  CATALOGO_PRESUPUESTO_OFICIAL,
  detectRamKitInfo,
  enriquecerComponente,
  verificarCompatibilidadPC,
  buildEffectiveOrderComponents,
  evaluarCambioComponenteEnOrden,
  CatalogSkuLookupMap,
  EvaluacionCambioIncidencia,
} from "@/data/compatibilidadPcData";
import { consumeCloudSyncWarning } from "@/lib/cloudSync";
import { useLiveDataSync } from "@/lib/liveSync";
import {
  saveWorkDraft,
  loadWorkDraft,
  useFlushDraftBeforeLogout,
} from "@/lib/workDrafts";
import { CleanSelect, CleanSelectOption } from "@/components/common/CleanSelect";
import { ThermalLengthSelect } from "@/components/common/ThermalLengthSelect";
import {
  ThermalPrintSettings,
  ThermalPaperProfile,
  ThermalLengthMode,
  THERMAL_PROFILE_META,
  DEFAULT_THERMAL_PRINT_SETTINGS,
  getStoredThermalPrintSettings,
  saveThermalPrintSettings,
  resetThermalPrintSettings,
  getThermalEffectiveContentMm,
  buildThermalPrintCss,
} from "@/lib/thermalPrintConfig";

const STICKER_CAT_LABELS: Record<string, string> = {
  PROCESADOR: "CPU",
  PLACA_MADRE: "PLACA",
  RAM: "RAM",
  GPU: "GPU",
  ALMACENAMIENTO: "SSD/ALM",
  FUENTE: "FUENTE",
  GABINETE: "GABINETE",
  REFRIGERACION: "COOLER",
  NOTEBOOK: "NOTEBOOK",
  OTROS: "OTRO",
};

function formatCategoriaSticker(categoria?: string): string {
  if (!categoria) return "ITEM";
  return STICKER_CAT_LABELS[categoria] || categoria.replace(/_/g, " ");
}

const DETAIL_CAT_LABELS: Record<string, string> = {
  PROCESADOR: "Procesador",
  PLACA_MADRE: "Placa Madre",
  RAM: "RAM",
  GPU: "GPU",
  ALMACENAMIENTO: "Almacenamiento",
  FUENTE: "Fuente",
  GABINETE: "Gabinete",
  REFRIGERACION: "Refrigeración",
  NOTEBOOK: "Notebook",
  OTROS: "Otros",
};

function formatCategoriaDetalle(categoria?: string): string {
  if (!categoria) return "Otros";
  return DETAIL_CAT_LABELS[categoria] || categoria.replace(/_/g, " ");
}

function formatInlineText(value?: string | null): string {
  return (value || "").replace(/\s*\r?\n\s*/g, " ").replace(/\s{2,}/g, " ").trim();
}

function getRealObservaciones(observaciones?: string | null): string | null {
  const clean = formatInlineText(observaciones);
  if (!clean) return null;
  if (/^sin observaciones\.?$/i.test(clean)) return null;
  if (/^(Montaje de PC|Expansión de Notebook) registrad[oa] por .+$/i.test(clean)) return null;
  if (/^Orden (Montaje|Expansion|Expansión) cargada desde archivo CSV\.?$/i.test(clean)) return null;
  return clean;
}

type EstadoQueueFilter = "TODOS" | "EN_PROCESO" | "LISTO_RETIRO" | "ENTREGADO";

function parseMontajeDateScore(raw?: string): {
  dayScore: number;
  minuteScore: number;
} {
  const clean = String(raw || "").trim();
  if (!clean) return { dayScore: 0, minuteScore: -1 };

  let dayScore = 0;
  const dmyMatch = clean.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    dayScore = y * 10000 + m * 100 + d;
  } else {
    const ymdMatch = clean.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
    if (ymdMatch) {
      const y = Number(ymdMatch[1]);
      const m = Number(ymdMatch[2]);
      const d = Number(ymdMatch[3]);
      dayScore = y * 10000 + m * 100 + d;
    }
  }

  let minuteScore = -1;
  const timeMatch = clean.match(/\b(\d{1,2}):(\d{2})\b/);
  if (timeMatch) {
    minuteScore = Number(timeMatch[1]) * 60 + Number(timeMatch[2]);
  }

  return { dayScore, minuteScore };
}

function extractMaxRegNumber(order: OrdenMontajeReal): number {
  const sources = [
    order.nro_reg || "",
    ...(order.facturasAdicionales || []).map((f) => f.nro_reg || ""),
  ];
  let maxNum = 0;
  for (const src of sources) {
    const tokens = src.match(/\d{1,3}(?:\.\d{3})+|\d{3,}/g);
    const fallbackTokens = tokens || src.match(/\d+/g) || [];
    for (const tok of fallbackTokens) {
      const val = parseInt(tok.replace(/\./g, ""), 10) || 0;
      if (val > maxNum) maxNum = val;
    }
  }
  return maxNum;
}

function getOrderLatestDateScore(order: OrdenMontajeReal): {
  dayScore: number;
  minuteScore: number;
} {
  const invoiceDates = [
    order.fecha_facturacion,
    ...(order.facturasAdicionales || []).map((f) => f.fecha_facturacion),
  ];
  let best = { dayScore: 0, minuteScore: -1 };
  for (const raw of invoiceDates) {
    const sc = parseMontajeDateScore(raw);
    if (
      sc.dayScore > best.dayScore ||
      (sc.dayScore === best.dayScore && sc.minuteScore > best.minuteScore)
    ) {
      best = sc;
    }
  }
  if (best.dayScore > 0) return best;
  return parseMontajeDateScore(order.fecha_montaje);
}

function compareOrdersByRecencyDesc(
  a: OrdenMontajeReal,
  b: OrdenMontajeReal
): number {
  const dateA = getOrderLatestDateScore(a);
  const dateB = getOrderLatestDateScore(b);
  if (dateB.dayScore !== dateA.dayScore) {
    return dateB.dayScore - dateA.dayScore;
  }
  if (
    dateA.minuteScore >= 0 &&
    dateB.minuteScore >= 0 &&
    dateB.minuteScore !== dateA.minuteScore
  ) {
    return dateB.minuteScore - dateA.minuteScore;
  }
  const regDiff = extractMaxRegNumber(b) - extractMaxRegNumber(a);
  if (regDiff !== 0) return regDiff;
  return b.id.localeCompare(a.id);
}

function isOrderDelivered(order: OrdenMontajeReal): boolean {
  return /^entregad[oa]$/i.test((order.estado || "").trim());
}

function isOrderReadyForPickup(order: OrdenMontajeReal): boolean {
  if (isOrderDelivered(order)) return false;
  return (
    order.estado === "Rev. Cerrado" ||
    order.etapa === "LISTO_ENTREGA" ||
    (Number(order.progreso) || 0) >= 100
  );
}

function isOrderActivelyInProcess(order: OrdenMontajeReal): boolean {
  return !isOrderDelivered(order) && !isOrderReadyForPickup(order);
}

function getStageBadgeInfo(order: OrdenMontajeReal): {
  label: string;
  cls: string;
} {
  if (isOrderDelivered(order)) {
    return { label: "Entregado", cls: "bg-[#2A9D8F] text-white" };
  }
  if (isOrderReadyForPickup(order)) {
    return { label: "Listo p/ Retiro", cls: "bg-[#FFD23F] text-black" };
  }
  if (order.etapa === "ESTRES_TERMICO") {
    return { label: "Estrés & QA", cls: "bg-[#E9C46A] text-black" };
  }
  if (order.etapa === "ARMADO_MECANICO") {
    return { label: "Armado Mecánico", cls: "bg-[#FAF6EE] text-black" };
  }
  return { label: "Pendiente Piezas", cls: "bg-neutral-200 text-black" };
}

function formatQueueDateDisplay(raw?: string): string {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  return clean.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/, "$3/$2/$1");
}

function splitPromisedDateParts(raw?: string): { main: string; slot: string } {
  const formatted = formatQueueDateDisplay(raw);
  if (!formatted) return { main: "", slot: "" };
  const sepIdx = formatted.indexOf("·");
  if (sepIdx !== -1) {
    return {
      main: formatted.slice(0, sepIdx).trim(),
      slot: formatted.slice(sepIdx + 1).trim(),
    };
  }
  return { main: formatted, slot: "" };
}

const MAX_INCIDENCIA_MEDIA_FILES = 4;
const MAX_INCIDENCIA_VIDEO_BYTES = 15 * 1024 * 1024;

interface PendingIncidenciaMedia extends IncidenciaMediaAttachment {
  dataUrl: string;
}

function formatBytesShort(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function makeMediaId(): string {
  return `MED-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function processImageFile(file: File): Promise<PendingIncidenciaMedia> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo leer la imagen seleccionada."));
      el.src = objectUrl;
    });

    const renderResized = (maxSide: number, quality: number): string => {
      const ratio = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round((img.width || 1) * ratio));
      const h = Math.max(1, Math.round((img.height || 1) * ratio));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas no disponible");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL("image/jpeg", quality);
    };

    const dataUrl = renderResized(1600, 0.82);
    const thumbDataUrl = renderResized(160, 0.68);
    const approxBytes = Math.round((dataUrl.length * 3) / 4);

    return {
      mediaId: makeMediaId(),
      kind: "image",
      mimeType: "image/jpeg",
      fileName: file.name || "evidencia.jpg",
      sizeBytes: approxBytes,
      thumbDataUrl,
      dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function processVideoFile(file: File): Promise<PendingIncidenciaMedia> {
  if (file.size > MAX_INCIDENCIA_VIDEO_BYTES) {
    throw new Error(
      `El video "${file.name}" pesa ${formatBytesShort(file.size)} y supera el máximo de 15 MB.`
    );
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer el archivo de video."));
    reader.readAsDataURL(file);
  });

  if (!dataUrl.startsWith("data:video/")) {
    throw new Error("El archivo no es un video válido (use MP4, WebM o MOV).");
  }

  let thumbDataUrl: string | undefined;
  const objectUrl = URL.createObjectURL(file);
  try {
    thumbDataUrl = await new Promise<string | undefined>((resolve) => {
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "metadata";
      const timer = setTimeout(() => resolve(undefined), 1500);

      const cleanup = (val?: string) => {
        clearTimeout(timer);
        video.removeAttribute("src");
        video.load();
        resolve(val);
      };

      video.onloadeddata = () => {
        try {
          if (video.videoWidth > 0 && video.videoHeight > 0) {
            const ratio = Math.min(1, 160 / Math.max(video.videoWidth, video.videoHeight));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(video.videoWidth * ratio));
            canvas.height = Math.max(1, Math.round(video.videoHeight * ratio));
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              cleanup(canvas.toDataURL("image/jpeg", 0.65));
              return;
            }
          }
        } catch {
          // Fallback sin miniatura si el códec no permite extraer frame
        }
        cleanup(undefined);
      };
      video.onerror = () => cleanup(undefined);
      video.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  return {
    mediaId: makeMediaId(),
    kind: "video",
    mimeType: file.type || "video/mp4",
    fileName: file.name || "evidencia.mp4",
    sizeBytes: file.size,
    ...(thumbDataUrl ? { thumbDataUrl } : {}),
    dataUrl,
  };
}

export default function TecnicosDashboardPage() {
  const [montajes, setMontajes] = useState<OrdenMontajeReal[]>([]);
  const [selectedOrderForDetail, setSelectedOrderForDetail] = useState<OrdenMontajeReal | null>(null);
  const [selectedOrderForCert, setSelectedOrderForCert] = useState<OrdenMontajeReal | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  // Estados de interacción y notificaciones
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState(false);

  // Registro de fallo, cambio por fallo o ajuste técnico en componentes del montaje
  const [incCompKey, setIncCompKey] = useState<string>("0");
  const [incTipo, setIncTipo] = useState<TipoIncidenciaComponente>("CAMBIO_POR_FALLO");
  const [incDetalle, setIncDetalle] = useState("");
  const [incReemplazo, setIncReemplazo] = useState("");
  const [incActualizarPieza, setIncActualizarPieza] = useState(false);
  const [incNuevoSku, setIncNuevoSku] = useState("");
  const [incNuevoSerial, setIncNuevoSerial] = useState("");
  const [incForceIncompatible, setIncForceIncompatible] = useState(false);
  const [skuCatalog, setSkuCatalog] = useState<SkuCatalogItem[]>([]);
  const [incPendingMedia, setIncPendingMedia] = useState<PendingIncidenciaMedia[]>([]);
  const [isProcessingMedia, setIsProcessingMedia] = useState(false);
  const [mediaViewerState, setMediaViewerState] = useState<{
    attachment: IncidenciaMediaAttachment;
    dataUrl: string | null;
    loading: boolean;
  } | null>(null);
  const [isSavingIncidencia, setIsSavingIncidencia] = useState(false);
  const prevDetailIdRef = useRef<string | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  // Filtros interactivos
  const [searchTerm, setSearchTerm] = useState("");
  const [tipoServicioFilter, setTipoServicioFilter] = useState<"TODOS" | "Montaje" | "Expansion">("TODOS");
  const [estadoFilter, setEstadoFilter] = useState<EstadoQueueFilter>("TODOS");
  const [tecnicoFilter, setTecnicoFilter] = useState<string>("TODOS");
  const [vendedorFilter, setVendedorFilter] = useState<string>("TODOS");
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [expandedHistorySections, setExpandedHistorySections] = useState<Record<string, boolean>>({});
  const [thermalSettings, setThermalSettings] = useState<ThermalPrintSettings>(DEFAULT_THERMAL_PRINT_SETTINGS);
  const [showThermalConfig, setShowThermalConfig] = useState(false);
  const [overrideStickerType, setOverrideStickerType] = useState<"auto" | "nuevo" | "finalizado">("auto");
  const draftHydratedRef = useRef(false);

  // Carga reactiva de datos reales desde MySQL + LocalStorage y resincronización automática al enfocar ventana
  useEffect(() => {
    setThermalSettings(getStoredThermalPrintSettings());
    const active = getActiveUser();
    if (!active) return;

    const loadedMontajes = getStoredMontajes();
    setMontajes(loadedMontajes);
    setSkuCatalog(getStoredSkuCatalog());
    fetchSkuCatalogFromMySQL()
      .then((cat) => {
        if (Array.isArray(cat) && cat.length > 0) setSkuCatalog(cat);
      })
      .catch(() => {});

    const draft = loadWorkDraft<{
      searchTerm?: string;
      tipoServicioFilter?: "TODOS" | "Montaje" | "Expansion";
      estadoFilter?: EstadoQueueFilter;
      tecnicoFilter?: string;
      vendedorFilter?: string;
      detailOrderId?: string | null;
      certOrderId?: string | null;
      incCompKey?: string;
      incTipo?: TipoIncidenciaComponente;
      incDetalle?: string;
      incReemplazo?: string;
      incActualizarPieza?: boolean;
      incNuevoSku?: string;
      incNuevoSerial?: string;
    }>("tecnicos_workspace");

    if (draft) {
      if (typeof draft.searchTerm === "string") setSearchTerm(draft.searchTerm);
      if (draft.tipoServicioFilter) setTipoServicioFilter(draft.tipoServicioFilter);
      if (draft.estadoFilter) setEstadoFilter(draft.estadoFilter);
      if (draft.tecnicoFilter) setTecnicoFilter(draft.tecnicoFilter);
      if (draft.vendedorFilter) setVendedorFilter(draft.vendedorFilter);
      if (draft.detailOrderId) {
        prevDetailIdRef.current = draft.detailOrderId;
        const ord = loadedMontajes.find((m) => m.id === draft.detailOrderId);
        if (ord) setSelectedOrderForDetail(ord);
      }
      if (draft.certOrderId) {
        const ord = loadedMontajes.find((m) => m.id === draft.certOrderId);
        if (ord) setSelectedOrderForCert(ord);
      }
      if (typeof draft.incCompKey === "string") setIncCompKey(draft.incCompKey);
      if (draft.incTipo) setIncTipo(draft.incTipo);
      if (typeof draft.incDetalle === "string") setIncDetalle(draft.incDetalle);
      if (typeof draft.incReemplazo === "string") setIncReemplazo(draft.incReemplazo);
      if (typeof draft.incActualizarPieza === "boolean") {
        setIncActualizarPieza(draft.incActualizarPieza);
      }
      if (typeof draft.incNuevoSku === "string") setIncNuevoSku(draft.incNuevoSku);
      if (typeof draft.incNuevoSerial === "string") setIncNuevoSerial(draft.incNuevoSerial);
    }
    draftHydratedRef.current = true;

    const pendingWarning = consumeCloudSyncWarning();
    if (pendingWarning) {
      showToast(pendingWarning);
    }

    fetchMontajesFromMySQL({ throwOnError: true })
      .then((dbData) => {
        if (dbData && dbData.length > 0) {
          setMontajes(dbData);
        }
      })
      .catch((err) => {
        if (!pendingWarning) {
          showToast(
            err instanceof Error
              ? err.message
              : "No se pudo sincronizar montajes con MySQL en la nube."
          );
        }
      });

    const handleWindowFocus = () => {
      fetchMontajesFromMySQL().then((dbData) => {
        if (dbData && dbData.length > 0) {
          setMontajes(dbData);
        }
      });
    };

    window.addEventListener("focus", handleWindowFocus);
    return () => window.removeEventListener("focus", handleWindowFocus);
  }, []);

  // Sincronización en vivo: si otro usuario guarda cambios, se recargan las órdenes al instante
  useLiveDataSync(async () => {
    const dbData = await fetchMontajesFromMySQL().catch(() => null);
    if (!dbData || dbData.length === 0) return;
    setMontajes(dbData);
    setSelectedOrderForDetail((prev) =>
      prev ? dbData.find((m) => m.id === prev.id) || prev : prev
    );
    setSelectedOrderForCert((prev) =>
      prev ? dbData.find((m) => m.id === prev.id) || prev : prev
    );
  }, "montajes");

  const buildTecnicosDraft = () => ({
    searchTerm,
    tipoServicioFilter,
    estadoFilter,
    tecnicoFilter,
    vendedorFilter,
    detailOrderId: selectedOrderForDetail?.id || null,
    certOrderId: selectedOrderForCert?.id || null,
    incCompKey,
    incTipo,
    incDetalle,
    incReemplazo,
    incActualizarPieza,
    incNuevoSku,
    incNuevoSerial,
  });

  useEffect(() => {
    if (!draftHydratedRef.current) return;
    saveWorkDraft("tecnicos_workspace", buildTecnicosDraft());
  }, [
    searchTerm,
    tipoServicioFilter,
    estadoFilter,
    tecnicoFilter,
    vendedorFilter,
    selectedOrderForDetail,
    selectedOrderForCert,
    incCompKey,
    incTipo,
    incDetalle,
    incReemplazo,
    incActualizarPieza,
    incNuevoSku,
    incNuevoSerial,
  ]);

  useFlushDraftBeforeLogout(() => {
    if (draftHydratedRef.current) {
      saveWorkDraft("tecnicos_workspace", buildTecnicosDraft());
    }
  });

  useEffect(() => {
    if (!draftHydratedRef.current) return;
    const nextId = selectedOrderForDetail?.id || null;
    if (nextId !== prevDetailIdRef.current) {
      prevDetailIdRef.current = nextId;
      if (nextId && selectedOrderForDetail) {
        setIncCompKey(selectedOrderForDetail.componentes.length > 0 ? "0" : "GENERAL");
        setIncTipo("CAMBIO_POR_FALLO");
        setIncDetalle("");
        setIncReemplazo("");
        setIncActualizarPieza(false);
        setIncNuevoSku("");
        setIncNuevoSerial("");
        setIncForceIncompatible(false);
        setIncPendingMedia([]);
      }
    }
  }, [selectedOrderForDetail]);

  useEffect(() => {
    setIncForceIncompatible(false);
  }, [incCompKey, incTipo, incReemplazo, incNuevoSku]);

  // Mapa unificado de SKUs conocidos (Catálogo Oficial + MySQL catalogo_sku + Órdenes de taller)
  const catalogLookup = useMemo<CatalogSkuLookupMap>(() => {
    const map: CatalogSkuLookupMap = new Map();
    for (const item of CATALOGO_PRESUPUESTO_OFICIAL) {
      if (item.sku && item.descripcion) {
        map.set(item.sku.trim().toLowerCase(), {
          descripcion: item.descripcion,
          categoria: item.categoria,
        });
      }
    }
    for (const item of skuCatalog) {
      if (item.sku && item.descripcion) {
        map.set(item.sku.trim().toLowerCase(), {
          descripcion: item.descripcion,
          categoria: item.categoria,
        });
      }
    }
    for (const ord of montajes) {
      for (const c of ord.componentes || []) {
        if (c.sku && c.descripcion && !map.has(c.sku.trim().toLowerCase())) {
          map.set(c.sku.trim().toLowerCase(), {
            descripcion: c.descripcion,
            categoria: c.categoria,
          });
        }
      }
    }
    return map;
  }, [skuCatalog, montajes]);

  // Evaluación del Escudo de Compatibilidad sobre la orden seleccionada + incidencias guardadas + borrador actual
  const detailCompatibilityBundle = useMemo(() => {
    if (!selectedOrderForDetail || selectedOrderForDetail.tipo_servicio !== "Montaje") {
      return null;
    }

    const savedIncs = selectedOrderForDetail.incidenciasComponentes || [];
    const savedConflictsMap = new Map<string, EvaluacionCambioIncidencia>();
    let runningComponents = selectedOrderForDetail.componentes.map((c) => ({ ...c }));

    for (const inc of savedIncs) {
      if (!inc) continue;
      if (isIncidenciaConReemplazo(inc.tipo)) {
        const evalRes = evaluarCambioComponenteEnOrden({
          componentesPrevios: runningComponents,
          compIndex: -1,
          origComp: inc.descripcionComponente
            ? {
                sku: inc.sku || "",
                descripcion: inc.descripcionComponente,
                seriales: "N/A",
                categoria: (inc.categoria as ComponenteMontaje["categoria"]) || "OTROS",
              }
            : null,
          categoriaFallback: inc.categoria,
          reemplazoText: inc.reemplazo,
          nuevoSku: inc.nuevoSku,
          nuevoSerial: inc.nuevoSerial,
          catalogLookup,
        });
        savedConflictsMap.set(inc.id, evalRes);

        if (evalRes.resolvedReplacement) {
          const stepBuild = buildEffectiveOrderComponents(runningComponents, [inc], catalogLookup);
          runningComponents = stepBuild.components;
        }
      }
    }

    const effectiveBuild = buildEffectiveOrderComponents(
      selectedOrderForDetail.componentes,
      savedIncs,
      catalogLookup
    );
    const effectiveEnriched = effectiveBuild.components.map((c) => enriquecerComponente(c));
    const effectiveResult = verificarCompatibilidadPC(effectiveEnriched);

    const allowsDraftReplacement = isIncidenciaConReemplazo(incTipo);
    const hasDraftInput = Boolean(incReemplazo.trim() || incNuevoSku.trim());
    const draftCompIdx = incCompKey === "GENERAL" ? -1 : parseInt(incCompKey, 10);
    const draftOrigComp =
      draftCompIdx >= 0 && draftCompIdx < effectiveBuild.components.length
        ? effectiveBuild.components[draftCompIdx]
        : draftCompIdx >= 0 && draftCompIdx < selectedOrderForDetail.componentes.length
        ? selectedOrderForDetail.componentes[draftCompIdx]
        : null;

    const draftEval =
      allowsDraftReplacement && hasDraftInput
        ? evaluarCambioComponenteEnOrden({
            componentesPrevios: effectiveBuild.components,
            compIndex: draftCompIdx,
            origComp: draftOrigComp,
            categoriaFallback: draftOrigComp?.categoria || "OTROS",
            reemplazoText: incReemplazo,
            nuevoSku: incNuevoSku,
            nuevoSerial: incNuevoSerial,
            catalogLookup,
          })
        : null;

    const matchedNewSkuEntry = incNuevoSku.trim()
      ? catalogLookup.get(incNuevoSku.trim().toLowerCase()) || null
      : null;

    const targetSuggestCat = draftOrigComp?.categoria;
    const replacementSuggestions: Array<{ sku: string; descripcion: string; categoria: string }> = [];
    const seenDescs = new Set<string>();
    for (const [skuKey, val] of catalogLookup.entries()) {
      if (val.categoria === "NOTEBOOK") continue;
      if (targetSuggestCat && targetSuggestCat !== "OTROS" && val.categoria !== targetSuggestCat) {
        continue;
      }
      const normDesc = val.descripcion.trim().toUpperCase();
      if (seenDescs.has(normDesc)) continue;
      seenDescs.add(normDesc);
      replacementSuggestions.push({
        sku: skuKey.toUpperCase(),
        descripcion: val.descripcion,
        categoria: val.categoria,
      });
      if (replacementSuggestions.length >= 60) break;
    }

    return {
      effectiveBuild,
      effectiveEnriched,
      effectiveResult,
      savedConflictsMap,
      draftEval,
      matchedNewSkuEntry,
      replacementSuggestions,
    };
  }, [
    selectedOrderForDetail,
    catalogLookup,
    incTipo,
    incCompKey,
    incReemplazo,
    incNuevoSku,
    incNuevoSerial,
  ]);

  const countOrderIncidenciaConflicts = (order: OrdenMontajeReal): number => {
    if (order.tipo_servicio !== "Montaje") return 0;
    const incs = order.incidenciasComponentes;
    if (!incs || incs.length === 0) return 0;
    let running = order.componentes.map((c) => ({ ...c }));
    let totalConflictErrors = 0;
    for (const inc of incs) {
      if (!inc || !isIncidenciaConReemplazo(inc.tipo)) continue;
      const ev = evaluarCambioComponenteEnOrden({
        componentesPrevios: running,
        compIndex: -1,
        origComp: inc.descripcionComponente
          ? {
              sku: inc.sku || "",
              descripcion: inc.descripcionComponente,
              seriales: "N/A",
              categoria: (inc.categoria as ComponenteMontaje["categoria"]) || "OTROS",
            }
          : null,
        categoriaFallback: inc.categoria,
        reemplazoText: inc.reemplazo,
        nuevoSku: inc.nuevoSku,
        nuevoSerial: inc.nuevoSerial,
        catalogLookup,
      });
      totalConflictErrors += ev.erroresDelCambio.length;
      if (ev.resolvedReplacement) {
        running = buildEffectiveOrderComponents(running, [inc], catalogLookup).components;
      }
    }
    return totalConflictErrors;
  };

  useEffect(() => {
    if (selectedOrderForDetail) {
      const fresh = montajes.find((m) => m.id === selectedOrderForDetail.id);
      if (fresh && fresh !== selectedOrderForDetail) {
        setSelectedOrderForDetail(fresh);
      }
    }
    if (selectedOrderForCert) {
      const freshCert = montajes.find((m) => m.id === selectedOrderForCert.id);
      if (freshCert && freshCert !== selectedOrderForCert) {
        setSelectedOrderForCert(freshCert);
      }
    }
  }, [montajes, selectedOrderForDetail, selectedOrderForCert]);

  // Activar clase compacta de impresión térmica 80mm mientras está abierto el modal de sticker
  useEffect(() => {
    if (selectedOrderForCert) {
      document.body.classList.add("thermal-80mm-print");
      setOverrideStickerType("auto");
    } else {
      document.body.classList.remove("thermal-80mm-print");
    }
    return () => {
      document.body.classList.remove("thermal-80mm-print");
    };
  }, [selectedOrderForCert]);

  const showToast = (msg: string) => {
    setNotification(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const duration = msg.length > 70 ? 7000 : 4000;
    toastTimerRef.current = setTimeout(() => setNotification(null), duration);
  };

  // Enviar ficha completa o novedad compacta (si tiene fallos/cambios/ajustes) al grupo de WhatsApp
  const handleSendOrderToWhatsApp = async (
    order: OrdenMontajeReal,
    specificIncidencia?: IncidenciaComponenteMontaje
  ) => {
    setIsSendingWhatsApp(true);
    try {
      const incidenciasActivas = specificIncidencia
        ? [specificIncidencia]
        : (order.incidenciasComponentes || []).filter(
            (inc) => inc && inc.detalle?.trim()
          );

      const isIncidenciaMessage = incidenciasActivas.length > 0;
      const mediaIds = isIncidenciaMessage
        ? Array.from(
            new Set(
              incidenciasActivas.flatMap((inc) =>
                (inc.media || []).map((m) => m.mediaId).filter(Boolean)
              )
            )
          ).slice(0, 4)
        : [];
      const msg = isIncidenciaMessage
        ? formatMontajeIncidenciasWhatsAppMessage({
            cliente: order.cliente,
            nro_reg: order.nro_reg,
            vendedor: order.vendedor,
            canal: order.canal,
            tecnico: order.tecnico,
            incidenciasComponentes: incidenciasActivas,
          })
        : formatMontajeWhatsAppMessage({
            cliente: order.cliente,
            nro_reg: order.nro_reg,
            vendedor: order.vendedor,
            canal: order.canal,
            tipo_servicio: order.tipo_servicio,
            cantidadEquipos: order.cantidadEquipos || 1,
            tecnico: order.tecnico,
            prioridad: order.prioridad,
            fecha_facturacion: order.fecha_facturacion,
            fecha_montaje: order.fecha_montaje,
            facturasAdicionales: order.facturasAdicionales,
            componentes: order.componentes || [],
            observaciones: getRealObservaciones(order.observaciones) || undefined,
          });

      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: "MONTAJES",
          to: MONTAJES_WHATSAPP_GROUP_ID,
          body: msg,
          ...(mediaIds.length > 0 ? { mediaIds } : {}),
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        showToast(
          isIncidenciaMessage
            ? `Novedad de la orden #${order.id} enviada al grupo de WhatsApp (${MONTAJES_WHATSAPP_GROUP_ID}).`
            : `Aviso de la orden #${order.id} enviado al grupo de WhatsApp (${MONTAJES_WHATSAPP_GROUP_ID}).`
        );
      } else {
        showToast(
          `No se pudo enviar al grupo WhatsApp: ${json?.error || `HTTP ${res.status}`}`
        );
      }
    } catch {
      showToast("Error de red al conectar con el envío de WhatsApp.");
    } finally {
      setIsSendingWhatsApp(false);
    }
  };

  const handleAdvanceStage = (id: string) => {
    const current = montajes.find((m) => m.id === id);
    if (!current) return;

    let nextEtapa: "PENDIENTE_PIEZAS" | "ARMADO_MECANICO" | "ESTRES_TERMICO" | "LISTO_ENTREGA" = "ARMADO_MECANICO";
    let nextProgreso = 50;

    if (current.etapa === "PENDIENTE_PIEZAS") {
      nextEtapa = "ARMADO_MECANICO";
      nextProgreso = 60;
    } else if (current.etapa === "ARMADO_MECANICO") {
      nextEtapa = "ESTRES_TERMICO";
      nextProgreso = 85;
    } else if (current.etapa === "ESTRES_TERMICO") {
      nextEtapa = "LISTO_ENTREGA";
      nextProgreso = 100;
    }

    const updated = updateMontajeStage(id, nextEtapa, nextProgreso);
    setMontajes(updated);
    showToast(`Orden ${id} avanzada a etapa: ${nextEtapa}`);
  };

  const deliveringIdsRef = useRef<Set<string>>(new Set());

  const handleEntregar = async (id: string) => {
    if (deliveringIdsRef.current.has(id)) return;
    deliveringIdsRef.current.add(id);

    const targetOrder =
      montajes.find((m) => m.id === id) ||
      (selectedOrderForDetail?.id === id ? selectedOrderForDetail : null);

    const updated = updateMontajeEstado(id, "Entregado");
    setMontajes(updated);
    if (selectedOrderForDetail && selectedOrderForDetail.id === id) {
      setSelectedOrderForDetail((prev) =>
        prev
          ? {
              ...prev,
              estado: "Entregado",
              etapa: "LISTO_ENTREGA",
              progreso: 100,
            }
          : null
      );
    }

    if (!targetOrder) {
      deliveringIdsRef.current.delete(id);
      showToast(`Orden #${id} entregada con éxito.`);
      return;
    }

    showToast(`Orden #${id} finalizada. Enviando aviso de Listo para retiro al grupo de Montajes...`);

    try {
      const msg = formatMontajeListoRetiroWhatsAppMessage({
        cliente: targetOrder.cliente,
        nro_reg: targetOrder.nro_reg,
        vendedor: targetOrder.vendedor,
        canal: targetOrder.canal,
        tipo_servicio: targetOrder.tipo_servicio,
        cantidadEquipos: targetOrder.cantidadEquipos || 1,
        tecnico: targetOrder.tecnico,
        facturasAdicionales: targetOrder.facturasAdicionales,
      });

      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: "MONTAJES",
          to: MONTAJES_WHATSAPP_GROUP_ID,
          body: msg,
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        showToast(
          `✅ Orden #${id} lista para retiro y notificada al grupo de Montajes.`
        );
      } else {
        showToast(
          `Orden #${id} marcada como entregada, pero no se pudo notificar por WhatsApp: ${json?.error || `HTTP ${res.status}`}`
        );
      }
    } catch {
      showToast(
        `Orden #${id} marcada como entregada, pero falló la conexión al enviar el aviso de WhatsApp.`
      );
    } finally {
      deliveringIdsRef.current.delete(id);
    }
  };

  const handleResetData = () => {
    if (confirm("¿Desea restablecer las órdenes a los registros reales de la tabla de montajes y expansiones?")) {
      const reset = resetMontajes();
      setMontajes(reset);
      showToast("Datos de montajes restablecidos a los registros originales.");
    }
  };

  const handleAssignTecnico = (id: string, tecnico: string) => {
    const updated = updateMontajeTecnico(id, tecnico);
    setMontajes(updated);
    showToast(`Orden ${id} asignada a ${tecnico}`);
  };

  const handleAttachMediaFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const remaining = MAX_INCIDENCIA_MEDIA_FILES - incPendingMedia.length;
    if (remaining <= 0) {
      showToast(`Máximo ${MAX_INCIDENCIA_MEDIA_FILES} fotos o videos por incidencia.`);
      return;
    }

    setIsProcessingMedia(true);
    try {
      const processed: PendingIncidenciaMedia[] = [];
      for (const file of incoming.slice(0, remaining)) {
        try {
          if (file.type.startsWith("image/")) {
            const item = await processImageFile(file);
            cacheIncidenciaMediaDataUrl(item.mediaId, item.dataUrl);
            processed.push(item);
          } else if (file.type.startsWith("video/")) {
            const item = await processVideoFile(file);
            cacheIncidenciaMediaDataUrl(item.mediaId, item.dataUrl);
            processed.push(item);
          } else {
            showToast(`Formato no soportado (${file.name}). Solo imágenes o videos MP4/WebM/MOV.`);
          }
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : `No se pudo procesar ${file.name}.`
          );
        }
      }
      if (processed.length > 0) {
        setIncPendingMedia((prev) =>
          [...prev, ...processed].slice(0, MAX_INCIDENCIA_MEDIA_FILES)
        );
      }
    } finally {
      setIsProcessingMedia(false);
    }
  };

  const handleOpenMediaViewer = async (attachment: IncidenciaMediaAttachment) => {
    setMediaViewerState({ attachment, dataUrl: null, loading: true });
    const dataUrl = await fetchIncidenciaMediaDataUrl(attachment.mediaId);
    setMediaViewerState({ attachment, dataUrl, loading: false });
  };

  const handleRegistrarIncidencia = async () => {
    if (!selectedOrderForDetail) return;
    const detalleInline = formatInlineText(incDetalle);
    if (!detalleInline) {
      showToast("Describa brevemente la falla detectada o qué se hizo para que funcione.");
      return;
    }

    const compIdx = incCompKey === "GENERAL" ? -1 : parseInt(incCompKey, 10);
    const comp =
      compIdx >= 0 && compIdx < selectedOrderForDetail.componentes.length
        ? selectedOrderForDetail.componentes[compIdx]
        : null;

    let updatedComponentes: ComponenteMontaje[] | undefined;
    const allowsReplacement = isIncidenciaConReemplazo(incTipo);
    if (
      allowsReplacement &&
      detailCompatibilityBundle?.draftEval &&
      detailCompatibilityBundle.draftEval.erroresDelCambio.length > 0 &&
      !incForceIncompatible
    ) {
      showToast(
        "Incompatibilidad crítica detectada en la pieza de reemplazo. Corrija el modelo o marque la confirmación técnica para guardar."
      );
      return;
    }

    const nuevoSkuClean = incNuevoSku.trim();
    const nuevoSerialClean = incNuevoSerial.trim();
    if (comp && allowsReplacement && incActualizarPieza && (nuevoSkuClean || nuevoSerialClean)) {
      updatedComponentes = selectedOrderForDetail.componentes.map((c, idx) =>
        idx === compIdx
          ? {
              ...c,
              sku: nuevoSkuClean || c.sku,
              seriales: nuevoSerialClean || c.seriales,
            }
          : c
      );
    }

    const now = new Date();
    const fechaStr = `${now.toLocaleDateString("es-PY", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })} ${now.toLocaleTimeString("es-PY", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })}`;

    setIsSavingIncidencia(true);
    try {
      let mediaMeta: IncidenciaMediaAttachment[] | undefined;
      if (incPendingMedia.length > 0) {
        const uploadedMeta: IncidenciaMediaAttachment[] = [];
        for (const item of incPendingMedia) {
          const ok = await uploadIncidenciaMediaAsync({
            ...item,
            orderId: selectedOrderForDetail.id,
          });
          if (!ok) {
            showToast(
              `No se pudo guardar "${item.fileName}" en MySQL. Verifique la conexión e intente nuevamente.`
            );
            return;
          }
          uploadedMeta.push({
            mediaId: item.mediaId,
            kind: item.kind,
            mimeType: item.mimeType,
            fileName: item.fileName,
            sizeBytes: item.sizeBytes,
            ...(item.thumbDataUrl ? { thumbDataUrl: item.thumbDataUrl } : {}),
          });
        }
        mediaMeta = uploadedMeta;
      }

      const nuevaIncidencia: IncidenciaComponenteMontaje = {
        id: `INC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sku: comp?.sku || "",
        categoria: comp?.categoria || "OTROS",
        descripcionComponente: comp?.descripcion || "Componente general del equipo",
        tipo: incTipo,
        detalle: detalleInline,
        ...(allowsReplacement && formatInlineText(incReemplazo)
          ? { reemplazo: formatInlineText(incReemplazo) }
          : {}),
        ...(allowsReplacement && nuevoSkuClean ? { nuevoSku: nuevoSkuClean } : {}),
        ...(allowsReplacement && nuevoSerialClean ? { nuevoSerial: nuevoSerialClean } : {}),
        ...(mediaMeta && mediaMeta.length > 0 ? { media: mediaMeta } : {}),
        fecha: fechaStr,
        tecnico:
          selectedOrderForDetail.tecnico && selectedOrderForDetail.tecnico !== "Sin Asignar"
            ? selectedOrderForDetail.tecnico
            : undefined,
      };

      const nextIncidencias = [
        ...(selectedOrderForDetail.incidenciasComponentes || []),
        nuevaIncidencia,
      ];

      const updated = await updateMontajeIncidenciasAsync(
        selectedOrderForDetail.id,
        nextIncidencias,
        updatedComponentes
      );
      setMontajes(updated);
      const syncedOrd = updated.find((m) => m.id === selectedOrderForDetail.id);
      if (syncedOrd) setSelectedOrderForDetail(syncedOrd);
      setIncDetalle("");
      setIncReemplazo("");
      setIncActualizarPieza(false);
      setIncNuevoSku("");
      setIncNuevoSerial("");
      setIncForceIncompatible(false);
      setIncPendingMedia([]);
      showToast("Incidencia técnica guardada en la orden.");
    } finally {
      setIsSavingIncidencia(false);
    }
  };

  const handleEliminarIncidencia = async (orderId: string, incId: string) => {
    const target = montajes.find((m) => m.id === orderId) || selectedOrderForDetail;
    if (!target) return;
    const removedItem = (target.incidenciasComponentes || []).find(
      (item) => item.id === incId
    );
    const mediaIdsToDelete = (removedItem?.media || [])
      .map((m) => m.mediaId)
      .filter(Boolean);
    const nextIncidencias = (target.incidenciasComponentes || []).filter(
      (item) => item.id !== incId
    );
    setIsSavingIncidencia(true);
    try {
      const updated = await updateMontajeIncidenciasAsync(orderId, nextIncidencias);
      setMontajes(updated);
      const syncedOrd = updated.find((m) => m.id === orderId);
      if (syncedOrd) setSelectedOrderForDetail(syncedOrd);
      if (mediaIdsToDelete.length > 0) {
        void deleteIncidenciaMediaAsync(mediaIdsToDelete);
      }
      showToast("Incidencia eliminada de la orden.");
    } finally {
      setIsSavingIncidencia(false);
    }
  };

  // Resumen inteligente y limpio del hardware
  const getHardwareSummary = (m: OrdenMontajeReal) => {
    if (m.tipo_servicio === "Expansion") {
      const nbComp = m.componentes.find((c) => c.categoria === "NOTEBOOK");
      const nb = nbComp
        ? formatearNombreComponenteBasico(nbComp.descripcion, nbComp.categoria)
        : "Notebook";
      const upgrades = m.componentes
        .filter((c) => c.categoria === "RAM" || c.categoria === "ALMACENAMIENTO")
        .map((c) => formatearNombreComponenteBasico(c.descripcion, c.categoria))
        .filter(Boolean);
      return `${nb} → Expansión: ${upgrades.join(" + ") || "Hardware adicional"}`;
    }

    const pickClean = (cat: ComponenteMontaje["categoria"]) => {
      const found = m.componentes.find((c) => c.categoria === cat);
      return found ? formatearNombreComponenteBasico(found.descripcion, found.categoria) : "";
    };
    const parts = [
      pickClean("PROCESADOR"),
      pickClean("GPU"),
      pickClean("PLACA_MADRE"),
      pickClean("GABINETE"),
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(" · ") : m.observaciones;
  };

  // Lista dinámica de técnicos (incluye técnicos oficiales y nuevos agregados)
  const listaTecnicos = useMemo(() => {
    const fromStorage = getStoredTecnicos();
    const set = new Set<string>(fromStorage);
    montajes.forEach((m) => {
      if (m.tecnico && m.tecnico !== "Sin Asignar") {
        set.add(m.tecnico.trim());
      }
    });
    return Array.from(set);
  }, [montajes]);

  // Métricas avanzadas basadas estrictamente en la tabla real montaje.csv
  const metrics = useMemo(() => {
    const totalOrdenes = montajes.length;
    const montajesPC = montajes.filter((m) => m.tipo_servicio === "Montaje");
    const expansionesNB = montajes.filter((m) => m.tipo_servicio === "Expansion");
    
    // Total de equipos completos ensamblados (sumando los clientes con 2 equipos)
    const totalEquiposMontados = montajesPC.reduce((acc, m) => acc + (m.cantidadEquipos || 1), 0);
    const clientesConLote = montajesPC.filter((m) => m.cantidadEquipos > 1).length;

    // Ranking de Vendedores Reales desde montaje.csv
    const vendMap: Record<string, { ordenes: number; montajes: number; expansiones: number }> = {};
    montajes.forEach((m) => {
      const v = m.vendedor?.trim() || "Salón CDE";
      if (!vendMap[v]) {
        vendMap[v] = { ordenes: 0, montajes: 0, expansiones: 0 };
      }
      vendMap[v].ordenes += 1;
      if (m.tipo_servicio === "Montaje") {
        vendMap[v].montajes += 1;
      } else {
        vendMap[v].expansiones += 1;
      }
    });

    const rankingVendedores = Object.entries(vendMap)
      .map(([nombre, data]) => ({ nombre, ...data }))
      .sort((a, b) => b.ordenes - a.ordenes);

    // Carga por técnico asignado en el portal operativo
    const cargaPorTecnico = listaTecnicos.map((tNombre) => {
      const asignadas = montajes.filter((m) => m.tecnico === tNombre);
      const montajesCount = asignadas.filter((m) => m.tipo_servicio === "Montaje").length;
      const expansionesCount = asignadas.filter((m) => m.tipo_servicio === "Expansion").length;
      return {
        nombre: tNombre,
        total: asignadas.length,
        montajes: montajesCount,
        expansiones: expansionesCount
      };
    });

    const totalAsignadasPortal = cargaPorTecnico.reduce((acc, t) => acc + t.total, 0);
    const sinAsignarCount = montajes.filter((m) => !m.tecnico || m.tecnico === "Sin Asignar").length;

    // Canales de Venta (4 secciones)
    const canalTienda = montajes.filter((m) => m.canal === "Tienda").length;
    const canalEcommerce = montajes.filter((m) => m.canal === "Ecommerce - Web").length;
    const canalEmpresas = montajes.filter(
      (m) => m.canal === "Empresas - Corporativo" || m.canal === "Empresas / Coorporativo"
    ).length;
    const canalSacWhatsapp = montajes.filter(
      (m) => m.canal === "SAC - ATCN WhatsApp"
    ).length;

    return {
      totalOrdenes,
      totalMontajesOrdenes: montajesPC.length,
      totalEquiposMontados,
      clientesConLote,
      totalExpansiones: expansionesNB.length,
      rankingVendedores,
      totalVendedores: rankingVendedores.length,
      cargaPorTecnico,
      totalAsignadasPortal,
      sinAsignarCount,
      canales: { canalTienda, canalEcommerce, canalEmpresas, canalSacWhatsapp }
    };
  }, [montajes]);

  // Lista de vendedores únicos
  const listaVendedores = useMemo(() => {
    const set = new Set<string>();
    montajes.forEach((m) => {
      if (m.vendedor) set.add(m.vendedor.trim());
    });
    return Array.from(set).sort();
  }, [montajes]);

  // Opciones CleanSelect para filtros
  const servicioOptions: CleanSelectOption[] = useMemo(() => [
    { value: "TODOS", label: `Todos los Servicios (${montajes.length})` },
    { value: "Montaje", label: `Montaje de PC Completa (${metrics.totalMontajesOrdenes})` },
    { value: "Expansion", label: `Expansión / Notebook (${metrics.totalExpansiones})` },
  ], [montajes.length, metrics.totalMontajesOrdenes, metrics.totalExpansiones]);

  const tecnicoFilterOptions: CleanSelectOption[] = useMemo(() => [
    { value: "TODOS", label: "Todos los Técnicos" },
    { value: "Sin Asignar", label: `Sin Asignar (${metrics.sinAsignarCount})` },
    ...listaTecnicos.map((t) => ({ value: t, label: t })),
  ], [metrics.sinAsignarCount, listaTecnicos]);

  const vendedorFilterOptions: CleanSelectOption[] = useMemo(() => [
    { value: "TODOS", label: "Todos los Vendedores" },
    ...listaVendedores.map((v) => ({ value: v, label: v })),
  ], [listaVendedores]);

  // Filtrado base (buscador, servicio, técnico, vendedor) ordenado por más recientes primero
  const preEstadoFiltered = useMemo(() => {
    const filtered = montajes.filter((m) => {
      const matchSearch =
        !searchTerm ||
        m.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.nro_reg.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (m.facturasAdicionales || []).some((f) =>
          f.nro_reg.toLowerCase().includes(searchTerm.toLowerCase())
        ) ||
        m.cliente.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.vendedor.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (m.tecnico && m.tecnico.toLowerCase().includes(searchTerm.toLowerCase())) ||
        m.componentes.some(
          (c) =>
            c.descripcion.toLowerCase().includes(searchTerm.toLowerCase()) ||
            c.sku.includes(searchTerm)
        );

      const matchTipo = tipoServicioFilter === "TODOS" || m.tipo_servicio === tipoServicioFilter;
      const matchTecnico =
        tecnicoFilter === "TODOS" ||
        (tecnicoFilter === "Sin Asignar"
          ? !m.tecnico || m.tecnico === "Sin Asignar"
          : m.tecnico === tecnicoFilter);
      const matchVendedor = vendedorFilter === "TODOS" || m.vendedor === vendedorFilter;

      return matchSearch && matchTipo && matchTecnico && matchVendedor;
    });

    return [...filtered].sort(compareOrdersByRecencyDesc);
  }, [montajes, searchTerm, tipoServicioFilter, tecnicoFilter, vendedorFilter]);

  const estadoCounts = useMemo(() => {
    let enProceso = 0;
    let listoRetiro = 0;
    let entregado = 0;
    for (const m of preEstadoFiltered) {
      if (isOrderDelivered(m)) entregado++;
      else if (isOrderReadyForPickup(m)) listoRetiro++;
      else enProceso++;
    }
    return {
      todos: preEstadoFiltered.length,
      enProceso,
      listoRetiro,
      entregado,
    };
  }, [preEstadoFiltered]);

  const filteredMontajes = useMemo(() => {
    if (estadoFilter === "TODOS") return preEstadoFiltered;
    if (estadoFilter === "EN_PROCESO") return preEstadoFiltered.filter(isOrderActivelyInProcess);
    if (estadoFilter === "LISTO_RETIRO") return preEstadoFiltered.filter(isOrderReadyForPickup);
    return preEstadoFiltered.filter(isOrderDelivered);
  }, [preEstadoFiltered, estadoFilter]);

  const classifiedSections = useMemo(() => {
    const montajesActivos: OrdenMontajeReal[] = [];
    const expansionesActivas: OrdenMontajeReal[] = [];
    const montajesEntregados: OrdenMontajeReal[] = [];
    const expansionesEntregadas: OrdenMontajeReal[] = [];

    for (const m of filteredMontajes) {
      const delivered = isOrderDelivered(m);
      if (m.tipo_servicio === "Expansion") {
        if (delivered) expansionesEntregadas.push(m);
        else expansionesActivas.push(m);
      } else {
        if (delivered) montajesEntregados.push(m);
        else montajesActivos.push(m);
      }
    }

    return {
      montajesActivos,
      expansionesActivas,
      montajesEntregados,
      expansionesEntregadas,
    };
  }, [filteredMontajes]);

  const hasActiveFilters = Boolean(
    searchTerm ||
      tipoServicioFilter !== "TODOS" ||
      estadoFilter !== "TODOS" ||
      tecnicoFilter !== "TODOS" ||
      vendedorFilter !== "TODOS"
  );

  const handleClearFilters = () => {
    setSearchTerm("");
    setTipoServicioFilter("TODOS");
    setEstadoFilter("TODOS");
    setTecnicoFilter("TODOS");
    setVendedorFilter("TODOS");
  };

  const toggleSectionCollapse = (key: string) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleHistoryExpand = (key: string) => {
    setExpandedHistorySections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const updateThermalSetting = <K extends keyof ThermalPrintSettings>(
    key: K,
    value: ThermalPrintSettings[K]
  ) => {
    setThermalSettings((prev) => saveThermalPrintSettings({ ...prev, [key]: value }));
  };

  const activeThermalMeta = THERMAL_PROFILE_META[thermalSettings.paperProfile];
  const activeThermalContentMm = getThermalEffectiveContentMm(thermalSettings);

  // Detección inteligente de estado: Nuevo Ingreso vs Montaje Finalizado
  const isOrderFinalizado = selectedOrderForCert
    ? selectedOrderForCert.estado === "Entregado" ||
      selectedOrderForCert.estado === "Rev. Cerrado" ||
      selectedOrderForCert.etapa === "LISTO_ENTREGA" ||
      (Number(selectedOrderForCert.progreso) || 0) >= 100
    : false;

  const isExpansion = selectedOrderForCert?.tipo_servicio === "Expansion";

  const effectiveIsFinalizado =
    overrideStickerType === "auto"
      ? isOrderFinalizado
      : overrideStickerType === "finalizado";

  const stickerHeaderTitle = effectiveIsFinalizado
    ? (isExpansion ? "Expansión Finalizada" : "Montaje Finalizado")
    : (isExpansion ? "Nueva Expansión" : "Nuevo Montaje");

  const stickerObservaciones = selectedOrderForCert
    ? getRealObservaciones(selectedOrderForCert.observaciones)
    : null;
  const detailObservaciones = selectedOrderForDetail
    ? getRealObservaciones(selectedOrderForDetail.observaciones)
    : null;

  return (
    <AuthGuard requiredModule="montajes">
      <main className="min-h-dvh bg-[#FAF6EE] text-[#111111] py-4 sm:py-6 lg:py-8 2xl:py-10 px-3 sm:px-5 lg:px-7 2xl:px-10 print:min-h-0 print:bg-white print:p-0">
      <div className="w-full max-w-[1680px] 3xl:max-w-[2200px] 4xl:max-w-[2560px] mx-auto space-y-5 lg:space-y-6 2xl:space-y-8 print:hidden min-w-0">
        
        {/* Cabecera unificada */}
        <HeaderActions
          title="Taller de Montajes & Ensambles de PC"
          subtitle="Control integral de armado de PC & Expansiones de notebooks con asignación de técnicos"
          activeModule="tecnicos"
          hideBadge
        />

        {/* 5 KPIs Principales Basados en los Datos Reales de montaje.csv (Neo-Brutalismo Retro) */}
        <section className="grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-3.5 2xl:gap-5">
          
          {/* KPI 1: Total Órdenes */}
          <div className="bg-[#FFFDF9] p-3.5 sm:p-4 2xl:p-5 rounded-xl border-2 border-black shadow-[3px_3px_0px_#000] min-w-0">
            <span className="text-xs text-neutral-700 block font-heading font-extrabold uppercase tracking-wider truncate">Órdenes en Taller</span>
            <div className="flex items-baseline gap-1.5 sm:gap-2 flex-wrap mt-1 min-w-0">
              <span className="text-2xl sm:text-3xl 2xl:text-4xl font-mono font-extrabold text-black tabular-nums">
                {metrics.totalOrdenes}
              </span>
              <span className="text-xs text-neutral-800 font-bold">Registros</span>
            </div>
            <span className="text-xs text-neutral-700 block mt-1 font-mono font-semibold truncate">Base oficial NISSEI CDE</span>
          </div>

          {/* KPI 2: Montajes de PC (con desglose de equipos) */}
          <div className="bg-[#FFFDF9] p-3.5 sm:p-4 2xl:p-5 rounded-xl border-2 border-black shadow-[3px_3px_0px_#000] min-w-0">
            <span className="text-xs text-neutral-700 block font-heading font-extrabold uppercase tracking-wider truncate">Montajes de PC</span>
            <div className="flex items-baseline gap-1.5 sm:gap-2 flex-wrap mt-1 min-w-0">
              <span className="text-2xl sm:text-3xl 2xl:text-4xl font-mono font-extrabold text-black tabular-nums">
                {metrics.totalEquiposMontados}
              </span>
              <span className="text-xs text-black font-extrabold font-mono bg-[#FFD23F] px-1.5 py-0.5 rounded border border-black shadow-[1px_1px_0px_#000] whitespace-nowrap">
                {metrics.totalMontajesOrdenes} órdenes
              </span>
            </div>
            <span className="text-xs text-neutral-700 block mt-1 font-mono font-semibold truncate">
              {metrics.clientesConLote} clientes con 2 equipos
            </span>
          </div>

          {/* KPI 3: Expansiones de Notebook */}
          <div className="bg-[#FFFDF9] p-3.5 sm:p-4 2xl:p-5 rounded-xl border-2 border-black shadow-[3px_3px_0px_#000] min-w-0">
            <span className="text-xs text-neutral-700 block font-heading font-extrabold uppercase tracking-wider truncate">Expansiones Notebook</span>
            <div className="flex items-baseline gap-1.5 sm:gap-2 flex-wrap mt-1 min-w-0">
              <span className="text-2xl sm:text-3xl 2xl:text-4xl font-mono font-extrabold text-black tabular-nums">
                {metrics.totalExpansiones}
              </span>
              <span className="text-xs text-white font-extrabold font-mono bg-[#2A9D8F] px-1.5 py-0.5 rounded border border-black shadow-[1px_1px_0px_#000] whitespace-nowrap">
                RAM &amp; SSD
              </span>
            </div>
            <span className="text-xs text-neutral-700 block mt-1 font-mono font-semibold truncate">SODIMM y discos M.2</span>
          </div>

          {/* KPI 4: Asesores Comerciales Reales */}
          <div className="bg-[#FFFDF9] p-3.5 sm:p-4 2xl:p-5 rounded-xl border-2 border-black shadow-[3px_3px_0px_#000] min-w-0">
            <span className="text-xs text-neutral-700 block font-heading font-extrabold uppercase tracking-wider truncate">Asesores Comerciales</span>
            <div className="flex items-baseline gap-1.5 sm:gap-2 flex-wrap mt-1 min-w-0">
              <span className="text-2xl sm:text-3xl 2xl:text-4xl font-mono font-extrabold text-black tabular-nums">
                {metrics.totalVendedores}
              </span>
              <span className="text-xs text-neutral-800 font-bold whitespace-nowrap">Salón &amp; Web</span>
            </div>
            <span className="text-xs text-neutral-700 block mt-1 font-mono font-semibold truncate">Ventas canalizadas a taller</span>
          </div>

          {/* KPI 5: Canales de Venta */}
          <div className="bg-[#FFFDF9] p-3.5 sm:p-4 2xl:p-5 rounded-xl border-2 border-black shadow-[3px_3px_0px_#000] xs:col-span-2 md:col-span-1 min-w-0">
            <span className="text-xs text-neutral-700 block font-heading font-extrabold uppercase tracking-wider truncate">Canal Predominante</span>
            <div className="flex items-baseline gap-1.5 sm:gap-2 flex-wrap mt-1 min-w-0">
              <span className="text-2xl sm:text-3xl 2xl:text-4xl font-mono font-extrabold text-black tabular-nums">
                {metrics.canales.canalTienda}
              </span>
              <span className="text-xs text-black font-extrabold bg-[#FFD23F] px-1.5 py-0.5 rounded border border-black shadow-[1px_1px_0px_#000]">Tienda</span>
            </div>
            <span className="text-xs text-neutral-700 block mt-1 font-mono font-semibold truncate">
              {metrics.canales.canalEmpresas} Emp · {metrics.canales.canalEcommerce} Web
              {metrics.canales.canalSacWhatsapp > 0
                ? ` · ${metrics.canales.canalSacWhatsapp} SAC`
                : ""}
            </span>
          </div>

        </section>

        {/* Notificación Toast Neo-Brutalista */}
        {notification && (
          <div className="fixed top-4 left-3 right-3 sm:left-auto sm:top-5 sm:right-5 z-50 sm:max-w-md bg-[#FFD23F] text-black px-4 py-3 rounded-xl text-xs font-heading font-extrabold shadow-[4px_4px_0px_#000] border-2 border-black flex items-start gap-2.5">
            {/no se pudo|error|falló|no está configurado|sin confirmar/i.test(notification) ? (
              <AlertCircle className="w-4 h-4 text-black shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-black shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{notification}</span>
          </div>
        )}

        {/* Dashboard Operativo: Vendedores Reales y Modalidades de Servicio de montaje.csv */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          
          {/* Columna Izquierda: Ranking de Órdenes por Vendedor Comercial (7 cols) */}
          <div className="lg:col-span-7 bg-[#FFFDF9] p-4 sm:p-5 rounded-xl border-2 border-black shadow-[4px_4px_0px_#000] space-y-4 min-w-0">
            <div className="flex items-center justify-between gap-2 flex-wrap pb-3 border-b-2 border-black">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-4 h-4 text-black shrink-0" />
                <h3 className="text-sm font-heading font-extrabold text-black">
                  Órdenes por Asesor / Vendedor Comercial
                </h3>
              </div>
              <span className="text-xs text-neutral-800 font-mono font-bold">
                {metrics.totalOrdenes} órdenes en tabla real
              </span>
            </div>

            <div className="space-y-3">
              {metrics.rankingVendedores.slice(0, 6).map((v) => {
                const pct = Math.round((v.ordenes / (metrics.totalOrdenes || 1)) * 100);
                const isSelectedVendor = vendedorFilter === v.nombre;
                return (
                  <button
                    key={v.nombre}
                    type="button"
                    onClick={() =>
                      setVendedorFilter((prev) => (prev === v.nombre ? "TODOS" : v.nombre))
                    }
                    className={`w-full text-left space-y-1.5 p-2.5 rounded-lg border-2 border-black shadow-[2px_2px_0px_#000] transition-colors cursor-pointer ${
                      isSelectedVendor
                        ? "bg-[#FFD23F]/30 ring-2 ring-black"
                        : "bg-[#FAF6EE] hover:bg-[#FFD23F]/15"
                    }`}
                    title="Clic para filtrar por este vendedor"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                      <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0">
                        <strong className="text-black font-heading font-bold">{v.nombre}</strong>
                        <span className="text-[11px] text-neutral-700 font-mono font-semibold">
                          ({v.montajes} Montajes · {v.expansiones} Expansiones)
                        </span>
                      </div>
                      <span className="font-mono font-extrabold text-black tabular-nums">
                        {v.ordenes} {v.ordenes === 1 ? "orden" : "órdenes"} ({pct}%)
                      </span>
                    </div>

                    <div className="w-full bg-neutral-200 border border-black rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-black h-2 rounded-full transition-all"
                        style={{ width: `${Math.max(pct, 6)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 text-[11px] text-neutral-700 border-t-2 border-black flex items-center justify-between gap-2 flex-wrap font-mono font-medium">
              <span>Supervisión de pedidos comercializados desde Salón Central CDE y Web.</span>
              <span className="font-mono text-black font-bold">Registro NISSEI</span>
            </div>
          </div>

          {/* Columna Derecha: Canales y Desglose de Modalidades (5 cols) */}
          <div className="lg:col-span-5 bg-[#FFFDF9] p-4 sm:p-5 rounded-xl border-2 border-black shadow-[4px_4px_0px_#000] space-y-4 flex flex-col justify-between min-w-0">
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-3 border-b-2 border-black">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-black shrink-0" />
                  <h3 className="text-sm font-heading font-extrabold text-black">
                    Modalidades &amp; Canales Comerciales
                  </h3>
                </div>
              </div>

              {/* Comparativa Montaje vs Expansión */}
              <div className="grid grid-cols-1 xs:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border-2 border-black bg-[#FFFDF9] shadow-[2px_2px_0px_#000] space-y-1">
                  <span className="text-[10px] font-mono text-black uppercase font-extrabold px-1.5 py-0.5 rounded bg-[#FFD23F] border border-black inline-block">
                    Montaje de PC Completa
                  </span>
                  <div className="text-xl font-mono font-extrabold text-black tabular-nums">
                    {metrics.totalEquiposMontados} <span className="text-xs font-normal text-neutral-800">PCs</span>
                  </div>
                  <p className="text-[10px] text-neutral-800 leading-tight font-medium">
                    Ensamble de procesador, placa madre, GPU, fuente, gabinete y cooler.
                  </p>
                </div>

                <div className="p-3 rounded-lg border-2 border-black bg-[#FFFDF9] shadow-[2px_2px_0px_#000] space-y-1">
                  <span className="text-[10px] font-mono text-white uppercase font-extrabold px-1.5 py-0.5 rounded bg-[#2A9D8F] border border-black inline-block">
                    Expansión Notebook
                  </span>
                  <div className="text-xl font-mono font-extrabold text-black tabular-nums">
                    {metrics.totalExpansiones} <span className="text-xs font-normal text-neutral-800">Laptops</span>
                  </div>
                  <p className="text-[10px] text-neutral-800 leading-tight font-medium">
                    Ampliación de memoria RAM SODIMM (DDR4/DDR5) o almacenamiento SSD.
                  </p>
                </div>
              </div>

              {/* Canales: 4 secciones con iconos */}
              <div className="p-3 bg-[#FAF6EE] rounded-lg border-2 border-black shadow-[2px_2px_0px_#000] space-y-2 text-xs">
                <span className="font-heading font-extrabold text-black block text-[11px] uppercase">
                  Origen por Canal Comercial:
                </span>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-800 flex items-center gap-1.5 font-medium">
                    <ShoppingBag className="w-3.5 h-3.5 text-black" /> Tienda:
                  </span>
                  <strong className="text-black font-mono font-bold">{metrics.canales.canalTienda} pedidos</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-800 flex items-center gap-1.5 font-medium">
                    <Globe className="w-3.5 h-3.5 text-black" /> Ecommerce - Web:
                  </span>
                  <strong className="text-black font-mono font-bold">{metrics.canales.canalEcommerce} pedidos</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-800 flex items-center gap-1.5 font-medium">
                    <Building2 className="w-3.5 h-3.5 text-black" /> Empresas - Corporativo:
                  </span>
                  <strong className="text-black font-mono font-bold">{metrics.canales.canalEmpresas} pedidos</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-neutral-800 flex items-center gap-1.5 font-medium">
                    <MessageCircle className="w-3.5 h-3.5 text-black" /> SAC - ATCN WhatsApp:
                  </span>
                  <strong className="text-black font-mono font-bold">{metrics.canales.canalSacWhatsapp} pedidos</strong>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-neutral-700 pt-2 border-t-2 border-black font-medium">
              * Los clientes con 2 equipos ensamblados cuentan con 2 gabinetes, 2 placas y 2 CPUs facturados en lote.
            </p>
          </div>

        </section>

        {/* Sección Operativa: Equipo Técnico para Asignaciones a partir del Portal */}
        <section className="bg-[#FFFDF9] p-4 sm:p-5 rounded-xl border-2 border-black shadow-[4px_4px_0px_#000] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b-2 border-black">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-black" />
              <div>
                <h3 className="text-sm font-heading font-extrabold text-black">
                  Equipo Técnico Habilitado para Asignaciones en Portal
                </h3>
                <p className="text-xs text-neutral-800 font-medium">
                  A partir de este sistema los nuevos montajes se asignan a Nicolás Solís, Magaly Yegros o Juan Ronnebeck
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold px-2.5 py-1 bg-[#FFD23F] text-black rounded-full border border-black shadow-[1px_1px_0px_#000]">
              {metrics.totalAsignadasPortal} asignadas en portal · {metrics.sinAsignarCount} históricas sin técnico en planilla
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {metrics.cargaPorTecnico.map((t) => {
              const isSelectedTech = tecnicoFilter === t.nombre;
              return (
                <button
                  key={t.nombre}
                  type="button"
                  onClick={() =>
                    setTecnicoFilter((prev) => (prev === t.nombre ? "TODOS" : t.nombre))
                  }
                  className={`text-left p-3.5 rounded-lg border-2 border-black space-y-1.5 shadow-[2px_2px_0px_#000] transition-colors min-w-0 cursor-pointer ${
                    isSelectedTech
                      ? "bg-[#FFD23F]/30 ring-2 ring-black"
                      : "bg-[#FAF6EE] hover:bg-[#FFD23F]/20"
                  }`}
                  title="Clic para filtrar por este técnico"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <strong className="text-xs font-heading font-extrabold text-black">
                      {t.nombre}
                    </strong>
                    <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded-full tabular-nums border border-black shadow-[1px_1px_0px_#000] whitespace-nowrap ${
                      t.total > 0
                        ? "bg-[#2A9D8F] text-white"
                        : "bg-neutral-200 text-black"
                    }`}>
                      {t.total} órdenes asignadas
                    </span>
                  </div>
                  <div className="text-[11px] text-neutral-700 font-mono font-semibold">
                    {t.montajes} Montajes PC · {t.expansiones} Expansiones
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Tabla de Órdenes de Montaje & Expansión (Neo-Brutalismo Retro) */}
        <section className="bg-[#FFFDF9] rounded-xl border-2 border-black overflow-hidden shadow-[4px_4px_0px_#000] space-y-4 p-3.5 sm:p-5">
          
          {/* Barra Superior con Filtros */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b-2 border-black">
            <div className="min-w-0">
              <h3 className="text-base font-heading font-extrabold text-black">
                Cola de Órdenes de Montajes &amp; Expansiones
              </h3>
              <p className="text-xs text-neutral-800 font-medium">
                Registros operativos oficiales con asignación a técnicos (Nicolas Solis, Magaly Yegros, Juan Ronnebeck).
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <Link
                href="/tecnicos/nuevo"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-heading font-extrabold text-[#FFD23F] bg-black hover:bg-neutral-800 border-2 border-black rounded-lg shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Nuevo Ingreso</span>
              </Link>
            </div>
          </div>

          {/* Filtros Activos: Buscador, Modalidad, Técnico y Vendedor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-2.5 sm:gap-3">
            
            {/* Buscador */}
            <div className="sm:col-span-2 xl:col-span-5 relative min-w-0">
              <Search className="w-4 h-4 text-black absolute left-3.5 top-3 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por cliente, Nº registro interno, hardware..."
                className="w-full min-w-0 text-sm bg-[#FAF6EE] border-2 border-black rounded-lg pl-10 pr-3.5 py-2.5 outline-none focus:bg-white text-black font-medium shadow-[2px_2px_0px_#000] transition-colors"
              />
            </div>

            {/* Filtro por Modalidad: Todos / Montaje / Expansión */}
            <div className="xl:col-span-3 flex items-center gap-2 min-w-0">
              <CleanSelect
                value={tipoServicioFilter}
                onChange={(val) => setTipoServicioFilter(val as any)}
                options={servicioOptions}
                fullWidth
                dropdownWidth="w-full"
                className="w-full justify-between"
              />
            </div>

            {/* Filtro por Técnico (Nicolas Solis, Magaly Yegros, Juan Ronnebeck) */}
            <div className="xl:col-span-2 flex items-center gap-2 min-w-0">
              <CleanSelect
                value={tecnicoFilter}
                onChange={(val) => setTecnicoFilter(val)}
                options={tecnicoFilterOptions}
                fullWidth
                dropdownWidth="w-full"
                className="w-full justify-between"
              />
            </div>

            {/* Filtro por Vendedor */}
            <div className="xl:col-span-2 flex items-center gap-2 min-w-0">
              <CleanSelect
                value={vendedorFilter}
                onChange={(val) => setVendedorFilter(val)}
                options={vendedorFilterOptions}
                fullWidth
                dropdownWidth="w-full"
                className="w-full justify-between"
              />
            </div>

          </div>

          {/* Barra de Clasificación por Estado + Resumen en Vivo */}
          <div className="flex items-center justify-between gap-2 flex-wrap bg-[#FAF6EE] border-2 border-black rounded-lg p-2.5 shadow-[2px_2px_0px_#000]">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: "TODOS" as const, label: `Todos (${estadoCounts.todos})`, activeCls: "bg-black text-[#FFD23F]" },
                { id: "EN_PROCESO" as const, label: `En Proceso (${estadoCounts.enProceso})`, activeCls: "bg-[#E76F51] text-white" },
                { id: "LISTO_RETIRO" as const, label: `Listos p/ Retiro (${estadoCounts.listoRetiro})`, activeCls: "bg-[#FFD23F] text-black" },
                { id: "ENTREGADO" as const, label: `Ya Entregados (${estadoCounts.entregado})`, activeCls: "bg-[#2A9D8F] text-white" },
              ].map((pill) => {
                const isActive = estadoFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setEstadoFilter(pill.id)}
                    className={`px-3 py-1.5 rounded-lg border-2 border-black text-xs font-heading font-extrabold cursor-pointer transition-all ${
                      isActive
                        ? `${pill.activeCls} shadow-[2px_2px_0px_#000]`
                        : "bg-white text-black hover:bg-neutral-100"
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs font-mono">
              <span className="text-neutral-700 font-bold">
                Ordenado: más recientes primero
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border-2 border-black bg-white hover:bg-[#E76F51] hover:text-white text-black font-heading font-extrabold cursor-pointer shadow-[1px_1px_0px_#000] transition-colors"
                >
                  <X className="w-3 h-3" />
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>

          {/* Secciones Clasificadas: En Proceso vs Ya Entregados · Montajes vs Expansiones */}
          {(() => {
            const renderOrderRow = (order: OrdenMontajeReal) => {
              const stageInfo = getStageBadgeInfo(order);
              const delivered = isOrderDelivered(order);
              const factFormatted = formatQueueDateDisplay(order.fecha_facturacion);
              const promParts = splitPromisedDateParts(order.fecha_montaje);
              const hasTecnico = Boolean(order.tecnico && order.tecnico !== "Sin Asignar");
              const canalDisplay = (order.canal || "").replace(
                /Coorporativo/gi,
                "Corporativo"
              );

              return (
                <tr key={order.id} className="hover:bg-[#FAF6EE] transition-colors border-b border-black/10">
                  {/* Col 1: Reg. Interno & Fechas */}
                  <td className="py-3.5 px-3 2xl:px-4 font-mono align-middle">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-extrabold text-black text-[13px] 2xl:text-sm leading-tight">
                        Reg: {order.nro_reg}
                      </span>
                      {order.prioridad === "URGENTE" && (
                        <span className="inline-block text-[9.5px] text-white bg-[#E76F51] border border-black px-1.5 py-0.5 rounded-full font-mono font-bold uppercase shadow-[1px_1px_0px_#000] leading-none">
                          Urgente
                        </span>
                      )}
                      {order.prioridad === "EXPRESS" && (
                        <span className="inline-block text-[9.5px] text-black bg-[#FFD23F] border border-black px-1.5 py-0.5 rounded-full font-mono font-bold uppercase shadow-[1px_1px_0px_#000] leading-none">
                          Express
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-neutral-700 font-semibold mt-1 leading-tight">
                      Fact: {factFormatted || "S/D"}
                    </div>
                    {promParts.main && (
                      <div className="mt-0.5 leading-tight">
                        <div className="text-[10.5px] text-neutral-600 font-semibold">
                          Prom: {promParts.main}
                        </div>
                        {promParts.slot && (
                          <div className="text-[10px] text-neutral-500 font-medium leading-tight mt-0.5">
                            {promParts.slot}
                          </div>
                        )}
                      </div>
                    )}
                    {order.facturasAdicionales &&
                      order.facturasAdicionales.length > 0 && (
                        <span
                          className="inline-block mt-1 text-[10px] text-black bg-[#FAF6EE] border border-black px-1.5 py-0.5 rounded-md font-mono font-bold"
                          title={order.facturasAdicionales
                            .map(
                              (f, idx) =>
                                `Factura #${idx + 2}: ${f.nro_reg} (${formatQueueDateDisplay(f.fecha_facturacion)})`
                            )
                            .join(" · ")}
                        >
                          +{order.facturasAdicionales.length} Fact.:{" "}
                          {order.facturasAdicionales
                            .map((f) => f.nro_reg)
                            .join(", ")}
                        </span>
                      )}
                  </td>

                  {/* Col 2: Cliente, Vendedor y Canal */}
                  <td className="py-3.5 px-3 2xl:px-4 align-middle">
                    <div className="font-heading font-bold text-black text-[13.5px] leading-snug">
                      {order.cliente}
                    </div>
                    <div className="mt-1 flex flex-col items-start gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setVendedorFilter((prev) =>
                            prev === order.vendedor ? "TODOS" : order.vendedor
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FAF6EE] hover:bg-[#FFD23F] border border-black text-[11px] font-mono font-bold text-black shadow-[1px_1px_0px_#000] cursor-pointer transition-colors whitespace-nowrap max-w-full"
                        title="Filtrar por este vendedor"
                      >
                        {order.canal === "Ecommerce - Web" ? (
                          <Globe className="w-3 h-3 text-black shrink-0" />
                        ) : order.canal === "Empresas - Corporativo" ||
                          order.canal === "Empresas / Coorporativo" ? (
                          <Building2 className="w-3 h-3 text-black shrink-0" />
                        ) : order.canal === "SAC - ATCN WhatsApp" ? (
                          <MessageCircle className="w-3 h-3 text-black shrink-0" />
                        ) : (
                          <ShoppingBag className="w-3 h-3 text-black shrink-0" />
                        )}
                        <span className="truncate">{order.vendedor}</span>
                      </button>
                      <span className="text-[11px] text-neutral-600 font-mono font-semibold leading-tight">
                        {canalDisplay}
                      </span>
                    </div>
                  </td>

                  {/* Col 3: Modalidad & Cantidad */}
                  <td className="py-3.5 px-2.5 2xl:px-3.5 text-center align-middle">
                    <div className="flex flex-col items-center justify-center gap-1">
                      {order.tipo_servicio === "Montaje" ? (
                        <>
                          <span className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 bg-[#FFD23F] text-black border border-black rounded-full font-mono text-[11px] 2xl:text-xs font-bold shadow-[1px_1px_0px_#000] whitespace-nowrap">
                            <Cpu className="w-3.5 h-3.5 text-black shrink-0" />
                            <span>Montaje PC</span>
                          </span>
                          {order.cantidadEquipos > 1 && (
                            <span className="text-[11px] text-black font-extrabold font-mono whitespace-nowrap">
                              {order.cantidadEquipos} Equipos en lote
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 bg-[#2A9D8F] text-white border border-black rounded-full font-mono text-[11px] 2xl:text-xs font-bold shadow-[1px_1px_0px_#000] whitespace-nowrap">
                            <Laptop className="w-3.5 h-3.5 text-white shrink-0" />
                            <span>Expansión Notebook</span>
                          </span>
                          {order.cantidadEquipos > 1 && (
                            <span className="text-[11px] text-black font-extrabold font-mono whitespace-nowrap">
                              {order.cantidadEquipos} Equipos en lote
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </td>

                  {/* Col 4: Hardware Verificado */}
                  <td className="py-3.5 px-3 2xl:px-4 text-neutral-900 align-middle">
                    <div
                      className="line-clamp-2 text-xs 2xl:text-[13.5px] leading-snug font-semibold text-neutral-900"
                      title={getHardwareSummary(order)}
                    >
                      {getHardwareSummary(order)}
                    </div>
                    <div className="mt-1 flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] text-neutral-600 font-mono font-semibold">
                        {order.componentes.length} piezas verificadas
                      </span>
                      {order.incidenciasComponentes &&
                        order.incidenciasComponentes.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedOrderForDetail(order)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E76F51]/15 border border-[#E76F51] text-[#9E2A15] text-[10px] font-mono font-bold hover:bg-[#E76F51]/25 cursor-pointer transition-colors"
                            title="Ver fallas, cambios o ajustes registrados en taller"
                          >
                            <AlertTriangle className="w-3 h-3" />
                            {order.incidenciasComponentes.length}{" "}
                            {order.incidenciasComponentes.length === 1
                              ? "incidencia"
                              : "incidencias"}
                          </button>
                        )}
                      {(() => {
                        const conflictCount = countOrderIncidenciaConflicts(order);
                        if (conflictCount <= 0) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => setSelectedOrderForDetail(order)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E76F51] border border-black text-white text-[10px] font-mono font-extrabold shadow-[1px_1px_0px_#000] hover:bg-[#d65f41] cursor-pointer transition-colors"
                            title="Se detectó incompatibilidad de hardware en un cambio/incidencia de esta orden"
                          >
                            <ShieldAlert className="w-3 h-3" />
                            Incompatibilidad ({conflictCount})
                          </button>
                        );
                      })()}
                    </div>
                  </td>

                  {/* Col 5: Técnico Responsable */}
                  <td className="py-3.5 px-2.5 2xl:px-3.5 text-center align-middle">
                    <div className="w-[152px] 2xl:w-[168px] mx-auto flex flex-col items-center justify-center gap-1">
                      <CleanSelect
                        value={hasTecnico ? order.tecnico : ""}
                        onChange={(val) => {
                          if (val) handleAssignTecnico(order.id, val);
                        }}
                        placeholder="Asignar técnico..."
                        icon={
                          hasTecnico ? (
                            <UserCheck className="w-3.5 h-3.5 text-[#2A9D8F] shrink-0" />
                          ) : undefined
                        }
                        options={listaTecnicos.map((t) => ({
                          value: t,
                          label: t,
                        }))}
                        size="sm"
                        dropdownWidth="w-48"
                        align="right"
                        fullWidth
                        className="w-full text-xs py-1 px-2.5"
                      />
                      {hasTecnico ? (
                        <span className="text-[10.5px] text-[#1F7A6E] font-mono font-bold leading-tight">
                          ✓ Técnico Asignado
                        </span>
                      ) : (
                        <span className="inline-block text-[10px] font-mono font-bold text-amber-800 bg-[#FAF6EE] border border-black px-1.5 py-0.5 rounded leading-none">
                          Sin Asignar (Histórico)
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Col 6: Estado & Progreso */}
                  <td className="py-3.5 px-2.5 2xl:px-3.5 text-center align-middle">
                    <div className="w-[130px] 2xl:w-[144px] mx-auto space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={`inline-block text-[10px] font-mono font-extrabold px-2 py-0.5 rounded-full border border-black shadow-[1px_1px_0px_#000] whitespace-nowrap ${stageInfo.cls}`}
                        >
                          {stageInfo.label}
                        </span>
                        <span className="text-[11px] font-mono font-extrabold tabular-nums text-black">
                          {order.progreso}%
                        </span>
                      </div>
                      <div className="w-full bg-[#FAF6EE] border-2 border-black rounded-full h-2 overflow-hidden shadow-[1px_1px_0px_#000]">
                        <div
                          className={`h-full rounded-full transition-all ${
                            order.progreso === 100 ? "bg-[#2A9D8F]" : "bg-black"
                          }`}
                          style={{ width: `${order.progreso}%` }}
                        />
                      </div>
                      {!delivered && !isOrderReadyForPickup(order) && (
                        <button
                          type="button"
                          onClick={() => handleAdvanceStage(order.id)}
                          className="w-full inline-flex items-center justify-center gap-1 text-[10px] font-mono font-extrabold text-black bg-[#FAF6EE] hover:bg-[#FFD23F] border border-black px-2 py-0.5 rounded cursor-pointer transition-colors"
                          title="Avanzar orden a la siguiente etapa técnica"
                        >
                          <span>Avanzar etapa</span>
                          <ArrowRight className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  </td>

                  {/* Col 7: Acciones */}
                  <td className="py-3.5 px-2.5 2xl:px-3.5 text-center align-middle">
                    <div className="inline-flex items-center justify-center gap-1.5 2xl:gap-2">
                      <button
                        onClick={() => setSelectedOrderForDetail(order)}
                        className="w-8 h-8 2xl:w-9 2xl:h-9 p-0 text-black bg-[#FFFDF9] hover:bg-[#FFD23F] rounded-lg transition-all inline-flex items-center justify-center shrink-0 cursor-pointer border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                        title="Ver Detalle Completo"
                      >
                        <Eye className="w-4 h-4" />
                      </button>

                      <button
                        onClick={() => setSelectedOrderForCert(order)}
                        className="w-8 h-8 2xl:w-9 2xl:h-9 p-0 text-black bg-[#FFFDF9] hover:bg-[#FFD23F] rounded-lg transition-all inline-flex items-center justify-center shrink-0 cursor-pointer border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
                        title="Imprimir Sticker Térmico"
                      >
                        <Printer className="w-4 h-4" />
                      </button>

                      {delivered ? (
                        <span className="w-[86px] 2xl:w-[98px] h-8 2xl:h-9 px-0 inline-flex items-center justify-center shrink-0 text-center bg-neutral-200 text-black border-2 border-black rounded-lg font-mono text-[11px] 2xl:text-xs font-bold">
                          Entregado
                        </span>
                      ) : (
                        <button
                          onClick={() => handleEntregar(order.id)}
                          className="w-[86px] 2xl:w-[98px] h-8 2xl:h-9 px-0 inline-flex items-center justify-center shrink-0 text-center bg-[#FFD23F] hover:bg-yellow-400 text-black border-2 border-black rounded-lg font-heading font-extrabold text-[11px] 2xl:text-xs transition-all shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer"
                        >
                          Entregar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            };

            const renderClassifiedSection = (cfg: {
              key: string;
              title: string;
              subtitle: string;
              items: OrdenMontajeReal[];
              headerBg: string;
              badgeCls: string;
              icon: React.ReactNode;
              isDeliveredSection?: boolean;
            }) => {
              const isCollapsed = Boolean(collapsedSections[cfg.key]);
              const isExpandedAll = Boolean(expandedHistorySections[cfg.key]);
              const HISTORY_LIMIT = 10;
              const visibleItems =
                cfg.isDeliveredSection && !isExpandedAll
                  ? cfg.items.slice(0, HISTORY_LIMIT)
                  : cfg.items;
              const hasMoreHistory =
                Boolean(cfg.isDeliveredSection) && cfg.items.length > HISTORY_LIMIT;

              return (
                <div
                  key={cfg.key}
                  className="border-2 border-black rounded-xl shadow-[3px_3px_0px_#000] bg-white"
                >
                  <div
                    className={`px-3.5 py-2.5 ${
                      isCollapsed ? "rounded-[10px]" : "border-b-2 border-black rounded-t-[10px]"
                    } flex items-center justify-between gap-2 flex-wrap ${cfg.headerBg}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-white border-2 border-black flex items-center justify-center shrink-0 shadow-[1px_1px_0px_#000]">
                        {cfg.icon}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-heading font-extrabold text-black">
                            {cfg.title}
                          </h4>
                          <span
                            className={`text-[11px] font-mono font-extrabold px-2 py-0.5 rounded-full border border-black shadow-[1px_1px_0px_#000] ${cfg.badgeCls}`}
                          >
                            {cfg.items.length}{" "}
                            {cfg.items.length === 1 ? "orden" : "órdenes"}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-800 font-medium">
                          {cfg.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {hasMoreHistory && !isCollapsed && (
                        <button
                          type="button"
                          onClick={() => toggleHistoryExpand(cfg.key)}
                          className="px-2.5 py-1 rounded-md border-2 border-black bg-white hover:bg-[#FFD23F] text-black text-[11px] font-heading font-extrabold cursor-pointer shadow-[1px_1px_0px_#000] transition-colors"
                        >
                          {isExpandedAll
                            ? `Mostrar últimos ${HISTORY_LIMIT}`
                            : `Ver todos (${cfg.items.length})`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleSectionCollapse(cfg.key)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border-2 border-black bg-white hover:bg-neutral-100 text-black text-[11px] font-heading font-extrabold cursor-pointer shadow-[1px_1px_0px_#000] transition-colors"
                        title={isCollapsed ? "Expandir sección" : "Contraer sección"}
                      >
                        {isCollapsed ? (
                          <>
                            <span>Expandir</span>
                            <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            <span>Contraer</span>
                            <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {!isCollapsed &&
                    (cfg.items.length === 0 ? (
                      <div className="px-4 py-4 text-xs font-mono text-neutral-600 bg-[#FFFDF9] rounded-b-[10px] flex items-center justify-between gap-2">
                        <span>No hay órdenes en esta sección con los filtros actuales.</span>
                      </div>
                    ) : (
                      <div className="overflow-x-auto xl:overflow-visible rounded-b-[10px]">
                        <table className="w-full min-w-[1100px] xl:min-w-0 xl:table-fixed text-sm">
                          <colgroup>
                            <col className="w-[190px] 2xl:w-[215px]" />
                            <col className="w-[174px] 2xl:w-[198px]" />
                            <col className="w-[158px] 2xl:w-[176px]" />
                            <col />
                            <col className="w-[168px] 2xl:w-[188px]" />
                            <col className="w-[148px] 2xl:w-[164px]" />
                            <col className="w-[186px] 2xl:w-[206px]" />
                          </colgroup>
                          <thead className="bg-[#FAF6EE] text-black uppercase tracking-wider border-b-2 border-black font-mono text-[11px] 2xl:text-xs font-black select-none">
                            <tr>
                              <th className="py-3 px-3 2xl:px-4 font-black text-black text-left align-middle">
                                Reg. Interno &amp; Fechas
                              </th>
                              <th className="py-3 px-3 2xl:px-4 font-black text-black text-left align-middle">
                                Cliente &amp; Canal
                              </th>
                              <th className="py-3 px-2.5 2xl:px-3.5 font-black text-black text-center align-middle">
                                Modalidad &amp; Cant.
                              </th>
                              <th className="py-3 px-3 2xl:px-4 font-black text-black text-left align-middle">
                                Hardware Verificado
                              </th>
                              <th className="py-3 px-2.5 2xl:px-3.5 font-black text-black text-center align-middle">
                                Técnico Responsable
                              </th>
                              <th className="py-3 px-2.5 2xl:px-3.5 font-black text-black text-center align-middle">
                                Estado &amp; Progreso
                              </th>
                              <th className="py-3 px-2.5 2xl:px-3.5 font-black text-black text-center align-middle">
                                Acciones
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-black/10 text-black">
                            {visibleItems.map(renderOrderRow)}
                          </tbody>
                        </table>
                      </div>
                    ))}
                </div>
              );
            };

            const showMontajeSections =
              tipoServicioFilter === "TODOS" || tipoServicioFilter === "Montaje";
            const showExpansionSections =
              tipoServicioFilter === "TODOS" || tipoServicioFilter === "Expansion";
            const showEnProcesoSections =
              estadoFilter === "TODOS" ||
              estadoFilter === "EN_PROCESO" ||
              estadoFilter === "LISTO_RETIRO";
            const showEntregadosSections =
              estadoFilter === "TODOS" || estadoFilter === "ENTREGADO";

            const activeLabel =
              estadoFilter === "LISTO_RETIRO"
                ? "Listos para Retiro"
                : "En Proceso / En Taller";

            const sectionsToRender = [
              ...(showMontajeSections && showEnProcesoSections
                ? [
                    {
                      key: "montajes_activos",
                      title: `Montajes de PC · ${activeLabel}`,
                      subtitle: "Armado en laboratorio y equipos pendientes de entrega (más recientes arriba).",
                      items: classifiedSections.montajesActivos,
                      headerBg: "bg-[#FFD23F]/35",
                      badgeCls: "bg-[#FFD23F] text-black",
                      icon: <Cpu className="w-4 h-4 text-black" />,
                      isDeliveredSection: false,
                    },
                  ]
                : []),
              ...(showExpansionSections && showEnProcesoSections
                ? [
                    {
                      key: "expansiones_activas",
                      title: `Expansiones de Notebook · ${activeLabel}`,
                      subtitle: "Upgrades de RAM y SSD en ejecución o listos para retirar (más recientes arriba).",
                      items: classifiedSections.expansionesActivas,
                      headerBg: "bg-[#2A9D8F]/20",
                      badgeCls: "bg-[#2A9D8F] text-white",
                      icon: <Laptop className="w-4 h-4 text-[#2A9D8F]" />,
                      isDeliveredSection: false,
                    },
                  ]
                : []),
              ...(showMontajeSections && showEntregadosSections
                ? [
                    {
                      key: "montajes_entregados",
                      title: "Montajes de PC · Ya Entregados",
                      subtitle: "Historial de PCs ensambladas y entregadas al cliente (más recientes primero).",
                      items: classifiedSections.montajesEntregados,
                      headerBg: "bg-[#FAF6EE]",
                      badgeCls: "bg-black text-[#FFD23F]",
                      icon: <PackageCheck className="w-4 h-4 text-[#2A9D8F]" />,
                      isDeliveredSection: true,
                    },
                  ]
                : []),
              ...(showExpansionSections && showEntregadosSections
                ? [
                    {
                      key: "expansiones_entregadas",
                      title: "Expansiones de Notebook · Ya Entregadas",
                      subtitle: "Historial de ampliaciones de notebook finalizadas y entregadas (más recientes primero).",
                      items: classifiedSections.expansionesEntregadas,
                      headerBg: "bg-[#FAF6EE]",
                      badgeCls: "bg-[#2A9D8F] text-white",
                      icon: <PackageCheck className="w-4 h-4 text-[#2A9D8F]" />,
                      isDeliveredSection: true,
                    },
                  ]
                : []),
            ].filter((sec) => sec.items.length > 0);

            if (filteredMontajes.length === 0 || sectionsToRender.length === 0) {
              const emptyMessage =
                estadoFilter === "EN_PROCESO"
                  ? "No hay órdenes en cola de taller / en proceso en este momento."
                  : estadoFilter === "LISTO_RETIRO"
                  ? "No hay órdenes listas pendientes de retiro en este momento."
                  : "No se encontraron órdenes con los filtros aplicados.";

              return (
                <div className="border-2 border-black rounded-lg p-10 text-center bg-[#FAF6EE] text-neutral-700 font-mono text-sm shadow-[2px_2px_0px_#000] space-y-2">
                  <p>{emptyMessage}</p>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="px-3 py-1.5 rounded-lg border-2 border-black bg-[#FFD23F] text-black text-xs font-heading font-extrabold cursor-pointer shadow-[2px_2px_0px_#000]"
                    >
                      Restablecer filtros
                    </button>
                  )}
                </div>
              );
            }

            return (
              <div className="space-y-4">
                {sectionsToRender.map(renderClassifiedSection)}
              </div>
            );
          })()}
        </section>

        {/* Modal de Detalle Completo de la Orden (Diseño Horizontal Panorámico estilo Recepción) */}
        {selectedOrderForDetail && (
          <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-1.5 sm:p-3 lg:p-4 animate-in fade-in">
            <div className="bg-[#FFFDF9] rounded-xl max-w-[98vw] xl:max-w-6xl 2xl:max-w-7xl w-full p-3 sm:p-4 lg:p-5 shadow-[4px_4px_0px_#000] sm:shadow-[6px_6px_0px_#000] space-y-3 border-2 border-black max-h-[95dvh] overflow-y-auto overscroll-contain">

              {/* Cabecera Horizontal Compacta */}
              <div className="flex items-start sm:items-center justify-between border-b-2 border-black pb-2.5 gap-2.5 sm:gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-mono text-neutral-600 uppercase tracking-wider font-bold">
                      DETALLE DE ORDEN DE MONTAJE &amp; TALLER
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[#FFD23F] text-black border border-black shadow-[1px_1px_0px_#000]">
                      {selectedOrderForDetail.tipo_servicio === "Montaje"
                        ? "Montaje de PC"
                        : "Expansión Notebook"}
                      {selectedOrderForDetail.cantidadEquipos > 1
                        ? ` · ${selectedOrderForDetail.cantidadEquipos} equipos`
                        : ""}
                    </span>
                    <span className="text-[11px] font-mono text-neutral-700">
                      Reg: <strong className="text-black">{selectedOrderForDetail.nro_reg}</strong>
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-lg 2xl:text-xl font-heading font-extrabold text-black break-words mt-0.5">
                    Orden #{selectedOrderForDetail.id} · {selectedOrderForDetail.cliente}
                  </h3>
                </div>

                <div className="flex items-center gap-2 shrink-0 ml-auto sm:ml-0 flex-wrap justify-end">
                  <span
                    className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full font-mono border-2 border-black shadow-[1px_1px_0px_#000] ${
                      selectedOrderForDetail.prioridad === "URGENTE"
                        ? "bg-[#E76F51] text-white"
                        : selectedOrderForDetail.prioridad === "EXPRESS"
                        ? "bg-[#FFD23F] text-black"
                        : "bg-[#FFFDF9] text-black"
                    }`}
                  >
                    {selectedOrderForDetail.prioridad}
                  </span>
                  <span className="inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full font-mono border-2 border-black bg-[#FAF6EE] text-black shadow-[1px_1px_0px_#000]">
                    QA {selectedOrderForDetail.progreso}%
                  </span>
                  <span
                    className={`inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full font-mono border-2 border-black shadow-[1px_1px_0px_#000] ${
                      selectedOrderForDetail.estado === "Entregado"
                        ? "bg-[#2A9D8F] text-white"
                        : "bg-[#FFD23F] text-black"
                    }`}
                  >
                    {selectedOrderForDetail.estado}
                  </span>
                  <button
                    onClick={() => setSelectedOrderForDetail(null)}
                    className="w-8 h-8 rounded-lg bg-[#FAF6EE] hover:bg-[#E76F51] hover:text-white text-black font-extrabold flex items-center justify-center border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer shrink-0"
                    title="Cerrar ventana"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Barra Horizontal de Metadatos en 6 Columnas */}
              <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 bg-[#FAF6EE] px-3 sm:px-3.5 py-2.5 rounded-lg border-2 border-black shadow-[2px_2px_0px_#000] text-xs items-start">
                <div className="min-w-0">
                  <span className="text-neutral-700 block text-[11px] font-bold">Cliente</span>
                  <strong className="text-black text-xs sm:text-sm break-words leading-snug block font-heading">
                    {selectedOrderForDetail.cliente}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="text-neutral-700 block text-[11px] font-bold">Nº Registro Interno</span>
                  <strong className="text-black font-mono text-xs sm:text-sm break-all block font-bold">
                    {selectedOrderForDetail.nro_reg}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="text-neutral-700 block text-[11px] font-bold">Vendedor / Canal</span>
                  <strong className="text-black font-bold text-xs break-words block">
                    {selectedOrderForDetail.vendedor}
                  </strong>
                  <span className="text-neutral-700 font-mono text-[10.5px] font-semibold block">
                    {selectedOrderForDetail.canal}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-neutral-700 block text-[11px] font-bold">Técnico Asignado</span>
                  <strong className="text-black font-bold text-xs break-words block">
                    {selectedOrderForDetail.tecnico || "Sin Asignar"}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="text-neutral-700 block text-[11px] font-bold">Fecha Facturación</span>
                  <strong className="text-black font-mono text-xs font-semibold block">
                    {selectedOrderForDetail.fecha_facturacion}
                  </strong>
                </div>
                <div className="min-w-0">
                  <span className="text-neutral-700 block text-[11px] font-bold">Fecha Prometida</span>
                  <strong className="text-black font-mono text-xs font-semibold block">
                    {selectedOrderForDetail.fecha_montaje}
                  </strong>
                </div>
                {selectedOrderForDetail.facturasAdicionales &&
                  selectedOrderForDetail.facturasAdicionales.length > 0 && (
                    <div className="col-span-full pt-2 border-t border-black/15 flex items-center gap-1.5 flex-wrap">
                      <span className="text-neutral-700 font-mono text-[10px] uppercase font-bold mr-1">
                        Facturas Adicionales:
                      </span>
                      {selectedOrderForDetail.facturasAdicionales.map((f, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-black font-mono text-[11px] font-bold text-black shadow-[1px_1px_0px_#000]"
                        >
                          Factura #{idx + 2}: {f.nro_reg}
                          {f.fecha_facturacion ? ` · ${f.fecha_facturacion}` : ""}
                        </span>
                      ))}
                    </div>
                  )}
              </div>

              {/* Cuerpo Principal en 2 Columnas Horizontales */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">

                {/* COLUMNA IZQUIERDA: Componentes de Hardware + Observaciones */}
                <div className="space-y-3 min-w-0">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-heading font-extrabold text-black uppercase tracking-wide">
                        Componentes de Hardware ({selectedOrderForDetail.componentes.length} ítems)
                      </span>
                    </div>
                    <div className="max-h-72 lg:max-h-[420px] overflow-y-auto divide-y divide-black/10 border-2 border-black rounded-lg p-2.5 bg-[#FAF6EE] shadow-[2px_2px_0px_#000] space-y-1.5">
                      {(() => {
                        const groupedMap = new Map<
                          string,
                          {
                            sku: string;
                            categoria: string;
                            nombre: string;
                            cantidad: number;
                            serialesList: string[];
                            rawDescs: string[];
                            ramKit: ReturnType<typeof detectRamKitInfo>;
                          }
                        >();

                        for (const c of selectedOrderForDetail.componentes) {
                          const nombre = formatearNombreComponenteBasico(
                            c.descripcion,
                            c.categoria
                          )
                            .replace(/\s*\(\s*PC\s*\d+\s*\)\s*$/i, "")
                            .trim();
                          const key = `${c.sku || ""}:::${c.categoria}:::${nombre}`;
                          const formattedSerial = c.seriales
                            ? c.seriales.includes("|")
                              ? c.seriales
                                  .split(/\s*\|\s*/)
                                  .map((s, idx) => `S${idx + 1}: ${s.trim()}`)
                                  .join(" · ")
                              : c.seriales.trim()
                            : "";
                          const existing = groupedMap.get(key);
                          if (existing) {
                            existing.cantidad += 1;
                            if (formattedSerial) existing.serialesList.push(formattedSerial);
                            if (c.descripcion) existing.rawDescs.push(formatInlineText(c.descripcion));
                          } else {
                            groupedMap.set(key, {
                              sku: c.sku || "",
                              categoria: c.categoria,
                              nombre,
                              cantidad: 1,
                              serialesList: formattedSerial ? [formattedSerial] : [],
                              rawDescs: c.descripcion ? [formatInlineText(c.descripcion)] : [],
                              ramKit:
                                c.categoria === "RAM"
                                  ? detectRamKitInfo(c.descripcion)
                                  : null,
                            });
                          }
                        }

                        return Array.from(groupedMap.values()).map((item, i) => {
                          const realSerials = item.serialesList.filter(
                            (s) => s && !/^(n\/a|s\/n|na|-+)$/i.test(s)
                          );
                          const serialesDisplay =
                            realSerials.length > 0
                              ? realSerials.join(" · ")
                              : item.serialesList.length > 0
                              ? "N/A"
                              : "";
                          const hoverTitle = item.rawDescs[0] || item.nombre;

                          return (
                            <div
                              key={i}
                              className="text-xs space-y-1 pt-2 first:pt-0.5"
                              title={hoverTitle}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0 flex-1 flex items-center gap-1.5">
                                  <span className="inline-block text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#FFD23F] text-black border border-black shrink-0 shadow-[1px_1px_0px_#000]">
                                    {formatCategoriaDetalle(item.categoria)}
                                  </span>
                                  {item.ramKit && item.ramKit.isKit && (
                                    <span className="inline-block text-[10px] font-mono font-black px-1.5 py-0.5 rounded bg-white text-black border border-black shrink-0 shadow-[1px_1px_0px_#000]">
                                      {item.ramKit.label}
                                    </span>
                                  )}
                                  <span className="font-bold text-black truncate">
                                    {item.nombre}
                                  </span>
                                </div>
                                <span className="shrink-0 font-mono text-[10.5px] font-extrabold text-black bg-white border border-black px-1.5 py-0.5 rounded shadow-[1px_1px_0px_#000]">
                                  Cant: {item.cantidad}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-3 font-mono text-[11px] text-neutral-700 font-semibold leading-snug">
                                <span className="shrink-0">
                                  SKU: {item.sku || "S/C"}
                                </span>
                                {serialesDisplay && (
                                  <span className="ml-auto text-right min-w-0 break-all">
                                    S/N: {serialesDisplay}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>

                  {/* Observaciones */}
                  {detailObservaciones && (
                    <div className="text-xs bg-[#FFD23F]/20 border-2 border-black p-2.5 rounded-lg shadow-[2px_2px_0px_#000]">
                      <p className="text-neutral-900 text-[11px] leading-relaxed font-medium break-words">
                        <span className="font-heading font-extrabold text-black uppercase mr-1.5">
                          Instrucciones &amp; Observaciones:
                        </span>
                        {formatInlineText(detailObservaciones)}
                      </p>
                    </div>
                  )}

                  {/* Escudo de Compatibilidad del Ensamble (Orden + Cambios de Taller) */}
                  {detailCompatibilityBundle && (() => {
                    const activeResult =
                      detailCompatibilityBundle.draftEval?.resolvedReplacement
                        ? detailCompatibilityBundle.draftEval.resultadoConCambio
                        : detailCompatibilityBundle.effectiveResult;
                    const activeItems =
                      detailCompatibilityBundle.draftEval?.resolvedReplacement &&
                      detailCompatibilityBundle.draftEval.enrichedReplacement
                        ? (() => {
                            const draftCompIdx =
                              incCompKey === "GENERAL" ? -1 : parseInt(incCompKey, 10);
                            const clone = [...detailCompatibilityBundle.effectiveEnriched];
                            const rep = detailCompatibilityBundle.draftEval!.enrichedReplacement!;
                            const idx =
                              draftCompIdx >= 0 && draftCompIdx < clone.length
                                ? draftCompIdx
                                : clone.findIndex((c) => c.categoria === rep.categoria);
                            if (idx >= 0) clone[idx] = rep;
                            else clone.push(rep);
                            return clone;
                          })()
                        : detailCompatibilityBundle.effectiveEnriched;

                    const cpuItem = activeItems.find((i) => i.categoria === "PROCESADOR");
                    const mbItem = activeItems.find((i) => i.categoria === "PLACA_MADRE");
                    const ramItems = activeItems.filter((i) => i.categoria === "RAM");
                    const criticalErrors = activeResult.alertas.filter((a) => a.tipo === "ERROR");
                    const techWarnings = activeResult.alertas.filter((a) => a.tipo === "WARNING");
                    const socketMismatch = Boolean(
                      cpuItem?.socket &&
                        mbItem?.socket &&
                        cpuItem.socket !== "UNIVERSAL" &&
                        mbItem.socket !== "UNIVERSAL" &&
                        cpuItem.socket !== mbItem.socket
                    );
                    const ramError = criticalErrors.some((a) =>
                      a.titulo.toUpperCase().includes("RAM")
                    );
                    const powerOrCaseError = criticalErrors.some((a) => {
                      const t = a.titulo.toUpperCase();
                      return (
                        t.includes("FUENTE") ||
                        t.includes("CONSUMO") ||
                        t.includes("GABINETE") ||
                        t.includes("RADIADOR") ||
                        t.includes("COOLER")
                      );
                    });
                    const appliedCount =
                      detailCompatibilityBundle.effectiveBuild.appliedReplacements.length;
                    const isPreviewingDraft = Boolean(
                      detailCompatibilityBundle.draftEval?.resolvedReplacement
                    );

                    return (
                      <div
                        className={`border-2 border-black rounded-lg p-2.5 shadow-[2px_2px_0px_#000] space-y-2 ${
                          criticalErrors.length > 0
                            ? "bg-[#FFF1EE]"
                            : techWarnings.length > 0
                            ? "bg-[#FFF9E2]"
                            : "bg-[#EFFAF8]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <div
                              className={`w-6 h-6 rounded-md border-2 border-black flex items-center justify-center shrink-0 shadow-[1px_1px_0px_#000] ${
                                criticalErrors.length > 0
                                  ? "bg-[#E76F51] text-white"
                                  : techWarnings.length > 0
                                  ? "bg-[#FFD23F] text-black"
                                  : "bg-[#2A9D8F] text-white"
                              }`}
                            >
                              {criticalErrors.length > 0 ? (
                                <ShieldAlert className="w-3.5 h-3.5" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[11.5px] font-heading font-extrabold text-black">
                                  Escudo de Compatibilidad de Ensamble
                                </span>
                                <span className="text-[9.5px] font-mono font-bold px-1.5 py-0.2 rounded-full bg-white border border-black text-black">
                                  Motor Armar-PC
                                </span>
                              </div>
                              {(appliedCount > 0 || isPreviewingDraft) && (
                                <span className="block text-[10px] font-mono font-semibold text-neutral-700">
                                  {isPreviewingDraft
                                    ? "Simulando compatibilidad en vivo con el reemplazo escrito..."
                                    : `Evaluando orden con ${appliedCount} reemplazo(s) registrado(s) en taller`}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white border border-black text-black">
                              <Zap className="w-2.5 h-2.5 text-black" />
                              ~{activeResult.consumoTotalWatts}W · Rec. {activeResult.fuenteRecomendadaWatts}W+
                            </span>
                            <span
                              className={`text-[10px] font-mono font-extrabold px-2 py-0.5 rounded-full border border-black shadow-[1px_1px_0px_#000] ${
                                criticalErrors.length > 0
                                  ? "bg-[#E76F51] text-white"
                                  : techWarnings.length > 0
                                  ? "bg-[#FFD23F] text-black"
                                  : "bg-[#2A9D8F] text-white"
                              }`}
                            >
                              {criticalErrors.length > 0
                                ? `${criticalErrors.length} Incompatibilidad(es)`
                                : techWarnings.length > 0
                                ? `${techWarnings.length} Advertencia(s)`
                                : "Compatible ✓"}
                            </span>
                          </div>
                        </div>

                        {/* Resumen rápido en 4 casillas técnicas */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px] font-mono">
                          <div
                            className={`px-2 py-1 rounded border ${
                              socketMismatch
                                ? "border-[#E76F51] bg-white text-[#9E2A15] font-extrabold"
                                : "border-black/25 bg-white/90 text-neutral-800 font-semibold"
                            }`}
                          >
                            <span className="block text-[9px] uppercase text-neutral-500 font-bold">
                              Socket CPU/Placa
                            </span>
                            <span>
                              {cpuItem?.socket && mbItem?.socket
                                ? socketMismatch
                                  ? `${cpuItem.socket} ≠ ${mbItem.socket}`
                                  : `${cpuItem.socket} ✓`
                                : cpuItem?.socket || mbItem?.socket || "Pendiente"}
                            </span>
                          </div>

                          <div
                            className={`px-2 py-1 rounded border ${
                              ramError
                                ? "border-[#E76F51] bg-white text-[#9E2A15] font-extrabold"
                                : "border-black/25 bg-white/90 text-neutral-800 font-semibold"
                            }`}
                          >
                            <span className="block text-[9px] uppercase text-neutral-500 font-bold">
                              Generación RAM
                            </span>
                            <span>
                              {ramItems.length > 0
                                ? ramError
                                  ? `${ramItems[0].ramType || "RAM"} Conflicto`
                                  : `${ramItems[0].ramType || "RAM"} ✓`
                                : "Falta RAM"}
                            </span>
                          </div>

                          <div
                            className={`px-2 py-1 rounded border ${
                              !activeResult.tieneVideo && cpuItem
                                ? "border-[#E76F51] bg-white text-[#9E2A15] font-extrabold"
                                : "border-black/25 bg-white/90 text-neutral-800 font-semibold"
                            }`}
                          >
                            <span className="block text-[9px] uppercase text-neutral-500 font-bold">
                              Salida de Video
                            </span>
                            <span>
                              {activeResult.tieneVideo
                                ? "Con Video ✓"
                                : cpuItem
                                ? "Sin Video (s/iGPU)"
                                : "Pendiente"}
                            </span>
                          </div>

                          <div
                            className={`px-2 py-1 rounded border ${
                              powerOrCaseError
                                ? "border-[#E76F51] bg-white text-[#9E2A15] font-extrabold"
                                : "border-black/25 bg-white/90 text-neutral-800 font-semibold"
                            }`}
                          >
                            <span className="block text-[9px] uppercase text-neutral-500 font-bold">
                              Chasis &amp; Energía
                            </span>
                            <span>
                              {powerOrCaseError ? "Revisar límite" : "Verificado ✓"}
                            </span>
                          </div>
                        </div>

                        {/* Detalle de errores críticos o advertencias */}
                        {(criticalErrors.length > 0 || techWarnings.length > 0) && (
                          <div className="space-y-1.5 pt-0.5">
                            {criticalErrors.map((err, idx) => (
                              <div
                                key={`err-${idx}`}
                                className="bg-white border-2 border-[#E76F51] rounded-md p-2 text-[11px] leading-snug"
                              >
                                <div className="font-heading font-extrabold text-[#9E2A15] flex items-center gap-1">
                                  <AlertCircle className="w-3.5 h-3.5 text-[#E76F51] shrink-0" />
                                  <span>{err.titulo}</span>
                                </div>
                                <p className="text-neutral-800 font-medium mt-0.5">
                                  {err.detalle}
                                </p>
                              </div>
                            ))}
                            {techWarnings.map((warn, idx) => (
                              <div
                                key={`warn-${idx}`}
                                className="bg-white border border-black/40 rounded-md p-2 text-[11px] leading-snug"
                              >
                                <div className="font-heading font-extrabold text-amber-900 flex items-center gap-1">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  <span>{warn.titulo}</span>
                                </div>
                                <p className="text-neutral-800 font-medium mt-0.5">
                                  {warn.detalle}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* COLUMNA DERECHA: Incidencias, Fallos, Cambios o Ajustes Técnicos en Taller */}
                <div className="border-2 border-black rounded-lg p-3 bg-[#FAF6EE] shadow-[2px_2px_0px_#000] space-y-3 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-[#E76F51] shrink-0" />
                      <span className="text-xs font-heading font-extrabold text-black uppercase">
                        Fallo, Cambio o Ajuste Técnico de Componente
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white border border-black text-neutral-800">
                      {selectedOrderForDetail.incidenciasComponentes?.length || 0} registradas
                    </span>
                  </div>

                  {/* Formulario compacto de registro */}
                  <div className="space-y-2.5 bg-white border-2 border-black rounded-lg p-2.5">
                    <div className="space-y-2.5">
                      <div className="space-y-1">
                        <label className="text-[10px] font-mono font-bold uppercase text-neutral-700 block">
                          Componente afectado *
                        </label>
                        <CleanSelect
                          value={incCompKey}
                          onChange={(val) => {
                            setIncCompKey(val || "GENERAL");
                          }}
                          options={[
                            ...selectedOrderForDetail.componentes.map((c, idx) => ({
                              value: String(idx),
                              label: `[${c.categoria}] ${formatearNombreComponenteBasico(
                                c.descripcion,
                                c.categoria
                              )}${c.sku ? ` · SKU ${c.sku}` : ""}`,
                            })),
                            {
                              value: "GENERAL",
                              label: "GENERAL / OTRO COMPONENTE DEL EQUIPO",
                            },
                          ]}
                          size="sm"
                          fullWidth
                          dropdownWidth="w-full"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-mono font-bold uppercase text-neutral-700 block">
                          Acción / Tipo de incidencia
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {[
                            { id: "CAMBIO_POR_FALLO" as const, label: "Cambio x Fallo" },
                            { id: "GOLPEADO_ROTO" as const, label: "Golpeado / Roto" },
                            { id: "ERROR_ASESORAMIENTO" as const, label: "Error Asesoramiento" },
                            { id: "DEVOLUCION_NOTA_CREDITO" as const, label: "Devolución / NC" },
                            { id: "AJUSTE_PARA_FUNCIONAR" as const, label: "Ajuste / Fix" },
                            { id: "FALLA_DETECTADA" as const, label: "Solo Falla" },
                          ].map((opt) => {
                            const active = incTipo === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setIncTipo(opt.id)}
                                className={`px-2 py-1.5 rounded border-2 border-black text-[10.5px] font-heading font-extrabold cursor-pointer transition-all whitespace-nowrap ${
                                  active
                                    ? opt.id === "CAMBIO_POR_FALLO"
                                      ? "bg-[#E76F51] text-white shadow-[1px_1px_0px_#000]"
                                      : opt.id === "GOLPEADO_ROTO"
                                      ? "bg-[#9E2A2B] text-white shadow-[1px_1px_0px_#000]"
                                      : opt.id === "ERROR_ASESORAMIENTO"
                                      ? "bg-[#7C3AED] text-white shadow-[1px_1px_0px_#000]"
                                      : opt.id === "DEVOLUCION_NOTA_CREDITO"
                                      ? "bg-[#1D4ED8] text-white shadow-[1px_1px_0px_#000]"
                                      : opt.id === "AJUSTE_PARA_FUNCIONAR"
                                      ? "bg-[#2A9D8F] text-white shadow-[1px_1px_0px_#000]"
                                      : "bg-[#FFD23F] text-black shadow-[1px_1px_0px_#000]"
                                    : "bg-[#FAF6EE] text-black hover:bg-neutral-100"
                                }`}
                                title={opt.label}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-mono font-bold uppercase text-neutral-700 block">
                        Falla detectada o qué se tuvo que hacer para que funcione *
                      </label>
                      <input
                        type="text"
                        value={incDetalle}
                        onChange={(e) => setIncDetalle(e.target.value.replace(/\r?\n/g, " "))}
                        onPaste={(e) => {
                          const items = Array.from(e.clipboardData?.items || []);
                          const pastedFiles = items
                            .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
                            .map((it) => it.getAsFile())
                            .filter((f): f is File => Boolean(f));
                          if (pastedFiles.length > 0) {
                            e.preventDefault();
                            void handleAttachMediaFiles(pastedFiles);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleRegistrarIncidencia();
                          }
                        }}
                        placeholder={
                          incTipo === "CAMBIO_POR_FALLO"
                            ? "Ej: GPU no daba imagen en banco, se reemplazó por otra unidad nueva"
                            : incTipo === "GOLPEADO_ROTO"
                            ? "Ej: Gabinete con abolladura en esquina / panel roto, se reemplazó unidad"
                            : incTipo === "ERROR_ASESORAMIENTO"
                            ? "Ej: Se facturó CPU AM5 para placa AM4 / pieza incompatible, se gestionó cambio"
                            : incTipo === "DEVOLUCION_NOTA_CREDITO"
                            ? "Ej: Devolución de componente / Nota de Crédito N° ... por cambio de modelo"
                            : incTipo === "AJUSTE_PARA_FUNCIONAR"
                            ? "Ej: Se actualizó BIOS F32 para reconocer el procesador Ryzen / perfil XMP"
                            : "Ej: Puerto HDMI sin señal en pruebas iniciales"
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-[#FFFDF9] border-2 border-black rounded-md font-medium text-black placeholder:text-neutral-400 focus:outline-none focus:bg-white"
                      />
                    </div>

                    {/* Carga de Evidencia Multimedia (Fotos / Videos) */}
                    <div className="space-y-2 pt-1 border-t border-black/15">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <input
                            ref={mediaInputRef}
                            type="file"
                            accept="image/*,video/mp4,video/webm,video/quicktime"
                            multiple
                            className="hidden"
                            onChange={(e) => {
                              if (e.target.files && e.target.files.length > 0) {
                                void handleAttachMediaFiles(e.target.files);
                                e.target.value = "";
                              }
                            }}
                          />
                          <button
                            type="button"
                            disabled={
                              isProcessingMedia ||
                              incPendingMedia.length >= MAX_INCIDENCIA_MEDIA_FILES
                            }
                            onClick={() => mediaInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border-2 border-black bg-[#FAF6EE] hover:bg-[#FFD23F]/40 disabled:opacity-45 text-black text-[11px] font-heading font-extrabold cursor-pointer shadow-[1px_1px_0px_#000] transition-colors"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>
                              {isProcessingMedia
                                ? "Procesando..."
                                : "Adjuntar Foto / Video"}
                            </span>
                          </button>
                          <span className="text-[10px] font-mono text-neutral-600">
                            Máx. {MAX_INCIDENCIA_MEDIA_FILES} archivos · Video ≤ 15 MB · Ctrl+V para capturas
                          </span>
                        </div>
                      </div>

                      {incPendingMedia.length > 0 && (
                        <div className="flex items-center gap-2 flex-wrap">
                          {incPendingMedia.map((att) => (
                            <div
                              key={att.mediaId}
                              className="relative group w-16 h-16 rounded-md border-2 border-black bg-neutral-900 overflow-hidden shadow-[1px_1px_0px_#000]"
                              title={`${att.fileName} (${formatBytesShort(att.sizeBytes)})`}
                            >
                              {att.thumbDataUrl ? (
                                <img
                                  src={att.thumbDataUrl}
                                  alt={att.fileName}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex flex-col items-center justify-center text-white p-1">
                                  <Film className="w-5 h-5" />
                                  <span className="text-[8px] font-mono font-bold mt-0.5 truncate max-w-full">
                                    VIDEO
                                  </span>
                                </div>
                              )}
                              {att.kind === "video" && (
                                <span className="absolute bottom-0.5 left-0.5 px-1 py-0.2 rounded bg-black/85 text-[#FFD23F] text-[8px] font-mono font-extrabold inline-flex items-center gap-0.5">
                                  <Play className="w-2 h-2 fill-current" />
                                  {formatBytesShort(att.sizeBytes)}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setIncPendingMedia((prev) =>
                                    prev.filter((p) => p.mediaId !== att.mediaId)
                                  )
                                }
                                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/85 text-white hover:bg-[#E76F51] text-[10px] font-bold flex items-center justify-center cursor-pointer"
                                title="Quitar archivo"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {isIncidenciaConReemplazo(incTipo) && (
                      <div className="space-y-2 pt-1 border-t border-black/15">
                        <div className="space-y-1">
                          <label className="text-[10px] font-mono font-bold uppercase text-neutral-700 block">
                            Pieza / Modelo de reemplazo o detalle del cambio (opcional)
                          </label>
                          <input
                            type="text"
                            list="inc-reemplazo-catalog-list"
                            value={incReemplazo}
                            onChange={(e) => setIncReemplazo(e.target.value.replace(/\r?\n/g, " "))}
                            placeholder="Ej: Mismo modelo nuevo sellado / CPU AMD AM4 Ryzen 7 5700G..."
                            className="w-full px-2.5 py-1.5 text-xs bg-[#FFFDF9] border-2 border-black rounded-md font-medium text-black placeholder:text-neutral-400 focus:outline-none focus:bg-white"
                          />
                          {detailCompatibilityBundle &&
                            detailCompatibilityBundle.replacementSuggestions.length > 0 && (
                              <datalist id="inc-reemplazo-catalog-list">
                                {detailCompatibilityBundle.replacementSuggestions.map((sug) => (
                                  <option
                                    key={`${sug.sku}-${sug.descripcion}`}
                                    value={sug.descripcion}
                                  >
                                    {`SKU ${sug.sku} · [${sug.categoria}]`}
                                  </option>
                                ))}
                              </datalist>
                            )}
                        </div>

                        {incCompKey !== "GENERAL" && (
                          <div className="space-y-1.5">
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-black cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={incActualizarPieza}
                                onChange={(e) => setIncActualizarPieza(e.target.checked)}
                                className="w-3.5 h-3.5 accent-black cursor-pointer"
                              />
                              <RefreshCw className="w-3 h-3 text-[#2A9D8F]" />
                              Actualizar SKU / Serial del componente reemplazado en la orden
                            </label>
                            {incActualizarPieza && (
                              <div className="space-y-1">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    value={incNuevoSku}
                                    onChange={(e) => setIncNuevoSku(e.target.value.replace(/\r?\n/g, ""))}
                                    placeholder="Nuevo SKU (si cambió)"
                                    className="w-full px-2.5 py-1 text-xs font-mono bg-[#FFFDF9] border-2 border-black rounded-md text-black placeholder:text-neutral-400"
                                  />
                                  <input
                                    type="text"
                                    value={incNuevoSerial}
                                    onChange={(e) => setIncNuevoSerial(e.target.value.replace(/\r?\n/g, ""))}
                                    placeholder="Nuevo Serial / S/N físico"
                                    className="w-full px-2.5 py-1 text-xs font-mono bg-[#FFFDF9] border-2 border-black rounded-md text-black placeholder:text-neutral-400"
                                  />
                                </div>
                                {detailCompatibilityBundle?.matchedNewSkuEntry && (
                                  <div className="flex items-center justify-between gap-2 flex-wrap text-[10.5px] font-mono bg-[#FAF6EE] border border-black/30 rounded px-2 py-1">
                                    <span className="text-neutral-800 truncate">
                                      SKU {incNuevoSku.trim()}:{" "}
                                      <strong>
                                        {detailCompatibilityBundle.matchedNewSkuEntry.descripcion}
                                      </strong>
                                    </span>
                                    {incReemplazo.trim().toLowerCase() !==
                                      detailCompatibilityBundle.matchedNewSkuEntry.descripcion
                                        .trim()
                                        .toLowerCase() && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setIncReemplazo(
                                            detailCompatibilityBundle.matchedNewSkuEntry!.descripcion
                                          )
                                        }
                                        className="px-1.5 py-0.5 rounded bg-[#FFD23F] border border-black text-[10px] font-bold text-black cursor-pointer shrink-0 hover:bg-yellow-400"
                                      >
                                        Usar este modelo
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Verificación en vivo del Motor de Compatibilidad sobre la pieza de reemplazo */}
                        {detailCompatibilityBundle?.draftEval?.resolvedReplacement && (() => {
                          const dEval = detailCompatibilityBundle.draftEval!;
                          const repItem = dEval.enrichedReplacement;
                          if (dEval.erroresDelCambio.length > 0) {
                            return (
                              <div className="bg-[#FFF1EE] border-2 border-[#E76F51] rounded-md p-2.5 space-y-2 shadow-[2px_2px_0px_#E76F51]">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div className="flex items-center gap-1.5 text-[#9E2A15] font-heading font-extrabold text-xs">
                                    <ShieldAlert className="w-4 h-4 text-[#E76F51] shrink-0" />
                                    <span>
                                      Incompatibilidad detectada en el reemplazo (
                                      {dEval.erroresDelCambio.length})
                                    </span>
                                  </div>
                                  {repItem && (
                                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-white border border-[#E76F51] text-[#9E2A15]">
                                      {[
                                        repItem.categoria,
                                        repItem.socket && repItem.socket !== "UNIVERSAL"
                                          ? repItem.socket
                                          : null,
                                        repItem.ramType && repItem.ramType !== "UNIVERSAL"
                                          ? repItem.ramType
                                          : null,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </span>
                                  )}
                                </div>
                                <div className="space-y-1.5">
                                  {dEval.erroresDelCambio.map((err, idx) => (
                                    <div
                                      key={idx}
                                      className="bg-white border border-[#E76F51] rounded p-1.5 text-[11px] leading-snug"
                                    >
                                      <strong className="text-[#9E2A15] block font-bold">
                                        • {err.titulo}
                                      </strong>
                                      <span className="text-neutral-800">{err.detalle}</span>
                                    </div>
                                  ))}
                                </div>
                                <label className="flex items-start gap-1.5 pt-0.5 text-[11px] font-bold text-[#9E2A15] cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={incForceIncompatible}
                                    onChange={(e) => setIncForceIncompatible(e.target.checked)}
                                    className="w-3.5 h-3.5 mt-0.5 accent-[#E76F51] cursor-pointer shrink-0"
                                  />
                                  <span>
                                    Confirmar y guardar igualmente bajo responsabilidad técnica (forzar registro con incompatibilidad)
                                  </span>
                                </label>
                              </div>
                            );
                          }

                          if (dEval.warningsDelCambio.length > 0) {
                            return (
                              <div className="bg-[#FFF9E2] border-2 border-black rounded-md p-2 space-y-1">
                                <div className="flex items-center gap-1.5 text-amber-900 font-heading font-extrabold text-[11px]">
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                  <span>
                                    Compatible físicamente · {dEval.warningsDelCambio.length} advertencia(s) técnica(s)
                                  </span>
                                </div>
                                {dEval.warningsDelCambio.map((w, idx) => (
                                  <p key={idx} className="text-[10.5px] text-neutral-800 leading-snug">
                                    <strong>• {w.titulo}:</strong> {w.detalle}
                                  </p>
                                ))}
                              </div>
                            );
                          }

                          return (
                            <div className="bg-[#EFFAF8] border-2 border-[#2A9D8F] rounded-md px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 text-[#17635A] text-[11px] font-heading font-extrabold">
                                <ShieldCheck className="w-3.5 h-3.5 text-[#2A9D8F] shrink-0" />
                                <span>
                                  Reemplazo compatible con los componentes de la orden
                                </span>
                              </div>
                              {repItem && (
                                <span className="text-[10px] font-mono font-bold text-[#17635A]">
                                  {[
                                    repItem.socket && repItem.socket !== "UNIVERSAL"
                                      ? repItem.socket
                                      : null,
                                    repItem.ramType && repItem.ramType !== "UNIVERSAL"
                                      ? repItem.ramType
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={
                          isSavingIncidencia ||
                          !incDetalle.trim() ||
                          (isIncidenciaConReemplazo(incTipo) &&
                            Boolean(
                              detailCompatibilityBundle?.draftEval &&
                                detailCompatibilityBundle.draftEval.erroresDelCambio.length > 0 &&
                                !incForceIncompatible
                            ))
                        }
                        onClick={() => void handleRegistrarIncidencia()}
                        className="px-3 py-1.5 bg-black hover:bg-neutral-800 disabled:opacity-45 text-[#FFD23F] text-xs font-heading font-extrabold rounded-md border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer transition-all"
                      >
                        {isSavingIncidencia ? "Guardando..." : "+ Guardar Incidencia"}
                      </button>
                    </div>
                  </div>

                  {/* Historial de incidencias guardadas */}
                  {selectedOrderForDetail.incidenciasComponentes &&
                    selectedOrderForDetail.incidenciasComponentes.length > 0 && (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                        {selectedOrderForDetail.incidenciasComponentes.map((inc) => {
                          const badgeClass =
                            inc.tipo === "CAMBIO_POR_FALLO"
                              ? "bg-[#E76F51] text-white"
                              : inc.tipo === "GOLPEADO_ROTO"
                              ? "bg-[#9E2A2B] text-white"
                              : inc.tipo === "ERROR_ASESORAMIENTO"
                              ? "bg-[#7C3AED] text-white"
                              : inc.tipo === "DEVOLUCION_NOTA_CREDITO"
                              ? "bg-[#1D4ED8] text-white"
                              : inc.tipo === "AJUSTE_PARA_FUNCIONAR"
                              ? "bg-[#2A9D8F] text-white"
                              : "bg-[#FFD23F] text-black";
                          const badgeLabel =
                            inc.tipo === "CAMBIO_POR_FALLO"
                              ? "Cambio x Fallo"
                              : inc.tipo === "GOLPEADO_ROTO"
                              ? "Golpeado / Roto"
                              : inc.tipo === "ERROR_ASESORAMIENTO"
                              ? "Error Asesoramiento"
                              : inc.tipo === "DEVOLUCION_NOTA_CREDITO"
                              ? "Devolución / NC"
                              : inc.tipo === "AJUSTE_PARA_FUNCIONAR"
                              ? "Ajuste Técnico"
                              : "Falla Detectada";
                          const savedEval =
                            detailCompatibilityBundle?.savedConflictsMap.get(inc.id) || null;
                          const hasSavedCompatErrors = Boolean(
                            savedEval && savedEval.erroresDelCambio.length > 0
                          );
                          const hasSavedCompatWarnings = Boolean(
                            savedEval &&
                              savedEval.erroresDelCambio.length === 0 &&
                              savedEval.warningsDelCambio.length > 0
                          );
                          const isVerifiedCompatibleSwap = Boolean(
                            savedEval?.resolvedReplacement &&
                              savedEval.erroresDelCambio.length === 0 &&
                              savedEval.warningsDelCambio.length === 0
                          );
                          return (
                            <div
                              key={inc.id}
                              className={`border-2 rounded-md p-2 text-xs flex items-start justify-between gap-2 shadow-[1px_1px_0px_#000] ${
                                hasSavedCompatErrors
                                  ? "bg-[#FFF5F2] border-[#E76F51]"
                                  : "bg-white border-black"
                              }`}
                            >
                              <div className="min-w-0 space-y-1 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`text-[9.5px] font-mono font-extrabold px-1.5 py-0.5 rounded border border-black uppercase ${badgeClass}`}
                                  >
                                    {badgeLabel}
                                  </span>
                                  <span className="font-bold text-black">
                                    {formatearNombreComponenteBasico(
                                      inc.descripcionComponente,
                                      inc.categoria
                                    )}
                                  </span>
                                  {inc.sku && (
                                    <span className="text-[10px] font-mono text-neutral-600 font-semibold">
                                      (SKU: {inc.sku})
                                    </span>
                                  )}
                                  <span className="text-[10px] font-mono text-neutral-500">
                                    · {inc.fecha}
                                  </span>
                                  {hasSavedCompatErrors && (
                                    <span className="inline-flex items-center gap-1 text-[9.5px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-[#E76F51] text-white border border-black">
                                      <ShieldAlert className="w-2.5 h-2.5" />
                                      Incompatibilidad ({savedEval!.erroresDelCambio.length})
                                    </span>
                                  )}
                                  {isVerifiedCompatibleSwap && (
                                    <span className="inline-flex items-center gap-1 text-[9.5px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#EFFAF8] text-[#17635A] border border-[#2A9D8F]">
                                      <ShieldCheck className="w-2.5 h-2.5 text-[#2A9D8F]" />
                                      Compatible
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-neutral-900 font-medium leading-snug break-words">
                                  {formatInlineText(inc.detalle)}
                                  {inc.reemplazo ? ` → Reemplazo: ${formatInlineText(inc.reemplazo)}` : ""}
                                  {inc.nuevoSku ? ` · Nuevo SKU: ${inc.nuevoSku}` : ""}
                                  {inc.nuevoSerial ? ` · Nuevo S/N: ${inc.nuevoSerial}` : ""}
                                </p>
                                {hasSavedCompatErrors && (
                                  <div className="bg-white border border-[#E76F51] rounded p-1.5 space-y-1 mt-1">
                                    {savedEval!.erroresDelCambio.map((err, idx) => (
                                      <div key={idx} className="text-[10.5px] leading-snug">
                                        <strong className="text-[#9E2A15] font-bold block">
                                          ⚠️ {err.titulo}
                                        </strong>
                                        <span className="text-neutral-800">{err.detalle}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {hasSavedCompatWarnings && (
                                  <div className="bg-[#FFF9E2] border border-amber-500 rounded p-1.5 space-y-0.5 mt-1">
                                    {savedEval!.warningsDelCambio.map((w, idx) => (
                                      <p key={idx} className="text-[10.5px] text-amber-950 leading-snug">
                                        <strong>⚡ {w.titulo}:</strong> {w.detalle}
                                      </p>
                                    ))}
                                  </div>
                                )}
                                {inc.media && inc.media.length > 0 && (
                                  <div className="flex items-center gap-1.5 flex-wrap pt-1">
                                    {inc.media.map((att) => (
                                      <button
                                        key={att.mediaId}
                                        type="button"
                                        onClick={() => void handleOpenMediaViewer(att)}
                                        className="relative w-12 h-12 rounded border border-black bg-neutral-900 overflow-hidden cursor-pointer hover:ring-2 hover:ring-[#2A9D8F] transition-all shrink-0"
                                        title={`Ver ${att.kind === "video" ? "video" : "foto"}: ${att.fileName}`}
                                      >
                                        {att.thumbDataUrl ? (
                                          <img
                                            src={att.thumbDataUrl}
                                            alt={att.fileName}
                                            className="w-full h-full object-cover"
                                          />
                                        ) : (
                                          <div className="w-full h-full flex items-center justify-center text-white">
                                            {att.kind === "video" ? (
                                              <Film className="w-4 h-4" />
                                            ) : (
                                              <ImageIcon className="w-4 h-4" />
                                            )}
                                          </div>
                                        )}
                                        {att.kind === "video" && (
                                          <span className="absolute inset-0 bg-black/35 flex items-center justify-center">
                                            <Play className="w-4 h-4 text-[#FFD23F] fill-current drop-shadow" />
                                          </span>
                                        )}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={isSendingWhatsApp}
                                  onClick={() =>
                                    void handleSendOrderToWhatsApp(
                                      selectedOrderForDetail,
                                      inc
                                    )
                                  }
                                  className="p-1 rounded border border-black bg-[#2A9D8F] hover:bg-[#238276] disabled:opacity-45 text-white cursor-pointer transition-colors"
                                  title="Enviar solo esta novedad a WhatsApp"
                                >
                                  <Send className="w-3 h-3 text-white" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingIncidencia}
                                  onClick={() =>
                                    void handleEliminarIncidencia(selectedOrderForDetail.id, inc.id)
                                  }
                                  className="text-neutral-500 hover:text-[#E76F51] font-bold text-xs px-1 cursor-pointer shrink-0"
                                  title="Eliminar incidencia"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                </div>

              </div>

              {/* Pie de Acciones Horizontal */}
              <div className="pt-2.5 border-t-2 border-black flex flex-col sm:flex-row items-center justify-between gap-2">
                <button
                  onClick={() => setSelectedOrderForDetail(null)}
                  className="w-full sm:w-auto px-4 py-2 border-2 border-black rounded-lg text-xs font-heading font-extrabold text-black bg-[#FFFDF9] hover:bg-neutral-200 shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer transition-all"
                >
                  Cerrar
                </button>

                <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
                  <button
                    type="button"
                    disabled={isSendingWhatsApp}
                    onClick={() => void handleSendOrderToWhatsApp(selectedOrderForDetail)}
                    className="px-3.5 py-2 border-2 border-black bg-[#2A9D8F] hover:bg-[#238276] disabled:opacity-50 text-white text-xs font-heading font-extrabold rounded-lg flex items-center gap-1.5 shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer transition-all"
                    title={`Enviar resumen al grupo ${MONTAJES_WHATSAPP_GROUP_ID}`}
                  >
                    <Send className="w-3.5 h-3.5 text-white" />
                    <span>
                      {isSendingWhatsApp
                        ? "Enviando..."
                        : (selectedOrderForDetail.incidenciasComponentes?.length || 0) > 0
                        ? "Enviar Novedad a WhatsApp"
                        : "Enviar a WhatsApp"}
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      const ord = selectedOrderForDetail;
                      setSelectedOrderForDetail(null);
                      setSelectedOrderForCert(ord);
                    }}
                    className="px-3.5 py-2 border-2 border-black bg-[#FFD23F] hover:bg-yellow-400 text-black text-xs font-heading font-extrabold rounded-lg flex items-center gap-1.5 shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer transition-all"
                  >
                    <Printer className="w-3.5 h-3.5 text-black" />
                    <span>Imprimir Sticker</span>
                  </button>

                  {selectedOrderForDetail.estado.toLowerCase() !== "entregado" &&
                    selectedOrderForDetail.estado.toLowerCase() !== "entregada" && (
                      <button
                        onClick={() => {
                          handleEntregar(selectedOrderForDetail.id);
                        }}
                        className="px-4 py-2 bg-black hover:bg-neutral-800 text-[#FFD23F] text-xs font-heading font-extrabold rounded-lg border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer transition-all"
                      >
                        Entregar al Cliente
                      </button>
                    )}
                </div>
              </div>

            </div>
          </div>
        )}

        {/* Visor de Evidencia Multimedia (Foto / Video) de Incidencias */}
        {mediaViewerState && (
          <div
            className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-3 sm:p-6 animate-in fade-in"
            onClick={() => setMediaViewerState(null)}
          >
            <div
              className="bg-[#FFFDF9] rounded-xl border-2 border-black shadow-[6px_6px_0px_#000] max-w-3xl w-full p-3 sm:p-4 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2 border-b-2 border-black pb-2">
                <div className="min-w-0 flex items-center gap-2">
                  {mediaViewerState.attachment.kind === "video" ? (
                    <Film className="w-4 h-4 text-[#E76F51] shrink-0" />
                  ) : (
                    <ImageIcon className="w-4 h-4 text-[#2A9D8F] shrink-0" />
                  )}
                  <span className="text-xs font-mono font-bold text-black truncate">
                    {mediaViewerState.attachment.fileName} (
                    {formatBytesShort(mediaViewerState.attachment.sizeBytes)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMediaViewerState(null)}
                  className="text-neutral-600 hover:text-black font-bold text-lg px-1.5 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="bg-black rounded-lg border-2 border-black overflow-hidden flex items-center justify-center min-h-[240px] max-h-[75dvh]">
                {mediaViewerState.loading ? (
                  <span className="text-xs font-mono font-bold text-white py-12">
                    Cargando evidencia multimedia desde MySQL...
                  </span>
                ) : mediaViewerState.dataUrl ? (
                  mediaViewerState.attachment.kind === "video" ? (
                    <video
                      src={mediaViewerState.dataUrl}
                      controls
                      autoPlay
                      playsInline
                      className="max-w-full max-h-[72dvh] w-auto h-auto"
                    />
                  ) : (
                    <img
                      src={mediaViewerState.dataUrl}
                      alt={mediaViewerState.attachment.fileName}
                      className="max-w-full max-h-[72dvh] object-contain"
                    />
                  )
                ) : (
                  <span className="text-xs font-mono font-bold text-[#E76F51] py-12 px-4 text-center">
                    No se pudo recuperar el archivo multimedia desde la base de datos.
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

      </div>

      {/* Modal Sticker Térmico Configurable (80mm / 58mm) para Identificación de Montaje */}
      {selectedOrderForCert && typeof document !== "undefined" && createPortal((
        <div
          id="thermal-print-modal-overlay"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4 print:static print:inset-auto print:bg-transparent print:p-0 print:block animate-in fade-in"
        >
          <style media="print">{buildThermalPrintCss(thermalSettings)}</style>

          {/* Estilos especiales para ultra negro y cabezales térmicos POS */}
          <style>{`
            .thermal-pure-black {
              color: #000000 !important;
              -webkit-text-fill-color: #000000 !important;
              opacity: 1 !important;
            }
            .thermal-label {
              color: #000000 !important;
              -webkit-text-fill-color: #000000 !important;
              font-weight: 900 !important;
              opacity: 1 !important;
            }
            .thermal-value {
              color: #000000 !important;
              -webkit-text-fill-color: #000000 !important;
              font-weight: 900 !important;
              opacity: 1 !important;
            }
            .thermal-ultra-black {
              color: #000000 !important;
              -webkit-text-fill-color: #000000 !important;
              font-weight: 900 !important;
            }
            .thermal-ultra-black-title {
              color: #000000 !important;
              -webkit-text-fill-color: #000000 !important;
              font-weight: 900 !important;
            }
            .thermal-ultra-mode,
            .thermal-ultra-mode * {
              color: #000000 !important;
              -webkit-text-fill-color: #000000 !important;
              font-weight: 900 !important;
            }
            @media print {
              body.thermal-80mm-print,
              body.thermal-80mm-print #thermal-sticker-wrapper,
              body.thermal-80mm-print #thermal-sticker-80mm,
              body.thermal-80mm-print #thermal-sticker-80mm * {
                background: #ffffff !important;
                background-color: #ffffff !important;
                color: #000000 !important;
                -webkit-text-fill-color: #000000 !important;
                border-color: #000000 !important;
                opacity: 1 !important;
                text-shadow: none !important;
                filter: none !important;
              }
              .thermal-label,
              .thermal-value,
              .thermal-ultra-black,
              .thermal-ultra-black-title,
              .thermal-ultra-mode,
              .thermal-ultra-mode * {
                color: #000000 !important;
                -webkit-text-fill-color: #000000 !important;
                font-weight: 900 !important;
              }
            }
          `}</style>

          <div
            id="thermal-print-modal-card"
            className="bg-[#FFFDF9] rounded-xl w-full max-w-[96vw] sm:max-w-lg p-3.5 sm:p-5 shadow-[4px_4px_0px_#000] sm:shadow-[6px_6px_0px_#000] space-y-4 border-2 border-black max-h-[94dvh] overflow-y-auto overscroll-contain print:w-auto print:max-w-none print:max-h-none print:overflow-visible print:p-0 print:m-0 print:border-0 print:shadow-none print:rounded-none print:bg-white"
          >

            {/* Cabecera del modal (oculta al imprimir) */}
            <div className="flex items-start justify-between gap-2 border-b-2 border-black pb-3 print:hidden">
              <div className="min-w-0">
                <h2 className="text-base font-heading font-extrabold text-black flex items-center gap-2">
                  <Printer className="w-4 h-4 text-black" />
                  <span>Sticker: {stickerHeaderTitle} · {activeThermalMeta.pageWidthMm}mm</span>
                </h2>
                <p className="text-[11px] text-neutral-700 font-mono font-semibold mt-0.5">
                  {activeThermalMeta.shortLabel} ({activeThermalContentMm}mm útil) · {thermalSettings.scalePct}% · {thermalSettings.highContrast ? "Negro Intenso ON" : "Estándar"}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowThermalConfig((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-heading font-extrabold border-2 border-black shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer ${
                    showThermalConfig
                      ? "bg-black text-[#FFD23F]"
                      : "bg-[#FFD23F] text-black hover:bg-yellow-400"
                  }`}
                  title="Calibrar papel, márgenes, escala y oscuridad de tinta"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Calibrar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrderForCert(null)}
                  className="text-neutral-500 hover:text-black p-1.5 rounded-lg hover:bg-neutral-200 cursor-pointer transition-colors"
                  title="Cerrar vista previa"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Panel Colapsable de Calibración de Impresora Térmica */}
            {showThermalConfig && (
              <div className="rounded-xl border-2 border-black bg-[#FAF6EE] p-4 space-y-3.5 text-xs shadow-[3px_3px_0px_#000] print:hidden animate-in fade-in">
                <div className="flex items-center justify-between border-b-2 border-black pb-2.5">
                  <span className="font-heading font-extrabold text-black text-xs uppercase tracking-wide flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-black" />
                    Calibración de Impresora Térmica
                  </span>
                  <button
                    type="button"
                    onClick={() => setThermalSettings(resetThermalPrintSettings())}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-bold text-black bg-[#FFFDF9] hover:bg-[#FFD23F] border border-black shadow-[1px_1px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] cursor-pointer transition-all"
                  >
                    <RotateCcw className="w-3 h-3 text-black" />
                    <span>Restablecer</span>
                  </button>
                </div>

                {/* Ancho de papel */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-heading font-extrabold text-black uppercase tracking-wider">
                    Ancho del rollo / cabezal:
                  </label>
                  <div className="grid grid-cols-1 xs:grid-cols-3 gap-2">
                    {(Object.keys(THERMAL_PROFILE_META) as ThermalPaperProfile[]).map((key) => {
                      const active = thermalSettings.paperProfile === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => updateThermalSetting("paperProfile", key)}
                          className={`px-2 py-1.5 rounded-lg text-xs font-heading border-2 border-black text-center transition-all cursor-pointer ${
                            active
                              ? "bg-black text-[#FFD23F] font-extrabold shadow-[2px_2px_0px_#000]"
                              : "bg-[#FFFDF9] text-black font-bold shadow-[1px_1px_0px_#000] hover:bg-[#FFD23F]"
                          }`}
                        >
                          {THERMAL_PROFILE_META[key].shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Formato y Márgenes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-heading font-extrabold text-black uppercase tracking-wider">
                      Largo de corte:
                    </label>
                    <ThermalLengthSelect
                      value={thermalSettings.lengthMode}
                      onChange={(val) => updateThermalSetting("lengthMode", val)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-heading font-extrabold text-black uppercase tracking-wider">
                      Márgenes laterales (X):
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[0, 1, 2, 4].map((mm) => (
                        <button
                          key={mm}
                          type="button"
                          onClick={() => updateThermalSetting("marginMm", mm)}
                          className={`flex-1 py-1.5 rounded-lg text-xs font-mono border-2 border-black transition-all cursor-pointer ${
                            thermalSettings.marginMm === mm
                              ? "bg-black text-[#FFD23F] font-bold shadow-[2px_2px_0px_#000]"
                              : "bg-[#FFFDF9] text-black font-bold shadow-[1px_1px_0px_#000] hover:bg-[#FFD23F]"
                          }`}
                        >
                          {mm}mm
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Escala y Centrados X / Y */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-heading font-bold text-black">Escala:</span>
                      <span className="font-mono font-black text-black">{thermalSettings.scalePct}%</span>
                    </div>
                    <input
                      type="range"
                      min={80}
                      max={120}
                      step={5}
                      value={thermalSettings.scalePct}
                      onChange={(e) => updateThermalSetting("scalePct", Number(e.target.value))}
                      className="w-full accent-black cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-heading font-bold text-black">Posición (X):</span>
                      <span className="font-mono font-black text-black">
                        {thermalSettings.offsetXMm > 0 ? `+${thermalSettings.offsetXMm}` : thermalSettings.offsetXMm}mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-8}
                      max={8}
                      step={0.5}
                      value={thermalSettings.offsetXMm}
                      onChange={(e) => updateThermalSetting("offsetXMm", Number(e.target.value))}
                      className="w-full accent-black cursor-pointer"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-heading font-bold text-black">Subir/Bajar (Y):</span>
                      <span className="font-mono font-black text-black">
                        {thermalSettings.offsetYMm > 0 ? `+${thermalSettings.offsetYMm}` : thermalSettings.offsetYMm}mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-30}
                      max={15}
                      step={1}
                      value={thermalSettings.offsetYMm}
                      onChange={(e) => updateThermalSetting("offsetYMm", Number(e.target.value))}
                      className="w-full accent-black cursor-pointer"
                      title="Desplaza el inicio verticalmente. Valores negativos (-15mm, -25mm) contrarrestan el avance en blanco de la impresora"
                    />
                    <div className="flex items-center justify-between text-[10px] pt-0.5">
                      <button
                        type="button"
                        onClick={() => updateThermalSetting("offsetYMm", -20)}
                        className="hover:text-black font-mono font-bold underline cursor-pointer text-neutral-800"
                      >
                        Subir -20mm
                      </button>
                      <button
                        type="button"
                        onClick={() => updateThermalSetting("offsetYMm", -10)}
                        className="hover:text-black font-mono font-bold underline cursor-pointer text-neutral-800"
                      >
                        -10mm
                      </button>
                      <button
                        type="button"
                        onClick={() => updateThermalSetting("offsetYMm", 0)}
                        className="hover:text-black font-mono font-bold underline cursor-pointer text-neutral-800"
                      >
                        0mm
                      </button>
                    </div>
                  </div>
                </div>

                {/* Opción Bien Negro / Alto Contraste */}
                <div className="pt-2 border-t-2 border-black border-dashed">
                  <label className="flex items-start gap-3 text-xs font-medium text-black cursor-pointer p-3 rounded-lg bg-[#FFFDF9] border-2 border-black shadow-[2px_2px_0px_#000] hover:bg-[#FAF6EE] transition-colors">
                    <input
                      type="checkbox"
                      checked={thermalSettings.highContrast}
                      onChange={(e) => updateThermalSetting("highContrast", e.target.checked)}
                      className="rounded border-2 border-black accent-black mt-0.5 w-4 h-4 cursor-pointer"
                    />
                    <div className="flex-1">
                      <span className="font-heading font-extrabold text-black block text-xs">
                        Negro Intenso (Ultra Black / Cabezal térmico nítido)
                      </span>
                      <span className="text-[11px] text-neutral-800 leading-tight block mt-0.5 font-medium">
                        Aplica tinta negra pura (#000000), trazo engrosado y bordes sólidos de 2px para que la impresora térmica imprima bien oscuro y legible.
                      </span>
                    </div>
                  </label>
                </div>

                {/* Tip operativo y solución para espacio arriba y saltos en 3nStar / POS-80 */}
                <div className="rounded-lg bg-[#FFD23F]/30 border-2 border-black p-3 text-xs text-black shadow-[2px_2px_0px_#000] space-y-1.5 font-sans">
                  <div className="flex items-center gap-1.5 font-heading font-extrabold text-black">
                    <Info className="w-4 h-4 text-black shrink-0" />
                    <span>Solución a saltos en blanco y espacio arriba (3nStar / POS-80):</span>
                  </div>
                  <ul className="text-[11px] leading-relaxed list-disc list-inside space-y-1 text-black font-medium">
                    <li>
                      <strong>Evitar saltos en blanco en el medio:</strong> Dejá siempre <strong>Largo de corte: Rollo continuo (Auto)</strong>. Las etiquetas fijas cortan la lista de componentes a la mitad.
                    </li>
                    <li>
                      <strong>En la ventana de Chrome:</strong> Dejar <strong>Escala: 100%</strong> y <strong>Márgenes: Ninguno</strong>.
                    </li>
                    <li>
                      <strong>Tamaño de papel en Chrome:</strong> Cambiar de <em>80(72.1) x 210 mm</em> a <strong>80 x Receipt</strong> o <strong>Continuous / Rollo</strong> para evitar que Windows divida en hojas fijas de 210mm.
                    </li>
                    <li>
                      <strong>Compensar avance de cabezal:</strong> En impresoras 3nStar, podés usar <strong>Subir/Bajar (Y)</strong> en <strong>-10mm</strong> a <strong>-20mm</strong> para que el texto comience pegado al borde cortado.
                    </li>
                  </ul>
                </div>
              </div>
            )}

            {/* Área Imprimible Calibrada */}
            <div
              id="thermal-sticker-wrapper"
              className="mx-auto print:mx-auto transition-all"
              style={{
                maxWidth:
                  thermalSettings.paperProfile === "58_48"
                    ? "230px"
                    : thermalSettings.paperProfile === "80_72"
                      ? "290px"
                      : "310px",
              }}
            >
              <div
                id="thermal-sticker-80mm"
                className={`w-full border ${thermalSettings.highContrast ? "border-2 border-black" : "border border-dashed border-zinc-300"} bg-white p-3.5 text-black print:w-full print:max-w-none print:border-0 print:p-0 print:pt-0 print:m-0 print:mt-0 space-y-2 print:space-y-1.5 ${
                  thermalSettings.highContrast ? "thermal-ultra-mode font-black" : ""
                }`}
                style={{
                  zoom: thermalSettings.scalePct / 100,
                }}
              >
                {/* Encabezado Compacto Dinámico (Nuevo Montaje vs Montaje Finalizado) */}
                <div className={`text-center ${thermalSettings.highContrast ? "border-b-[3px]" : "border-b-2"} border-black pb-1.5 print:pb-1 print:pt-0 print:mt-0`}>
                  <h1 className="text-sm font-black tracking-wider uppercase text-black thermal-label print:pt-0 print:mt-0 print:leading-none">
                    {stickerHeaderTitle}
                  </h1>
                </div>

                {/* Datos del Cliente & Orden */}
                <div className="border-b border-dashed border-black py-2 space-y-1">
                  <div>
                    <span className="text-[9px] font-mono font-black uppercase text-black block leading-none thermal-label">
                      CLIENTE:
                    </span>
                    <strong className="text-[15px] font-black uppercase text-black leading-tight block break-words mt-0.5 thermal-value">
                      {selectedOrderForCert.cliente}
                    </strong>
                  </div>
                  <div className="text-[10.5px] font-mono text-black pt-0.5 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <span>
                        <span className="thermal-label font-black">Reg:</span>{" "}
                        <strong className="thermal-value font-black">{selectedOrderForCert.nro_reg}</strong>
                      </span>
                      <span className="text-right">
                        <span className="thermal-label font-black">Fact:</span>{" "}
                        <strong className="thermal-value font-black">{selectedOrderForCert.fecha_facturacion}</strong>
                      </span>
                    </div>
                    {selectedOrderForCert.facturasAdicionales &&
                      selectedOrderForCert.facturasAdicionales.length > 0 &&
                      selectedOrderForCert.facturasAdicionales.map((f, idx) => (
                        <div key={idx} className="text-[10px] leading-tight">
                          <span className="thermal-label font-black">Fact. #{idx + 2}:</span>{" "}
                          <strong className="thermal-value font-black">
                            {f.nro_reg}
                            {f.fecha_facturacion ? ` (${f.fecha_facturacion})` : ""}
                          </strong>
                        </div>
                      ))}
                    <div className="text-[10.5px] leading-tight">
                      <span className="thermal-label font-black">Prometida:</span>{" "}
                      <strong className="thermal-value font-black">{selectedOrderForCert.fecha_montaje}</strong>
                    </div>
                  </div>
                  {selectedOrderForCert.prioridad !== "NORMAL" && (
                    <div className="inline-block border-2 border-black px-1.5 py-0.5 text-[9px] font-mono font-black uppercase text-black bg-white">
                      PRIORIDAD: {selectedOrderForCert.prioridad}
                    </div>
                  )}
                </div>

                {/* Datos de Vendedor / Canal */}
                <div className="border-b border-dashed border-black py-1.5 text-[10.5px] font-mono text-black space-y-0.5">
                  <div className="flex justify-between gap-2">
                    <span className="font-black uppercase shrink-0 thermal-label">VENDEDOR:</span>
                    <span className="font-black text-right break-words thermal-value">
                      {selectedOrderForCert.vendedor}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 text-[10px]">
                    <span className="uppercase shrink-0 font-black thermal-label">CANAL:</span>
                    <span className="font-black text-right thermal-value">
                      {selectedOrderForCert.canal}
                    </span>
                  </div>
                  {selectedOrderForCert.tecnico &&
                    selectedOrderForCert.tecnico !== "Sin Asignar" && (
                      <div className="flex justify-between gap-2 text-[10px]">
                        <span className="uppercase shrink-0 font-black thermal-label">TÉCNICO:</span>
                        <span className="font-black text-right thermal-value">
                          {selectedOrderForCert.tecnico}
                        </span>
                      </div>
                    )}
                </div>

                {/* Componentes (Formato Idéntico a Presupuesto) */}
                <div className="py-2 space-y-1">
                  <div className="flex justify-between text-[10px] font-mono font-black uppercase text-black border-b-2 border-black pb-0.5 thermal-label">
                    <span>COMPONENTES ({selectedOrderForCert.componentes.length}):</span>
                    <span>CANT</span>
                  </div>
                  <div className="space-y-2 pt-1">
                    {(() => {
                      const map = new Map<
                        string,
                        { sku: string; nombre: string; categoria: string; cantidad: number }
                      >();
                      for (const c of selectedOrderForCert.componentes) {
                        const nombre = formatearNombreComponenteBasico(c.descripcion, c.categoria);
                        const key = `${c.sku || ""}:::${nombre}`;
                        const existing = map.get(key);
                        if (existing) {
                          existing.cantidad += 1;
                        } else {
                          map.set(key, {
                            sku: c.sku || "",
                            nombre,
                            categoria: c.categoria,
                            cantidad: 1,
                          });
                        }
                      }
                      return Array.from(map.values()).map((item, idx) => (
                        <div key={idx} className="text-[11px] font-mono leading-tight space-y-0.5">
                          <div className="font-black text-black break-words whitespace-normal leading-snug thermal-value">
                            {item.nombre}
                          </div>
                          <div className="text-[10px] text-black/80 font-bold font-mono">
                            <span>
                              {item.sku ? `SKU #${item.sku}` : formatCategoriaSticker(item.categoria)} · Cant: {item.cantidad}
                            </span>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                </div>

                {/* Observaciones (Solo si el campo está rellenado, continuo en línea) */}
                {stickerObservaciones && (
                  <div className="mt-1.5 border-2 border-black p-1.5 bg-white">
                    <p className="text-[10px] text-black leading-snug break-words font-black thermal-value">
                      <span className="text-[9px] font-mono font-black uppercase text-black mr-1 thermal-label">
                        OBSERVACIONES:
                      </span>
                      {formatInlineText(stickerObservaciones)}
                    </p>
                  </div>
                )}

                {/* Incidencias / Cambios o Ajustes Técnicos (si existen en taller) */}
                {selectedOrderForCert.incidenciasComponentes &&
                  selectedOrderForCert.incidenciasComponentes.length > 0 && (
                    <div className="mt-1.5 border-2 border-black p-1.5 bg-white space-y-1">
                      <span className="text-[9px] font-mono font-black uppercase text-black block thermal-label">
                        INCIDENCIAS / CAMBIOS TALLER:
                      </span>
                      {selectedOrderForCert.incidenciasComponentes.map((inc) => {
                        const tipoShort =
                          inc.tipo === "CAMBIO_POR_FALLO"
                            ? "CAMBIO"
                            : inc.tipo === "GOLPEADO_ROTO"
                            ? "GOLPEADO/ROTO"
                            : inc.tipo === "ERROR_ASESORAMIENTO"
                            ? "ERR. ASESOR"
                            : inc.tipo === "DEVOLUCION_NOTA_CREDITO"
                            ? "DEVOLUCIÓN/NC"
                            : inc.tipo === "AJUSTE_PARA_FUNCIONAR"
                            ? "AJUSTE"
                            : "FALLA";
                        return (
                          <p
                            key={inc.id}
                            className="text-[9.5px] font-mono text-black leading-tight break-words font-bold thermal-value"
                          >
                            [{tipoShort}]{" "}
                            {formatearNombreComponenteBasico(
                              inc.descripcionComponente,
                              inc.categoria
                            )}
                            : {formatInlineText(inc.detalle)}
                            {inc.reemplazo ? ` -> ${formatInlineText(inc.reemplazo)}` : ""}
                          </p>
                        );
                      })}
                    </div>
                  )}

                {/* Garantía de Componentes (Solo en Montaje Finalizado / Para Entregar) */}
                {effectiveIsFinalizado && (
                  <div className="border-t-2 border-dashed border-black pt-1.5 mt-2 text-center">
                    <span className="text-[9.5px] font-mono font-black text-black block leading-tight uppercase thermal-value">
                      * Todos los componentes tienen 3 meses de garantía desde la fecha de compra.
                    </span>
                  </div>
                )}

                {/* Pie de Identificación */}
                <div className="border-t-2 border-black pt-1.5 mt-2 text-center text-[9.5px] font-mono font-black text-black uppercase">
                  <span className="thermal-label font-black tracking-wide">
                    || {effectiveIsFinalizado ? "ETIQUETA DE MONTAJE Y ENTREGA" : "ETIQUETA DE INGRESO A TALLER"} ||
                  </span>
                </div>

              </div>
            </div>

            {/* Botones de acción inferiores (ocultos al imprimir) */}
            <div className="pt-3 border-t-2 border-black flex justify-between items-center print:hidden">
              <button
                type="button"
                onClick={() => setSelectedOrderForCert(null)}
                className="px-4 py-2 border-2 border-black rounded-lg text-xs font-heading font-extrabold text-black bg-[#FFFDF9] hover:bg-neutral-200 shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none cursor-pointer transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-5 py-2.5 bg-[#FFD23F] hover:bg-yellow-400 text-black border-2 border-black rounded-lg text-xs font-heading font-extrabold flex items-center gap-2 shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
              >
                <Printer className="w-4 h-4 text-black" />
                <span>Imprimir Sticker ({activeThermalMeta.pageWidthMm}mm)</span>
              </button>
            </div>

          </div>
        </div>
      ), document.body)}

    </main>
    </AuthGuard>
  );
}
