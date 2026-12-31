import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeBcvCache, sanitizeBinanceCache, sanitizeBinanceP2PCache } from "../src/lib/cache.js";

test("sanitizeBcvCache rechaza cachés corruptas o tasas imposibles", () => {
  for (const value of [null, undefined, "texto", 42, [], {}, { usd: "x", eur: 40 }, { usd: -1, eur: 40 }, { usd: 40, eur: 39 }, { usd: 40, eur: 40 }, { usd: 1e9, eur: 2e9 }]) {
    assert.equal(sanitizeBcvCache(value), null);
  }
});

test("sanitizeBcvCache normaliza una caché válida y limpia campos raros", () => {
  const sanitized = sanitizeBcvCache({
    usd: "40.5",
    eur: "45.2",
    effectiveDate: "2026-12-29",
    source: "x".repeat(100),
    fetchedAt: "2026-12-29T10:00:00.000Z",
    extra: "no debe pasar",
  });
  assert.equal(sanitized.usd, 40.5);
  assert.equal(sanitized.eur, 45.2);
  assert.equal(sanitized.effectiveDate, "2026-12-29");
  assert.equal(sanitized.source.length, 60);
  assert.equal(sanitized.extra, undefined);

  const badMeta = sanitizeBcvCache({ usd: 40, eur: 45, effectiveDate: "basura", source: "", fetchedAt: "no" });
  assert.equal(badMeta.effectiveDate, null);
  assert.equal(badMeta.source, "BCV");
  assert.equal(badMeta.fetchedAt, "");
});

test("sanitizeBinanceCache rechaza datos corruptos sin lanzar", () => {
  for (const value of [
    null, "texto", [], {},
    { totalUsd: -1, assets: [] },
    { totalUsd: 10, assets: "no-es-lista" },
    { totalUsd: 10, assets: [null] },
    { totalUsd: 10, assets: [{ asset: "", free: 1, locked: 0 }] },
    { totalUsd: 10, assets: [{ asset: "BTC", free: "x", locked: 0 }] },
    { totalUsd: 10, assets: [{ asset: "BTC", free: 1, locked: -1 }] },
    { totalUsd: 10, assets: [{ asset: "BTC", free: 1, locked: 0, valueUsd: "roto" }] },
  ]) {
    assert.equal(sanitizeBinanceCache(value), null);
  }
});

test("sanitizeBinanceCache sanea activos válidos y conserva valores nulos", () => {
  const sanitized = sanitizeBinanceCache({
    totalUsd: "150.25",
    unpricedCount: "x",
    priceWarning: "w".repeat(400),
    fetchedAt: "2026-12-29T10:00:00.000Z",
    ownerId: "user-1",
    assets: [
      { asset: " btc ", free: "0.5", locked: "0.25", total: "0.75", priceUsd: "60000", valueUsd: "45000" },
      { asset: "RARO", free: 2, locked: 0, valueUsd: null, priceUsd: null },
    ],
    hacker: true,
  });
  assert.equal(sanitized.totalUsd, 150.25);
  assert.equal(sanitized.assets.length, 2);
  assert.equal(sanitized.assets[0].asset, "BTC");
  assert.equal(sanitized.assets[0].total, 0.75);
  assert.equal(sanitized.assets[0].valueUsd, 45000);
  assert.equal(sanitized.assets[1].valueUsd, null);
  assert.equal(sanitized.unpricedCount, 1);
  assert.equal(sanitized.priceWarning.length, 300);
  assert.equal(sanitized.ownerId, "user-1");
  assert.equal(sanitized.hacker, undefined);
});

test("sanitizeBinanceP2PCache rechaza tasas incompletas e imposibles", () => {
  for (const value of [
    null,
    [],
    {},
    { rateVESPerUSDT: 0, offerCount: 2, fetchedAt: "2026-12-29T10:00:00.000Z" },
    { rateVESPerUSDT: 260, offerCount: 0, fetchedAt: "2026-12-29T10:00:00.000Z" },
    { rateVESPerUSDT: 260, offerCount: 2, fetchedAt: "no es fecha" },
    { rateVESPerUSDT: 1e9, offerCount: 2, fetchedAt: "2026-12-29T10:00:00.000Z" },
  ]) {
    assert.equal(sanitizeBinanceP2PCache(value), null);
  }
});

test("sanitizeBinanceP2PCache normaliza una tasa pública y descarta campos extra", () => {
  const cached = sanitizeBinanceP2PCache({
    rateVESPerUSDT: "260.5",
    offerCount: "17",
    fetchedAt: "2026-12-29T10:00:00.000Z",
    source: "Binance P2P",
    advertiser: "no debe guardarse",
  });
  assert.equal(cached.rateVESPerUSDT, 260.5);
  assert.equal(cached.offerCount, 17);
  assert.equal(cached.asset, "USDT");
  assert.equal(cached.fiat, "VES");
  assert.equal(cached.advertiser, undefined);
});
