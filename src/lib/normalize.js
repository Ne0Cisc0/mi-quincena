// Normalización defensiva de los datos locales, importados y de la nube.
// Nunca lanza: descarta lo irrecuperable y completa campos faltantes con valores seguros.

import { CURRENCIES } from "./money.js";
import { isIsoDate, localIso, periodKeyForDate } from "./dates.js";

export const ACCOUNT_TYPES = ["bank", "cash", "crypto", "other"];
export const FIXED_ALLOCATIONS = ["first", "second", "split"];
export const INDEX_BASES = ["No especificada", "Euro", "BCV · dólar", "Otra"];
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024;

export function uid() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function str(value, max = 200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function nonNeg(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function rateValue(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 && number < 1e9 ? number : 0;
}

function intNonNeg(value) {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function isoOr(value, fallback) {
  return isIsoDate(value) ? value : fallback;
}

function currencyOf(value, fallback = "USD") {
  return CURRENCIES.includes(value) ? value : fallback;
}

function nullableStr(value, max = 80) {
  const text = str(value, max);
  return text || null;
}

function uniqueId(value, seen) {
  const text = str(value, 80);
  const id = text && !seen.has(text) ? text : uid();
  seen.add(id);
  return id;
}

function createdString(value) {
  return typeof value === "string" && value.length <= 40 ? value : null;
}

export function emptyData() {
  return {
    version: 1,
    settings: { referenceRate: 0, euroUsdRate: 0 },
    incomes: [],
    plans: [],
    transactions: [],
    debts: [],
    accounts: [
      { id: "acct-binance", name: "Binance", type: "crypto", currency: "USD", openingBalance: 0, openingDate: "", rate: 0, createdAt: null },
      { id: "acct-mercantil", name: "Mercantil", type: "bank", currency: "VES", openingBalance: 0, openingDate: "", rate: 0, createdAt: null },
      { id: "acct-bancamiga", name: "Bancamiga", type: "bank", currency: "VES", openingBalance: 0, openingDate: "", rate: 0, createdAt: null },
      { id: "acct-cash-usd", name: "Dólares en efectivo", type: "cash", currency: "USD", openingBalance: 0, openingDate: "", rate: 0, createdAt: null },
    ],
    transfers: [],
    fixedExpenses: [],
    skippedFixedKeys: [],
    goals: [{ id: "goal-laptop", name: "Mi meta de ahorro", targetAmount: 0, targetDate: "", createdAt: null }],
  };
}

function normalizeGoals(value, base) {
  const seen = new Set();
  if (Array.isArray(value.goals)) {
    return value.goals.filter(isPlainObject).map((goal) => ({
      id: uniqueId(goal.id, seen),
      name: str(goal.name, 80) || "Meta de ahorro",
      targetAmount: nonNeg(goal.targetAmount),
      targetDate: isoOr(goal.targetDate, ""),
      createdAt: createdString(goal.createdAt),
    }));
  }
  if (isPlainObject(value.goal)) {
    return [{
      id: "goal-laptop",
      name: str(value.goal.name, 80) || "Meta de ahorro",
      targetAmount: nonNeg(value.goal.targetAmount),
      targetDate: isoOr(value.goal.targetDate, ""),
      createdAt: null,
    }];
  }
  return base.goals;
}

function normalizeIncomes(list) {
  const seen = new Set();
  return list.filter(isPlainObject).map((item) => {
    const date = isoOr(item.date, localIso());
    return {
      id: uniqueId(item.id, seen),
      concept: str(item.concept ?? item.title, 80) || "Ingreso",
      date,
      amount: nonNeg(item.amount),
      currency: currencyOf(item.currency, "VES"),
      rate: rateValue(item.rate),
      accountId: str(item.accountId, 80),
      indexBasis: INDEX_BASES.includes(item.indexBasis) ? item.indexBasis : "No especificada",
      periodKey: periodKeyForDate(date),
      createdAt: createdString(item.createdAt),
    };
  });
}

function normalizePlans(list) {
  const seen = new Set();
  return list.filter(isPlainObject).map((item) => {
    const dueDate = isoOr(item.dueDate, localIso());
    const paid = item.paid === true;
    const plan = {
      id: uniqueId(item.id, seen),
      title: str(item.title, 120) || "Pago planificado",
      category: str(item.category, 40) || "Otros",
      amount: nonNeg(item.amount),
      currency: currencyOf(item.currency),
      rate: rateValue(item.rate),
      dueDate,
      periodKey: periodKeyForDate(dueDate),
      note: str(item.note, 500),
      paid,
      paidAt: paid ? isoOr(item.paidAt, null) : null,
      debtId: nullableStr(item.debtId),
      fixedExpenseId: nullableStr(item.fixedExpenseId),
      fixedKey: nullableStr(item.fixedKey, 160),
      goalId: nullableStr(item.goalId),
      createdAt: createdString(item.createdAt),
    };
    if (Number.isFinite(Number(item.installmentIndex)) && Number(item.installmentIndex) > 0) {
      plan.installmentIndex = Math.floor(Number(item.installmentIndex));
    }
    if (paid && Number.isFinite(Number(item.paidAmount)) && Number(item.paidAmount) > 0) {
      plan.paidAmount = Number(item.paidAmount);
      plan.paidCurrency = currencyOf(item.paidCurrency, plan.currency);
      plan.paidRate = rateValue(item.paidRate);
    }
    return plan;
  });
}

function normalizeTransactions(list, goalFallbackId) {
  const seen = new Set();
  return list.filter(isPlainObject).map((item) => {
    const date = isoOr(item.date, localIso());
    const kind = item.kind === "saving" ? "saving" : "expense";
    const goalId = nullableStr(item.goalId);
    const tx = {
      id: uniqueId(item.id, seen),
      title: str(item.title, 120) || (kind === "saving" ? "Aporte a meta" : "Movimiento"),
      category: str(item.category, 40) || (kind === "saving" ? "Ahorro" : "Otros"),
      amount: nonNeg(item.amount),
      currency: currencyOf(item.currency),
      rate: rateValue(item.rate),
      date,
      periodKey: periodKeyForDate(date),
      method: str(item.method, 40),
      note: str(item.note, 500),
      accountId: str(item.accountId, 80),
      kind,
      planId: nullableStr(item.planId),
      debtId: nullableStr(item.debtId),
      goalId: kind === "saving" ? goalId || goalFallbackId : goalId,
      isDebtInitial: item.isDebtInitial === true,
      createdAt: createdString(item.createdAt),
    };
    if (typeof item.paymentSettled === "boolean") tx.paymentSettled = item.paymentSettled;
    if (typeof item.paymentDebtAmount === "number" && Number.isFinite(item.paymentDebtAmount) && item.paymentDebtAmount >= 0) {
      tx.paymentDebtAmount = item.paymentDebtAmount;
    }
    if (Number.isInteger(item.paymentDebtRemainingBefore) && item.paymentDebtRemainingBefore >= 0) {
      tx.paymentDebtRemainingBefore = item.paymentDebtRemainingBefore;
    }
    return tx;
  });
}

function normalizeTransfers(list) {
  const seen = new Set();
  return list.filter(isPlainObject).map((item) => ({
    id: uniqueId(item.id, seen),
    fromAccountId: str(item.fromAccountId, 80),
    toAccountId: str(item.toAccountId, 80),
    fromAmount: nonNeg(item.fromAmount),
    fromCurrency: currencyOf(item.fromCurrency),
    toAmount: nonNeg(item.toAmount),
    toCurrency: currencyOf(item.toCurrency),
    date: isoOr(item.date, localIso()),
    rate: rateValue(item.rate),
    createdAt: createdString(item.createdAt),
  }));
}

function normalizeDebts(list) {
  const seen = new Set();
  return list.filter(isPlainObject).map((item) => {
    const currency = currencyOf(item.currency);
    const schedule = Array.isArray(item.schedule)
      ? item.schedule.filter(isPlainObject).map((entry, index) => {
          const paid = entry.paid === true;
          return {
            installmentIndex: Math.max(1, Math.floor(Number(entry.installmentIndex)) || index + 1),
            dueDate: isoOr(entry.dueDate, localIso()),
            amount: nonNeg(entry.amount),
            currency: currencyOf(entry.currency, currency),
            paid,
            paidAt: paid ? isoOr(entry.paidAt, null) : null,
            paidAmount: paid && Number.isFinite(Number(entry.paidAmount)) ? Number(entry.paidAmount) : null,
            paidCurrency: paid && CURRENCIES.includes(entry.paidCurrency) ? entry.paidCurrency : null,
          };
        }).sort((a, b) => a.installmentIndex - b.installmentIndex)
      : [];
    const hasSchedule = schedule.length > 0;
    const installmentsPaid = hasSchedule ? schedule.filter((entry) => entry.paid).length : intNonNeg(item.installmentsPaid);
    const installmentsRemaining = hasSchedule ? schedule.filter((entry) => !entry.paid).length : intNonNeg(item.installmentsRemaining);
    const totalInstallments = Math.max(
      hasSchedule ? schedule.length : 0,
      intNonNeg(item.totalInstallments),
      installmentsPaid + installmentsRemaining,
    );
    const nextFromSchedule = hasSchedule ? schedule.find((entry) => !entry.paid)?.dueDate || "" : "";
    const debt = {
      id: uniqueId(item.id, seen),
      name: str(item.name, 120) || "Deuda",
      provider: str(item.provider, 40) || "Otro",
      balanceAmount: nonNeg(item.balanceAmount),
      installmentAmount: nonNeg(item.installmentAmount),
      currency,
      rate: rateValue(item.rate),
      totalInstallments,
      installmentsRemaining,
      installmentsPaid,
      nextDueDate: isoOr(item.nextDueDate, nextFromSchedule || localIso()),
      frequency: item.frequency === "15days" ? "15days" : "monthly",
      createdAt: createdString(item.createdAt),
    };
    if (item.provider === "Cashea" || typeof item.purchaseTotalUsd === "number" || Number.isFinite(Number(item.purchaseAmount))) {
      debt.purchaseAmount = nonNeg(item.purchaseAmount);
      debt.purchaseCurrency = currencyOf(item.purchaseCurrency);
      debt.purchaseRate = rateValue(item.purchaseRate);
      debt.purchaseTotalUsd = nonNeg(item.purchaseTotalUsd ?? item.purchaseUsd);
      debt.initialAmount = nonNeg(item.initialAmount);
      debt.initialCurrency = currencyOf(item.initialCurrency, "VES");
      debt.initialRate = rateValue(item.initialRate);
      debt.initialUsd = nonNeg(item.initialUsd);
      debt.initialDate = isoOr(item.initialDate, "");
      debt.frequencyDays = Math.max(1, Math.floor(Number(item.frequencyDays)) || 14);
    }
    if (hasSchedule) debt.schedule = schedule;
    return debt;
  });
}

function normalizeFixed(list) {
  const seen = new Set();
  return list.filter(isPlainObject).map((item) => ({
    id: uniqueId(item.id, seen),
    name: str(item.name, 80) || "Gasto fijo",
    category: str(item.category, 40) || "Servicios",
    amount: nonNeg(item.amount),
    currency: currencyOf(item.currency, "VES"),
    rate: rateValue(item.rate),
    allocation: FIXED_ALLOCATIONS.includes(item.allocation) ? item.allocation : "first",
    dueDay: Math.min(31, Math.max(1, Math.floor(Number(item.dueDay)) || 1)),
    active: item.active !== false,
    createdAt: typeof item.createdAt === "string" && Number.isFinite(Date.parse(item.createdAt)) ? item.createdAt : null,
  }));
}

function normalizeAccounts(list, baseAccounts) {
  if (!Array.isArray(list)) return baseAccounts;
  const seen = new Set();
  return list.filter(isPlainObject).map((account) => ({
    id: uniqueId(account.id, seen),
    name: str(account.name, 80) || "Cuenta",
    type: ACCOUNT_TYPES.includes(account.type) ? account.type : "other",
    currency: currencyOf(account.currency, "VES"),
    openingBalance: nonNeg(account.openingBalance),
    openingDate: isoOr(account.openingDate, ""),
    rate: rateValue(account.rate),
    createdAt: createdString(account.createdAt),
  }));
}

export function normalizeData(value) {
  const base = emptyData();
  if (!isPlainObject(value)) return base;
  try {
    const settingsSource = isPlainObject(value.settings) ? value.settings : {};
    const goals = normalizeGoals(value, base);
    const goalFallbackId = goals[0]?.id || "";
    return {
      version: 1,
      settings: {
        referenceRate: nonNeg(settingsSource.referenceRate),
        euroUsdRate: nonNeg(settingsSource.euroUsdRate),
      },
      incomes: Array.isArray(value.incomes) ? normalizeIncomes(value.incomes) : [],
      plans: Array.isArray(value.plans) ? normalizePlans(value.plans) : [],
      transactions: Array.isArray(value.transactions) ? normalizeTransactions(value.transactions, goalFallbackId) : [],
      debts: Array.isArray(value.debts) ? normalizeDebts(value.debts) : [],
      accounts: normalizeAccounts(value.accounts, base.accounts),
      transfers: Array.isArray(value.transfers) ? normalizeTransfers(value.transfers) : [],
      fixedExpenses: Array.isArray(value.fixedExpenses) ? normalizeFixed(value.fixedExpenses) : [],
      skippedFixedKeys: Array.isArray(value.skippedFixedKeys)
        ? value.skippedFixedKeys.filter((key) => typeof key === "string" && key.length > 0 && key.length <= 160).slice(0, 500)
        : [],
      goals,
    };
  } catch {
    return base;
  }
}
