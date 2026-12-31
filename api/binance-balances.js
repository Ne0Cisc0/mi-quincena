import { createClient } from "@supabase/supabase-js";
import { fetchBinanceBalances } from "../src/lib/binance.js";

function bearerToken(request) {
  const header = request.headers.authorization || request.headers.Authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
}

function isServiceRoleKey(key) {
  try {
    const payload = key.split(".")[1];
    if (!payload) return false;
    const decoded = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    return decoded?.role === "service_role";
  } catch {
    return false;
  }
}

async function verifyOwner(request) {
  const ownerId = (process.env.BINANCE_OWNER_USER_ID || "").trim();
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
  const supabaseKey = (process.env.SUPABASE_ANON_KEY || "").trim();
  const token = bearerToken(request);
  if (!ownerId || !supabaseUrl || !supabaseKey || !token) return false;
  if (isServiceRoleKey(supabaseKey)) {
    console.error("[binance] SUPABASE_ANON_KEY no debe tener rol service_role.");
    return false;
  }
  try {
    const client = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await client.auth.getUser(token);
    return !error && data?.user?.id === ownerId;
  } catch (error) {
    console.error("[binance] No se pudo verificar la sesión:", error?.message || error);
    return false;
  }
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ error: "Método no permitido." });
  }
  // Primero autenticación: no revelar si Binance está configurado a clientes anónimos.
  if (!(await verifyOwner(request))) {
    return response.status(401).json({ error: "Inicia sesión con la cuenta autorizada para consultar Binance." });
  }
  const apiKey = (process.env.BINANCE_API_KEY || "").trim();
  const apiSecret = (process.env.BINANCE_API_SECRET || "").trim();
  if (!apiKey || !apiSecret) {
    return response.status(503).json({ error: "Falta configurar la API de Binance en el servidor.", code: "NOT_CONFIGURED" });
  }
  try {
    const result = await fetchBinanceBalances({ apiKey, apiSecret });
    return response.status(200).json(result);
  } catch (error) {
    console.error("[binance] Error consultando Binance:", error?.message || error);
    const notConfigured = error.code === "NOT_CONFIGURED";
    return response.status(notConfigured ? 503 : 502).json({
      error: notConfigured ? "Falta configurar la API de Binance en el servidor." : "No se pudo consultar Binance en este momento.",
      code: error.code || "BINANCE_ERROR",
    });
  }
}
