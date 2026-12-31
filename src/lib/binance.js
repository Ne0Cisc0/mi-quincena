import { createHmac } from "node:crypto";

const BINANCE_BASE = "https://api.binance.com";
// Solo las stablecoins más líquidas se valoran a 1 USD; el resto usa su precio de mercado.
const STABLE_USD_ASSETS = new Set(["USDT", "USDC", "FDUSD"]);
const REQUEST_TIMEOUT_MS = 8000;

function binanceError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function timeoutSignal(ms = REQUEST_TIMEOUT_MS) {
  try {
    return typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(ms) : undefined;
  } catch {
    return undefined;
  }
}

async function loadPrices(fetcher) {
  const response = await fetcher(`${BINANCE_BASE}/api/v3/ticker/price`, {
    cache: "no-store",
    signal: timeoutSignal(),
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`No se pudieron consultar precios públicos de Binance (${response.status}).`);
  const rows = await response.json();
  const prices = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const symbol = typeof row?.symbol === "string" ? row.symbol : "";
    const price = Number(row?.price);
    if (symbol && Number.isFinite(price) && price > 0) prices.set(symbol, price);
  }
  return prices;
}

export async function fetchBinanceBalances({ apiKey, apiSecret, fetcher = fetch, now = () => Date.now() }) {
  if (!apiKey || !apiSecret) {
    throw binanceError("Falta configurar la API de Binance en el servidor.", "NOT_CONFIGURED");
  }
  const timestamp = now();
  const query = new URLSearchParams({ timestamp: String(timestamp), recvWindow: "5000" }).toString();
  const signature = createHmac("sha256", apiSecret).update(query).digest("hex");
  const response = await fetcher(`${BINANCE_BASE}/api/v3/account?${query}&signature=${signature}`, {
    cache: "no-store",
    signal: timeoutSignal(),
    headers: { Accept: "application/json", "X-MBX-APIKEY": apiKey },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = body.msg || `Binance respondió HTTP ${response.status}.`;
    throw binanceError(detail, body.code || "BINANCE_REQUEST_FAILED");
  }
  const account = await response.json();
  const rawBalances = (Array.isArray(account?.balances) ? account.balances : [])
    .map((row) => ({
      asset: String(row?.asset || "").toUpperCase().slice(0, 20),
      free: Number(row?.free),
      locked: Number(row?.locked),
    }))
    .filter((row) => row.asset && Number.isFinite(row.free) && row.free >= 0 && Number.isFinite(row.locked) && row.locked >= 0)
    .map((row) => ({ ...row, total: row.free + row.locked }))
    .filter((row) => row.total > 0);

  let prices = new Map();
  let pricesError = "";
  try {
    prices = await loadPrices(fetcher);
  } catch (error) {
    pricesError = error?.message || "No se pudieron obtener precios de mercado.";
  }

  const assets = rawBalances.map((row) => {
    const marketPrice = prices.get(`${row.asset}USDT`) || prices.get(`${row.asset}USDC`) || prices.get(`${row.asset}FDUSD`) || null;
    const priceUsd = STABLE_USD_ASSETS.has(row.asset) ? 1 : marketPrice;
    const valueUsd = priceUsd ? Math.round(row.total * priceUsd * 1e8) / 1e8 : null;
    return {
      asset: row.asset,
      free: row.free,
      locked: row.locked,
      total: row.total,
      priceUsd,
      valueUsd,
    };
  });
  const valuedAssets = assets.filter((row) => Number.isFinite(row.valueUsd));
  const totalUsd = Math.round(valuedAssets.reduce((sum, row) => sum + row.valueUsd, 0) * 100) / 100;
  return {
    source: "Binance · API solo lectura",
    wallet: "Spot",
    fetchedAt: new Date(now()).toISOString(),
    totalUsd,
    unpricedCount: assets.length - valuedAssets.length,
    priceWarning: pricesError,
    assets,
  };
}
