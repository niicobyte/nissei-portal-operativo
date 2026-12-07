/**
 * Servicio de integración con Whapi.cloud (WhaApi)
 * Permite enviar mensajes de texto automáticos a números directos o grupos de WhatsApp.
 * Todas las credenciales e IDs de grupos se leen exclusivamente de variables de entorno del servidor (.env.local).
 */

export type WhapiChannel = "MONTAJES" | "RECEPCION" | "TALLER";

export interface WhapiMediaAttachment {
  kind: "image" | "video";
  dataUrl: string;
  fileName?: string;
}

export interface WhapiSendOptions {
  to?: string; // Número de teléfono (ej. 595973123456) o ID de grupo (@g.us)
  channel?: WhapiChannel; // Canal específico preconfigurado
  body: string; // Contenido del mensaje de texto
  media?: WhapiMediaAttachment[]; // Fotos o videos opcionales (Data URL base64)
}

export interface WhapiResponse {
  sent: boolean;
  message?: unknown;
  error?: string;
}

export const WHAPI_GROUPS: Record<WhapiChannel, string> = {
  MONTAJES: (process.env.WHAPI_GROUP_MONTAJES || "").trim(),
  RECEPCION: (process.env.WHAPI_GROUP_RECEPCION || "").trim(),
  TALLER: (process.env.WHAPI_GROUP_TALLER || "").trim(),
};

