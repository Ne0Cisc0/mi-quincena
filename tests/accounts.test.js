import test from "node:test";
import assert from "node:assert/strict";
import {
  accountBalance,
  effectiveAccountRate,
  ensureFixedPlans,
  generalBalanceUsd,
  settingsWithRate,
} from "../src/lib/accounts.js";
import { localIso, periodKeyForDate } from "../src/lib/dates.js";

test("effectiveAccountRate usa la tasa vigente y solo cae al respaldo guardado", () => {
  const account = { currency: "VES", rate: 36 };
  assert.equal(effectiveAccountRate(account, 42, 1.1), 42);
  assert.equal(effectiveAccountRate(account, 0, 1.1), 36);
  assert.equal(effectiveAccountRate({ currency: "EUR", rate: 1.05 }, 42, 1.15), 1.15);
  assert.equal(effectiveAccountRate({ currency: "EUR", rate: 1.05 }, 42, 0), 1.05);
  assert.equal(effectiveAccountRate({ currency: "USD", rate: 99 }, 42, 1.15), 0);
  assert.equal(effectiveAccountRate(null, 42, 1.15), 0);
});

test("generalBalanceUsd combina Binance/USD, euros y Bs al cambio P2P USDT/VES", () => {
  const result = generalBalanceUsd([
    { currency: "USD", balance: 150.25 },
    { currency: "VES", balance: 112220, rate: 950 },
    { currency: "EUR", balance: 10, rate: 1.1 },
  ], 1122.2, 950, 1.1);
  assert.deepEqual(result, { value: 261.25, missing: 0 });
});

test("generalBalanceUsd no inventa equivalencia Bs si falta la tasa P2P", () => {
  const result = generalBalanceUsd([
    { currency: "USD", balance: 100 },
    { currency: "VES", balance: 112220, rate: 950 },
  ], 0, 950, 1.1);
  assert.deepEqual(result, { value: 100, missing: 1 });
});

test("accountBalance valora con la tasa vigente, no con la tasa congelada de la cuenta", () => {
  const account = { id: "a1", currency: "VES", openingBalance: 0, openingDate: "2026-01-01", rate: 10 };
  const data = {
    incomes: [{ accountId: "a1", amount: 4000, currency: "VES", rate: 40, date: "2026-01-05" }],
    transactions: [],
    transfers: [],
  };
  // 4000 Bs a tasa vigente 40 = 100 USD; con la tasa vieja de la cuenta (10) daría 400 USD.
  assert.equal(accountBalance(account, data, 40, 1.1), 4000);
});

test("accountBalance ignora movimientos anteriores a la fecha de apertura", () => {
  const account = { id: "a1", currency: "VES", openingBalance: 1000, openingDate: "2026-01-10", rate: 40 };
  const data = {
    incomes: [
      { accountId: "a1", amount: 5000, currency: "VES", rate: 40, date: "2026-01-05" },
      { accountId: "a1", amount: 2000, currency: "VES", rate: 40, date: "2026-01-12" },
    ],
    transactions: [
      { accountId: "a1", amount: 500, currency: "VES", rate: 40, date: "2026-01-13", kind: "expense" },
      { accountId: "a1", amount: 300, currency: "VES", rate: 40, date: "2026-01-14", kind: "saving" },
      { accountId: "otra", amount: 9999, currency: "VES", rate: 40, date: "2026-01-14", kind: "expense" },
    ],
    transfers: [],
  };
  assert.equal(accountBalance(account, data, 40, 1.1), 1000 + 2000 - 500);
});

test("accountBalance sin fecha de apertura incluye todo el historial", () => {
  const account = { id: "a1", currency: "USD", openingBalance: 100, openingDate: "", rate: 0 };
  const data = {
    incomes: [{ accountId: "a1", amount: 50, currency: "USD", rate: 0, date: "2025-01-01" }],
    transactions: [],
    transfers: [],
  };
  assert.equal(accountBalance(account, data, 40, 1.1), 150);
});

