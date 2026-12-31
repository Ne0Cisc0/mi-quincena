import test from "node:test";
import assert from "node:assert/strict";
import {
  applyPaymentToDebt,
  debtPaymentSettled,
  reversePaymentFromDebt,
} from "../src/lib/debts.js";

function genericDebt(overrides = {}) {
  return {
    id: "d1",
    name: "Krece",
    provider: "Krece",
    balanceAmount: 1000,
    installmentAmount: 300,
    currency: "USD",
    rate: 0,
    totalInstallments: 4,
    installmentsRemaining: 4,
    installmentsPaid: 0,
    nextDueDate: "2026-01-15",
    frequency: "monthly",
    ...overrides,
  };
}

function casheaDebt() {
  return {
    id: "c1",
    name: "Lentes",
    provider: "Cashea",
    balanceAmount: 300,
    installmentAmount: 100,
    currency: "USD",
    rate: 0,
    totalInstallments: 3,
    installmentsRemaining: 3,
    installmentsPaid: 0,
    nextDueDate: "2026-01-20",
    frequency: "14days",
    frequencyDays: 14,
    schedule: [
      { installmentIndex: 1, dueDate: "2026-01-20", amount: 100, currency: "USD", paid: false, paidAt: null, paidAmount: null, paidCurrency: null },
      { installmentIndex: 2, dueDate: "2026-02-03", amount: 100, currency: "USD", paid: false, paidAt: null, paidAmount: null, paidCurrency: null },
      { installmentIndex: 3, dueDate: "2026-02-17", amount: 100, currency: "USD", paid: false, paidAt: null, paidAmount: null, paidCurrency: null },
    ],
  };
}

const payment = (amountInDebtCurrency, date = "2026-01-15") => ({
  amountInDebtCurrency,
  date,
  paidAmount: amountInDebtCurrency,
  paidCurrency: "USD",
});

test("un pago parcial baja el saldo pero NO avanza la cuota", () => {
  const debt = genericDebt();
  const { debt: next, settled } = applyPaymentToDebt(debt, { id: "p1", dueDate: "2026-01-15", amount: 300 }, payment(150));
  assert.equal(settled, false);
  assert.equal(next.balanceAmount, 850);
  assert.equal(next.installmentsRemaining, 4);
  assert.equal(next.installmentsPaid, 0);
  assert.equal(next.nextDueDate, "2026-01-15");
});

test("un pago que cubre la cuota avanza vencimiento y contadores", () => {
  const debt = genericDebt();
  const { debt: next, settled } = applyPaymentToDebt(debt, { id: "p1", dueDate: "2026-01-15", amount: 300 }, payment(300));
  assert.equal(settled, true);
  assert.equal(next.balanceAmount, 700);
  assert.equal(next.installmentsRemaining, 3);
  assert.equal(next.installmentsPaid, 1);
  assert.equal(next.nextDueDate, "2026-02-15");
});

test("un sobrepago deja el saldo en 0, aplica solo lo que faltaba y se revierte exacto", () => {
  const debt = genericDebt();
  const plan = { amount: 300, dueDate: "2026-01-15" };
  const applied = applyPaymentToDebt(debt, plan, payment(5000));
  assert.equal(applied.debt.balanceAmount, 0);
  assert.equal(applied.debt.installmentsRemaining, 0);
  assert.equal(applied.debt.installmentsPaid, 4);
  assert.equal(applied.appliedAmount, 1000);
  assert.equal(applied.remainingBefore, 4);
  const reversed = reversePaymentFromDebt(applied.debt, plan, {
    amountInDebtCurrency: applied.appliedAmount,
    settled: applied.settled,
    remainingBefore: applied.remainingBefore,
  });
  assert.equal(reversed.balanceAmount, 1000);
  assert.equal(reversed.installmentsRemaining, 4);
  assert.equal(reversed.installmentsPaid, 0);
  assert.equal(reversed.nextDueDate, "2026-01-15");
});

