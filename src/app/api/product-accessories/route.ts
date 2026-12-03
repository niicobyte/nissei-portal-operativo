import { NextRequest, NextResponse } from "next/server";
import {
  extractExtraAccessoriesFromWebText,
  inferSmartProductAccessories,
  mergeAccessoryLists,
  normalizeSatiSkuCandidates,
} from "@/data/recepcionAccesorioPresets";

export const dynamic = "force-dynamic";

const NISSEI_GRAPHQL_URL = "https://nissei.com/graphql";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;

interface CachedLookupPayload {
  matchedTitle: string | null;
  subtypeLabel: string | null;
  source: "nissei+web" | "nissei" | "web" | "heuristica";
  accessories: string[];
}

const lookupCache = new Map<
  string,
  { timestamp: number; payload: CachedLookupPayload }
>();

const SKU_LOOKUP_QUERY = `
  query LookupAccessoriesBySku($skus: [String!]!) {
    products(filter: { sku: { in: $skus } }, pageSize: 10) {
      items {
        sku
        name
        short_description { html }
        description { html }
      }
    }
  }
`;

const SEARCH_LOOKUP_QUERY = `
  query LookupAccessoriesBySearch($search: String!) {
    products(search: $search, pageSize: 4) {
      items {
        sku
        name
        short_description { html }
        description { html }
      }
    }
  }
`;

