"use client";

import { useEffect, useRef } from "react";

export type LiveSyncScope = "all" | "montajes" | "recepcion" | "cde" | "reparaciones";

/**
 * Sincronización en vivo entre usuarios conectados al portal, segmentada por módulo.
 * Consulta /api/db?module=sync_version (respuesta mínima en memoria, 0 consultas a MySQL)
 * y solo recarga cuando el módulo activo (`scope`) tuvo cambios reales guardados.
 */
export const LIVE_SYNC_EVENT = "nissei:live-data-changed";

export function useLiveDataSync(
  onRemoteChange: () => void | Promise<void>,
  scope: LiveSyncScope = "all",
  intervalMs = 5000
) {
  const callbackRef = useRef(onRemoteChange);
  callbackRef.current = onRemoteChange;

  useEffect(() => {
    let lastVersion: number | null = null;
    let running = false;
    let cancelled = false;

    const check = async () => {
      if (cancelled || running) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      running = true;
      try {
        const res = await fetch("/api/db?module=sync_version", { cache: "no-store" });
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        const scopedVal =
          scope !== "all" && json?.scopes && typeof json.scopes[scope] === "number"
            ? Number(json.scopes[scope])
            : Number(json?.version);
        const version = scopedVal || 0;
        if (!version) return;
        if (lastVersion !== null && version !== lastVersion) {
          lastVersion = version;
          await callbackRef.current();
          window.dispatchEvent(new CustomEvent(LIVE_SYNC_EVENT, { detail: { version, scope } }));
        } else {
          lastVersion = version;
        }
      } catch {
        // Sin conexión momentánea: se reintenta en el próximo ciclo
      } finally {
        running = false;
      }
    };

    void check();
    const timer = window.setInterval(check, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [scope, intervalMs]);
}
