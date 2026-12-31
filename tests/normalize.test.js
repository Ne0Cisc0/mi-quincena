import test from "node:test";
import assert from "node:assert/strict";
import { emptyData, normalizeData } from "../src/lib/normalize.js";
import { isIsoDate, periodKeyForDate } from "../src/lib/dates.js";

test("normalizeData devuelve datos base ante entradas basura", () => {
  for (const value of [null, undefined, "texto", 42, [], true]) {
    const result = normalizeData(value);
    assert.equal(result.version, 1);
    assert.equal(result.incomes.length, 0);
    assert.equal(result.plans.length, 0);
    assert.equal(result.transactions.length, 0);
    assert.equal(result.debts.length, 0);
    assert.equal(result.transfers.length, 0);
    assert.equal(result.fixedExpenses.length, 0);
    assert.equal(result.accounts.length, emptyData().accounts.length);
    assert.equal(result.goals.length, 1);
  }
});

test("normalizeData ignora elementos no-objeto y sanea campos inválidos", () => {
  const raw = {
    settings: { referenceRate: "abc", euroUsdRate: -5 },
    accounts: [
      null,
      "basura",
      { id: "a1", name: "  Banco  ", type: "inventado", currency: "BTC", openingBalance: -50, openingDate: "2026-02-30", rate: "x" },
    ],
    incomes: [
      { id: "i1", concept: "Sueldo", date: "2026-13-40", amount: -100, currency: "XYZ", rate: -1, indexBasis: "Inventado" },
    ],
    plans: [
      { id: "p1", title: "  ", dueDate: "no-es-fecha", amount: "abc", currency: "GBP", rate: 0, paid: "sí" },
    ],
    debts: [
      { id: "d1", name: "", balanceAmount: -10, installmentAmount: -2, currency: "BTC", totalInstallments: -3, installmentsRemaining: -1 },
    ],
    transfers: [
      { id: "t1", fromAccountId: 123, toAccountId: null, fromAmount: -1, toAmount: 5, date: "ayer" },
    ],
    fixedExpenses: [
      { id: "f1", name: "", amount: -5, currency: "XXX", allocation: "cuarta", dueDay: 99 },
    ],
  };
  const result = normalizeData(raw);
  assert.deepEqual(result.settings, { referenceRate: 0, euroUsdRate: 0 });

  assert.equal(result.accounts.length, 1);
  const account = result.accounts[0];
  assert.equal(account.id, "a1");
  assert.equal(account.name, "Banco");
  assert.equal(account.type, "other");
  assert.equal(account.currency, "VES");
  assert.equal(account.openingBalance, 0);
  assert.equal(account.openingDate, "");
  assert.equal(account.rate, 0);

  const income = result.incomes[0];
  assert.equal(income.amount, 0);
  assert.equal(income.currency, "VES");
  assert.equal(income.rate, 0);
  assert.equal(income.indexBasis, "No especificada");
  assert.equal(isIsoDate(income.date), true);
  assert.equal(income.periodKey, periodKeyForDate(income.date));

  const plan = result.plans[0];
  assert.equal(plan.title, "Pago planificado");
  assert.equal(plan.amount, 0);
  assert.equal(plan.currency, "USD");
  assert.equal(plan.paid, false);
  assert.equal(isIsoDate(plan.dueDate), true);
  assert.equal(plan.periodKey, periodKeyForDate(plan.dueDate));

  const debt = result.debts[0];
  assert.equal(debt.name, "Deuda");
  assert.equal(debt.balanceAmount, 0);
  assert.equal(debt.currency, "USD");
  assert.equal(debt.totalInstallments, 0);
  assert.equal(debt.installmentsRemaining, 0);
  assert.equal(debt.frequency, "monthly");

  const transfer = result.transfers[0];
  assert.equal(transfer.fromAmount, 0);
  assert.equal(transfer.toAmount, 5);
  assert.equal(transfer.fromCurrency, "USD");
  assert.equal(isIsoDate(transfer.date), true);

  const fixed = result.fixedExpenses[0];
  assert.equal(fixed.name, "Gasto fijo");
  assert.equal(fixed.amount, 0);
  assert.equal(fixed.allocation, "first");
  assert.equal(fixed.dueDay, 31);
});

test("normalizeData evita IDs duplicados entre entidades del mismo tipo", () => {
  const result = normalizeData({
    plans: [
      { id: "dup", title: "A", dueDate: "2026-01-01", amount: 1, currency: "USD" },
      { id: "dup", title: "B", dueDate: "2026-01-02", amount: 1, currency: "USD" },
    ],
  });
  assert.equal(result.plans.length, 2);
  assert.notEqual(result.plans[0].id, result.plans[1].id);
  assert.equal(result.plans[0].id, "dup");
});

