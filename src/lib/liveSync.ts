"use client";

import { useEffect, useRef } from "react";

/**
 * Sincronización en vivo entre todos los usuarios conectados al portal.
 * Consulta periódicamente /api/db?module=sync_version (respuesta mínima, sin tocar MySQL)
 * y, cuando otro usuario guardó cambios, ejecuta `onRemoteChange` para recargar los datos.
 */
export const LIVE_SYNC_EVENT = "nissei:live-data-changed";

export function useLiveDataSync(
  onRemoteChange: () => void | Promise<void>,
  intervalMs = 4000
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
        const version = Number(json?.version) || 0;
        if (!version) return;
        if (lastVersion !== null && version !== lastVersion) {
          lastVersion = version;
          await callbackRef.current();
          window.dispatchEvent(new CustomEvent(LIVE_SYNC_EVENT, { detail: { version } }));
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
  }, [intervalMs]);
}
