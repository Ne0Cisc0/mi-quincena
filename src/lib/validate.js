// Validación estricta de respaldos JSON antes de reemplazar datos.
// Un respaldo inválido se rechaza completo (sin tocar el estado) con errores en español.

import { CURRENCIES } from "./money.js";
import { isIsoDate } from "./dates.js";
import { ACCOUNT_TYPES, FIXED_ALLOCATIONS, MAX_BACKUP_BYTES, isPlainObject } from "./normalize.js";

const MAX_ERRORS = 6;
const isNum = (value) => typeof value === "number" && Number.isFinite(value);
const isNonNeg = (value) => isNum(value) && value >= 0;
const isText = (value) => typeof value === "string";
const isNonEmptyText = (value) => typeof value === "string" && value.trim().length > 0;
const isCurrency = (value) => CURRENCIES.includes(value);
const isOptionalText = (value) => value === undefined || value === null || isText(value);
const isOptionalBool = (value) => value === undefined || typeof value === "boolean";
const isOptionalIso = (value) => value === undefined || value === null || value === "" || isIsoDate(value);
const isOptionalRate = (value) => value === undefined || isNonNeg(value);

function checkItem(item, path, errors, checks) {
  for (const [field, valid, message] of checks) {
    if (!valid(item[field])) errors.push(`${path}.${field}: ${message}.`);
  }
}

function checkArray(data, key, errors, checker) {
  if (data[key] === undefined) return;
  if (!Array.isArray(data[key])) {
    errors.push(`"${key}" debe ser una lista.`);
    return;
  }
  data[key].forEach((item, index) => {
    const path = `${key}[${index}]`;
    if (!isPlainObject(item)) {
      errors.push(`${path}: debe ser un objeto.`);
      return;
    }
    checker(item, path);
  });
}

