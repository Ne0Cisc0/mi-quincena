// Saldos de cuentas, planes de gastos fijos y helpers de configuración.

import { toCurrency, toUsd } from "./money.js";
import { localIso, periodKeyForDate } from "./dates.js";
import { uid } from "./normalize.js";

// Tasa vigente para valorar una cuenta; la tasa guardada en la cuenta solo es respaldo
// si todavía no hay tasa BCV/manual disponible.
export function effectiveAccountRate(account, referenceRate, euroUsdRate = 0) {
  if (!account || account.currency === "USD") return 0;
  const current = account.currency === "EUR" ? Number(euroUsdRate) : Number(referenceRate);
  if (Number.isFinite(current) && current > 0) return current;
  const stored = Number(account.rate);
  return Number.isFinite(stored) && stored > 0 ? stored : 0;
}

export function accountBalance(account, data, referenceRate, euroUsdRate = 0) {
  if (!account) return 0;
  let balance = Number(account.openingBalance) || 0;
  const isAfterOpening = (date) => !account.openingDate || !date || date >= account.openingDate;
  const targetRate = effectiveAccountRate(account, referenceRate, euroUsdRate);
  const addFlow = (amount, currency, rate, sign) => {
    const converted = toCurrency(amount, currency, rate, account.currency, targetRate, referenceRate, euroUsdRate);
    if (converted !== null) balance += sign * converted;
  };
  for (const income of data?.incomes || []) {
    if (income.accountId === account.id && isAfterOpening(income.date)) {
      addFlow(income.amount, income.currency, income.rate, 1);
    }
  }
  for (const transaction of data?.transactions || []) {
    if (transaction.accountId === account.id && transaction.kind !== "saving" && isAfterOpening(transaction.date)) {
      addFlow(transaction.amount, transaction.currency, transaction.rate, -1);
    }
  }
  for (const transfer of data?.transfers || []) {
    if (transfer.fromAccountId === account.id && isAfterOpening(transfer.date)) {
      addFlow(transfer.fromAmount, transfer.fromCurrency, transfer.rate, -1);
    }
    if (transfer.toAccountId === account.id && isAfterOpening(transfer.date)) {
      addFlow(transfer.toAmount, transfer.toCurrency, transfer.rate, 1);
    }
  }
  return balance;
}

// Consolida saldos actuales en USD equivalente; VES se valora con Binance P2P
// para la tarjeta general, mientras que USD y EUR usan sus conversiones habituales.
export function generalBalanceUsd(accounts, p2pRate, referenceRate, euroUsdRate = 0) {
  let value = 0;
  let missing = 0;
  for (const account of accounts || []) {
    const balance = Number(account?.balance);
    if (!Number.isFinite(balance)) {
      missing += 1;
      continue;
    }
    if (account.currency === "VES") {
      if (balance === 0) continue;
      if (!(Number(p2pRate) > 0)) {
        missing += 1;
        continue;
      }
      value += balance / Number(p2pRate);
      continue;
    }
    const rate = Number(account.rate) || 0;
    const converted = toUsd(balance, account.currency, rate, referenceRate, euroUsdRate);
    if (converted === null) missing += 1;
    else value += converted;
  }
  return { value: Math.round(value * 100) / 100, missing };
}

export function defaultAccountId(accounts, currency) {
  const list = accounts || [];
  const preferredName = currency === "VES" ? /mercantil/i : /efectivo/i;
  return list.find((account) => account.currency === currency && preferredName.test(account.name))?.id
    || list.find((account) => account.currency === currency)?.id
    || list[0]?.id
    || "";
}

export function accountTypeLabel(type) {
  return ({ bank: "Banco", cash: "Efectivo", crypto: "Binance / cripto", other: "Otra cuenta" })[type] || "Cuenta";
}

export function settingsWithRate(settings, rate, currency = "VES") {
  if (currency !== "VES" && currency !== "EUR") return settings || {};
  const settingKey = currency === "EUR" ? "euroUsdRate" : "referenceRate";
  const current = Number(settings?.[settingKey]) || 0;
  const fallback = Number(rate) || 0;
  return current > 0 || fallback <= 0 ? (settings || {}) : { ...(settings || {}), [settingKey]: fallback };
}

function fixedEligibleForMonth(fixed, monthKey) {
  // Plantillas antiguas sin createdAt siguen siendo elegibles en cualquier mes.
  if (typeof fixed.createdAt !== "string" || !fixed.createdAt) return true;
  const created = new Date(fixed.createdAt);
  if (Number.isNaN(created.getTime())) return true;
  const createdMonth = localIso(created).slice(0, 7);
  return monthKey >= createdMonth;
}

export function ensureFixedPlans(data, year, month) {
  const active = (data.fixedExpenses || []).filter((item) => item.active !== false);
  if (!active.length) return data;
  const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
  const plans = data.plans || [];
  const skipped = new Set(data.skippedFixedKeys || []);
  const additions = [];
  for (const fixed of active) {
    if (!fixedEligibleForMonth(fixed, monthKey)) continue;
    const halves = fixed.allocation === "split" ? [1, 2] : [fixed.allocation === "second" ? 2 : 1];
    for (const half of halves) {
      const fixedKey = `${fixed.id}:${monthKey}:Q${half}`;
      if (skipped.has(fixedKey)) continue;
      if (plans.some((plan) => plan.fixedKey === fixedKey)) continue;
      const lastDay = new Date(year, month + 1, 0).getDate();
      const requestedDay = Math.max(1, Math.min(lastDay, Number(fixed.dueDay) || (half === 1 ? 15 : lastDay)));
      const dueDay = half === 1
        ? Math.min(15, requestedDay)
        : Math.max(16, requestedDay);
      const dueDate = localIso(new Date(year, month, Math.min(lastDay, dueDay), 12));
      const amount = Number(fixed.amount) || 0;
      // En "mitad y mitad" la segunda mitad absorbe el residuo de centavos para no perder dinero.
      const splitFirst = Math.round((amount / 2) * 100) / 100;
      const lineAmount = fixed.allocation === "split"
        ? (half === 1 ? splitFirst : Math.round((amount - splitFirst) * 100) / 100)
        : amount;
      additions.push({
        id: uid(),
        title: fixed.allocation === "split" ? `${fixed.name} · fijo ${half}/2` : `${fixed.name} · fijo`,
        category: fixed.category || "Servicios",
        amount: lineAmount,
        currency: fixed.currency || "VES",
        rate: Number(fixed.rate) || 0,
        dueDate,
        periodKey: periodKeyForDate(dueDate),
        note: "Gasto fijo mensual",
        paid: false,
        debtId: null,
        fixedExpenseId: fixed.id,
        fixedKey,
        createdAt: new Date().toISOString(),
      });
    }
  }
  return additions.length ? { ...data, plans: [...plans, ...additions] } : data;
}
