"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  ChevronDown,
  Check,
  Search,
  X,
  Plus,
  Building2,
  Globe,
  MessageCircle,
  ShoppingBag,
  User,
  AlertCircle,
} from "lucide-react";
import {
  AreaVendedor,
  VendedorItem,
  getStoredVendedoresConArea,
  addCustomVendedorConArea,
  hydrateVendedoresFromCloud,
  normalizeAreaVendedor,
} from "@/data/vendedoresData";

interface VendedorSelectProps {
  value: string;
  onChange: (vendedorNombre: string, area?: AreaVendedor) => void;
  className?: string;
  placeholder?: string;
  align?: "left" | "right";
}

interface AreaVisualMeta {
  key: AreaVendedor;
  label: string;
  badge: string;
  badgeClass: string;
  activeCardClass: string;
  subtitle: string;
  renderIcon: (className?: string) => React.ReactNode;
}

const AREA_VISUAL_ORDER: AreaVendedor[] = [
  "Tienda",
  "Ecommerce - Web",
  "Empresas - Corporativo",
  "SAC - ATCN WhatsApp",
];

function getAreaVisualMeta(area: AreaVendedor): AreaVisualMeta {
  switch (area) {
    case "Ecommerce - Web":
      return {
        key: "Ecommerce - Web",
        label: "Ecommerce - Web",
        badge: "Web",
        badgeClass: "bg-sky-200 text-black",
        activeCardClass: "bg-sky-200 text-black",
        subtitle: "Tienda Online",
        renderIcon: (cls = "w-4 h-4 shrink-0") => <Globe className={cls} />,
      };
    case "Empresas - Corporativo":
      return {
        key: "Empresas - Corporativo",
        label: "Empresas - Corporativo",
        badge: "Corporativo",
        badgeClass: "bg-[#2A9D8F] text-white",
        activeCardClass: "bg-[#2A9D8F] text-white",
        subtitle: "Corporativo & Empresas",
        renderIcon: (cls = "w-4 h-4 shrink-0") => <Building2 className={cls} />,
      };
    case "SAC - ATCN WhatsApp":
      return {
        key: "SAC - ATCN WhatsApp",
        label: "SAC - ATCN WhatsApp",
        badge: "SAC · WhatsApp",
        badgeClass: "bg-emerald-200 text-black",
        activeCardClass: "bg-emerald-200 text-black",
        subtitle: "Atención WhatsApp",
        renderIcon: (cls = "w-4 h-4 shrink-0") => <MessageCircle className={cls} />,
      };
    case "Tienda":
    default:
      return {
        key: "Tienda",
        label: "Tienda",
        badge: "Tienda",
        badgeClass: "bg-[#FFD23F] text-black",
        activeCardClass: "bg-[#FFD23F] text-black",
        subtitle: "Tienda Física",
        renderIcon: (cls = "w-4 h-4 shrink-0") => <ShoppingBag className={cls} />,
      };
  }
}