test("normalizeData recalcula periodKey aunque venga manipulado", () => {
  const result = normalizeData({
    plans: [{ id: "p1", title: "Plan", dueDate: "2026-12-20", periodKey: "1999-01-Q1", amount: 10, currency: "USD" }],
    incomes: [{ id: "i1", concept: "Sueldo", date: "2026-12-02", periodKey: "1999-01-Q1", amount: 10, currency: "USD" }],
    transactions: [{ id: "t1", title: "Gasto", date: "2026-12-17", periodKey: "1999-01-Q1", amount: 10, currency: "USD" }],
  });
  assert.equal(result.plans[0].periodKey, "2026-12-Q2");
  assert.equal(result.incomes[0].periodKey, "2026-12-Q1");
  assert.equal(result.transactions[0].periodKey, "2026-12-Q2");
});

test("normalizeData migra la meta antigua y asigna aportes legacy a la primera meta", () => {
  const result = normalizeData({
    goal: { name: "Laptop", targetAmount: 800, targetDate: "2026-12-31" },
    transactions: [
      { id: "s1", title: "Aporte", amount: 50, currency: "USD", date: "2026-01-10", kind: "saving" },
    ],
  });
  assert.equal(result.goals.length, 1);
  assert.equal(result.goals[0].id, "goal-laptop");
  assert.equal(result.goals[0].name, "Laptop");
  assert.equal(result.goals[0].targetAmount, 800);
  assert.equal(result.transactions[0].goalId, "goal-laptop");
  assert.equal(result.transactions[0].paymentSettled, undefined);
});

test("normalizeData conserva la meta explícita de cada aporte", () => {
  const result = normalizeData({
    goals: [
      { id: "g1", name: "Uno", targetAmount: 100, targetDate: "" },
      { id: "g2", name: "Dos", targetAmount: 200, targetDate: "2027-01-01" },
    ],
    transactions: [
      { id: "s1", title: "Aporte", amount: 10, currency: "USD", date: "2026-01-10", kind: "saving", goalId: "g2" },
    ],
  });
  assert.equal(result.transactions[0].goalId, "g2");
});

test("normalizeData sanea el calendario Cashea y conserva montos de pago", () => {
  const result = normalizeData({
    debts: [
      {
        id: "cashea-1",
        name: "Compra",
        provider: "Cashea",
        purchaseAmount: 300,
        purchaseCurrency: "USD",
        purchaseTotalUsd: 300,
        initialAmount: 60,
        initialCurrency: "VES",
        initialRate: 40,
        initialUsd: 1.5,
        initialDate: "2026-01-01",
        balanceAmount: 240,
        installmentAmount: 80,
        currency: "USD",
        totalInstallments: 3,
        installmentsRemaining: 2,
        installmentsPaid: 1,
        frequencyDays: "basura",
        schedule: [
          { installmentIndex: 2, dueDate: "2026-01-29", amount: 80, currency: "USD", paid: false },
          { installmentIndex: 1, dueDate: "2026-01-15", amount: 80, currency: "USD", paid: true, paidAt: "2026-01-15", paidAmount: 80, paidCurrency: "USD" },
        ],
      },
    ],
    transactions: [
      {
        id: "s1", title: "Aporte", amount: 10, currency: "USD", date: "2026-01-10", kind: "saving",
        paymentSettled: false, paymentDebtAmount: 25.5, paymentDebtRemainingBefore: 3,
      },
    ],
    accounts: [
      { id: "acct-binance", name: "Binance", type: "crypto", currency: "USD", openingBalance: 0, openingDate: "", rate: 0 },
    ],
  });
  const debt = result.debts[0];
  assert.equal(debt.frequencyDays, 14);
  assert.equal(debt.schedule.length, 2);
  assert.equal(debt.schedule[0].installmentIndex, 1);
  assert.equal(debt.schedule[1].installmentIndex, 2);
  assert.equal(debt.installmentsRemaining, 1);
  assert.equal(debt.installmentsPaid, 1);
  assert.equal(debt.nextDueDate, "2026-01-29");
  assert.equal(debt.initialUsd, 1.5);
  assert.equal(result.transactions[0].paymentSettled, false);
  assert.equal(result.transactions[0].paymentDebtAmount, 25.5);
  assert.equal(result.transactions[0].paymentDebtRemainingBefore, 3);
  assert.equal(result.accounts[0].id, "acct-binance");
});

test("normalizeData no muta la entrada y es idempotente", () => {
  const raw = {
    accounts: [{ id: "a", name: "Cuenta", type: "bank", currency: "VES", openingBalance: 100, openingDate: "2026-01-01", rate: 40 }],
    plans: [{ id: "p", title: "Luz", dueDate: "2026-01-05", amount: 50, currency: "VES", rate: 40 }],
  };
  const snapshot = JSON.stringify(raw);
  const once = normalizeData(raw);
  assert.equal(JSON.stringify(raw), snapshot);
  const twice = normalizeData(once);
  assert.deepEqual(twice, once);
});
