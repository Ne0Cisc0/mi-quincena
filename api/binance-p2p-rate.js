import { fetchBinanceP2PRate } from "../src/lib/binance-p2p.js";

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    response.setHeader("Cache-Control", "no-store");
    return response.status(405).json({ error: "Método no permitido." });
  }
  try {
    const result = await fetchBinanceP2PRate();
    response.setHeader("Cache-Control", "public, max-age=60, s-maxage=60, stale-while-revalidate=300");
    return response.status(200).json(result);
  } catch (error) {
    console.error("[binance-p2p-rate]", error?.message || error);
    response.setHeader("Cache-Control", "no-store");
    return response.status(503).json({
      error: "No se pudo actualizar la tasa P2P de Binance. Se conserva la última tasa válida si existe.",
      code: error?.code || "BINANCE_P2P_UNAVAILABLE",
    });
  }
}