function cleanHtmlToPlainText(rawHtml?: string | null): string {
  if (!rawHtml) return "";
  return rawHtml
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*34;/g, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#0*39;/g, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTokenText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

function modelMatchesCandidate(
  candidateName: string,
  marca: string,
  modelo: string
): boolean {
  const normName = normalizeTokenText(candidateName);
  const rawTokens = `${marca} ${modelo}`
    .split(/[^A-Za-z0-9]+/)
    .map((t) => normalizeTokenText(t))
    .filter((t) => t.length >= 2 && !["DE", "EN", "CON", "PARA"].includes(t));

  if (rawTokens.length === 0) return false;

  const modelTokens = modelo
    .split(/[^A-Za-z0-9]+/)
    .map((t) => normalizeTokenText(t))
    .filter((t) => t.length >= 2);

  if (modelTokens.length > 0) {
    const matchedModel = modelTokens.filter((t) => normName.includes(t));
    if (matchedModel.length === 0) return false;
  }

  const matchedCount = rawTokens.filter((t) => normName.includes(t)).length;
  return matchedCount >= Math.min(2, rawTokens.length);
}

async function queryNisseiCatalog(params: {
  codigoProducto: string;
  marca: string;
  modelo: string;
}): Promise<{ title: string | null; text: string }> {
  const skuCandidates = normalizeSatiSkuCandidates(params.codigoProducto);

  const runGraphql = async (query: string, variables: Record<string, unknown>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(NISSEI_GRAPHQL_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Store: "py",
        },
        body: JSON.stringify({ query, variables }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const json = await res.json().catch(() => null);
      return Array.isArray(json?.data?.products?.items)
        ? json.data.products.items
        : [];
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  if (skuCandidates.length > 0) {
    const items = await runGraphql(SKU_LOOKUP_QUERY, { skus: skuCandidates });
    const first = items.find((it: { name?: string }) => Boolean(it?.name));
    if (first) {
      const title = cleanHtmlToPlainText(first.name);
      const shortDesc = cleanHtmlToPlainText(first?.short_description?.html);
      const fullDesc = cleanHtmlToPlainText(first?.description?.html);
      return {
        title,
        text: [title, shortDesc, fullDesc].filter(Boolean).join(" "),
      };
    }
  }

  const searchQuery = [params.marca, params.modelo].filter(Boolean).join(" ").trim();
  if (searchQuery.length >= 3) {
    const items = await runGraphql(SEARCH_LOOKUP_QUERY, { search: searchQuery });
    const matched = items.find(
      (it: { name?: string }) =>
        it?.name && modelMatchesCandidate(String(it.name), params.marca, params.modelo)
    );
    if (matched) {
      const title = cleanHtmlToPlainText(matched.name);
      const shortDesc = cleanHtmlToPlainText(matched?.short_description?.html);
      const fullDesc = cleanHtmlToPlainText(matched?.description?.html);
      return {
        title,
        text: [title, shortDesc, fullDesc].filter(Boolean).join(" "),
      };
    }
  }

  return { title: null, text: "" };
}

async function queryPublicWebSnippets(searchQuery: string): Promise<string> {
  const cleanQuery = searchQuery.trim();
  if (cleanQuery.length < 3) return "";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://es.search.yahoo.com/search?p=${encodeURIComponent(
      `${cleanQuery} incluye accesorios contenido de la caja`
    )}`;
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "es-PY,es;q=0.9,en;q=0.8",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return "";
    const html = await res.text();
    const lowerHtml = html.toLowerCase();
    if (
      lowerHtml.includes("captcha") ||
      lowerHtml.includes("verify you are human") ||
      lowerHtml.includes("unusual traffic")
    ) {
      return "";
    }

    const plain = cleanHtmlToPlainText(html);
    const matches = plain.match(
      /.{0,60}(?:incluye|contenido\s*de\s*la\s*caja|in\s*the\s*box|base\s*de\s*carga|estacion|agua\s*limpia|agua\s*sucia|bolsa\s*(?:de|para)\s*(?:el\s*)?polvo|mopa|cepillo|filtro|boquilla|cargador|estuche|tanque|rampa|control\s*remoto|lapiz|tripode).{0,100}/gi
    );
    return matches ? matches.slice(0, 12).join(" ") : "";
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const codigoProducto = String(body?.codigoProducto || "").trim();
    const marca = String(body?.marca || "").trim();
    const modelo = String(body?.modelo || "").trim();
    const tipoComponente = String(body?.tipoComponente || "").trim();
    const forceRefresh = Boolean(body?.forceRefresh);

    const cacheKey = [codigoProducto, marca, modelo, tipoComponente]
      .map((v) => v.toUpperCase())
      .join("::");

    if (!forceRefresh && cacheKey) {
      const cached = lookupCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        return NextResponse.json({ ok: true, cached: true, ...cached.payload });
      }
    }

    const searchTerms = [marca, modelo].filter(Boolean).join(" ").trim();
    const [nisseiResult, initialWebText] = await Promise.all([
      queryNisseiCatalog({ codigoProducto, marca, modelo }),
      searchTerms ? queryPublicWebSnippets(searchTerms) : Promise.resolve(""),
    ]);

    let webText = initialWebText;
    if (!webText && nisseiResult.title) {
      webText = await queryPublicWebSnippets(nisseiResult.title);
    }

    const combinedContext = [nisseiResult.text, webText].filter(Boolean).join(" ");
    const inferred = inferSmartProductAccessories({
      codigoProducto,
      tipoComponente,
      marca,
      modelo,
      extraContextText: combinedContext,
    });
    const webExtracted = extractExtraAccessoriesFromWebText(combinedContext);
    const mergedAccessories = mergeAccessoryLists(
      inferred.accessories,
      webExtracted
    );

    const source: CachedLookupPayload["source"] =
      nisseiResult.text && webText
        ? "nissei+web"
        : nisseiResult.text
          ? "nissei"
          : webText
            ? "web"
            : "heuristica";

    const payload: CachedLookupPayload = {
      matchedTitle: nisseiResult.title,
      subtypeLabel: inferred.subtypeLabel,
      source,
      accessories: mergedAccessories,
    };

    if (cacheKey) {
      if (lookupCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = lookupCache.keys().next().value;
        if (oldestKey) lookupCache.delete(oldestKey);
      }
      lookupCache.set(cacheKey, { timestamp: Date.now(), payload });
    }

    return NextResponse.json({ ok: true, cached: false, ...payload });
  } catch (err) {
    console.error("[PRODUCT ACCESSORIES LOOKUP ERROR]", err);
    return NextResponse.json(
      { ok: false, error: "No se pudo consultar los accesorios del producto." },
      { status: 500 }
    );
  }
}
