import test from "node:test";
import assert from "node:assert/strict";
import { parseBackupJson, validateBackupObject } from "../src/lib/validate.js";

function validBackup() {
  return {
    app: "Mi Quincena",
    version: 1,
    exportedAt: "2026-12-29T12:00:00.000Z",
    data: {
      settings: { referenceRate: 40, euroUsdRate: 1.1 },
      accounts: [{ id: "a1", name: "Efectivo", type: "cash", currency: "USD", openingBalance: 10, openingDate: "2026-01-01", rate: 0 }],
      incomes: [{ id: "i1", concept: "Sueldo", date: "2026-12-01", amount: 100, currency: "USD", rate: 0, accountId: "a1" }],
      plans: [{ id: "p1", title: "Luz", dueDate: "2026-12-05", amount: 20, currency: "USD", rate: 0, paid: false }],
      transactions: [{ id: "t1", title: "Mercado", date: "2026-12-02", amount: 15, currency: "USD", rate: 0, kind: "expense", accountId: "a1" }],
      debts: [{ id: "d1", name: "Cashea", balanceAmount: 100, installmentAmount: 25, currency: "USD", rate: 0, nextDueDate: "2026-12-20", installmentsRemaining: 4, totalInstallments: 4 }],
      transfers: [{ id: "tr1", fromAccountId: "a1", toAccountId: "a1", fromAmount: 1, toAmount: 1, fromCurrency: "USD", toCurrency: "USD", date: "2026-12-03", rate: 0 }],
      fixedExpenses: [{ id: "f1", name: "Internet", amount: 30, currency: "USD", allocation: "first", dueDay: 5, rate: 0 }],
      goals: [{ id: "g1", name: "Laptop", targetAmount: 800, targetDate: "2027-06-01" }],
    },
  };
}

test("un respaldo exportado por Mi Quincena es válido", () => {
  const result = validateBackupObject(validBackup());
  assert.equal(result.ok, true);
  assert.equal(result.data.goals[0].name, "Laptop");
});

test("acepta datos directos sin envoltura app/data", () => {
  const result = validateBackupObject(validBackup().data);
  assert.equal(result.ok, true);
  assert.ok(result.data.plans);
});

test("rechaza archivos que no son de Mi Quincena", () => {
  assert.equal(validateBackupObject(null).ok, false);
  assert.equal(validateBackupObject([]).ok, false);
  assert.equal(validateBackupObject({ hola: "mundo" }).ok, false);
  const otherApp = validateBackupObject({ app: "Otra App", data: validBackup().data });
  assert.equal(otherApp.ok, false);
  assert.match(otherApp.errors[0], /no fue exportado por Mi Quincena/);
  const dataNotObject = validateBackupObject({ app: "Mi Quincena", data: "roto" });
  assert.equal(dataNotObject.ok, false);
});

test("rechaza campos inválidos con mensajes claros en español", () => {
  const backup = validBackup();
  backup.data.plans[0].amount = -5;
  backup.data.accounts[0].currency = "BTC";
  backup.data.incomes[0].date = "01/12/2026";
  backup.data.transfers[0].toAmount = "100";
  const result = validateBackupObject(backup);
  assert.equal(result.ok, false);
  assert.ok(result.errors.length >= 4);
  assert.ok(result.errors.every((error) => typeof error === "string" && error.length > 5));
  assert.ok(result.errors.some((error) => error.includes("plans[0].amount")));
  assert.ok(result.errors.some((error) => error.includes("accounts[0].currency")));
  assert.ok(result.errors.some((error) => error.includes("incomes[0].date")));
  assert.ok(result.errors.some((error) => error.includes("transfers[0].toAmount")));
});

test("rechaza listas que no son listas y elementos que no son objetos", () => {
  const backup = validBackup();
  backup.data.goals = "no-es-lista";
  backup.data.debts = ["roto"];
  const result = validateBackupObject(backup);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('"goals" debe ser una lista')));
  assert.ok(result.errors.some((error) => error.includes("debts[0]: debe ser un objeto")));
});

test("valida el calendario Cashea dentro de debts", () => {
  const backup = validBackup();
  backup.data.debts[0].schedule = [{ installmentIndex: 0, dueDate: "2026-12-20", amount: 25, currency: "USD" }];
  const result = validateBackupObject(backup);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("schedule")));
});

test("parseBackupJson rechaza JSON inválido, vacío y archivos de más de 5 MB", () => {
  assert.equal(parseBackupJson("").ok, false);
  assert.equal(parseBackupJson("   ").ok, false);
  const invalid = parseBackupJson("{ esto no es json");
  assert.equal(invalid.ok, false);
  assert.match(invalid.errors[0], /JSON válido/);
  const huge = parseBackupJson(`{"app":"Mi Quincena","data":{"plans":[]},"relleno":"${"x".repeat(5 * 1024 * 1024)}"}`);
  assert.equal(huge.ok, false);
  assert.match(huge.errors[0], /5 MB/);
});

test("parseBackupJson acepta un respaldo válido y rechaza uno manipulado sin lanzar", () => {
  const ok = parseBackupJson(JSON.stringify(validBackup()));
  assert.equal(ok.ok, true);
  const tampered = validBackup();
  tampered.data.transactions[0].kind = "transferencia";
  const bad = parseBackupJson(JSON.stringify(tampered));
  assert.equal(bad.ok, false);
  assert.ok(bad.errors[0].includes("transactions[0].kind"));
});