test("accountBalance aplica transferencias en ambas direcciones con conversión", () => {
  const ves = { id: "ves", currency: "VES", openingBalance: 10000, openingDate: "", rate: 0 };
  const usd = { id: "usd", currency: "USD", openingBalance: 0, openingDate: "", rate: 0 };
  const data = {
    incomes: [],
    transactions: [],
    transfers: [
      {
        id: "t1", fromAccountId: "ves", toAccountId: "usd",
        fromAmount: 4000, fromCurrency: "VES", toAmount: 100, toCurrency: "USD",
        date: "2026-01-05",
      },
    ],
  };
  assert.equal(accountBalance(ves, data, 40, 1.1), 6000);
  assert.equal(accountBalance(usd, data, 40, 1.1), 100);
});

test("settingsWithRate no pisa una tasa manual ya guardada", () => {
  const withRate = settingsWithRate({ referenceRate: 0 }, 40, "VES");
  assert.equal(withRate.referenceRate, 40);
  const kept = settingsWithRate({ referenceRate: 42 }, 40, "VES");
  assert.equal(kept.referenceRate, 42);
  const usd = settingsWithRate({ referenceRate: 42 }, 100, "USD");
  assert.equal(usd.referenceRate, 42);
});

test("ensureFixedPlans no crea planes en meses anteriores a la creación del gasto fijo", () => {
  const createdAt = new Date(2026, 11, 20, 12).toISOString();
  const data = {
    fixedExpenses: [{ id: "f1", name: "Alquiler", category: "Hogar", amount: 100, currency: "USD", rate: 0, allocation: "first", dueDay: 5, active: true, createdAt }],
    plans: [],
    skippedFixedKeys: [],
  };
  const november = ensureFixedPlans(data, 2026, 10);
  assert.equal(november, data);
  assert.equal(november.plans.length, 0);

  const december = ensureFixedPlans(data, 2026, 11);
  assert.equal(december.plans.length, 1);
  assert.equal(december.plans[0].amount, 100);
  assert.equal(december.plans[0].dueDate, "2026-12-05");
  assert.equal(december.plans[0].fixedKey, "f1:2026-12:Q1");
  // Llamarlo de nuevo no duplica el plan.
  const again = ensureFixedPlans(december, 2026, 11);
  assert.equal(again, december);
});

test("ensureFixedPlans reparte mitad y mitad redondeando sin perder centavos", () => {
  const data = {
    fixedExpenses: [{ id: "f1", name: "Internet", category: "Servicios", amount: 100.01, currency: "USD", rate: 0, allocation: "split", dueDay: 10, active: true, createdAt: null }],
    plans: [],
    skippedFixedKeys: [],
  };
  const next = ensureFixedPlans(data, 2026, 0);
  assert.equal(next.plans.length, 2);
  const first = next.plans.find((plan) => plan.fixedKey.endsWith("Q1"));
  const second = next.plans.find((plan) => plan.fixedKey.endsWith("Q2"));
  assert.equal(first.amount, 50.01);
  assert.equal(second.amount, 50);
  assert.equal(Math.round((first.amount + second.amount) * 100) / 100, 100.01);
  assert.equal(first.periodKey, "2026-01-Q1");
  assert.equal(second.periodKey, "2026-01-Q2");
  // En split, el día se ajusta a cada quincena: Q1 <= 15 y Q2 >= 16.
  assert.equal(first.dueDate, "2026-01-10");
  assert.equal(second.dueDate, "2026-01-16");
});

test("ensureFixedPlans respeta la segunda quincena, acota días y claves omitidas", () => {
  const data = {
    fixedExpenses: [
      { id: "f1", name: "Luz", category: "Servicios", amount: 30, currency: "VES", rate: 40, allocation: "second", dueDay: 31, active: true, createdAt: null },
    ],
    plans: [],
    skippedFixedKeys: [],
  };
  const feb = ensureFixedPlans(data, 2026, 1);
  assert.equal(feb.plans.length, 1);
  assert.equal(feb.plans[0].dueDate, "2026-02-28");
  assert.equal(feb.plans[0].periodKey, periodKeyForDate(feb.plans[0].dueDate));

  const skipped = { ...data, skippedFixedKeys: ["f1:2026-02:Q2"] };
  assert.equal(ensureFixedPlans(skipped, 2026, 1), skipped);
});
