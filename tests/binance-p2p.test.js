import test from "node:test";
import assert from "node:assert/strict";
import { calculateBinanceP2PRate, fetchBinanceP2PRate } from "../src/lib/binance-p2p.js";

const NOW = 1798732800000;

function response(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    text: async () => JSON.stringify(body),
  };
}

test("calcula la mediana USDT/VES de ofertas válidas y no devuelve datos de comerciantes", () => {
  const result = calculateBinanceP2PRate({
    code: "000000",
    data: [
      { adv: { price: "262.00" }, advertiser: { nickName: "no debe salir" } },
      { adv: { price: "258.50" } },
      { adv: { price: "260.00" } },
      { adv: { price: "-1" } },
      { adv: { price: "no-numérico" } },
    ],
  }, () => NOW);
  assert.equal(result.rateVESPerUSDT, 260);
  assert.equal(result.offerCount, 3);
  assert.equal(result.asset, "USDT");
  assert.equal(result.fiat, "VES");
  assert.equal(result.tradeType, "BUY");
  assert.equal(result.fetchedAt, new Date(NOW).toISOString());
  assert.equal(result.advertiser, undefined);
});

test("rechaza respuestas P2P corruptas o sin ofertas válidas", () => {
  for (const payload of [null, {}, { code: "100001", data: [] }, { code: "000000", data: [] }, { code: "000000", data: [{ adv: { price: "0" } }] }]) {
    assert.throws(() => calculateBinanceP2PRate(payload, () => NOW), { code: "BINANCE_P2P_UNAVAILABLE" });
  }
});

test("consulta solo el libro público P2P USDT/VES sin credenciales privadas", async () => {
  const calls = [];
  const result = await fetchBinanceP2PRate({
    now: () => NOW,
    fetcher: async (url, options) => {
      calls.push({ url, options });
      return response({ code: "000000", data: [{ adv: { price: "265.25" } }] });
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.cache, "no-store");
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(calls[0].options.headers.Origin, "https://p2p.binance.com");
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.asset, "USDT");
  assert.equal(body.fiat, "VES");
  assert.equal(body.tradeType, "BUY");
  assert.equal(body.rows, 20);
  assert.equal(calls[0].options.headers["X-MBX-APIKEY"], undefined);
  assert.equal(result.rateVESPerUSDT, 265.25);
});

test("trata fallas del endpoint público como tasa P2P no disponible", async () => {
  await assert.rejects(
    () => fetchBinanceP2PRate({
      fetcher: async () => response({ message: "no" }, { ok: false, status: 503 }),
    }),
    (error) => error.code === "BINANCE_P2P_UNAVAILABLE" && /503/.test(error.message),
  );
});