test("frecuencia de 15 días usa 15 días y no un mes", () => {
  const debt = genericDebt({ frequency: "15days", nextDueDate: "2026-01-15" });
  const { debt: next } = applyPaymentToDebt(debt, { amount: 300 }, payment(300));
  assert.equal(next.nextDueDate, "2026-01-30");
});

test("deuda Cashea: solo marca pagada la cuota cuyo índice coincide", () => {
  const debt = casheaDebt();
  const plan = { id: "p2", dueDate: "2026-02-03", amount: 100, installmentIndex: 2 };
  const { debt: next, settled } = applyPaymentToDebt(debt, plan, payment(100, "2026-02-03"));
  assert.equal(settled, true);
  assert.equal(next.balanceAmount, 200);
  assert.equal(next.schedule[0].paid, false);
  assert.equal(next.schedule[1].paid, true);
  assert.equal(next.schedule[1].paidAt, "2026-02-03");
  assert.equal(next.schedule[2].paid, false);
  assert.equal(next.installmentsRemaining, 2);
  assert.equal(next.installmentsPaid, 1);
  assert.equal(next.nextDueDate, "2026-01-20");
});

test("deuda Cashea: pago parcial reduce saldo sin marcar la cuota", () => {
  const debt = casheaDebt();
  const plan = { id: "p1", dueDate: "2026-01-20", amount: 100, installmentIndex: 1 };
  const { debt: next, settled } = applyPaymentToDebt(debt, plan, payment(40));
  assert.equal(settled, false);
  assert.equal(next.balanceAmount, 260);
  assert.equal(next.schedule.every((entry) => !entry.paid), true);
  assert.equal(next.installmentsRemaining, 3);
});

test("debtPaymentSettled usa el monto de la cuota del plan o de la deuda", () => {
  const debt = casheaDebt();
  assert.equal(debtPaymentSettled(debt, { amount: 120 }, 119), false);
  assert.equal(debtPaymentSettled(debt, { amount: 120 }, 120), true);
  assert.equal(debtPaymentSettled(debt, null, 100), true);
  assert.equal(debtPaymentSettled(debt, null, 99.99), false);
  assert.equal(debtPaymentSettled(debt, null, 0), false);
});

test("revertir un pago parcial solo devuelve el saldo", () => {
  const debt = genericDebt();
  const partial = applyPaymentToDebt(debt, { amount: 300 }, payment(150));
  const reversed = reversePaymentFromDebt(partial.debt, { amount: 300, dueDate: "2026-01-15" }, {
    amountInDebtCurrency: 150,
    settled: partial.settled,
  });
  assert.equal(reversed.balanceAmount, 1000);
  assert.equal(reversed.installmentsRemaining, 4);
  assert.equal(reversed.installmentsPaid, 0);
  assert.equal(reversed.nextDueDate, "2026-01-15");
});

test("revertir un pago completo restaura cuota, contador y vencimiento", () => {
  const debt = genericDebt();
  const plan = { amount: 300, dueDate: "2026-01-15" };
  const applied = applyPaymentToDebt(debt, plan, payment(300));
  const reversed = reversePaymentFromDebt(applied.debt, plan, { amountInDebtCurrency: 300, settled: applied.settled });
  assert.equal(reversed.balanceAmount, 1000);
  assert.equal(reversed.installmentsRemaining, 4);
  assert.equal(reversed.installmentsPaid, 0);
  assert.equal(reversed.nextDueDate, "2026-01-15");
});

test("revertir un pago Cashea deja la cuota pendiente otra vez", () => {
  const debt = casheaDebt();
  const plan = { amount: 100, dueDate: "2026-01-20", installmentIndex: 1 };
  const applied = applyPaymentToDebt(debt, plan, payment(100));
  const reversed = reversePaymentFromDebt(applied.debt, plan, { amountInDebtCurrency: 100, settled: applied.settled });
  assert.equal(reversed.balanceAmount, 300);
  assert.equal(reversed.schedule[0].paid, false);
  assert.equal(reversed.schedule[0].paidAt, null);
  assert.equal(reversed.installmentsRemaining, 3);
  assert.equal(reversed.nextDueDate, "2026-01-20");
});
