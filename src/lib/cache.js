// Saneamiento de cachés locales (BCV y Binance) para que datos corruptos nunca rompan la UI.

import { isPlainObject } from "./normalize.js";
import { isIsoDate } from "./dates.js";

export function sanitizeBcvCache(value) {
  if (!isPlainObject(value)) return null;
  const usd = Number(value.usd);
  const eur = Number(value.eur);
  if (!Number.isFinite(usd) || !Number.isFinite(eur)) return null;
  if (usd <= 0 || eur <= 0 || usd > 1e7 || eur > 1e7 || eur <= usd) return null;
  return {
    usd,
    eur,
    effectiveDate: typeof value.effectiveDate === "string" && isIsoDate(value.effectiveDate) ? value.effectiveDate : null,
    source: typeof value.source === "string" && value.source ? value.source.slice(0, 60) : "BCV",
    fetchedAt: typeof value.fetchedAt === "string" && !Number.isNaN(Date.parse(value.fetchedAt)) ? value.fetchedAt : "",
  };
}

export function sanitizeBinanceCache(value) {
  if (!isPlainObject(value)) return null;
  const totalUsd = Number(value.totalUsd);
  if (!Number.isFinite(totalUsd) || totalUsd < 0) return null;
  if (!Array.isArray(value.assets)) return null;
  const assets = [];
  for (const asset of value.assets) {
    if (!isPlainObject(asset)) return null;
    const symbol = typeof asset.asset === "string" ? asset.asset.trim().toUpperCase().slice(0, 20) : "";
    const free = Number(asset.free);
    const locked = Number(asset.locked);
    if (!symbol || !Number.isFinite(free) || free < 0 || !Number.isFinite(locked) || locked < 0) return null;
    const rawValue = asset.valueUsd;
    const valueUsd = rawValue === null || rawValue === undefined ? null : Number(rawValue);
    if (valueUsd !== null && (!Number.isFinite(valueUsd) || valueUsd < 0)) return null;
    const rawPrice = asset.priceUsd;
    const priceUsd = rawPrice === null || rawPrice === undefined ? null : Number(rawPrice);
    assets.push({
      asset: symbol,
      free,
      locked,
      total: Number.isFinite(Number(asset.total)) ? Number(asset.total) : free + locked,
      priceUsd: priceUsd !== null && Number.isFinite(priceUsd) ? priceUsd : null,
      valueUsd,
    });
  }
  const unpriced = assets.filter((asset) => asset.valueUsd === null).length;
  const sanitized = {
    totalUsd,
    unpricedCount: Number.isFinite(Number(value.unpricedCount)) && Number(value.unpricedCount) >= 0 ? Math.floor(Number(value.unpricedCount)) : unpriced,
    priceWarning: typeof value.priceWarning === "string" ? value.priceWarning.slice(0, 300) : "",
    assets,
    source: typeof value.source === "string" && value.source ? value.source.slice(0, 80) : "Binance · API solo lectura",
    fetchedAt: typeof value.fetchedAt === "string" && !Number.isNaN(Date.parse(value.fetchedAt)) ? value.fetchedAt : "",
  };
  if (typeof value.ownerId === "string" && value.ownerId) sanitized.ownerId = value.ownerId.slice(0, 80);
  return sanitized;
}

export function sanitizeBinanceP2PCache(value) {
  if (!isPlainObject(value)) return null;
  const rateVESPerUSDT = Number(value.rateVESPerUSDT);
  const offerCount = Math.floor(Number(value.offerCount));
  const fetchedAt = typeof value.fetchedAt === "string" && !Number.isNaN(Date.parse(value.fetchedAt))
    ? value.fetchedAt
    : "";
  if (!Number.isFinite(rateVESPerUSDT) || rateVESPerUSDT <= 0 || rateVESPerUSDT > 1e8) return null;
  if (!Number.isFinite(offerCount) || offerCount < 1 || offerCount > 100 || !fetchedAt) return null;
  return {
    asset: "USDT",
    fiat: "VES",
    tradeType: "BUY",
    rateVESPerUSDT,
    offerCount,
    source: typeof value.source === "string" && value.source ? value.source.slice(0, 80) : "Binance P2P · USDT/VES",
    fetchedAt,
  };
}