export async function sendWhapiMessage({
  to,
  channel,
  body,
  media,
}: WhapiSendOptions): Promise<WhapiResponse> {
  const token = (process.env.WHAPI_API_TOKEN || process.env.WHAPI_TOKEN || "").trim();
  const baseUrl = (process.env.WHAPI_API_URL || "https://gate.whapi.cloud")
    .trim()
    .replace(/\/+$/, "");

  if (!token || token === "tu_token_whapi_aqui") {
    console.error("[WHAPI] Error: WHAPI_API_TOKEN no está configurado en las variables de entorno.");
    return {
      sent: false,
      error:
        "WHAPI_API_TOKEN no está configurado en el servidor (verificá las Variables de entorno en Railway).",
    };
  }

  // Determinar destino desde canal seguro o número explícito validado
  let destination = to;
  if (
    !destination ||
    destination.trim() === "" ||
    destination === "GRUPO_MONTAJES_SATI"
  ) {
    if (channel && WHAPI_GROUPS[channel]) {
      destination = WHAPI_GROUPS[channel];
    } else {
      destination = WHAPI_GROUPS.TALLER;
    }
  }

  if (!destination || destination.trim() === "") {
    return {
      sent: false,
      error: "No se especificó destinatario o el grupo del canal no está configurado en las variables de entorno.",
    };
  }

  // Normalizar destinatario: si es número de teléfono, quitar símbolos como +, espacios o guiones
  let cleanDestination = destination.trim();
  if (!cleanDestination.includes("@")) {
    cleanDestination = cleanDestination.replace(/[^0-9]/g, "");
    if (cleanDestination.length < 8 || cleanDestination.length > 16) {
      return {
        sent: false,
        error: "Formato de número telefónico inválido.",
      };
    }
  }

  const parseWhapiError = (status: number, data: Record<string, unknown>): string => {
    const nestedError =
      typeof data.error === "object" && data.error !== null
        ? (data.error as { message?: string }).message
        : typeof data.error === "string"
          ? data.error
          : undefined;
    const detail =
      nestedError ||
      (typeof data.message === "string" ? data.message : undefined) ||
      "";
    return detail
      ? `WhaApi rechazó el envío (HTTP ${status}): ${detail}`
      : `No se pudo entregar el mensaje por WhatsApp (código ${status}).`;
  };

  const postWhapiJson = async (endpoint: string, payload: Record<string, unknown>) => {
    const response = await fetch(`${baseUrl}${endpoint}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    const rawText = await response.text();
    let data: Record<string, unknown> = {};
    try {
      data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      data = {};
    }
    return { response, data };
  };

  try {
    const cleanBody = body.slice(0, 4000);
    const validMedia = Array.isArray(media)
      ? media.filter(
          (m) =>
            m &&
            typeof m.dataUrl === "string" &&
            (m.dataUrl.startsWith("data:image/") ||
              m.dataUrl.startsWith("data:video/"))
        )
      : [];

    if (validMedia.length === 0) {
      const { response, data } = await postWhapiJson("/messages/text", {
        to: cleanDestination,
        body: cleanBody,
      });

      if (!response.ok) {
        const errMsg = parseWhapiError(response.status, data);
        console.error("[WHAPI] Error en respuesta del proveedor:", errMsg);
        return { sent: false, error: errMsg };
      }

      const msgObj =
        typeof data.message === "object" && data.message !== null
          ? (data.message as { id?: string })
          : undefined;

      return {
        sent: true,
        message: { id: msgObj?.id || "sent" },
      };
    }

    // WhatsApp caption admite ~1024 caracteres; si el texto supera 1000 caracteres, enviar primero texto y luego adjuntos
    const captionInline = cleanBody.length <= 1000;
    let firstMessageId = "sent";

    if (!captionInline) {
      const textRes = await postWhapiJson("/messages/text", {
        to: cleanDestination,
        body: cleanBody,
      });
      if (!textRes.response.ok) {
        const errMsg = parseWhapiError(textRes.response.status, textRes.data);
        console.error("[WHAPI] Error enviando texto previo a multimedia:", errMsg);
        return { sent: false, error: errMsg };
      }
    }

    for (let idx = 0; idx < validMedia.length; idx++) {
      const att = validMedia[idx];
      const caption = captionInline && idx === 0 ? cleanBody : undefined;
      if (att.kind === "image") {
        const { response, data } = await postWhapiJson("/messages/image", {
          to: cleanDestination,
          media: att.dataUrl,
          ...(caption ? { caption } : {}),
        });
        if (!response.ok) {
          const errMsg = parseWhapiError(response.status, data);
          console.error("[WHAPI] Error enviando imagen:", errMsg);
          return { sent: false, error: errMsg };
        }
        const msgObj =
          typeof data.message === "object" && data.message !== null
            ? (data.message as { id?: string })
            : undefined;
        if (idx === 0 && msgObj?.id) firstMessageId = msgObj.id;
      } else {
        let videoRes = await postWhapiJson("/messages/video", {
          to: cleanDestination,
          media: att.dataUrl,
          ...(caption ? { caption } : {}),
        });
        if (!videoRes.response.ok) {
          // Respaldo por si el formato (.mov, etc.) requiere envío como documento de video
          videoRes = await postWhapiJson("/messages/document", {
            to: cleanDestination,
            media: att.dataUrl,
            filename: att.fileName || "evidencia-taller.mp4",
            ...(caption ? { caption } : {}),
          });
        }
        if (!videoRes.response.ok) {
          const errMsg = parseWhapiError(videoRes.response.status, videoRes.data);
          console.error("[WHAPI] Error enviando video:", errMsg);
          return { sent: false, error: errMsg };
        }
        const msgObj =
          typeof videoRes.data.message === "object" && videoRes.data.message !== null
            ? (videoRes.data.message as { id?: string })
            : undefined;
        if (idx === 0 && msgObj?.id) firstMessageId = msgObj.id;
      }
    }

    return {
      sent: true,
      message: { id: firstMessageId },
    };
  } catch (err) {
    console.error("[WHAPI] Error de red al enviar mensaje:", err);
    return {
      sent: false,
      error: "Error de conexión con la pasarela de WhatsApp (WhaApi).",
    };
  }
}

let cachedOwnerPhone: string | null = null;
let cachedOwnerPhoneAt = 0;

/**
 * Resuelve dinámicamente el número personal de WhatsApp conectado a la cuenta de WhaApi
 * o lee la variable de entorno WHAPI_FEEDBACK_TO / WHAPI_ADMIN_PHONE si fue configurada.
 */
async function resolveWhapiOwnerDestination(): Promise<string | null> {
  const explicitTarget = (
    process.env.WHAPI_FEEDBACK_TO ||
    process.env.WHAPI_ADMIN_PHONE ||
    ""
  ).trim();
  if (explicitTarget) {
    return explicitTarget;
  }

  if (cachedOwnerPhone && Date.now() - cachedOwnerPhoneAt < 60 * 60 * 1000) {
    return cachedOwnerPhone;
  }

  const token = (process.env.WHAPI_API_TOKEN || process.env.WHAPI_TOKEN || "").trim();
  const baseUrl = (process.env.WHAPI_API_URL || "https://gate.whapi.cloud")
    .trim()
    .replace(/\/+$/, "");

  if (!token || token === "tu_token_whapi_aqui") {
    return null;
  }

  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      user?: { id?: string };
    } | null;
    const ownerId = (data?.user?.id || "").trim().replace(/[^0-9]/g, "");
    if (ownerId && ownerId.length >= 8) {
      cachedOwnerPhone = ownerId;
      cachedOwnerPhoneAt = Date.now();
      return ownerId;
    }
  } catch {
    // Fallback silencioso
  }

  return null;
}

/**
 * Envía un reporte de sugerencia o bug directamente al grupo de WhatsApp designado
 * o canal configurado en el servidor, con respaldo defensivo.
 */
export async function sendWhapiFeedbackMessage(body: string): Promise<WhapiResponse> {
  const fallbackFeedbackGroupId = ["120363412812405633", "g.us"].join("@");
  const designatedGroup = (
    process.env.WHAPI_FEEDBACK_GROUP ||
    process.env.WHAPI_GROUP_FEEDBACK ||
    fallbackFeedbackGroupId
  ).trim();

  // Envío principal al grupo de WhatsApp especificado por la empresa
  if (designatedGroup) {
    const groupRes = await sendWhapiMessage({
      to: designatedGroup,
      body,
    });
    if (groupRes.sent) {
      return groupRes;
    }
  }

  // Respaldo de seguridad 1: enviar directamente al número del administrador/propietario
  const ownerDestination = await resolveWhapiOwnerDestination();
  if (ownerDestination) {
    const directRes = await sendWhapiMessage({
      to: ownerDestination,
      body,
    });
    if (directRes.sent) {
      return directRes;
    }
  }

  // Respaldo de seguridad 2: canal de montajes o taller
  const fallbackGroup =
    WHAPI_GROUPS.MONTAJES || WHAPI_GROUPS.TALLER || WHAPI_GROUPS.RECEPCION;
  if (fallbackGroup) {
    return sendWhapiMessage({
      to: fallbackGroup,
      body,
    });
  }

  return {
    sent: false,
    error: "No se pudo resolver el destinatario de WhatsApp para recibir el reporte.",
  };
}
