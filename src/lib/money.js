// Conversiones y parsing de montos. Lógica pura, sin React ni DOM.

export const CURRENCIES = ["USD", "VES", "EUR"];

export function parseMoney(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const raw = String(value ?? "").trim().replace(/\s/g, "").replace(/[^\d,.-]/g, "");
  if (!raw) return 0;
  const negative = raw.startsWith("-");
  const unsigned = raw.replace(/-/g, "");
  if (!unsigned || raw.slice(1).includes("-")) return 0;
  const commas = (unsigned.match(/,/g) || []).length;
  const dots = (unsigned.match(/\./g) || []).length;
  let normalized = unsigned;
  if (commas && dots) {
    const lastComma = unsigned.lastIndexOf(",");
    const lastDot = unsigned.lastIndexOf(".");
    normalized = lastComma > lastDot
      ? unsigned.replace(/\./g, "").replace(/,/g, ".")
      : unsigned.replace(/,/g, "");
  } else if (commas > 1) {
    normalized = unsigned.replace(/,/g, "");
  } else if (commas === 1) {
    normalized = unsigned.replace(",", ".");
  } else if (dots > 1) {
    normalized = unsigned.replace(/\./g, "");
  } else if (dots === 1) {
    // En formato venezolano "28.000" es veintiocho mil (punto de miles), mientras "1.5" es decimal.
    normalized = /^\d{1,3}\.\d{3}$/.test(unsigned) ? unsigned.replace(".", "") : unsigned;
  }
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) return 0;
  return negative && amount !== 0 ? -amount : amount;
}

export function toUsd(amount, currency, rate, referenceRate, euroUsdRate = 0) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return null;
  if (value === 0) return 0;
  if (currency === "USD") return value;
  if (currency === "EUR") {
    const exchangeRate = Number(rate) > 0 ? Number(rate) : Number(euroUsdRate);
    return exchangeRate > 0 ? value * exchangeRate : null;
  }
  if (currency !== "VES") return null;
  const exchangeRate = Number(rate) > 0 ? Number(rate) : Number(referenceRate);
  return exchangeRate > 0 ? value / exchangeRate : null;
}

export function toCurrency(amount, fromCurrency, fromRate, toCurrencyCode, toRate, referenceRate, euroUsdRate = 0) {
  if (fromCurrency === toCurrencyCode) {
    const same = Number(amount);
    return Number.isFinite(same) ? same : null;
  }
  const usd = toUsd(amount, fromCurrency, fromRate, referenceRate, euroUsdRate);
  if (usd === null) return null;
  if (toCurrencyCode === "USD") return usd;
  if (toCurrencyCode === "VES") {
    const exchangeRate = Number(toRate) > 0 ? Number(toRate) : Number(referenceRate);
    return exchangeRate > 0 ? usd * exchangeRate : null;
  }
  if (toCurrencyCode === "EUR") {
    const exchangeRate = Number(toRate) > 0 ? Number(toRate) : Number(euroUsdRate);
    return exchangeRate > 0 ? usd / exchangeRate : null;
  }
  return null;
}

export function aggregateUsd(items, referenceRate, euroUsdRate = 0) {
  return items.reduce(
    (result, item) => {
      const converted = toUsd(item.amount, item.currency, item.rate, referenceRate, euroUsdRate);
      if (converted === null) result.missing += 1;
      else result.value += converted;
      return result;
    },
    { value: 0, missing: 0 },
  );
}

export function isLiveBinanceAccount(account) {
  return Boolean(
    account
    && account.id === "acct-binance"
    && account.currency === "USD"
    && account.type === "crypto",
  );
}

// Decide qué tasas usar según el estado de la consulta BCV.
// Si el BCV falló (stale/error) y hay tasa manual guardada, el respaldo manual tiene prioridad.
export function resolveEffectiveRates({ bcvRates, bcvStatus, settings }) {
  const cachedUsd = Number(bcvRates?.usd) > 0 ? Number(bcvRates.usd) : 0;
  const cachedEur = Number(bcvRates?.eur) > 0 ? Number(bcvRates.eur) : 0;
  const manualUsd = Number(settings?.referenceRate) > 0 ? Number(settings.referenceRate) : 0;
  const manualEur = Number(settings?.euroUsdRate) > 0 ? Number(settings.euroUsdRate) : 0;
  const preferManual = bcvStatus === "stale" || bcvStatus === "error";
  const referenceRate = preferManual && manualUsd > 0 ? manualUsd : cachedUsd || manualUsd || 0;
  let euroUsdRate = 0;
  if (preferManual && manualEur > 0) euroUsdRate = manualEur;
  else if (cachedUsd > 0 && cachedEur > 0) euroUsdRate = cachedEur / cachedUsd;
  else if (referenceRate > 0 && cachedEur > 0) euroUsdRate = cachedEur / referenceRate;
  else euroUsdRate = manualEur || 0;
  return {
    referenceRate,
    euroUsdRate,
    manualActive: preferManual && (manualUsd > 0 || manualEur > 0),
  };
}