export function VendedorSelect({
  value,
  onChange,
  className = "",
  placeholder = "Seleccionar vendedor...",
  align = "left",
}: VendedorSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [vendedoresList, setVendedoresList] = useState<VendedorItem[]>([]);

  // Formulario inline para agregar nuevo vendedor
  const [isAddingModalOpen, setIsAddingModalOpen] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevaArea, setNuevaArea] = useState<AreaVendedor | "">("");
  const [formError, setFormError] = useState("");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const reloadVendedores = () => {
    setVendedoresList(getStoredVendedoresConArea());
  };

  useEffect(() => {
    reloadVendedores();
    void hydrateVendedoresFromCloud().then(setVendedoresList);
  }, []);

  useEffect(() => {
    if (isOpen) {
      reloadVendedores();
      void hydrateVendedoresFromCloud().then(setVendedoresList);
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    } else {
      setSearchQuery("");
      setIsAddingModalOpen(false);
      setFormError("");
    }
  }, [isOpen]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("touchstart", handleClickOutside, { passive: true });
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [isOpen]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (isAddingModalOpen) {
          setIsAddingModalOpen(false);
        } else {
          setIsOpen(false);
        }
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, isAddingModalOpen]);

  // Vendedor actual seleccionado
  const currentItem = useMemo<VendedorItem | null>(() => {
    const clean = (value || "").trim();
    if (
      !clean ||
      clean.toLowerCase().startsWith("salón de ventas") ||
      clean.toLowerCase().startsWith("salon de ventas") ||
      clean.toLowerCase().startsWith("seleccionar")
    ) {
      return null;
    }
    const existing = vendedoresList.find(
      (v) => v.nombre.toLowerCase() === clean.toLowerCase()
    );
    if (existing) return existing;

    const low = clean.toLowerCase();
    const inferredArea: AreaVendedor =
      low.includes("whatsapp") || low.includes("atcn") || (low.includes("sac") && !low.includes("web"))
        ? "SAC - ATCN WhatsApp"
        : low.includes("web") || low.includes("ecom")
        ? "Ecommerce - Web"
        : low.includes("corp") || low.includes("empres")
        ? "Empresas - Corporativo"
        : "Tienda";

    return { nombre: clean, area: inferredArea };
  }, [value, vendedoresList]);

  // Filtrado por buscador para las 4 secciones comerciales
  const groupedSections = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const filtered = q
      ? vendedoresList.filter((v) => v.nombre.toLowerCase().includes(q))
      : vendedoresList;

    const displayOrder: AreaVendedor[] = [
      "Empresas - Corporativo",
      "Tienda",
      "Ecommerce - Web",
      "SAC - ATCN WhatsApp",
    ];

    return displayOrder
      .map((area) => ({
        meta: getAreaVisualMeta(area),
        items: filtered.filter((v) => (normalizeAreaVendedor(v.area) || "Tienda") === area),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [vendedoresList, searchQuery]);

  const handleGuardarNuevoVendedor = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setFormError("");

    const cleanNombre = nuevoNombre.trim();
    if (!cleanNombre) {
      setFormError("Por favor ingrese Nombre y Apellido.");
      return;
    }

    if (cleanNombre.split(/\s+/).length < 2) {
      setFormError("Debe incluir al menos un nombre y un apellido.");
      return;
    }

    if (!nuevaArea) {
      setFormError("Debe seleccionar obligatoriamente el área operativa.");
      return;
    }

    const updated = addCustomVendedorConArea(cleanNombre, nuevaArea);
    setVendedoresList(updated);
    onChange(cleanNombre, nuevaArea);

    setNuevoNombre("");
    setNuevaArea("");
    setIsAddingModalOpen(false);
    setIsOpen(false);
  };

  const currentMeta = currentItem ? getAreaVisualMeta(currentItem.area) : null;

  return (
    <div ref={containerRef} className="relative w-full text-left">
      {/* Botón Trigger Selector */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full inline-flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm font-heading font-extrabold rounded-xl border-2 border-black transition-all duration-150 cursor-pointer shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] select-none min-h-[46px] ${
          isOpen
            ? "border-black bg-[#FFFDF9] text-black"
            : "bg-[#FFFDF9] hover:bg-[#FAF6EE] border-black text-black"
        } ${className}`}
      >
        <div className="flex items-center gap-2 truncate">
          {currentMeta ? (
            currentMeta.renderIcon("w-4 h-4 text-black shrink-0")
          ) : (
            <User className="w-4 h-4 text-black shrink-0" />
          )}

          <span className={`truncate ${currentItem ? "text-black" : "text-neutral-500 font-medium"}`}>
            {currentItem ? currentItem.nombre : placeholder}
          </span>

          {currentMeta && (
            <span
              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full shrink-0 border border-black shadow-[1px_1px_0px_#000] ${currentMeta.badgeClass}`}
            >
              {currentMeta.badge}
            </span>
          )}
        </div>

        <ChevronDown
          className={`w-4 h-4 text-black shrink-0 transition-transform duration-200 stroke-[2.5] ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* Menú Desplegable Neo-Brutalismo */}
      {isOpen && (
        <div
          className={`absolute ${
            align === "right" ? "right-0" : "left-0"
          } mt-2 w-full min-w-[290px] sm:min-w-[360px] max-w-[calc(100vw-1.5rem)] sm:max-w-lg bg-[#FFFDF9] rounded-xl border-2 border-black shadow-[4px_4px_0px_#000] overflow-hidden flex flex-col z-50 animate-in fade-in zoom-in-95 duration-150`}
        >
          {/* 1. Buscador Superior Fijo */}
          <div className="p-2.5 border-b-2 border-black bg-[#FAF6EE] shrink-0">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                maxLength={70}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setIsOpen(false);
                  e.stopPropagation();
                }}
                placeholder="Buscar por nombre de vendedor..."
                className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm bg-white border-2 border-black rounded-lg text-black placeholder-neutral-500 outline-none font-bold shadow-[1px_1px_0px_#000]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSearchQuery("");
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2.5 text-neutral-600 hover:text-black p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="p-2 max-h-[min(22rem,60dvh)] overflow-y-auto overscroll-contain">
            {/* Formulario Inline para Agregar Nuevo Vendedor */}
            {isAddingModalOpen ? (
              <div className="p-3 bg-[#FAF6EE] border-2 border-black rounded-xl space-y-3 shadow-[2px_2px_0px_#000] animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-heading font-extrabold text-black flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-black" />
                    Agregar Nuevo Vendedor
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAddingModalOpen(false)}
                    className="text-neutral-600 hover:text-black p-0.5 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {formError && (
                  <div className="flex items-center gap-1.5 text-[11px] text-white bg-[#E76F51] p-2 rounded-lg border-2 border-black font-bold shadow-[1px_1px_0px_#000]">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-heading font-extrabold text-black block mb-1">
                    Nombre y Apellido *
                  </label>
                  <input
                    type="text"
                    autoFocus
                    maxLength={70}
                    value={nuevoNombre}
                    onChange={(e) => setNuevoNombre(e.target.value)}
                    placeholder="Ej: Marcos Ramírez"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border-2 border-black rounded-lg text-black font-bold outline-none shadow-[1px_1px_0px_#000]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-heading font-extrabold text-black block mb-1.5">
                    Área Operativa Obligatoria *
                  </label>
                  <div className="grid grid-cols-1 xs:grid-cols-2 gap-2">
                    {AREA_VISUAL_ORDER.map((areaKey) => {
                      const meta = getAreaVisualMeta(areaKey);
                      const isSelected = nuevaArea === areaKey;
                      const iconColor =
                        isSelected && areaKey === "Empresas - Corporativo"
                          ? "text-white"
                          : "text-black";
                      return (
                        <button
                          key={areaKey}
                          type="button"
                          onClick={() => setNuevaArea(areaKey)}
                          className={`flex flex-col items-center justify-center p-2.5 rounded-lg border-2 border-black text-center transition-all cursor-pointer shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] ${
                            isSelected
                              ? meta.activeCardClass
                              : "bg-white text-black hover:bg-[#FAF6EE]"
                          }`}
                        >
                          {meta.renderIcon(`w-4 h-4 mb-1 ${iconColor}`)}
                          <span className="text-[11px] font-heading font-extrabold leading-tight">
                            {meta.label}
                          </span>
                          <span
                            className={`text-[9px] font-mono leading-tight mt-0.5 ${
                              isSelected && areaKey === "Empresas - Corporativo"
                                ? "opacity-90"
                                : "text-neutral-700"
                            }`}
                          >
                            {meta.subtitle}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsAddingModalOpen(false)}
                    className="px-2.5 py-1.5 text-xs font-mono font-bold text-neutral-700 hover:text-black cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGuardarNuevoVendedor()}
                    className="px-3 py-1.5 text-xs font-heading font-extrabold bg-[#FFD23F] hover:bg-[#FACC15] text-black border-2 border-black rounded-lg shadow-[2px_2px_0px_#000] active:translate-x-[1px] active:translate-y-[1px] transition-all cursor-pointer"
                  >
                    Guardar y Asignar
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* 2. Listado agrupado por las 4 secciones comerciales */}
                {groupedSections.map((section, secIdx) => (
                  <div key={section.meta.key} className="mb-2">
                    <div
                      className={`flex items-center justify-between px-2 py-1 text-[11px] font-mono font-bold text-black uppercase tracking-wider select-none ${
                        secIdx > 0 ? "mt-1 pt-1.5 border-t-2 border-black border-dashed" : ""
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        {section.meta.renderIcon("w-3.5 h-3.5 text-black shrink-0")}
                        <span className="truncate">
                          {section.meta.label} ({section.items.length})
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.2 rounded border border-black shadow-[1px_1px_0px_#000] shrink-0 ml-2 ${section.meta.badgeClass}`}
                      >
                        {section.meta.badge}
                      </span>
                    </div>

                    <div className="space-y-1 mt-1">
                      {section.items.map((item) => {
                        const isSelected =
                          item.nombre.toLowerCase() === value.trim().toLowerCase();
                        return (
                          <button
                            key={item.nombre}
                            type="button"
                            onClick={() => {
                              onChange(item.nombre, item.area);
                              setSearchQuery("");
                              setIsOpen(false);
                            }}
                            className={`flex items-center justify-between w-full px-3 py-2 text-xs sm:text-sm font-heading font-extrabold rounded-lg text-left border-2 transition-all cursor-pointer ${
                              isSelected
                                ? "bg-black text-[#FFD23F] border-black shadow-[1px_1px_0px_#000]"
                                : "border-transparent text-black hover:border-black hover:bg-[#FAF6EE]"
                            }`}
                          >
                            <div className="flex items-center gap-2 truncate">
                              {section.meta.renderIcon(
                                `w-3.5 h-3.5 shrink-0 ${
                                  isSelected ? "text-[#FFD23F]" : "text-neutral-700"
                                }`
                              )}
                              <span className="truncate">{item.nombre}</span>
                            </div>
                            {isSelected && (
                              <Check className="w-4 h-4 text-[#FFD23F] shrink-0 stroke-[3]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {/* Sin resultados de búsqueda */}
                {groupedSections.length === 0 && (
                  <div className="py-4 px-3 text-center space-y-2">
                    <p className="text-xs text-neutral-600 font-medium">
                      No se encontró a &quot;{searchQuery}&quot;
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setNuevoNombre(searchQuery);
                        setIsAddingModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-heading font-extrabold bg-[#FFD23F] hover:bg-[#FACC15] text-black border-2 border-black rounded-lg shadow-[2px_2px_0px_#000] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Registrar a &quot;{searchQuery}&quot;
                    </button>
                  </div>
                )}

                {/* Botón Inferior: Agregar Vendedor */}
                <div className="pt-2 mt-2 border-t-2 border-black border-dashed">
                  <button
                    type="button"
                    onClick={() => {
                      setNuevoNombre(searchQuery);
                      setIsAddingModalOpen(true);
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2 px-3 text-xs font-heading font-extrabold text-black hover:bg-[#FFD23F] bg-[#FAF6EE] rounded-lg transition-all border-2 border-black border-dashed cursor-pointer shadow-[1px_1px_0px_#000]"
                  >
                    <Plus className="w-4 h-4 text-black" />
                    <span>+ Agregar nuevo vendedor con área</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
