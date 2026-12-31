// Lógica de pagos y reversos de deudas (genéricas y Cashea).
// La verdad de la finalización es el saldo: una deuda termina cuando su saldo llega a 0.

import { addDays, addMonth, isIsoDate } from "./dates.js";

const EPSILON = 0.005;

function installmentDue(debt, plan) {
  const planAmount = Number(plan?.amount);
  if (Number.isFinite(planAmount) && planAmount > 0) return planAmount;
  const debtAmount = Number(debt?.installmentAmount);
  return Number.isFinite(debtAmount) && debtAmount > 0 ? debtAmount : 0;
}

// Un pago "cubre" una cuota cuando su equivalente en moneda de la deuda alcanza el monto de la cuota.
export function debtPaymentSettled(debt, plan, amountInDebtCurrency) {
  const paid = Number(amountInDebtCurrency);
  if (!Number.isFinite(paid) || paid <= 0) return false;
  const due = installmentDue(debt, plan);
  if (due <= 0) return true;
  return paid + EPSILON >= due;
}

function applySchedulePayment(debt, plan, settled, payment) {
  const index = plan?.installmentIndex;
  const schedule = debt.schedule.map((entry) => (
    settled && index !== undefined && entry.installmentIndex === index
      ? {
          ...entry,
          paid: true,
          paidAt: payment.date,
          paidAmount: payment.paidAmount,
          paidCurrency: payment.paidCurrency,
        }
      : entry
  ));
  const remaining = schedule.filter((entry) => !entry.paid).length;
  return {
    ...debt,
    schedule,
    installmentsRemaining: remaining,
    installmentsPaid: schedule.length - remaining,
    nextDueDate: schedule.find((entry) => !entry.paid)?.dueDate || debt.nextDueDate || "",
  };
}

export function applyPaymentToDebt(debt, plan, payment) {
  const paidInDebt = Number.isFinite(Number(payment.amountInDebtCurrency)) ? Math.max(0, Number(payment.amountInDebtCurrency)) : 0;
  const balanceBefore = Math.max(0, Number(debt.balanceAmount) || 0);
  // Solo se aplica al saldo lo que realmente falta por pagar; un sobrepago no se guarda como saldo negativo.
  const appliedAmount = Math.min(balanceBefore, paidInDebt);
  const newBalance = Math.max(0, balanceBefore - appliedAmount);
  const settled = debtPaymentSettled(debt, plan, paidInDebt);
  if (Array.isArray(debt.schedule)) {
    return {
      debt: { ...applySchedulePayment(debt, plan, settled, payment), balanceAmount: newBalance },
      settled,
      appliedAmount,
      remainingBefore: debt.schedule.filter((entry) => !entry.paid).length,
    };
  }
  const total = Math.max(0, Number(debt.totalInstallments) || 0);
  const remainingBefore = Math.max(0, Number(debt.installmentsRemaining) || 0);
  const paidBefore = Math.max(0, Number(debt.installmentsPaid) || 0);
  const closed = newBalance <= 0;
  const installmentsRemaining = closed ? 0 : settled ? Math.max(0, remainingBefore - 1) : remainingBefore;
  const installmentsPaid = closed
    ? (total > 0 ? total : paidBefore + 1)
    : paidBefore + (settled ? 1 : 0);
  const advanceDueDate = settled && installmentsRemaining > 0 && isIsoDate(debt.nextDueDate);
  return {
    debt: {
      ...debt,
      balanceAmount: newBalance,
      installmentsRemaining,
      installmentsPaid,
      nextDueDate: advanceDueDate
        ? debt.frequency === "15days" ? addDays(debt.nextDueDate, 15) : addMonth(debt.nextDueDate)
        : debt.nextDueDate,
    },
    settled,
    appliedAmount,
    remainingBefore,
  };
}

export function reversePaymentFromDebt(debt, plan, { amountInDebtCurrency, settled, remainingBefore }) {
  const paidInDebt = Number.isFinite(Number(amountInDebtCurrency)) ? Math.max(0, Number(amountInDebtCurrency)) : 0;
  const newBalance = Math.max(0, Number(debt.balanceAmount || 0) + paidInDebt);
  if (Array.isArray(debt.schedule)) {
    const index = plan?.installmentIndex;
    const schedule = index === undefined
      ? debt.schedule
      : debt.schedule.map((entry) => (
          entry.installmentIndex === index
            ? { ...entry, paid: false, paidAt: null, paidAmount: null, paidCurrency: null }
            : entry
        ));
    const remaining = schedule.filter((entry) => !entry.paid).length;
    return {
      ...debt,
      balanceAmount: newBalance,
      schedule,
      installmentsRemaining: remaining,
      installmentsPaid: schedule.length - remaining,
      nextDueDate: schedule.find((entry) => !entry.paid)?.dueDate || debt.nextDueDate || "",
    };
  }
  if (!settled) return { ...debt, balanceAmount: newBalance };
  const total = Math.max(0, Number(debt.totalInstallments) || 0);
  const knownRemaining = Number.isInteger(remainingBefore) && remainingBefore >= 0 ? remainingBefore : null;
  const nextRemaining = knownRemaining !== null
    ? knownRemaining
    : Math.max(0, Number(debt.installmentsRemaining) || 0) + 1;
  const installmentsRemaining = total > 0 ? Math.min(total, nextRemaining) : nextRemaining;
  return {
    ...debt,
    balanceAmount: newBalance,
    installmentsRemaining,
    installmentsPaid: total > 0 ? Math.max(0, total - installmentsRemaining) : Math.max(0, (Number(debt.installmentsPaid) || 0) - 1),
    nextDueDate: isIsoDate(plan?.dueDate) ? plan.dueDate : debt.nextDueDate,
  };
}
