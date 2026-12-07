import { NextRequest, NextResponse } from "next/server";
import { sendWhapiMessage, WhapiChannel, WhapiMediaAttachment } from "@/lib/whapi";
import { dbGetIncidenciaMedia } from "@/lib/mysql";
import { resolveAuthenticatedUser, hasValidAdminHeader } from "@/middleware";

const ALLOWED_CHANNELS: WhapiChannel[] = ["MONTAJES", "RECEPCION", "TALLER"];

export async function POST(req: NextRequest) {
  try {
    const { user, outdatedDeploy } = resolveAuthenticatedUser(req);
    if (!user && !hasValidAdminHeader(req)) {
      return NextResponse.json(
        {
          ok: false,
          error: outdatedDeploy
            ? "Portal actualizado. Inicie sesión nuevamente para continuar."
            : "Acceso denegado. Debe autenticarse en el portal operativo.",
          outdatedDeploy,
        },
        { status: 401 }
      );
    }

    const payload = await req.json();
    const { to, channel, body, mediaIds, media } = payload || {};

    if (!body || typeof body !== "string" || body.trim() === "") {
      return NextResponse.json(
        { error: "El cuerpo del mensaje (body) es requerido." },
        { status: 400 }
      );
    }

    if (channel && !ALLOWED_CHANNELS.includes(channel)) {
      return NextResponse.json(
        { error: "Canal operativo no válido." },
        { status: 400 }
      );
    }

    const resolvedMedia: WhapiMediaAttachment[] = [];
    if (Array.isArray(mediaIds) && mediaIds.length > 0) {
      const uniqueIds = Array.from(
        new Set(
          mediaIds
            .map((id: unknown) => String(id || "").trim())
            .filter(Boolean)
        )
      ).slice(0, 4);

      for (const mId of uniqueIds) {
        const dbRec = await dbGetIncidenciaMedia(mId).catch(() => null);
        if (dbRec && dbRec.dataUrl) {
          resolvedMedia.push({
            kind: dbRec.kind,
            dataUrl: dbRec.dataUrl,
            fileName: dbRec.fileName || undefined,
          });
        }
      }
    }

    if (resolvedMedia.length === 0 && Array.isArray(media) && media.length > 0) {
      for (const item of media.slice(0, 4)) {
        if (
          item &&
          typeof item.dataUrl === "string" &&
          (item.dataUrl.startsWith("data:image/") ||
            item.dataUrl.startsWith("data:video/"))
        ) {
          resolvedMedia.push({
            kind: item.kind === "video" || item.dataUrl.startsWith("data:video/") ? "video" : "image",
            dataUrl: item.dataUrl,
            fileName: typeof item.fileName === "string" ? item.fileName : undefined,
          });
        }
      }
    }

    const result = await sendWhapiMessage({
      to: typeof to === "string" ? to : undefined,
      channel: channel as WhapiChannel,
      body: body.slice(0, 4000),
      ...(resolvedMedia.length > 0 ? { media: resolvedMedia } : {}),
    });

    if (!result.sent) {
      return NextResponse.json(
        { error: result.error || "No se pudo enviar la notificación." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    console.error("[API WHATSAPP ERROR]", error);
    return NextResponse.json(
      { error: "Error interno del servidor procesando el envío de WhatsApp." },
      { status: 500 }
    );
  }
}
