import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateUsd,
  isLiveBinanceAccount,
  parseMoney,
  resolveEffectiveRates,
  toCurrency,
  toUsd,
} from "../src/lib/money.js";

test("parseMoney entiende formatos venezolanos y montos escritos a mano", () => {
  assert.equal(parseMoney("1.234,56"), 1234.56);
  assert.equal(parseMoney("36,50"), 36.5);
  assert.equal(parseMoney("1,234.56"), 1234.56);
  assert.equal(parseMoney("1.234.567"), 1234567);
  assert.equal(parseMoney("28.000"), 28000);
  assert.equal(parseMoney("1,234,567"), 1234567);
  assert.equal(parseMoney("$ 12,50"), 12.5);
  assert.equal(parseMoney("Bs 1.000,25"), 1000.25);
  assert.equal(parseMoney("1.5"), 1.5);
  assert.equal(parseMoney(42), 42);
  assert.equal(parseMoney(-10), -10);
});

test("parseMoney devuelve 0 ante basura sin lanzar", () => {
  assert.equal(parseMoney(""), 0);
  assert.equal(parseMoney(null), 0);
  assert.equal(parseMoney(undefined), 0);
  assert.equal(parseMoney("abc"), 0);
  assert.equal(parseMoney("1-2"), 0);
  assert.equal(parseMoney(NaN), 0);
  assert.equal(parseMoney(Infinity), 0);
});

test("toUsd convierte USD, VES y EUR respetando la tasa histórica", () => {
  assert.equal(toUsd(50, "USD", 0, 40, 1.1), 50);
  assert.equal(toUsd(4000, "VES", 36, 40, 1.1), 4000 / 36);
  assert.equal(toUsd(4000, "VES", 0, 40, 1.1), 100);
  assert.equal(toUsd(10, "EUR", 1.1, 40, 1.2), 11);
  assert.equal(toUsd(0, "VES", 0, 0, 0), 0);
  assert.equal(toUsd(100, "VES", 0, 0, 0), null);
  assert.equal(toUsd(100, "EUR", 0, 40, 0), null);
  assert.equal(toUsd("x", "USD", 0, 40, 1.1), null);
});

test("toCurrency convierte entre monedas sin perder el valor", () => {
  assert.equal(toCurrency(100, "USD", 0, "VES", 40, 40, 1.1), 4000);
  assert.equal(toCurrency(4000, "VES", 40, "USD", 0, 40, 1.1), 100);
  assert.equal(toCurrency(100, "USD", 0, "EUR", 1.1, 40, 1.1).toFixed(2), "90.91");
  assert.equal(toCurrency(50, "USD", 0, "USD", 0, 40, 1.1), 50);
  // Si no hay tasa vigente, usa la tasa de respaldo de la cuenta destino.
  assert.equal(toCurrency(100, "USD", 0, "VES", 36, 0, 0), 3600);
  assert.equal(toCurrency(100, "USD", 0, "VES", 0, 0, 0), null);
});

test("aggregateUsd suma lo convertible y reporta los montos sin tasa", () => {
  const result = aggregateUsd(
    [
      { amount: 100, currency: "USD", rate: 0 },
      { amount: 4000, currency: "VES", rate: 0 },
      { amount: 10, currency: "EUR", rate: 1.1 },
    ],
    40,
    0,
  );
  assert.equal(result.value, 100 + 100 + 11);
  assert.equal(result.missing, 0);
  const missing = aggregateUsd([{ amount: 50, currency: "VES", rate: 0 }], 0, 0);
  assert.equal(missing.value, 0);
  assert.equal(missing.missing, 1);
});

test("resolveEffectiveRates prioriza la tasa manual cuando el BCV falló o está desactualizado", () => {
  const settings = { referenceRate: 42, euroUsdRate: 1.25 };
  const fresh = resolveEffectiveRates({
    bcvRates: { usd: 40, eur: 44 },
    bcvStatus: "fresh",
    settings,
  });
  assert.equal(fresh.referenceRate, 40);
  assert.equal(fresh.euroUsdRate, 1.1);
  assert.equal(fresh.manualActive, false);

  const stale = resolveEffectiveRates({
    bcvRates: { usd: 40, eur: 44 },
    bcvStatus: "stale",
    settings,
  });
  assert.equal(stale.referenceRate, 42);
  assert.equal(stale.euroUsdRate, 1.25);
  assert.equal(stale.manualActive, true);

  const error = resolveEffectiveRates({
    bcvRates: { usd: 40, eur: 44 },
    bcvStatus: "error",
    settings: { referenceRate: 42, euroUsdRate: 0 },
  });
  assert.equal(error.referenceRate, 42);
  assert.equal(error.manualActive, true);
});

test("resolveEffectiveRates usa BCV y caché cuando no hay respaldo manual", () => {
  const cached = resolveEffectiveRates({
    bcvRates: { usd: 40, eur: 44 },
    bcvStatus: "stale",
    settings: { referenceRate: 0, euroUsdRate: 0 },
  });
  assert.equal(cached.referenceRate, 40);
  assert.equal(cached.euroUsdRate, 1.1);
  assert.equal(cached.manualActive, false);

  const nothing = resolveEffectiveRates({ bcvRates: null, bcvStatus: "error", settings: {} });
  assert.equal(nothing.referenceRate, 0);
  assert.equal(nothing.euroUsdRate, 0);
});

test("solo la cuenta Binance original en USD usa el saldo en vivo", () => {
  assert.equal(isLiveBinanceAccount({ id: "acct-binance", currency: "USD", type: "crypto" }), true);
  // Si el usuario la edita a bolívares o euros, deja de usar el total en vivo de Binance.
  assert.equal(isLiveBinanceAccount({ id: "acct-binance", currency: "VES", type: "crypto" }), false);
  assert.equal(isLiveBinanceAccount({ id: "acct-binance", currency: "EUR", type: "crypto" }), false);
  assert.equal(isLiveBinanceAccount({ id: "acct-binance", currency: "USD", type: "bank" }), false);
  assert.equal(isLiveBinanceAccount({ id: "otra", currency: "USD", type: "crypto" }), false);
  assert.equal(isLiveBinanceAccount(null), false);
});