export function validateBackupObject(parsed) {
  const errors = [];
  if (!isPlainObject(parsed)) return { ok: false, errors: ["El respaldo debe ser un objeto JSON."] };
  if (parsed.app !== undefined && parsed.app !== "Mi Quincena") {
    errors.push("El archivo no fue exportado por Mi Quincena.");
  }
  let data = parsed;
  if (Object.prototype.hasOwnProperty.call(parsed, "data")) {
    if (!isPlainObject(parsed.data)) return { ok: false, errors: [...errors, "El campo data del respaldo no es un objeto válido."].slice(0, MAX_ERRORS) };
    data = parsed.data;
  }
  const known = ["settings", "incomes", "plans", "transactions", "debts", "accounts", "transfers", "fixedExpenses", "goals"];
  if (!known.some((key) => Object.prototype.hasOwnProperty.call(data, key))) {
    return { ok: false, errors: [...errors, "El archivo no parece un respaldo de Mi Quincena: no contiene secciones reconocidas."].slice(0, MAX_ERRORS) };
  }

  if (data.settings !== undefined) {
    if (!isPlainObject(data.settings)) {
      errors.push("settings: debe ser un objeto.");
    } else {
      if (data.settings.referenceRate !== undefined && !isNonNeg(data.settings.referenceRate)) errors.push("settings.referenceRate: debe ser un número mayor o igual a 0.");
      if (data.settings.euroUsdRate !== undefined && !isNonNeg(data.settings.euroUsdRate)) errors.push("settings.euroUsdRate: debe ser un número mayor o igual a 0.");
    }
  }

  checkArray(data, "accounts", errors, (item, path) => checkItem(item, path, errors, [
    ["id", isNonEmptyText, "debe ser un texto no vacío"],
    ["name", isNonEmptyText, "debe ser un texto no vacío"],
    ["type", (value) => ACCOUNT_TYPES.includes(value), `debe ser uno de ${ACCOUNT_TYPES.join(", ")}`],
    ["currency", isCurrency, `debe ser una moneda válida (${CURRENCIES.join(", ")})`],
    ["openingBalance", isNonNeg, "debe ser un número mayor o igual a 0"],
    ["openingDate", isOptionalIso, "debe ser una fecha YYYY-MM-DD válida"],
    ["rate", isOptionalRate, "debe ser un número mayor o igual a 0"],
    ["createdAt", isOptionalText, "debe ser texto o nulo"],
  ]));

  checkArray(data, "incomes", errors, (item, path) => checkItem(item, path, errors, [
    ["id", isNonEmptyText, "debe ser un texto no vacío"],
    ["concept", (value) => isText(value) || isText(item.title), "debe ser texto"],
    ["date", isIsoDate, "debe ser una fecha YYYY-MM-DD válida"],
    ["amount", isNonNeg, "debe ser un número mayor o igual a 0"],
    ["currency", isCurrency, `debe ser una moneda válida (${CURRENCIES.join(", ")})`],
    ["rate", isOptionalRate, "debe ser un número mayor o igual a 0"],
    ["accountId", isOptionalText, "debe ser texto"],
    ["indexBasis", isOptionalText, "debe ser texto"],
    ["createdAt", isOptionalText, "debe ser texto o nulo"],
  ]));

  checkArray(data, "plans", errors, (item, path) => checkItem(item, path, errors, [
    ["id", isNonEmptyText, "debe ser un texto no vacío"],
    ["title", isText, "debe ser texto"],
    ["dueDate", isIsoDate, "debe ser una fecha YYYY-MM-DD válida"],
    ["amount", isNonNeg, "debe ser un número mayor o igual a 0"],
    ["currency", isCurrency, `debe ser una moneda válida (${CURRENCIES.join(", ")})`],
    ["rate", isOptionalRate, "debe ser un número mayor o igual a 0"],
    ["paid", isOptionalBool, "debe ser verdadero o falso"],
    ["paidAt", isOptionalIso, "debe ser una fecha YYYY-MM-DD válida o nula"],
    ["debtId", isOptionalText, "debe ser texto o nulo"],
    ["fixedExpenseId", isOptionalText, "debe ser texto o nulo"],
    ["goalId", isOptionalText, "debe ser texto o nulo"],
    ["installmentIndex", (value) => value === undefined || (Number.isInteger(value) && value >= 1), "debe ser un entero mayor o igual a 1"],
    ["createdAt", isOptionalText, "debe ser texto o nulo"],
  ]));

  checkArray(data, "transactions", errors, (item, path) => checkItem(item, path, errors, [
    ["id", isNonEmptyText, "debe ser un texto no vacío"],
    ["title", isText, "debe ser texto"],
    ["date", isIsoDate, "debe ser una fecha YYYY-MM-DD válida"],
    ["amount", isNonNeg, "debe ser un número mayor o igual a 0"],
    ["currency", isCurrency, `debe ser una moneda válida (${CURRENCIES.join(", ")})`],
    ["rate", isOptionalRate, "debe ser un número mayor o igual a 0"],
    ["kind", (value) => value === undefined || value === "expense" || value === "saving", "debe ser expense o saving"],
    ["accountId", isOptionalText, "debe ser texto"],
    ["goalId", isOptionalText, "debe ser texto o nulo"],
    ["debtId", isOptionalText, "debe ser texto o nulo"],
    ["planId", isOptionalText, "debe ser texto o nulo"],
    ["isDebtInitial", isOptionalBool, "debe ser verdadero o falso"],
    ["createdAt", isOptionalText, "debe ser texto o nulo"],
  ]));

  checkArray(data, "transfers", errors, (item, path) => checkItem(item, path, errors, [
    ["id", isNonEmptyText, "debe ser un texto no vacío"],
    ["fromAccountId", isText, "debe ser texto"],
    ["toAccountId", isText, "debe ser texto"],
    ["fromAmount", isNonNeg, "debe ser un número mayor o igual a 0"],
    ["toAmount", isNonNeg, "debe ser un número mayor o igual a 0"],
    ["fromCurrency", isCurrency, `debe ser una moneda válida (${CURRENCIES.join(", ")})`],
    ["toCurrency", isCurrency, `debe ser una moneda válida (${CURRENCIES.join(", ")})`],
    ["date", isIsoDate, "debe ser una fecha YYYY-MM-DD válida"],
    ["rate", isOptionalRate, "debe ser un número mayor o igual a 0"],
  ]));

  checkArray(data, "fixedExpenses", errors, (item, path) => checkItem(item, path, errors, [
    ["id", isNonEmptyText, "debe ser un texto no vacío"],
    ["name", isNonEmptyText, "debe ser un texto no vacío"],
    ["amount", isNonNeg, "debe ser un número mayor o igual a 0"],
    ["currency", isCurrency, `debe ser una moneda válida (${CURRENCIES.join(", ")})`],
    ["allocation", (value) => FIXED_ALLOCATIONS.includes(value), `debe ser uno de ${FIXED_ALLOCATIONS.join(", ")}`],
    ["dueDay", (value) => Number.isInteger(value) && value >= 1 && value <= 31, "debe ser un entero entre 1 y 31"],
    ["rate", isOptionalRate, "debe ser un número mayor o igual a 0"],
    ["createdAt", (value) => value === undefined || value === null || isText(value), "debe ser texto o nulo"],
  ]));

  checkArray(data, "goals", errors, (item, path) => checkItem(item, path, errors, [
    ["id", isNonEmptyText, "debe ser un texto no vacío"],
    ["name", isText, "debe ser texto"],
    ["targetAmount", isNonNeg, "debe ser un número mayor o igual a 0"],
    ["targetDate", (value) => value === undefined || value === "" || isIsoDate(value), "debe ser una fecha YYYY-MM-DD válida o vacía"],
  ]));

  checkArray(data, "debts", errors, (item, path) => checkItem(item, path, errors, [
    ["id", isNonEmptyText, "debe ser un texto no vacío"],
    ["name", isNonEmptyText, "debe ser un texto no vacío"],
    ["balanceAmount", isNonNeg, "debe ser un número mayor o igual a 0"],
    ["installmentAmount", isNonNeg, "debe ser un número mayor o igual a 0"],
    ["currency", isCurrency, `debe ser una moneda válida (${CURRENCIES.join(", ")})`],
    ["rate", isOptionalRate, "debe ser un número mayor o igual a 0"],
    ["nextDueDate", (value) => value === undefined || isIsoDate(value), "debe ser una fecha YYYY-MM-DD válida"],
    ["installmentsRemaining", (value) => value === undefined || (isNonNeg(value) && Number.isInteger(value)), "debe ser un entero mayor o igual a 0"],
    ["totalInstallments", (value) => value === undefined || (isNonNeg(value) && Number.isInteger(value)), "debe ser un entero mayor o igual a 0"],
    ["schedule", (value) => {
      if (value === undefined) return true;
      if (!Array.isArray(value)) return false;
      return value.every((entry) => isPlainObject(entry)
        && Number.isInteger(entry.installmentIndex) && entry.installmentIndex >= 1
        && isIsoDate(entry.dueDate)
        && isNonNeg(entry.amount)
        && isCurrency(entry.currency)
        && (entry.paid === undefined || typeof entry.paid === "boolean"));
    }, "debe ser una lista de cuotas válidas"],
  ]));

  if (errors.length) return { ok: false, errors: errors.slice(0, MAX_ERRORS) };
  return { ok: true, data };
}

export function parseBackupJson(text) {
  if (typeof text !== "string" || !text.trim()) return { ok: false, errors: ["El archivo está vacío."] };
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) {
    return { ok: false, errors: ["El respaldo supera el límite de 5 MB."] };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["El archivo no contiene JSON válido."] };
  }
  return validateBackupObject(parsed);
}
