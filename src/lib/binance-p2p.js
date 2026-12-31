// Consulta la pantalla pública P2P de compra de USDT con VES. No usa claves.

const P2P_SEARCH_URL = "https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search";
const REQUEST_TIMEOUT_MS = 8000;
const MAX_RESPONSE_CHARS = 1024 * 1024;
const RATE_LIMIT = 1e8;

function p2pError(message, code = "BINANCE_P2P_UNAVAILABLE") {
  const error = new Error(message);
  error.code = code;
  return error;
}

function timeoutSignal(ms = REQUEST_TIMEOUT_MS) {
  try {
    return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(ms)
      : undefined;
  } catch {
    return undefined;
  }
}

export function calculateBinanceP2PRate(payload, now = () => Date.now()) {
  if (!payload || payload.code !== "000000" || !Array.isArray(payload.data)) {
    throw p2pError("Binance P2P devolvió una respuesta inválida.");
  }
  const prices = payload.data
    .map((offer) => Number(offer?.adv?.price))
    .filter((price) => Number.isFinite(price) && price > 0 && price <= RATE_LIMIT)
    .sort((left, right) => left - right);

  if (!prices.length) throw p2pError("No hay ofertas P2P USDT/VES válidas en este momento.");
  const midpoint = Math.floor(prices.length / 2);
  const median = prices.length % 2
    ? prices[midpoint]
    : (prices[midpoint - 1] + prices[midpoint]) / 2;
  const rateVESPerUSDT = Math.round(median * 100) / 100;
  const timestamp = now();

  if (!Number.isFinite(rateVESPerUSDT) || rateVESPerUSDT <= 0) {
    throw p2pError("La tasa P2P recibida no es válida.");
  }
  return {
    asset: "USDT",
    fiat: "VES",
    tradeType: "BUY",
    rateVESPerUSDT,
    offerCount: prices.length,
    source: "Binance P2P · mediana USDT/VES",
    fetchedAt: new Date(timestamp).toISOString(),
  };
}

export async function fetchBinanceP2PRate({
  fetcher = fetch,
  now = () => Date.now(),
} = {}) {
  const response = await fetcher(P2P_SEARCH_URL, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: timeoutSignal(),
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Origin: "https://p2p.binance.com",
      Referer: "https://p2p.binance.com/",
    },
    body: JSON.stringify({
      fiat: "VES",
      page: 1,
      rows: 20,
      tradeType: "BUY",
      asset: "USDT",
      countries: [],
      proMerchantAds: false,
      shieldMerchantAds: false,
      filterType: "all",
      periods: [],
      additionalKycVerifyFilter: 0,
      publisherType: null,
      payTypes: [],
      classifies: ["mass", "profession"],
    }),
  });
  if (!response.ok) {
    throw p2pError(`Binance P2P respondió HTTP ${response.status}.`);
  }
  const text = await response.text();
  if (typeof text !== "string" || text.length > MAX_RESPONSE_CHARS) {
    throw p2pError("La respuesta P2P superó el tamaño permitido.");
  }
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw p2pError("Binance P2P devolvió datos que no son JSON válido.");
  }
  return calculateBinanceP2PRate(payload, now);
}
