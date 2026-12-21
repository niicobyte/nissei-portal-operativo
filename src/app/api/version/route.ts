import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const versionGlobal = globalThis as unknown as {
  __nisseiFallbackBootId?: string;
};

function getStableFallbackBootId(): string {
  if (!versionGlobal.__nisseiFallbackBootId) {
    versionGlobal.__nisseiFallbackBootId = `boot-${Date.now()}`;
  }
  return versionGlobal.__nisseiFallbackBootId;
}

function getGitHeadSha(): string {
  try {
    const gitDir = path.join(process.cwd(), ".git");
    const headPath = path.join(gitDir, "HEAD");
    if (!fs.existsSync(headPath)) return "";
    const headContent = fs.readFileSync(headPath, "utf8").trim();
    if (headContent.startsWith("ref:")) {
      const refRel = headContent.slice(4).trim();
      const refPath = path.join(gitDir, refRel);
      if (fs.existsSync(refPath)) {
        return fs.readFileSync(refPath, "utf8").trim().slice(0, 12);
      }
      const packedRefsPath = path.join(gitDir, "packed-refs");
      if (fs.existsSync(packedRefsPath)) {
        const lines = fs.readFileSync(packedRefsPath, "utf8").split(/\r?\n/);
        for (const line of lines) {
          if (!line || line.startsWith("#") || line.startsWith("^")) continue;
          const [sha, ref] = line.trim().split(/\s+/);
          if (ref === refRel && sha) return sha.slice(0, 12);
        }
      }
      return "";
    }
    return headContent.slice(0, 12);
  } catch {
    return "";
  }
}

function getNextBuildId(): string {
  try {
    const distDir = (process.env.NEXT_DIST_DIR || ".next").trim() || ".next";
    const buildIdPath = path.join(process.cwd(), distDir, "BUILD_ID");
    if (fs.existsSync(buildIdPath)) {
      const id = fs.readFileSync(buildIdPath, "utf8").trim();
      if (id) return id;
    }
  } catch {
    // Entorno sin archivo BUILD_ID
  }
  return "";
}

/**
 * Expone un identificador estable del deploy/build activo en el servidor.
 * - En desarrollo (next dev): devuelve un identificador estable para no expulsar sesiones al recompilar rutas.
 * - En producción local / Cloudflare Tunnel: usa el commit Git / BUILD_ID real (no cambia si solo se reinicia la PC).
 * - En Railway: usa RAILWAY_DEPLOYMENT_ID / RAILWAY_GIT_COMMIT_SHA.
 */
export async function GET() {
  try {
    if (process.env.NODE_ENV === "development") {
      return NextResponse.json(
        { ok: true, deployId: "dev-local-stable" },
        {
          headers: {
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
          },
        }
      );
    }

    const railwayDepId = (process.env.RAILWAY_DEPLOYMENT_ID || "").trim();
    const railwayCommit = (process.env.RAILWAY_GIT_COMMIT_SHA || "").trim().slice(0, 12);
    const localGitSha = getGitHeadSha();
    const nextBuildId = getNextBuildId();

    const localCompositeId =
      localGitSha && nextBuildId
        ? `git-${localGitSha}-${nextBuildId}`
        : localGitSha
          ? `git-${localGitSha}`
          : nextBuildId;

    const rawId =
      railwayDepId ||
      (railwayCommit ? `rw-${railwayCommit}` : "") ||
      localCompositeId ||
      getStableFallbackBootId();

    const deployId = rawId.replace(/[:;\s]/g, "_");

    return NextResponse.json(
      { ok: true, deployId },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );
  } catch {
    return NextResponse.json(
      { ok: true, deployId: getStableFallbackBootId() },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );
  }
}
