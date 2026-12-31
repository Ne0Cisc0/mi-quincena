import { isIsoDate } from "./dates.js";

const OFFICIAL_URL = "https://www.bcv.org.ve/";
const FALLBACK_URL = "https://bcv.today/api/v1/rate.json";
const MAX_USD_RATE = 1e9;
const MAX_BODY_CHARS = 1_000_000;

function timeoutSignal(ms) {
  try {
    return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;
  } catch {
    return undefined;
  }
}

// Acepta solo formato es-VE estricto: "36,50" o "1.234,56". Cualquier otro formato es error.
export function parseRate(text) {
  const raw = String(text ?? "").trim();
  if (!/^\d{1,3}(\.\d{3})*,\d+$|^\d+,\d+$/.test(raw)) {
    throw new Error(`Formato de tasa BCV no reconocido: "${raw.slice(0, 30)}".`);
  }
  const value = Number(raw.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(value) || value <= 0 || value > MAX_USD_RATE) {
    throw new Error("Tasa BCV fuera de rango válido.");
  }
  return value;
}

export function validateRates(usd, eur) {
  const usdNumber = Number(usd);
  const eurNumber = Number(eur);
  if (!Number.isFinite(usdNumber) || !Number.isFinite(eurNumber)) throw new Error("Las tasas recibidas no son números válidos.");
  if (usdNumber <= 0 || eurNumber <= 0 || usdNumber > MAX_USD_RATE || eurNumber > MAX_USD_RATE) {
    throw new Error("Las tasas recibidas están fuera de rango.");
  }
  if (!(eurNumber > usdNumber) || eurNumber / usdNumber > 2.5) {
    throw new Error("La relación EUR/USD recibida no es plausible.");
  }
  return { usd: usdNumber, eur: eurNumber };
}

function fallbackNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && /^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(\.\d+)?$/.test(value.trim())) {
    const normalized = value.includes(",") ? value.replace(/\./g, "").replace(",", ".") : value;
    const number = Number(normalized);
    return Number.isFinite(number) ? number : null;
  }
  return null;
}

export function parseOfficialBcvHtml(html, fetchedAt = new Date().toISOString()) {
  const clean = String(html ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "");
  const readCurrency = (id) => {
    const match = clean.match(new RegExp(String.raw`id=["']${id}["'][\s\S]{0,2000}?<strong[^>]*>\s*([^<]+?)\s*</strong>`, "i"));
    if (!match) throw new Error(`No se encontró la tasa de ${id} en el BCV.`);
    return parseRate(match[1]);
  };
  const usd = readCurrency("dolar");
  const eur = readCurrency("euro");
  validateRates(usd, eur);
  const dateMatch = clean.match(/Fecha Valor:\s*<span[^>]*content="(\d{4}-\d{2}-\d{2})/i);
  const effectiveDate = dateMatch && isIsoDate(dateMatch[1]) ? dateMatch[1] : null;
  return {
    usd,
    eur,
    effectiveDate,
    source: "BCV oficial",
    fetchedAt,
  };
}

export async function fetchBcvRates(fetcher = fetch) {
  const fetchedAt = new Date().toISOString();
  try {
    const response = await fetcher(OFFICIAL_URL, {
      cache: "no-store",
      redirect: "error",
      signal: timeoutSignal(7000),
      headers: { Accept: "text/html" },
    });
    if (!response.ok) throw new Error(`BCV respondió HTTP ${response.status}`);
    const html = await response.text();
    if (html.length > MAX_BODY_CHARS) throw new Error("Respuesta del BCV demasiado grande.");
    return parseOfficialBcvHtml(html, fetchedAt);
  } catch (officialError) {
    try {
      const response = await fetcher(FALLBACK_URL, {
        cache: "no-store",
        redirect: "error",
        signal: timeoutSignal(7000),
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`bcv.today respondió HTTP ${response.status}`);
      const text = await response.text();
      if (text.length > MAX_BODY_CHARS) throw new Error("Respuesta del respaldo demasiado grande.");
      const data = JSON.parse(text);
      const usd = fallbackNumber(data?.USD);
      const eur = fallbackNumber(data?.EUR);
      if (usd === null || eur === null) throw new Error("El respaldo no devolvió USD y EUR numéricos.");
      validateRates(usd, eur);
      const rawDate = data.effective_date || data.date || null;
      return {
        usd,
        eur,
        effectiveDate: typeof rawDate === "string" && isIsoDate(rawDate) ? rawDate : null,
        source: "bcv.today (respaldo)",
        fetchedAt,
      };
    } catch (fallbackError) {
      const error = new Error(`No se pudieron consultar las tasas BCV. ${officialError.message}; ${fallbackError.message}`);
      error.code = "BCV_UNAVAILABLE";
      throw error;
    }
  }
}
