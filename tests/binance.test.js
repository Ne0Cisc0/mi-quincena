import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { fetchBinanceBalances } from "../src/lib/binance.js";

const NOW = 1798545600000;

function response(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function mockFetcher({ account, prices, accountResponse, pricesResponse } = {}) {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    if (url.includes("/api/v3/account")) return accountResponse ?? response(account ?? { balances: [] });
    if (url.includes("/api/v3/ticker/price")) return pricesResponse ?? response(prices ?? []);
    throw new Error(`URL inesperada: ${url}`);
  };
  return { calls, fetcher };
}

test("sin credenciales falla cerrado con NOT_CONFIGURED", async () => {
  for (const args of [{}, { apiKey: "k" }, { apiSecret: "s" }]) {
    await assert.rejects(
      () => fetchBinanceBalances({ ...args, fetcher: async () => response({}) }),
      (error) => error.code === "NOT_CONFIGURED",
    );
  }
});

test("firma la petición privada con HMAC-SHA256 y envía la API key solo en cabecera", async () => {
  const { calls, fetcher } = mockFetcher({
    account: { balances: [{ asset: "USDT", free: "10", locked: "2.5" }] },
    prices: [],
  });
  await fetchBinanceBalances({ apiKey: "mi-key", apiSecret: "mi-secret", fetcher, now: () => NOW });
  assert.equal(calls.length, 2);
  const accountCall = calls[0];
  assert.match(accountCall.url, /^https:\/\/api\.binance\.com\/api\/v3\/account\?/);
  const url = new URL(accountCall.url);
  assert.equal(url.searchParams.get("timestamp"), String(NOW));
  assert.equal(url.searchParams.get("recvWindow"), "5000");
  const query = `timestamp=${NOW}&recvWindow=5000`;
  const expected = createHmac("sha256", "mi-secret").update(query).digest("hex");
  assert.equal(url.searchParams.get("signature"), expected);
  assert.equal(accountCall.options.headers["X-MBX-APIKEY"], "mi-key");
  assert.equal(accountCall.options.cache, "no-store");
  // La firma nunca debe ir en la consulta de precios públicos.
  assert.ok(!calls[1].url.includes("signature"));
  assert.ok(!calls[1].url.includes("mi-key"));
});

test("valora stablecoins a 1 USD, usa precio de mercado para el resto y omite saldos en cero", async () => {
  const { fetcher } = mockFetcher({
    account: {
      balances: [
        { asset: "usdt", free: "100", locked: "0" },
        { asset: "USDC", free: "10", locked: "5" },
        { asset: "BTC", free: "0.5", locked: "0" },
        { asset: "ETH", free: "0", locked: "0" },
        { asset: "RARO", free: "7", locked: "0" },
        { asset: "BAD", free: "-1", locked: "0" },
      ],
    },
    prices: [
      { symbol: "BTCUSDT", price: "60000.50" },
      { symbol: "USDTUSDT", price: "0.5" },
    ],
  });
  const result = await fetchBinanceBalances({ apiKey: "k", apiSecret: "s", fetcher, now: () => NOW });
  assert.equal(result.source, "Binance · API solo lectura");
  assert.equal(result.wallet, "Spot");
  assert.equal(result.fetchedAt, new Date(NOW).toISOString());
  const byAsset = Object.fromEntries(result.assets.map((asset) => [asset.asset, asset]));
  assert.equal(byAsset.USDT.priceUsd, 1);
  assert.equal(byAsset.USDT.valueUsd, 100);
  assert.equal(byAsset.USDC.valueUsd, 15);
  assert.equal(byAsset.BTC.valueUsd, 30000.25);
  assert.equal(byAsset.RARO.priceUsd, null);
  assert.equal(byAsset.RARO.valueUsd, null);
  assert.equal(byAsset.ETH, undefined);
  assert.equal(byAsset.BAD, undefined);
  assert.equal(result.unpricedCount, 1);
  assert.equal(result.totalUsd, 30115.25);
  assert.equal(result.priceWarning, "");
});

test("si falla el mercado conserva los saldos, marca advertencia y no inventa precios", async () => {
  const { fetcher } = mockFetcher({
    account: { balances: [{ asset: "BTC", free: "1", locked: "0" }, { asset: "USDT", free: "5", locked: "0" }] },
    pricesResponse: response({}, { ok: false, status: 503 }),
  });
  const result = await fetchBinanceBalances({ apiKey: "k", apiSecret: "s", fetcher, now: () => NOW });
  assert.equal(result.totalUsd, 5);
  assert.equal(result.unpricedCount, 1);
  assert.match(result.priceWarning, /precios públicos/);
  const btc = result.assets.find((asset) => asset.asset === "BTC");
  assert.equal(btc.valueUsd, null);
  assert.equal(btc.priceUsd, null);
});

test("errores de Binance se propagan con su código sin exponer la firma ni el secreto", async () => {
  const { fetcher } = mockFetcher({
    accountResponse: response({ code: -2015, msg: "Invalid API-key, IP, or permissions for action." }, { ok: false, status: 401 }),
  });
  await assert.rejects(
    () => fetchBinanceBalances({ apiKey: "mi-key", apiSecret: "mi-secret", fetcher, now: () => NOW }),
    (error) => error.code === -2015
      && /Invalid API-key/.test(error.message)
      && !error.message.includes("mi-secret")
      && !error.message.includes("mi-key"),
  );
  assert.equal(fetcher.length, 2);
});
