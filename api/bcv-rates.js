import { fetchBcvRates } from "../src/lib/bcv.js";

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).json({ error: "Método no permitido." });
  }
  try {
    const rates = await fetchBcvRates();
    response.setHeader("Cache-Control", "s-maxage=900, stale-while-revalidate=1800");
    return response.status(200).json(rates);
  } catch (error) {
    console.error("[bcv-rates]", error?.message || error);
    return response.status(503).json({ error: "No se pudieron obtener las tasas BCV en este momento. Puedes usar una tasa manual en Ajustes." });
  }
}
