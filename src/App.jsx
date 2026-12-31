import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Cloud,
  CloudOff,
  CreditCard,
  Download,
  Home,
  Laptop,
  ListChecks,
  LogOut,
  PiggyBank,
  Plus,
  ReceiptText,
  RefreshCw,
  Settings,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import {
  addDays,
  addMonth,
  fieldDateFor,
  isIsoDate,
  localIso,
  parseLocalDate,
  periodBounds,
  periodKeyForDate,
  shiftPeriod,
  targetDateValid,
} from "./lib/dates.js";
import {
  aggregateUsd,
  isLiveBinanceAccount,
  parseMoney,
  resolveEffectiveRates,
  toCurrency,
  toUsd,
} from "./lib/money.js";
import { applyPaymentToDebt, debtPaymentSettled, reversePaymentFromDebt } from "./lib/debts.js";
import { MAX_BACKUP_BYTES, emptyData, normalizeData, uid } from "./lib/normalize.js";
import { parseBackupJson } from "./lib/validate.js";
import {
  accountBalance,
  accountTypeLabel,
  defaultAccountId,
  effectiveAccountRate,
  ensureFixedPlans,
  generalBalanceUsd,
  settingsWithRate,
} from "./lib/accounts.js";
import { sanitizeBcvCache, sanitizeBinanceCache, sanitizeBinanceP2PCache } from "./lib/cache.js";
import { fetchBinanceP2PRate } from "./lib/binance-p2p.js";
import DashboardExperience from "./components/DashboardExperience.tsx";
import {
  backupCorrupt,
  binanceCacheKey,
  loadStoredData,
  LOCAL_KEY,
  readBcvCache,
  readBinanceCache,
  readBinanceP2PCache,
  removeItem,
  userKey,
  writeBinanceCache,
  writeBinanceP2PCache,
  writeBcvCache,
  writeStored,
} from "./lib/storage.js";
import {
  clearPending,
  decideHydration,
  readPending,
  shouldIgnoreRealtime,
  snapshotString,
  writePending,
} from "./lib/sync.js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim() || "";
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || "";
const CLOUD_READY =
  SUPABASE_URL.startsWith("https://") &&
  !SUPABASE_URL.includes("tu-proyecto") &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_ANON_KEY.includes("tu-clave");
const supabase = CLOUD_READY
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
    })
  : null;

const CATEGORIES = [
  "Mercado",
  "Servicios",
  "Transporte",
  "Salud",
  "Cashea",
  "Krece",
  "Deudas",
  "Familia",
  "Hogar",
  "Educación",
  "Ahorro",
  "Ocio",
  "Otros",
];
const PAYMENT_METHODS = [
  "Pago móvil",
  "Bs efectivo",
  "USD efectivo",
  "Transferencia",
  "Zelle / USDT",
  "Tarjeta",
  "Otro",
];
const numberFormat = new Intl.NumberFormat("es-VE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const shortDateFormat = new Intl.DateTimeFormat("es-VE", { day: "numeric", month: "short" });
const monthFormat = new Intl.DateTimeFormat("es-VE", { month: "long", year: "numeric" });
const dateTimeFormat = new Intl.DateTimeFormat("es-VE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function formatNative(value, currency) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  const number = numberFormat.format(Number(value));
  if (currency === "USD") return `$${number}`;
  if (currency === "EUR") return `€${number}`;
  return `Bs ${number}`;
}

function currencyName(currency) {
  return currency === "USD" ? "USD" : currency === "EUR" ? "EUR" : "Bs";
}

function formatUsd(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return `$${numberFormat.format(Number(value))}`;
}

function amountWithEquivalent(item, referenceRate, euroUsdRate = 0) {
  const native = formatNative(item.amount, item.currency);
  if (item.currency === "USD") return native;
  const converted = toUsd(item.amount, item.currency, item.rate, referenceRate, euroUsdRate);
  return converted === null ? `${native} · falta tasa` : `${native} · ≈ ${formatUsd(converted)}`;
}

function dateLabel(value) {
  if (!value) return "Sin fecha";
  return shortDateFormat.format(parseLocalDate(value));
}

function monthLabel(period) {
  return monthFormat.format(new Date(period.year, period.month, 1, 12));
}

function dateTimeLabel(value) {
  if (typeof value !== "string" || !value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : dateTimeFormat.format(date);
}

function moneyText(item, referenceRate, euroUsdRate = 0) {
  return amountWithEquivalent(item, referenceRate, euroUsdRate);
}

function formatAmountInput(value) {
  const number = Number(value);
  return Number.isFinite(number) ? String(Math.round(number * 100) / 100) : "";
}

function ModalShell({ title, subtitle, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className={`modal-card${wide ? " modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-button" aria-label="Cerrar" onClick={onClose}>
            <X size={19} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function TextField({ label, value, onChange, type = "text", placeholder, hint, required = false, autoFocus = false, min, max, step = "any", inputMode }) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <input
        autoFocus={autoFocus}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
        min={min}
        max={max}
        step={step}
        inputMode={inputMode}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}

function SelectField({ label, value, onChange, options, hint }) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option value={option.value ?? option} key={option.value ?? option}>
            {option.label ?? option}
          </option>
        ))}
      </select>
      {hint && <small>{hint}</small>}
    </label>
  );
}

function RecordModal({ modal, period, referenceRate, euroUsdRate, goals, accounts, pendingPlans = [], onClose, onSubmit }) {
  const defaultDate = fieldDateFor(period);
  const initial = useMemo(() => {
    if (modal.type === "income") {
      return { concept: "Sueldo", date: defaultDate, amount: "", currency: "VES", rate: referenceRate || "", accountId: defaultAccountId(accounts, "VES"), indexBasis: "No especificada" };
    }
    if (modal.type === "plan") {
      return { title: "", category: "Mercado", dueDate: defaultDate, amount: "", currency: "USD", rate: referenceRate || "", note: "", goalId: "" };
    }
    if (modal.type === "expense") {
      return { title: "", category: "Mercado", date: defaultDate, amount: "", currency: "USD", rate: referenceRate || "", method: "Pago móvil", note: "", accountId: defaultAccountId(accounts, "USD"), planId: "" };
    }
    if (modal.type === "saving") {
      return { title: "", category: "Ahorro", date: defaultDate, amount: "", currency: "USD", rate: referenceRate || "", method: "USD efectivo", note: "", accountId: defaultAccountId(accounts, "USD"), goalId: modal.goalId || goals[0]?.id || "" };
    }
    if (modal.type === "pay") {
      const plan = modal.plan;
      const currency = plan.currency || "USD";
      return {
        title: plan.title,
        category: plan.category,
        date: defaultDate,
        amount: formatAmountInput(plan.amount),
        currency,
        // El pago real se registra con la tasa vigente; la tasa del plan queda como referencia histórica.
        rate: (currency === "EUR" ? euroUsdRate : referenceRate) || "",
        method: currency === "USD" ? "USD efectivo" : "Pago móvil",
        note: "",
        accountId: defaultAccountId(accounts, currency),
      };
    }
    if (modal.type === "debt") {
      return {
        name: "",
        provider: "Cashea",
        balanceAmount: "",
        installmentAmount: "",
        currency: "USD",
        rate: referenceRate || "",
        installmentsRemaining: "4",
        nextDueDate: defaultDate,
        frequency: "monthly",
      };
    }
    if (modal.type === "cashea") {
      return {
        name: "",
        purchaseAmount: "",
        purchaseCurrency: "USD",
        initialAmount: "",
        initialCurrency: "VES",
        initialRate: referenceRate || "",
        initialDate: defaultDate,
        firstDueDate: addDays(defaultDate, 14),
        installmentsTotal: "3",
        installmentsPaidAlready: "0",
        frequencyDays: "14",
        accountId: defaultAccountId(accounts, "VES"),
      };
    }
    if (modal.type === "fixed") {
      return {
        name: "",
        category: "Servicios",
        amount: "",
        currency: "VES",
        rate: referenceRate || "",
        allocation: parseLocalDate(defaultDate).getDate() <= 15 ? "first" : "second",
        dueDay: String(parseLocalDate(defaultDate).getDate()),
      };
    }
    if (modal.type === "account") {
      const account = modal.account;
      return {
        name: account?.name || "",
        type: account?.type || "bank",
        currency: account?.currency || "VES",
        openingBalance: account ? String(account.openingBalance ?? 0) : "",
        // Si una cuenta antigua no tiene fecha de apertura, se conserva vacía al editarla.
        openingDate: account ? account.openingDate || "" : localIso(),
        // La tasa guardada en la cuenta es solo un respaldo histórico; no se congela la tasa actual.
        rate: account?.rate || "",
      };
    }
    if (modal.type === "transfer") {
      const fromAccountId = accounts[0]?.id || "";
      return {
        fromAccountId,
        toAccountId: accounts.find((account) => account.id !== fromAccountId)?.id || "",
        amountSent: "",
        amountReceived: "",
        date: defaultDate,
      };
    }
    return {
      id: modal.goal?.id || "",
      name: modal.goal?.name || "",
      targetAmount: modal.goal?.targetAmount ? String(modal.goal.targetAmount) : "",
      targetDate: modal.goal?.targetDate || "",
    };
  }, [modal, defaultDate, referenceRate, euroUsdRate, goals, accounts]);

  const [form, setForm] = useState(initial);
  const [error, setError] = useState("");
  const transferAutoKeyRef = useRef("");
  const transferManualReceivedRef = useRef(false);
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const updateTransferReceived = (value) => {
    transferManualReceivedRef.current = true;
    update("amountReceived", value);
  };
  const selectPendingPlan = (value) => {
    const plan = pendingPlans.find((item) => item.id === value);
    setForm((current) => {
      if (!plan) return { ...current, planId: "" };
      const currency = plan.currency || "USD";
      return {
        ...current,
        planId: plan.id,
        title: plan.title,
        category: plan.category,
        amount: formatAmountInput(plan.amount),
        currency,
        rate: (currency === "EUR" ? Number(euroUsdRate) : Number(referenceRate)) || "",
        method: currency === "USD" ? "USD efectivo" : current.method,
        accountId: defaultAccountId(accounts, currency),
      };
    });
  };
  const selectedAccount = accounts.find((account) => account.id === form.accountId);
  const amountValue = parseMoney(form.amount);
  const rateBasisEur = form.currency === "EUR";
  const defaultEntryRate = rateBasisEur ? Number(euroUsdRate) || 0 : Number(referenceRate) || 0;
  const rateValue = parseMoney(form.rate) || defaultEntryRate;
  const rateRequired = ["VES", "EUR"].includes(form.currency);
  const previewUsd = amountValue > 0 ? toUsd(amountValue, form.currency, rateValue, referenceRate, euroUsdRate) : null;
  const selectedAccountRate = effectiveAccountRate(selectedAccount, referenceRate, euroUsdRate);
  const previewAccountAmount = amountValue > 0 && selectedAccount
    ? toCurrency(amountValue, form.currency, rateValue, selectedAccount.currency, selectedAccountRate, referenceRate, euroUsdRate)
    : null;
  const accountOptions = [
    { value: "", label: "Sin cuenta asignada" },
    ...accounts.map((account) => ({ value: account.id, label: `${account.name} · ${account.currency === "USD" ? "USD/USDT" : account.currency === "EUR" ? "EUR" : "Bs"}` })),
  ];
  const transferFrom = accounts.find((account) => account.id === form.fromAccountId);
  const transferTo = accounts.find((account) => account.id === form.toAccountId);
  const purchaseRate = form.purchaseCurrency === "EUR" ? Number(euroUsdRate) || 0 : Number(referenceRate) || 0;
  const purchaseUsd = modal.type === "cashea" ? toUsd(parseMoney(form.purchaseAmount), form.purchaseCurrency, purchaseRate, referenceRate, euroUsdRate) : null;
  const initialRateValue = parseMoney(form.initialRate) || (form.initialCurrency === "EUR" ? Number(euroUsdRate) : Number(referenceRate)) || 0;
  const initialUsd = modal.type === "cashea" ? toUsd(parseMoney(form.initialAmount), form.initialCurrency, initialRateValue, referenceRate, euroUsdRate) : null;
  const remainingPurchaseUsd = purchaseUsd !== null && initialUsd !== null ? Math.max(0, purchaseUsd - initialUsd) : null;
  const installments = Math.max(1, Math.floor(parseMoney(form.installmentsTotal)) || 1);
  const installmentUsdPreview = remainingPurchaseUsd === null
    ? null
    : Math.round((remainingPurchaseUsd / installments) * 100) / 100;
  const alreadyPaidPreview = Math.max(0, Math.floor(parseMoney(form.installmentsPaidAlready)));
  const casheaBalancePreview = remainingPurchaseUsd === null
    ? null
    : Math.max(0, remainingPurchaseUsd - installmentUsdPreview * alreadyPaidPreview);
  const casheaNextPendingDate = modal.type === "cashea" && form.firstDueDate && alreadyPaidPreview < installments
    ? addDays(form.firstDueDate, Math.max(1, Math.floor(parseMoney(form.frequencyDays)) || 14) * alreadyPaidPreview)
    : "";
  const titleMap = {
    income: "Agregar ingreso",
    plan: "Planear un pago",
    expense: "Registrar gasto real",
    saving: "Aportar a una meta",
    pay: "Registrar pago",
    debt: "Agregar deuda o cuota",
    cashea: "Registrar compra Cashea",
    fixed: "Agregar gasto fijo mensual",
    goal: modal.goal ? "Editar meta de ahorro" : "Crear meta de ahorro",
    account: modal.account ? "Editar cuenta" : "Agregar cuenta",
    transfer: "Transferir entre cuentas",
  };
  const isMoney = ["income", "plan", "expense", "saving", "pay"].includes(modal.type);

  useEffect(() => {
    if (modal.type !== "transfer" || !transferFrom || !transferTo || transferFrom.id === transferTo.id) return;
    const signature = `${form.fromAccountId}|${form.toAccountId}|${form.amountSent}`;
    const changed = transferAutoKeyRef.current !== signature;
    transferAutoKeyRef.current = signature;
    if (!changed && transferManualReceivedRef.current) return;
    if (changed) transferManualReceivedRef.current = false;
    const sent = parseMoney(form.amountSent);
    if (sent <= 0) return;
    const fromRate = effectiveAccountRate(transferFrom, referenceRate, euroUsdRate);
    const toRate = effectiveAccountRate(transferTo, referenceRate, euroUsdRate);
    const received = toCurrency(sent, transferFrom.currency, fromRate, transferTo.currency, toRate, referenceRate, euroUsdRate);
    if (received === null) return;
    const normalized = received.toFixed(2);
    setForm((current) => current.amountReceived === normalized ? current : { ...current, amountReceived: normalized });
  }, [modal.type, form.amountSent, form.fromAccountId, form.toAccountId, referenceRate, euroUsdRate, transferFrom, transferTo]);

  function changeCurrency(currency) {
    setForm((current) => ({
      ...current,
      currency,
      accountId: defaultAccountId(accounts, currency),
      rate: currency === "EUR" ? euroUsdRate || "" : referenceRate || "",
    }));
  }

  function changeInitialCurrency(currency) {
    setForm((current) => ({
      ...current,
      initialCurrency: currency,
      initialRate: currency === "EUR" ? euroUsdRate || "" : referenceRate || "",
      accountId: defaultAccountId(accounts, currency),
    }));
  }

  function updateCasheaInitialDate(value) {
    setForm((current) => ({
      ...current,
      initialDate: value,
      firstDueDate: addDays(value, Math.max(1, Number(current.frequencyDays) || 14)),
    }));
  }

  function updateCasheaFrequency(value) {
    setForm((current) => ({
      ...current,
      frequencyDays: value,
      firstDueDate: addDays(current.initialDate, Math.max(1, Number(value) || 14)),
    }));
  }

  function submit(event) {
    event.preventDefault();
    setError("");

    if (modal.type === "account") {
      if (!form.name.trim()) {
        setError("Escribe un nombre para la cuenta.");
        return;
      }
      const openingBalance = parseMoney(form.openingBalance);
      if (openingBalance < 0) {
        setError("El saldo inicial no puede ser negativo.");
        return;
      }
      if (!modal.account && !form.openingDate) {
        setError("Indica la fecha desde la que parte este saldo.");
        return;
      }
      const rate = parseMoney(form.rate) || (form.currency === "EUR" ? Number(euroUsdRate) : Number(referenceRate)) || 0;
      onSubmit({
        id: modal.account?.id || uid(),
        name: form.name.trim(),
        type: form.type,
        currency: form.currency,
        openingBalance,
        openingDate: form.openingDate || "",
        // Respaldo: solo se usa si algún día no hay tasa vigente ni manual.
        rate: ["VES", "EUR"].includes(form.currency) ? rate : 0,
        createdAt: modal.account?.createdAt || new Date().toISOString(),
      });
      return;
    }

    if (modal.type === "transfer") {
      const sentAmount = parseMoney(form.amountSent);
      const receivedAmount = parseMoney(form.amountReceived);
      if (!transferFrom || !transferTo || transferFrom.id === transferTo.id) {
        setError("Elige dos cuentas diferentes.");
        return;
      }
      if (sentAmount <= 0 || receivedAmount <= 0 || !form.date) {
        setError("Indica los montos enviados y recibidos y la fecha.");
        return;
      }
      onSubmit({
        fromAccountId: transferFrom.id,
        toAccountId: transferTo.id,
        fromAmount: sentAmount,
        fromCurrency: transferFrom.currency,
        toAmount: receivedAmount,
        toCurrency: transferTo.currency,
        date: form.date,
      });
      return;
    }

    if (modal.type === "goal") {
      const targetAmount = parseMoney(form.targetAmount);
      if (targetAmount <= 0) {
        setError("Indica el precio aproximado de la meta en USD.");
        return;
      }
      onSubmit({ id: form.id || uid(), name: form.name.trim() || "Meta de ahorro", targetAmount, targetDate: form.targetDate });
      return;
    }

    if (modal.type === "debt") {
      const balanceAmount = parseMoney(form.balanceAmount);
      const installmentAmount = parseMoney(form.installmentAmount);
      const installmentsRemaining = Math.max(1, Math.floor(parseMoney(form.installmentsRemaining)));
      const rate = parseMoney(form.rate) || (form.currency === "EUR" ? Number(euroUsdRate) : Number(referenceRate)) || 0;
      if (!form.name.trim() || balanceAmount <= 0 || installmentAmount <= 0 || !form.nextDueDate) {
        setError("Completa el nombre, saldo, monto de cuota y próxima fecha.");
        return;
      }
      if (["VES", "EUR"].includes(form.currency) && rate <= 0) {
        setError("Para convertir esta deuda, indica una tasa de referencia.");
        return;
      }
      onSubmit({
        ...form,
        name: form.name.trim(),
        balanceAmount,
        installmentAmount,
        installmentsRemaining,
        totalInstallments: installmentsRemaining,
        installmentsPaid: 0,
        rate,
      });
      return;
    }

    if (modal.type === "cashea") {
      const purchaseAmount = parseMoney(form.purchaseAmount);
      const initialAmount = parseMoney(form.initialAmount);
      const installmentCount = Math.floor(parseMoney(form.installmentsTotal));
      const paidCount = Math.max(0, Math.floor(parseMoney(form.installmentsPaidAlready)));
      if (initialAmount < 0) {
        setError("La inicial no puede ser negativa.");
        return;
      }
      if (!form.name.trim() || purchaseAmount <= 0 || !form.initialDate || !form.firstDueDate || installmentCount < 1 || installmentCount > 24 || paidCount > installmentCount) {
        setError("Completa el nombre, precio total, fechas de la inicial/primera cuota y una cantidad válida de cuotas (1–24).");
        return;
      }
      if (purchaseUsd === null || initialUsd === null) {
        setError("Falta una tasa BCV para convertir el total o la inicial a USD.");
        return;
      }
      if (initialUsd > purchaseUsd) {
        setError("La inicial no puede ser mayor que el precio total de la compra.");
        return;
      }
      const remaining = Math.max(0, purchaseUsd - initialUsd);
      onSubmit({
        ...form,
        name: form.name.trim(),
        purchaseAmount,
        purchaseRate,
        purchaseUsd,
        initialAmount,
        initialRate: initialRateValue,
        initialUsd,
        firstDueDate: form.firstDueDate,
        installmentsTotal: installmentCount,
        installmentsPaidAlready: paidCount,
        remainingPurchaseUsd: remaining,
        installmentUsd: Math.round((remaining / installmentCount) * 100) / 100,
        frequencyDays: Math.max(1, Math.floor(parseMoney(form.frequencyDays)) || 14),
      });
      return;
    }

    if (modal.type === "fixed") {
      const amount = parseMoney(form.amount);
      const rate = parseMoney(form.rate) || (form.currency === "EUR" ? Number(euroUsdRate) : Number(referenceRate)) || 0;
      if (!form.name.trim() || amount <= 0) {
        setError("Escribe el nombre del gasto fijo y un monto mensual mayor que cero.");
        return;
      }
      if (["VES", "EUR"].includes(form.currency) && rate <= 0) {
        setError("Falta la tasa necesaria para convertir este gasto fijo a USD.");
        return;
      }
      const dueDayRaw = String(form.dueDay ?? "").trim();
      const dueDay = dueDayRaw === "" ? (form.allocation === "second" ? 31 : 15) : Math.floor(parseMoney(dueDayRaw));
      if (!Number.isFinite(dueDay) || dueDay < 1 || dueDay > 31) {
        setError("El día de vencimiento debe estar entre 1 y 31.");
        return;
      }
      onSubmit({ ...form, name: form.name.trim(), amount, rate: ["VES", "EUR"].includes(form.currency) ? rate : 0, dueDay });
      return;
    }

    const amount = parseMoney(form.amount);
    const rate = parseMoney(form.rate) || (form.currency === "EUR" ? Number(euroUsdRate) : Number(referenceRate)) || 0;
    if (amount <= 0) {
      setError("Indica un monto mayor que cero.");
      return;
    }
    if (rateRequired && rate <= 0) {
      setError(form.currency === "EUR" ? "No hay tasa EUR/USD disponible; actualiza el BCV o escribe una tasa manual." : "Indica una tasa Bs/USD para hacer la conversión.");
      return;
    }
    if (modal.type === "income" && !form.concept.trim()) {
      setError("Escribe de dónde viene este ingreso.");
      return;
    }
    if (modal.type === "saving" && !form.goalId) {
      setError("Crea una meta de ahorro antes de registrar un aporte.");
      return;
    }
    if (["plan", "expense", "pay"].includes(modal.type) && !form.title.trim()) {
      setError("Escribe un nombre para el pago o gasto.");
      return;
    }
    if (modal.type === "plan" && form.category === "Ahorro") {
      if (!goals.length) {
        setError("Primero crea una meta de ahorro en la pestaña Metas.");
        return;
      }
      if (!form.goalId) {
        setError("Elige a cuál meta de ahorro va este plan.");
        return;
      }
    }
    onSubmit({
      ...form,
      amount,
      rate: rateRequired ? rate : 0,
      concept: form.concept?.trim(),
      title: form.title?.trim(),
      note: form.note?.trim() || "",
      goalId: modal.type === "plan" && form.category === "Ahorro" ? form.goalId : null,
    });
  }

  return (
    <ModalShell
      title={titleMap[modal.type]}
      subtitle={
        modal.type === "pay"
          ? "Registra el monto que realmente pagaste; puede ser distinto al planificado."
          : modal.type === "debt"
            ? "Así podrás ver el saldo pendiente y agregar cada próxima cuota a una quincena."
            : modal.type === "transfer"
              ? "Una transferencia cambia el saldo de tus cuentas, pero no cuenta como ingreso ni como gasto."
            : null
      }
      onClose={onClose}
    >
      <form className="record-form" onSubmit={submit}>
        {modal.type === "income" && (
          <>
            <TextField label="¿Qué ingreso recibiste?" value={form.concept} onChange={(value) => update("concept", value)} placeholder="Sueldo, bono, comisión…" autoFocus required />
            <SelectField
              label="¿A qué referencia está indexado?"
              value={form.indexBasis}
              onChange={(value) => update("indexBasis", value)}
              options={["No especificada", "Euro", "BCV · dólar", "Otra"]}
              hint="Esto describe cómo calcula tu empresa el concepto; no cambia el monto que realmente recibiste."
            />
            <TextField label="Fecha de cobro" type="date" value={form.date} onChange={(value) => update("date", value)} required />
            <div className="form-row">
              <TextField label="Monto recibido" value={form.amount} onChange={(value) => update("amount", value)} placeholder="0,00" required inputMode="decimal" />
              <SelectField label="Moneda" value={form.currency} onChange={changeCurrency} options={[{ value: "USD", label: "USD" }, { value: "VES", label: "Bolívares (Bs)" }, { value: "EUR", label: "Euros (EUR)" }]} />
            </div>
            <SelectField label="¿En qué cuenta lo recibiste?" value={form.accountId} onChange={(value) => update("accountId", value)} options={accountOptions} />
            {rateRequired && (
              <TextField
                label={rateBasisEur ? "Tasa para equivalente en USD (USD por EUR)" : "Tasa para equivalente en USD (Bs por USD)"}
                value={form.rate}
                onChange={(value) => update("rate", value)}
                placeholder="Tasa aplicada"
                inputMode="decimal"
                hint={rateBasisEur ? "Se usa para comparar el depósito en USD; es independiente de si el concepto está indexado al euro." : "Si recibiste Bs, se usa para comparar el depósito en USD; es independiente de si el concepto está indexado al euro."}
              />
            )}
            <div className="conversion-preview">
              <div><span>Equivalente estimado en USD</span><strong>{amountValue > 0 ? previewUsd === null ? "Agrega una tasa" : formatUsd(previewUsd) : "Escribe el monto"}</strong></div>
              {selectedAccount && previewAccountAmount !== null && <small>En {selectedAccount.name}: {formatNative(previewAccountAmount, selectedAccount.currency)}</small>}
            {rateRequired && rateValue > 0 && <small>Tasa usada: {numberFormat.format(rateValue)} {form.currency === "EUR" ? "USD/EUR" : "Bs/USD"}</small>}
            </div>
          </>
        )}

        {modal.type === "plan" && (
          <>
            <TextField label="¿Qué tienes que pagar?" value={form.title} onChange={(value) => update("title", value)} placeholder="Ej. Cashea · lentes" autoFocus required />
            <div className="form-row">
              <TextField label="Fecha límite" type="date" value={form.dueDate} onChange={(value) => update("dueDate", value)} required />
              <SelectField label="Categoría" value={form.category} onChange={(value) => setForm((current) => ({ ...current, category: value, goalId: value === "Ahorro" ? current.goalId || goals[0]?.id || "" : "" }))} options={CATEGORIES} />
            </div>
            {form.category === "Ahorro" && (
              <SelectField
                label="¿A cuál meta va este ahorro?"
                value={form.goalId}
                onChange={(value) => update("goalId", value)}
                options={goals.map((goal) => ({ value: goal.id, label: goal.name }))}
                hint={goals.length ? "El aporte se sumará solo a la meta que elijas al pagar." : "Primero crea una meta en la pestaña Metas."}
              />
            )}
            <div className="form-row">
              <TextField label="Monto planificado" value={form.amount} onChange={(value) => update("amount", value)} placeholder="0,00" required inputMode="decimal" />
              <SelectField label="Moneda" value={form.currency} onChange={changeCurrency} options={[{ value: "USD", label: "USD" }, { value: "VES", label: "Bolívares (Bs)" }, { value: "EUR", label: "Euros (EUR)" }]} />
            </div>
            {["VES", "EUR"].includes(form.currency) && (
              <TextField label={rateBasisEur ? "Equivalencia USD/EUR" : "Tasa Bs/USD"} value={form.rate} onChange={(value) => update("rate", value)} placeholder="Tasa BCV actual" inputMode="decimal" hint="Se completa con la tasa BCV en línea; la tasa de la operación se guarda con el movimiento." />
            )}
            {amountValue > 0 && <div className="conversion-preview"><div><span>Equivalente estimado en USD</span><strong>{previewUsd === null ? "Agrega una tasa" : formatUsd(previewUsd)}</strong></div></div>}
            <TextField label="Nota (opcional)" value={form.note} onChange={(value) => update("note", value)} placeholder="Recordatorio o detalle" />
          </>
        )}

        {["expense", "saving", "pay"].includes(modal.type) && (
          <>
            {modal.type === "expense" && pendingPlans.length > 0 && (
              <SelectField
                label="¿Este gasto corresponde a un pago planificado?"
                value={form.planId || ""}
                onChange={selectPendingPlan}
                options={[
                  { value: "", label: "No, es un gasto adicional" },
                  ...pendingPlans.map((plan) => ({
                    value: plan.id,
                    label: `${plan.title} · ${formatNative(plan.amount, plan.currency)} · vence ${dateLabel(plan.dueDate)}`,
                  })),
                ]}
                hint="Si lo vinculas, el pendiente se marca como pagado y no se cuenta dos veces."
              />
            )}
            {modal.type !== "saving" && (
              <TextField
                label={modal.type === "pay" ? "Pago" : "¿En qué gastaste?"}
                value={form.title}
                onChange={(value) => update("title", value)}
                placeholder="Ej. Mercado, pasaje, cuota…"
                autoFocus={modal.type !== "pay"}
                required
              />
            )}
            <div className="form-row">
              <TextField label={modal.type === "pay" ? "Fecha del pago" : "Fecha"} type="date" value={form.date} onChange={(value) => update("date", value)} required />
              {modal.type !== "pay" && (
                <SelectField label="Categoría" value={form.category} onChange={(value) => update("category", value)} options={modal.type === "saving" ? ["Ahorro"] : CATEGORIES.filter((category) => category !== "Ahorro")} />
              )}
            </div>
            {modal.type === "saving" && (
              <SelectField
                label="¿A cuál meta va este aporte?"
                value={form.goalId}
                onChange={(value) => update("goalId", value)}
                options={goals.map((goal) => ({ value: goal.id, label: goal.name }))}
                hint={goals.length ? "Cada aporte se suma solo a la meta que elijas." : "Primero crea una meta en la pestaña Metas."}
              />
            )}
            <div className="form-row">
              <TextField label={modal.type === "pay" ? "Monto realmente pagado" : "Monto"} value={form.amount} onChange={(value) => update("amount", value)} placeholder="0,00" required inputMode="decimal" />
              <SelectField label="Moneda" value={form.currency} onChange={changeCurrency} options={[{ value: "USD", label: "USD" }, { value: "VES", label: "Bolívares (Bs)" }, { value: "EUR", label: "Euros (EUR)" }]} />
            </div>
            <SelectField
              label={modal.type === "saving" ? "¿En qué cuenta guardas este ahorro?" : "¿De qué cuenta salió el dinero?"}
              value={form.accountId}
              onChange={(value) => update("accountId", value)}
              options={accountOptions}
            />
            {rateRequired && (
              <TextField label={rateBasisEur ? "Equivalencia USD/EUR" : "Tasa Bs/USD"} value={form.rate} onChange={(value) => update("rate", value)} placeholder="Tasa BCV actual" inputMode="decimal" hint="Se guarda con este movimiento para mantener el historial." />
            )}
            {amountValue > 0 && (
              <div className="conversion-preview">
                <div><span>Equivalente estimado en USD</span><strong>{previewUsd === null ? "Agrega una tasa" : formatUsd(previewUsd)}</strong></div>
                {selectedAccount && previewAccountAmount !== null && <small>En {selectedAccount.name}: {formatNative(previewAccountAmount, selectedAccount.currency)}</small>}
              </div>
            )}
            {modal.type !== "saving" && (
              <SelectField label="Medio de pago" value={form.method} onChange={(value) => update("method", value)} options={PAYMENT_METHODS} />
            )}
            {modal.type === "pay" && <TextField label="Nota (opcional)" value={form.note} onChange={(value) => update("note", value)} placeholder="Detalle del pago" />}
          </>
        )}

        {modal.type === "cashea" && (
          <>
            <div className="cashea-info"><CreditCard size={16} /><span>Cashea describe una inicial y cuotas iguales cada dos semanas. El modo Más Cuotas puede mostrar 6, 9 o 12. Usa el número de tu compra; la fecha sugerida se puede corregir según el calendario de Cashea.</span></div>
            <TextField label="¿Qué compraste?" value={form.name} onChange={(value) => update("name", value)} placeholder="Ej. Lentes, pantalón, mercado…" autoFocus required />
            <div className="form-row">
              <TextField label="Precio total de la compra" value={form.purchaseAmount} onChange={(value) => update("purchaseAmount", value)} placeholder="0,00" required inputMode="decimal" />
              <SelectField label="Moneda del precio" value={form.purchaseCurrency} onChange={(value) => update("purchaseCurrency", value)} options={[{ value: "USD", label: "USD" }, { value: "VES", label: "Bolívares (Bs)" }, { value: "EUR", label: "Euros (EUR)" }]} />
            </div>
            <div className="form-row">
              <TextField label="Inicial que pagaste" value={form.initialAmount} onChange={(value) => update("initialAmount", value)} placeholder="0,00" required inputMode="decimal" />
              {/* La inicial se valida como monto no negativo en submit. */}
              <SelectField label="Moneda de la inicial" value={form.initialCurrency} onChange={changeInitialCurrency} options={[{ value: "VES", label: "Bolívares (Bs)" }, { value: "USD", label: "USD" }, { value: "EUR", label: "Euros (EUR)" }]} />
            </div>
            {["VES", "EUR"].includes(form.initialCurrency) && (
              <TextField
                label={form.initialCurrency === "EUR" ? "Equivalencia USD/EUR para la inicial" : "Tasa BCV Bs/USD de la inicial"}
                value={form.initialRate}
                onChange={(value) => update("initialRate", value)}
                placeholder="Tasa del día del pago"
                inputMode="decimal"
                hint="Se toma la tasa BCV actual; puedes escribir la que te aplicó el comercio."
              />
            )}
            <div className="form-row">
              <TextField label="Fecha en que pagaste la inicial" type="date" value={form.initialDate} onChange={updateCasheaInitialDate} required />
              <TextField label="Cuotas después de la inicial" value={form.installmentsTotal} onChange={(value) => update("installmentsTotal", value)} placeholder="3, 6, 9 o 12" required inputMode="numeric" />
            </div>
            <div className="form-row">
              <TextField label="Cuotas ya pagadas" value={form.installmentsPaidAlready} onChange={(value) => update("installmentsPaidAlready", value)} placeholder="0" required inputMode="numeric" />
              <SelectField
                label="Frecuencia sugerida"
                value={form.frequencyDays}
                onChange={updateCasheaFrequency}
                options={[{ value: "14", label: "Cada 14 días (Cashea)" }, { value: "7", label: "Cada 7 días" }, { value: "15", label: "Cada 15 días" }, { value: "30", label: "Cada 30 días" }]}
              />
            </div>
            <div className="form-row">
              <TextField label="Vence la cuota 1 (aunque ya esté pagada)" type="date" value={form.firstDueDate} onChange={(value) => update("firstDueDate", value)} required />
              <SelectField label="¿Desde qué cuenta pagaste?" value={form.accountId} onChange={(value) => update("accountId", value)} options={accountOptions} />
            </div>
            <div className="cashea-preview">
              <div><span>Precio equivalente</span><strong>{purchaseUsd === null ? "Falta tasa BCV" : formatUsd(purchaseUsd)}</strong></div>
              <div><span>Saldo pendiente estimado</span><strong>{casheaBalancePreview === null ? "—" : formatUsd(casheaBalancePreview)}</strong></div>
              <div><span>Cada cuota (estimada)</span><strong>{installmentUsdPreview === null ? "—" : formatUsd(installmentUsdPreview)}</strong></div>
              <small>
                {form.firstDueDate
                  ? casheaNextPendingDate
                    ? `Cuota 1: ${dateLabel(form.firstDueDate)} · Próxima pendiente: cuota ${alreadyPaidPreview + 1} el ${dateLabel(casheaNextPendingDate)}`
                    : `Cuota 1: ${dateLabel(form.firstDueDate)} · Sin cuotas pendientes`
                  : "La primera fecha se calcula desde el día de la inicial."}
              </small>
            </div>
          </>
        )}

        {modal.type === "fixed" && (
          <>
            <div className="form-row">
              <TextField label="Nombre del gasto fijo" value={form.name} onChange={(value) => update("name", value)} placeholder="Alquiler, internet, teléfono…" autoFocus required />
              <SelectField label="Categoría" value={form.category} onChange={(value) => update("category", value)} options={CATEGORIES.filter((category) => category !== "Ahorro")} />
            </div>
            <div className="form-row">
              <TextField label="Monto mensual" value={form.amount} onChange={(value) => update("amount", value)} placeholder="0,00" required inputMode="decimal" />
              <SelectField label="Moneda" value={form.currency} onChange={changeCurrency} options={[{ value: "VES", label: "Bolívares (Bs)" }, { value: "USD", label: "USD" }, { value: "EUR", label: "EUR" }]} />
            </div>
            {["VES", "EUR"].includes(form.currency) && <TextField label={form.currency === "EUR" ? "Equivalencia USD/EUR" : "Tasa BCV Bs/USD"} value={form.rate} onChange={(value) => update("rate", value)} placeholder="Tasa BCV actual" inputMode="decimal" />}
            <div className="form-row">
              <SelectField
                label="¿Cómo lo repartes?"
                value={form.allocation}
                onChange={(value) => update("allocation", value)}
                options={[{ value: "first", label: "Todo en 1ra quincena" }, { value: "second", label: "Todo en 2da quincena" }, { value: "split", label: "Mitad en cada quincena" }]}
              />
              <TextField label="Día de vencimiento (1–31)" value={form.dueDay} onChange={(value) => update("dueDay", value)} placeholder="15" inputMode="numeric" />
            </div>
            <small className="fixed-expense-hint">Se repetirá cada mes y aparecerá automáticamente en la quincena seleccionada.</small>
          </>
        )}

        {modal.type === "debt" && (
          <>
            <div className="form-row">
              <TextField label="Nombre de la compra o deuda" value={form.name} onChange={(value) => update("name", value)} placeholder="Ej. Cashea · pantalón" autoFocus required />
              <SelectField label="Proveedor" value={form.provider} onChange={(value) => update("provider", value)} options={["Cashea", "Krece", "Otro"]} />
            </div>
            <div className="form-row">
              <TextField label="Saldo pendiente" value={form.balanceAmount} onChange={(value) => update("balanceAmount", value)} placeholder="0,00" required inputMode="decimal" />
              <TextField label="Monto de cada cuota" value={form.installmentAmount} onChange={(value) => update("installmentAmount", value)} placeholder="0,00" required inputMode="decimal" />
            </div>
            <div className="form-row">
              <SelectField label="Moneda" value={form.currency} onChange={changeCurrency} options={[{ value: "USD", label: "USD" }, { value: "VES", label: "Bolívares (Bs)" }, { value: "EUR", label: "Euros (EUR)" }]} />
              <TextField label="Cuotas que faltan" value={form.installmentsRemaining} onChange={(value) => update("installmentsRemaining", value)} placeholder="4" required inputMode="numeric" />
            </div>
            {["VES", "EUR"].includes(form.currency) && (
              <TextField label={form.currency === "EUR" ? "Equivalencia USD/EUR" : "Tasa Bs/USD de referencia"} value={form.rate} onChange={(value) => update("rate", value)} placeholder="Tasa BCV actual" inputMode="decimal" required />
            )}
            <div className="form-row">
              <TextField label="Próximo vencimiento" type="date" value={form.nextDueDate} onChange={(value) => update("nextDueDate", value)} required />
              <SelectField
                label="Frecuencia"
                value={form.frequency}
                onChange={(value) => update("frequency", value)}
                options={[{ value: "monthly", label: "Cada mes" }, { value: "15days", label: "Cada 15 días" }]}
              />
            </div>
          </>
        )}

        {modal.type === "account" && (
          <>
            <TextField label="Nombre de la cuenta" value={form.name} onChange={(value) => update("name", value)} placeholder="Ej. Mercantil, Binance…" autoFocus required />
            <div className="form-row">
              <SelectField
                label="Tipo de cuenta"
                value={form.type}
                onChange={(value) => update("type", value)}
                options={[
                  { value: "bank", label: "Banco" },
                  { value: "cash", label: "Efectivo" },
                  { value: "crypto", label: "Binance / cripto" },
                  { value: "other", label: "Otra cuenta" },
                ]}
              />
              <SelectField
                label="Moneda del saldo"
                value={form.currency}
                onChange={(value) => {
                  update("currency", value);
                  if (["VES", "EUR"].includes(value)) update("rate", (value === "EUR" ? euroUsdRate : referenceRate) || "");
                }}
                options={[{ value: "VES", label: "Bolívares (Bs)" }, { value: "USD", label: "USD / USDT" }, { value: "EUR", label: "Euros (EUR)" }]}
              />
            </div>
            <TextField
              label={modal.account ? "Saldo que tenías en la fecha de apertura" : "Saldo inicial"}
              value={form.openingBalance}
              onChange={(value) => update("openingBalance", value)}
              placeholder="0,00"
              inputMode="decimal"
              hint="Es el saldo en la fecha de abajo, no el saldo de hoy. La app suma ingresos y resta gastos registrados desde esa fecha."
            />
            <TextField
              label="Fecha desde la que parte este saldo"
              type="date"
              value={form.openingDate}
              onChange={(value) => update("openingDate", value)}
              required={!modal.account}
              hint={modal.account ? "Déjala vacía solo si quieres que se incluyan todos los movimientos registrados." : undefined}
            />
            {["VES", "EUR"].includes(form.currency) && (
              <TextField
                label={form.currency === "EUR" ? "Tasa de respaldo USD/EUR (opcional)" : "Tasa de respaldo Bs/USD (opcional)"}
                value={form.rate}
                onChange={(value) => update("rate", value)}
                placeholder="Se usa la tasa vigente automáticamente"
                inputMode="decimal"
                hint="La cuenta se valora con la tasa BCV o manual vigente. Esto solo se usa como último respaldo si no hay tasa disponible."
              />
            )}
          </>
        )}

        {modal.type === "transfer" && (
          <>
            {accounts.length < 2 ? (
              <div className="form-error"><CircleAlert size={16} />Agrega al menos dos cuentas antes de hacer una transferencia.</div>
            ) : (
              <>
                <div className="form-row">
                  <SelectField
                    label="Desde"
                    value={form.fromAccountId}
                    onChange={(value) => update("fromAccountId", value)}
                    options={accounts.map((account) => ({ value: account.id, label: `${account.name} · ${account.currency === "USD" ? "USD" : account.currency === "EUR" ? "EUR" : "Bs"}` }))}
                  />
                  <SelectField
                    label="Hacia"
                    value={form.toAccountId}
                    onChange={(value) => update("toAccountId", value)}
                    options={accounts.map((account) => ({ value: account.id, label: `${account.name} · ${account.currency === "USD" ? "USD" : account.currency === "EUR" ? "EUR" : "Bs"}` }))}
                  />
                </div>
                <div className="form-row">
                  <TextField
                    label={`Monto que sale${transferFrom ? ` (${transferFrom.currency})` : ""}`}
                    value={form.amountSent}
                    onChange={(value) => update("amountSent", value)}
                    placeholder="0,00"
                    inputMode="decimal"
                    required
                  />
                  <TextField
                    label={`Monto que llega${transferTo ? ` (${transferTo.currency})` : ""}`}
                    value={form.amountReceived}
                    onChange={updateTransferReceived}
                    placeholder="Calculado automáticamente"
                    inputMode="decimal"
                    required
                    hint="Puedes corregirlo si hubo comisión o la tasa real fue distinta."
                  />
                </div>
                {transferFrom && transferTo && transferFrom.currency !== transferTo.currency && <small className="transfer-rate-note">El monto recibido se calcula con las tasas BCV actuales. Puedes corregirlo si el banco aplicó otra tasa o comisión.</small>}
                <TextField label="Fecha de la transferencia" type="date" value={form.date} onChange={(value) => update("date", value)} required />
              </>
            )}
          </>
        )}

        {modal.type === "goal" && (
          <>
            <TextField label="Nombre de la meta" value={form.name} onChange={(value) => update("name", value)} placeholder="Ej. laptop, emergencias, viaje…" autoFocus required />
            <TextField label="Precio estimado en USD" value={form.targetAmount} onChange={(value) => update("targetAmount", value)} placeholder="0,00" inputMode="decimal" required hint="Usa una referencia en USD para que la inflación en Bs no distorsione el avance." />
            <TextField label="¿Para cuándo la quieres? (opcional)" type="date" value={form.targetDate} onChange={(value) => update("targetDate", value)} />
          </>
        )}

        {error && <div className="form-error"><CircleAlert size={16} />{error}</div>}
        <div className="form-actions">
          <button type="button" className="button button-quiet" onClick={onClose}>Cancelar</button>
          <button type="submit" className="button button-primary">
            <Check size={17} />
            {modal.type === "pay" ? "Guardar pago" : modal.type === "goal" ? "Guardar meta" : modal.type === "debt" ? "Agregar deuda" : "Guardar"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function AuthScreen() {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      if (mode === "signup") {
        const { data, error: authError } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (authError) throw authError;
        if (data.session) setMessage("Cuenta creada. Ya puedes usar Mi Quincena.");
        else setMessage("Cuenta creada. Revisa tu correo para confirmar el registro.");
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
        if (authError) throw authError;
      }
    } catch (authError) {
      console.error("[auth]", authError?.code || authError?.message || authError);
      const code = String(authError?.code || "");
      if (code === "invalid_credentials") setError("Correo o contraseña incorrectos.");
      else if (code === "user_already_exists" || code === "email_exists") setError("Ya existe una cuenta con ese correo. Inicia sesión.");
      else if (code === "weak_password") setError("La contraseña es demasiado débil. Usa al menos 8 caracteres.");
      else if (code === "email_not_confirmed") setError("Debes confirmar tu correo antes de iniciar sesión.");
      else if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit") setError("Demasiados intentos. Espera unos minutos y vuelve a probar.");
      else setError("No se pudo completar el acceso. Revisa tus datos e inténtalo otra vez.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="auth-brand"><span className="brand-mark"><Wallet size={24} /></span><span>Mi Quincena</span></div>
        <div className="auth-intro">
          <span className="eyebrow">TU DINERO, MÁS CLARO</span>
          <h1>Tu plan te acompaña en cada quincena.</h1>
          <p>Entra desde tu celular o computadora para ver el mismo presupuesto, tus cuotas y tus metas de ahorro.</p>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <TextField label="Correo electrónico" type="email" value={email} onChange={setEmail} placeholder="tu@correo.com" required autoFocus />
          <TextField label="Contraseña" type="password" value={password} onChange={setPassword} placeholder="Mínimo 8 caracteres" required />
          {error && <div className="form-error"><CircleAlert size={16} />{error}</div>}
          {message && <div className="success-message"><ShieldCheck size={17} />{message}</div>}
          <button className="button button-primary auth-submit" disabled={busy}>
            {busy ? <span className="spinner" /> : <Cloud size={17} />}
            {busy ? "Un momento…" : mode === "signup" ? "Crear cuenta" : "Iniciar sesión"}
          </button>
        </form>
        <p className="auth-switch">
          {mode === "signup" ? "¿Ya tienes cuenta?" : "¿Primera vez?"}{" "}
          <button type="button" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setError(""); setMessage(""); }}>
            {mode === "signup" ? "Inicia sesión" : "Crea tu cuenta"}
          </button>
        </p>
        <div className="auth-privacy"><ShieldCheck size={15} />Tu cuenta solo puede ver su propio presupuesto.</div>
      </div>
      <div className="auth-art" aria-hidden="true">
        <div className="art-glow" />
        <div className="art-card art-card-main">
          <span className="art-eyebrow">QUINCENA ACTUAL</span>
          <b>$240,00</b>
          <span className="art-muted">Disponible después de tus pendientes</span>
          <div className="art-progress"><i /></div>
          <div className="art-rows"><span>Cuotas Cashea</span><b>Al día</b></div>
          <div className="art-rows"><span>Meta de ahorro</span><b>62%</b></div>
        </div>
        <div className="art-sticker"><Laptop size={22} /><span>Un paso<br />a la vez.</span></div>
      </div>
    </main>
  );
}

function LoadingScreen() {
  return <div className="loading-screen"><span className="spinner" /><p>Preparando tu presupuesto…</p></div>;
}

function SyncPill({ status, cloudReady, onSync }) {
  const copy = {
    local: "Solo en este dispositivo",
    saving: "Sincronizando…",
    saved: "En la nube",
    offline: "Sin conexión · guardado local",
    error: "Pendiente de sincronizar",
    loading: "Conectando…",
  };
  const label = cloudReady ? (copy[status] || "En la nube") : copy.local;
  return (
    <button type="button" className={`sync-pill sync-${cloudReady ? status : "local"}`} onClick={cloudReady ? onSync : undefined} title={cloudReady ? "Sincronizar ahora" : "Datos guardados en este navegador"}>
      {cloudReady ? status === "offline" || status === "error" ? <CloudOff size={15} /> : status === "saving" || status === "loading" ? <RefreshCw size={15} className="spin-soft" /> : <Cloud size={15} /> : <CloudOff size={15} />}
      <span>{label}</span>
    </button>
  );
}

function BcvRatesStrip({ rates, status, error, manualActive = false, onRefresh }) {
  const freshness = status === "fresh" ? "Actualizada" : status === "cached" ? "En caché" : status === "stale" ? "Sin conexión" : status === "loading" ? "Actualizando…" : "Sin tasa";
  return (
    <div className={`bcv-strip${status === "stale" || status === "error" ? " bcv-strip-stale" : ""}`}>
      <span className="bcv-strip-mark">BCV</span>
      {rates ? (
        <>
          <span><b>USD</b> {numberFormat.format(rates.usd)} Bs</span>
          <span><b>EUR</b> {numberFormat.format(rates.eur)} Bs</span>
          <span className="bcv-strip-meta">{freshness} · {rates.effectiveDate || "sin fecha"}</span>
        </>
      ) : (
        <span className="bcv-strip-meta">{error || freshness}</span>
      )}
      {manualActive && <span className="bcv-manual-badge" title="La consulta al BCV no está disponible; se usa la tasa manual guardada.">Respaldo manual activo</span>}
      <button type="button" className="bcv-refresh-button" onClick={onRefresh} aria-label="Actualizar tasas BCV" title="Actualizar tasas BCV"><RefreshCw size={14} /></button>
    </div>
  );
}

function PeriodPicker({ period, onShift }) {
  const bounds = periodBounds(period);
  return (
    <div className="period-picker">
      <button type="button" className="period-arrow" aria-label="Quincena anterior" onClick={() => onShift(-1)}><ChevronLeft size={19} /></button>
      <div className="period-picker-label">
        <span><CalendarDays size={14} /> {period.half === 1 ? "1.ª quincena" : "2.ª quincena"}</span>
        <strong>{bounds.startDay}–{bounds.endDay} · {monthLabel(period)}</strong>
      </div>
      <button type="button" className="period-arrow" aria-label="Quincena siguiente" onClick={() => onShift(1)}><ChevronRight size={19} /></button>
    </div>
  );
}

function AmountLabel({ item, referenceRate, euroUsdRate, className = "" }) {
  return <span className={`amount-label ${className}`}>{moneyText(item, referenceRate, euroUsdRate)}</span>;
}

function EmptyState({ icon: Icon = ReceiptText, title, text, action, onAction }) {
  return (
    <div className="empty-state">
      <span className="empty-icon"><Icon size={20} /></span>
      <strong>{title}</strong>
      <p>{text}</p>
      {action && <button type="button" className="button button-soft" onClick={onAction}><Plus size={16} />{action}</button>}
    </div>
  );
}

function PlanItem({ item, referenceRate, euroUsdRate, onPay, onDelete }) {
  return (
    <article className={`plan-item${item.paid ? " plan-item-paid" : ""}`}>
      <div className={`plan-check${item.paid ? " checked" : ""}`}>{item.paid ? <Check size={15} /> : <span />}</div>
      <div className="plan-info">
        <div className="plan-title-row">
          <strong>{item.title}</strong>
          <span className={`category-tag cat-${String(item.category).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>{item.category}</span>
        </div>
        <span className="plan-meta">{item.paid ? `Pagado · ${dateLabel(item.paidAt || item.dueDate)}` : `Vence ${dateLabel(item.dueDate)}`}{item.note ? ` · ${item.note}` : ""}</span>
      </div>
      <div className="plan-amount">
        <strong>{formatNative(item.amount, item.currency)}</strong>
        {item.currency !== "USD" && <small>{amountWithEquivalent(item, referenceRate, euroUsdRate).split(" · ")[1] || "falta tasa"}</small>}
      </div>
      <div className="plan-actions">
        {!item.paid ? (
          <button type="button" className="button button-small button-primary" onClick={() => onPay(item)}>Pagar</button>
        ) : (
          <span className="paid-label"><Check size={14} /> Hecho</span>
        )}
        {!item.paid && !item.debtId && !item.fixedExpenseId && <button type="button" className="icon-button tiny-danger" aria-label={`Eliminar ${item.title}`} onClick={() => onDelete(item)}><Trash2 size={15} /></button>}
      </div>
    </article>
  );
}

function TransactionRow({ item, referenceRate, euroUsdRate, onDelete, accounts = [] }) {
  const isSaving = item.kind === "saving";
  const account = accounts.find((entry) => entry.id === item.accountId);
  return (
    <article className="transaction-row">
      <div className={`transaction-icon${isSaving ? " transaction-save" : ""}`}>
        {isSaving ? <Laptop size={17} /> : <ReceiptText size={17} />}
      </div>
      <div className="transaction-info">
        <strong>{item.title}</strong>
        <span>{item.category} · {dateLabel(item.date)}{item.method ? ` · ${item.method}` : ""}{account ? ` · ${account.name}` : ""}</span>
      </div>
      <div className={`transaction-amount${isSaving ? " saving-amount" : ""}`}>
        <strong>{formatNative(item.amount, item.currency)}</strong>
        {item.currency !== "USD" && <small>{amountWithEquivalent(item, referenceRate, euroUsdRate).split(" · ")[1] || "falta tasa"}</small>}
      </div>
      {onDelete && !item.isDebtInitial && <button type="button" className="icon-button tiny-danger" aria-label="Eliminar movimiento" onClick={() => onDelete(item)}><Trash2 size={14} /></button>}
    </article>
  );
}

function MetricCard({ label, value, icon: Icon, tone = "sage", helper }) {
  return (
    <div className={`metric-card metric-${tone}`}>
      <span className="metric-icon"><Icon size={17} /></span>
      <span className="metric-label">{label}</span>
      <strong>{value}</strong>
      {helper && <small>{helper}</small>}
    </div>
  );
}

function HomeView({
  period,
  onShift,
  metrics,
  periodPlans,
  recentTransactions,
  goal,
  savedUsd,
  accounts,
  euroUsdRate,
  onOpen,
  onPay,
  onDeletePlan,
  onDeleteTransaction,
  referenceRate,
}) {
  const pending = periodPlans.filter((item) => !item.paid).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  const progress = goal?.targetAmount > 0 ? Math.min(100, Math.round((savedUsd / goal.targetAmount) * 100)) : 0;
  return (
    <>
      <section className="welcome-row">
        <div>
          <span className="eyebrow">TU PRESUPUESTO PERSONAL</span>
          <h2>Tu quincena, bajo control.</h2>
          <p>Organiza lo que entra, lo que debes pagar y lo que quieres lograr.</p>
        </div>
        <PeriodPicker period={period} onShift={onShift} />
      </section>

      <section className="overview-grid">
        <div className={`balance-card${metrics.available < 0 ? " balance-negative" : ""}`}>
          <div className="balance-head">
            <span className="balance-icon"><Wallet size={19} /></span>
            <span>Disponible estimado</span>
            <span className="balance-period">{period.half === 1 ? "1.ª" : "2.ª"} quincena</span>
          </div>
          <strong className="balance-number">{formatUsd(metrics.available)}</strong>
          <p>Ingreso − gastos reales − ahorro − pagos que aún faltan</p>
          <div className="balance-breakdown">
            <span>Ingresó <b>{formatUsd(metrics.income.value)}</b></span>
            <span>Gastado <b>{formatUsd(metrics.spent.value)}</b></span>
            <span>Ahorro <b>{formatUsd(metrics.saving.value)}</b></span>
            <span>Por pagar <b>{formatUsd(metrics.pending.value)}</b></span>
          </div>
          {metrics.missingRates > 0 && <div className="rate-warning"><CircleAlert size={14} />{metrics.missingRates} movimiento(s) sin tasa</div>}
        </div>
        <div className="metric-stack">
          <MetricCard label="Ingreso de la quincena" value={formatUsd(metrics.income.value)} icon={TrendingUp} tone="green" helper={`${metrics.incomeCount} registro(s)`} />
          <MetricCard label="Gastado en realidad" value={formatUsd(metrics.spent.value)} icon={ReceiptText} tone="peach" helper={metrics.saving.value > 0 ? `${formatUsd(metrics.saving.value)} a tus metas` : "Sin aportes a metas aún"} />
        </div>
      </section>

      <section className="quick-actions" aria-label="Acciones rápidas">
        <button type="button" className="quick-action quick-primary" onClick={() => onOpen("plan")}><Plus size={17} /><span>Planear pago</span></button>
        <button type="button" className="quick-action" onClick={() => onOpen("expense")}><ReceiptText size={17} /><span>Registrar gasto</span></button>
        <button type="button" className="quick-action" onClick={() => onOpen("income")}><TrendingUp size={17} /><span>Agregar ingreso</span></button>
        <button type="button" className="quick-action" onClick={() => goal ? onOpen("saving", { goalId: goal.id }) : onOpen("goal")}><PiggyBank size={17} /><span>Aportar a meta</span></button>
      </section>

      <section className="home-columns">
        <div className="surface-card">
          <div className="section-heading">
            <div><span className="section-kicker">PLAN DE PAGOS</span><h3>Por pagar en esta quincena</h3></div>
            <span className="count-badge">{pending.length} pendiente{pending.length === 1 ? "" : "s"}</span>
          </div>
          {pending.length ? (
            <div className="plan-list">
              {pending.slice(0, 5).map((item) => <PlanItem key={item.id} item={item} referenceRate={referenceRate} euroUsdRate={euroUsdRate} onPay={onPay} onDelete={onDeletePlan} />)}
              {pending.length > 5 && <p className="more-note">Y {pending.length - 5} pago(s) más en la sección Quincena.</p>}
            </div>
          ) : (
            <EmptyState icon={ListChecks} title="Tu lista está despejada" text="Agrega las cuotas, servicios y compras que tienes que cubrir en esta quincena." action="Planear un pago" onAction={() => onOpen("plan")} />
          )}
        </div>

        <div className="surface-card laptop-card">
          <div className="section-heading">
            <div><span className="section-kicker">AHORRO POR METAS</span><h3>{goal?.name || "Tus metas de ahorro"}</h3></div>
            <span className="laptop-emoji"><PiggyBank size={21} /></span>
          </div>
          {goal?.targetAmount > 0 ? (
            <>
              <div className="goal-amounts"><strong>{formatUsd(savedUsd)}</strong><span>de {formatUsd(goal.targetAmount)}</span></div>
              <div className="progress-track"><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
              <div className="goal-foot"><span>{progress}% logrado</span><span>Faltan {formatUsd(Math.max(0, goal.targetAmount - savedUsd))}</span></div>
              {goal.targetDate && <div className="goal-date"><CalendarDays size={14} /> Meta: {dateLabel(goal.targetDate)}</div>}
            </>
          ) : (
            <div className="goal-not-set"><span>Crea una meta —laptop, emergencia u otra— y registra aportes por separado.</span></div>
          )}
          <div className="goal-actions">
            <button type="button" className="button button-primary" onClick={() => goal ? onOpen("saving", { goalId: goal.id }) : onOpen("goal")}><Plus size={16} />{goal ? "Registrar aporte" : "Crear primera meta"}</button>
            <button type="button" className="button button-quiet" onClick={() => onOpen("goal", goal ? { goal } : {})}>{goal ? "Editar meta" : "Ver metas"}</button>
          </div>
        </div>
      </section>

      <section className="surface-card recent-card">
        <div className="section-heading">
          <div><span className="section-kicker">CONTROL REAL</span><h3>Movimientos de la quincena</h3></div>
          <span className="text-muted">{recentTransactions.length} movimiento{recentTransactions.length === 1 ? "" : "s"}</span>
        </div>
        {recentTransactions.length ? (
          <div className="transaction-list">
            {recentTransactions.slice(0, 6).map((item) => <TransactionRow key={item.id} item={item} referenceRate={referenceRate} euroUsdRate={euroUsdRate} onDelete={onDeleteTransaction} accounts={accounts} />)}
          </div>
        ) : (
          <EmptyState icon={ReceiptText} title="Todavía no registras gastos" text="Cuando pagues algo, anota el monto real. Así podrás compararlo con lo que habías planeado." action="Registrar gasto" onAction={() => onOpen("expense")} />
        )}
      </section>
    </>
  );
}

function PeriodView({ period, onShift, periodPlans, periodIncomes, periodTransactions, fixedExpenses, metrics, referenceRate, euroUsdRate, accounts, onOpen, onPay, onDeletePlan, onDeleteTransaction, onDeleteIncome, onDeleteFixed }) {
  const orderedPlans = [...periodPlans].sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  const outflowTotal = metrics.spent.value + metrics.saving.value;
  const planTotal = metrics.planned.value;
  const ratio = planTotal > 0 ? Math.round((outflowTotal / planTotal) * 100) : 0;
  return (
    <>
      <section className="welcome-row compact-welcome">
        <div><span className="eyebrow">ORGANIZACIÓN POR PAGO</span><h2>Plan de tu quincena.</h2><p>Lo que pensabas pagar, lo que pagaste y lo que queda reservado.</p></div>
        <PeriodPicker period={period} onShift={onShift} />
      </section>
      <section className="period-summary-grid">
        <MetricCard label="Ingresos" value={formatUsd(metrics.income.value)} icon={TrendingUp} tone="green" helper={`${periodIncomes.length} cobro(s)`} />
        <MetricCard label="Planificado" value={formatUsd(planTotal)} icon={ListChecks} tone="sage" helper={`${periodPlans.filter((item) => !item.paid).length} por pagar`} />
        <MetricCard label="Real: gastos + ahorro" value={formatUsd(outflowTotal)} icon={ReceiptText} tone="peach" helper={`${formatUsd(metrics.spent.value)} gastos · ${formatUsd(metrics.saving.value)} ahorro`} />
        <MetricCard label="Disponible estimado" value={formatUsd(metrics.available)} icon={Wallet} tone={metrics.available < 0 ? "peach" : "lavender"} helper="Después de gastos, ahorro y pendientes" />
      </section>

      <section className="surface-card period-progress-card">
        <div className="section-heading">
          <div><span className="section-kicker">PLAN VS. REAL</span><h3>¿Cómo va esta quincena?</h3></div>
          <strong className={outflowTotal > planTotal && planTotal > 0 ? "over-budget" : "within-budget"}>{planTotal > 0 ? `${ratio}%` : "Sin plan"}</strong>
        </div>
        <div className="progress-track period-track"><div className={`progress-fill${outflowTotal > planTotal && planTotal > 0 ? " progress-over" : ""}`} style={{ width: `${planTotal > 0 ? Math.min(100, ratio) : 0}%` }} /></div>
        <div className="plan-real-labels"><span>Planificado <b>{formatUsd(planTotal)}</b></span><span>Real <b>{formatUsd(outflowTotal)}</b></span></div>
      </section>

      <section className="surface-card fixed-expenses-card">
        <div className="section-heading">
          <div><span className="section-kicker">REPETICIÓN MENSUAL</span><h3>Gastos fijos por quincena</h3></div>
          <button type="button" className="button button-soft button-small" onClick={() => onOpen("fixed")}><Plus size={15} />Agregar fijo</button>
        </div>
        {fixedExpenses.length ? (
          <div className="fixed-expense-list">
            {fixedExpenses.map((fixed) => {
              const applies = fixed.allocation === "split" || (fixed.allocation === "second" ? period.half === 2 : period.half === 1);
              const amount = fixed.allocation === "split" ? Number(fixed.amount) / 2 : Number(fixed.amount);
              const isPlanned = periodPlans.some((plan) => plan.fixedExpenseId === fixed.id);
              return (
                <article className={`fixed-expense-row${applies ? "" : " fixed-not-this-half"}`} key={fixed.id}>
                  <div className="fixed-expense-icon"><CalendarDays size={16} /></div>
                  <div className="fixed-expense-info"><strong>{fixed.name}</strong><span>{fixed.allocation === "split" ? "Mitad en cada quincena" : fixed.allocation === "second" ? "2da quincena" : "1ra quincena"} · día {fixed.dueDay || "sin definir"}</span></div>
                  <div className="fixed-expense-amount"><strong>{formatNative(applies ? amount : Number(fixed.amount), fixed.currency)}</strong><small>{applies ? isPlanned ? "En el plan" : "Se agregará al plan" : "Otra quincena"}</small></div>
                  <button type="button" className="icon-button tiny-danger" aria-label={`Eliminar gasto fijo ${fixed.name}`} onClick={() => onDeleteFixed(fixed)}><Trash2 size={14} /></button>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={CalendarDays} title="Registra tus compromisos mensuales" text="Alquiler, servicios, teléfono u otros pagos se repartirán en la primera, segunda o ambas quincenas." action="Agregar gasto fijo" onAction={() => onOpen("fixed")} />
        )}
      </section>

      <div className="period-columns">
        <section className="surface-card">
          <div className="section-heading">
            <div><span className="section-kicker">PENDIENTES Y CUOTAS</span><h3>Lo que debes pagar</h3></div>
            <button type="button" className="button button-soft button-small" onClick={() => onOpen("plan")}><Plus size={15} />Agregar</button>
          </div>
          {orderedPlans.length ? (
            <div className="plan-list">
              {orderedPlans.map((item) => <PlanItem key={item.id} item={item} referenceRate={referenceRate} euroUsdRate={euroUsdRate} onPay={onPay} onDelete={onDeletePlan} />)}
            </div>
          ) : (
            <EmptyState icon={ListChecks} title="No hay pagos en esta quincena" text="Puedes anotar aquí las cuotas de Cashea, Krece, servicios y otros compromisos." action="Agregar pago" onAction={() => onOpen("plan")} />
          )}
        </section>

        <section className="surface-card">
          <div className="section-heading">
            <div><span className="section-kicker">DINERO QUE ENTRÓ</span><h3>Ingresos registrados</h3></div>
            <button type="button" className="button button-soft button-small" onClick={() => onOpen("income")}><Plus size={15} />Agregar</button>
          </div>
          {periodIncomes.length ? (
            <div className="transaction-list">
              {periodIncomes.map((item) => (
                <div className="transaction-row" key={item.id}>
                  <div className="transaction-icon transaction-income"><TrendingUp size={17} /></div>
                  <div className="transaction-info"><strong>{item.concept}</strong><span>{dateLabel(item.date)} · {currencyName(item.currency)}{item.indexBasis && item.indexBasis !== "No especificada" ? ` · Indexado a ${item.indexBasis}` : ""}{accounts.find((account) => account.id === item.accountId) ? ` · ${accounts.find((account) => account.id === item.accountId).name}` : ""}</span></div>
                  <div className="transaction-amount"><strong>{formatNative(item.amount, item.currency)}</strong>{item.currency !== "USD" && <small>{amountWithEquivalent(item, referenceRate, euroUsdRate).split(" · ")[1] || "falta tasa"}</small>}</div>
                  <button type="button" className="icon-button tiny-danger" aria-label={`Eliminar ingreso ${item.concept}`} onClick={() => onDeleteIncome(item)}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={TrendingUp} title="Anota lo que recibiste" text="Registra cada quincena por separado, incluyendo bonos u otros ingresos." action="Agregar ingreso" onAction={() => onOpen("income")} />
          )}
        </section>
      </div>

      <section className="surface-card recent-card">
        <div className="section-heading">
          <div><span className="section-kicker">YA PAGADO / GASTADO</span><h3>Registro real</h3></div>
          <button type="button" className="button button-soft button-small" onClick={() => onOpen("expense")}><Plus size={15} />Registrar</button>
        </div>
        {periodTransactions.length ? (
          <div className="transaction-list">
          {periodTransactions.map((item) => <TransactionRow key={item.id} item={item} referenceRate={referenceRate} euroUsdRate={euroUsdRate} onDelete={onDeleteTransaction} accounts={accounts} />)}
          </div>
        ) : (
          <EmptyState icon={ReceiptText} title="Aún no hay movimientos reales" text="Al pagar una obligación o hacer una compra, registra el monto exacto para compararlo con tu plan." action="Registrar gasto" onAction={() => onOpen("expense")} />
        )}
      </section>
    </>
  );
}

function DebtCard({ debt, referenceRate, euroUsdRate, pendingPlan, onPlanNext, onDelete }) {
  const remaining = Math.max(0, Number(debt.installmentsRemaining) || 0);
  const total = Math.max(1, Number(debt.totalInstallments) || remaining || 1);
  const paid = Math.max(0, Number(debt.installmentsPaid) || 0);
  const progress = Math.min(100, Math.round((paid / total) * 100));
  const balanceUsd = toUsd(debt.balanceAmount, debt.currency, debt.rate, referenceRate, euroUsdRate);
  // La deuda termina cuando el saldo llega a 0; las cuotas son solo un plan de pago.
  const done = Number(debt.balanceAmount) <= 0;
  return (
    <article className={`debt-card${done ? " debt-done" : ""}`}>
      <div className="debt-top">
        <div className="debt-provider">{debt.provider}</div>
        <button type="button" className="icon-button tiny-danger" aria-label={`Eliminar deuda ${debt.name}`} onClick={() => onDelete(debt)}><Trash2 size={15} /></button>
      </div>
      <h3>{debt.name}</h3>
      {debt.provider === "Cashea" && Number(debt.purchaseTotalUsd) > 0 && (
        <div className="cashea-debt-summary">
          <span>Total compra <b>{formatUsd(debt.purchaseTotalUsd)}</b></span>
          <span>Inicial <b>{formatNative(debt.initialAmount, debt.initialCurrency)} · {dateLabel(debt.initialDate)}</b></span>
        </div>
      )}
      <div className="debt-balance">
        <div><span>Saldo pendiente</span><strong>{formatNative(debt.balanceAmount, debt.currency)}</strong></div>
        {debt.currency !== "USD" && <small>{balanceUsd === null ? "Falta tasa" : `≈ ${formatUsd(balanceUsd)}`}</small>}
      </div>
      <div className="debt-installment-row">
        <span>Próxima cuota</span><b>{formatNative(debt.installmentAmount, debt.currency)}</b>
      </div>
      <div className="debt-installment-row">
        <span>{done ? "Estado" : "Próximo vencimiento"}</span><b>{done ? "Cancelada" : dateLabel(debt.nextDueDate)}</b>
      </div>
      <div className="debt-progress">
        <div className="progress-track"><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
        <span>{done ? "Deuda finalizada" : `${paid} de ${total} cuotas pagadas · ${remaining} faltan`}</span>
      </div>
      {Array.isArray(debt.schedule) && debt.schedule.length > 0 && (
        <details className="debt-schedule">
          <summary>Ver calendario calculado</summary>
          <div className="debt-schedule-list">
            {debt.schedule.map((item) => (
              <div className={`debt-schedule-item${item.paid ? " schedule-paid" : ""}`} key={item.installmentIndex}>
                <span>Cuota {item.installmentIndex} · {dateLabel(item.dueDate)}</span>
                <strong>{formatNative(item.amount, item.currency)}</strong>
                <small>{item.paid ? item.paidAt ? `Pagada · ${dateLabel(item.paidAt)}` : "Ya pagada antes del registro" : "Pendiente"}</small>
              </div>
            ))}
          </div>
        </details>
      )}
      {!done && (
        pendingPlan ? (
          <div className="debt-planned"><CalendarDays size={15} /> Próxima cuota agregada a la quincena del {dateLabel(pendingPlan.dueDate)}.</div>
        ) : (
          <button type="button" className="button button-primary debt-action" onClick={() => onPlanNext(debt)}><Plus size={16} />Planear próxima cuota</button>
        )
      )}
    </article>
  );
}

function DebtsView({ debts, plans, referenceRate, euroUsdRate, onOpen, onPlanNext, onDelete }) {
  const activeDebts = debts.filter((debt) => Number(debt.balanceAmount) > 0);
  const balance = activeDebts.reduce((sum, debt) => {
    const value = toUsd(debt.balanceAmount, debt.currency, debt.rate, referenceRate, euroUsdRate);
    return sum + (value || 0);
  }, 0);
  return (
    <>
      <section className="welcome-row">
        <div><span className="eyebrow">DEUDAS SIN SORPRESAS</span><h2>Cuotas y compromisos.</h2><p>Registra compras Cashea con su inicial y un calendario sugerido desde ese día.</p></div>
        <div className="debt-header-actions">
          <button type="button" className="button button-primary add-debt-button" onClick={() => onOpen("cashea")}><Plus size={17} />Compra Cashea</button>
          <button type="button" className="button button-quiet button-small" onClick={() => onOpen("debt")}>Otra deuda</button>
        </div>
      </section>
      <section className="debt-overview">
        <div className="debt-overview-icon"><CreditCard size={21} /></div>
        <div><span>Saldo pendiente registrado</span><strong>{formatUsd(balance)}</strong></div>
        <small>{activeDebts.length} deuda{activeDebts.length === 1 ? "" : "s"} activa{activeDebts.length === 1 ? "" : "s"}</small>
      </section>
      {debts.length ? (
        <section className="debt-grid">
          {[...debts].sort((a, b) => Number(a.installmentsRemaining) - Number(b.installmentsRemaining)).map((debt) => (
            <DebtCard
              key={debt.id}
              debt={debt}
              referenceRate={referenceRate}
              euroUsdRate={euroUsdRate}
              pendingPlan={plans.find((item) => item.debtId === debt.id && !item.paid)}
              onPlanNext={onPlanNext}
              onDelete={onDelete}
            />
          ))}
        </section>
      ) : (
        <section className="surface-card">
          <EmptyState icon={CreditCard} title="Todavía no has agregado compras" text="Registra el total de la compra Cashea, cuánto pagaste de inicial y cuántas cuotas te muestra la app." action="Registrar compra Cashea" onAction={() => onOpen("cashea")} />
        </section>
      )}
      <div className="soft-tip"><ShieldCheck size={17} /><span>La app solo organiza lo que tú registras. No se conecta a Cashea ni a tus bancos.</span></div>
    </>
  );
}

function AccountCard({ account, balance, referenceRate, euroUsdRate, onEdit, liveStatus, isLive = false }) {
  const AccountIcon = account.type === "crypto" ? TrendingUp : account.type === "cash" ? Wallet : CreditCard;
  const usdBalance = isLive ? null : toUsd(balance, account.currency, effectiveAccountRate(account, referenceRate, euroUsdRate), referenceRate, euroUsdRate);
  const liveCopy = liveStatus === "fresh" ? "lectura en vivo" : liveStatus === "loading" ? "actualizando" : liveStatus === "stale" ? "último saldo guardado" : "saldo guardado";
  return (
    <article className="account-card">
      <div className="account-card-top">
        <span className={`account-type-icon account-${account.type}`}><AccountIcon size={19} /></span>
        <button type="button" className="button button-quiet button-small" onClick={() => onEdit(account)}>Editar</button>
      </div>
      <span className="account-type-label">{accountTypeLabel(account.type)} · {account.currency === "USD" ? "USD / USDT" : account.currency === "EUR" ? "Euros" : "Bolívares"}</span>
      <h3>{account.name}</h3>
      <strong className="account-balance-native">{formatNative(balance, account.currency)}</strong>
      <div className="account-balance-usd">{isLive ? `Binance · ${liveCopy}` : usdBalance === null ? "Define la tasa para ver USD" : `≈ ${formatUsd(usdBalance)}`}</div>
    </article>
  );
}

function AccountsView({ accounts, data, referenceRate, euroUsdRate, savedUsd, binanceData, binanceStatus, binanceError, onRefreshBinance, onOpen, onDeleteTransfer }) {
  // Nunca mostrar saldos cacheados de Binance si la sesión no está autorizada.
  const visibleBinance = binanceStatus === "auth-required" ? null : binanceData;
  const balances = accounts.map((account) => {
    const live = isLiveBinanceAccount(account) && Boolean(visibleBinance);
    return {
      account,
      balance: live ? Number(visibleBinance.totalUsd) || 0 : accountBalance(account, data, referenceRate, euroUsdRate),
      isLive: live,
    };
  });
  const total = aggregateUsd(
    balances.map(({ account, balance }) => ({
      amount: balance,
      currency: account.currency,
      rate: effectiveAccountRate(account, referenceRate, euroUsdRate),
    })),
    referenceRate,
    euroUsdRate,
  );
  const transfers = [...(data.transfers || [])]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 6);
  const accountName = (id) => accounts.find((account) => account.id === id)?.name || "Cuenta eliminada";
  const openingWarnings = accounts.map((account) => {
    if (!account.openingDate) return null;
    let count = 0;
    for (const income of data.incomes || []) {
      if (income.accountId === account.id && income.date && income.date < account.openingDate) count += 1;
    }
    for (const transaction of data.transactions || []) {
      if (transaction.accountId === account.id && transaction.kind !== "saving" && transaction.date && transaction.date < account.openingDate) count += 1;
    }
    for (const transfer of data.transfers || []) {
      if ((transfer.fromAccountId === account.id || transfer.toAccountId === account.id) && transfer.date && transfer.date < account.openingDate) count += 1;
    }
    return count > 0 ? { account, count } : null;
  }).filter(Boolean);

  return (
    <>
      <section className="welcome-row">
        <div>
          <span className="eyebrow">TUS SALDOS, EN UN SOLO LUGAR</span>
          <h2>Cuentas y ahorros.</h2>
          <p>Registra cuánto tenías al abrir cada cuenta y elige una cuenta cada vez que anotes un ingreso o gasto.</p>
        </div>
        <div className="account-actions">
          <button type="button" className="button button-primary" onClick={() => onOpen("income")}><Plus size={16} />Recargar saldo</button>
          <button type="button" className="button button-quiet" onClick={() => onOpen("transfer")}><TrendingUp size={16} />Transferir</button>
          <button type="button" className="button button-quiet" onClick={onRefreshBinance}><RefreshCw size={15} />Actualizar Binance</button>
          <button type="button" className="button button-quiet" onClick={() => onOpen("account")}><Plus size={16} />Agregar cuenta</button>
        </div>
      </section>

      <section className="account-total-card">
        <div className="account-total-icon"><Wallet size={21} /></div>
        <div className="account-total-copy">
          <span>Total entre tus cuentas (USD equivalente)</span>
          <strong>{formatUsd(total.value)}{total.missing > 0 ? " + saldos sin convertir" : ""}</strong>
          {total.missing > 0 && <small>{referenceRate > 0 ? `${total.missing} saldo(s) no pudieron convertirse por falta de tasa.` : "Configura la tasa Bs/USD para incluir saldos en bolívares."}</small>}
        </div>
        <div className="account-savings-chip"><PiggyBank size={17} /><span><b>{formatUsd(savedUsd)}</b><small>apartado para metas</small></span></div>
      </section>

      <div className="account-intro-note"><CircleAlert size={16} /><span>El total incluye el dinero que tengas en tus cuentas. El ahorro que asignas a metas es una parte de ese total, no se suma de nuevo.</span></div>

      {openingWarnings.length > 0 && (
        <div className="account-opening-warning" role="status">
          <CircleAlert size={16} />
          <span>
            {openingWarnings.map(({ account, count }) => `${count} movimiento(s) de ${account.name} son anteriores a su fecha de apertura y no se incluyen en el saldo.`).join(" ")}
            {" "}Si deben contar, edita la fecha de apertura de la cuenta.
          </span>
        </div>
      )}

      {accounts.length ? (
        <section className="account-grid">
          {balances.map(({ account, balance, isLive }) => (
            <AccountCard key={account.id} account={account} balance={balance} referenceRate={referenceRate} euroUsdRate={euroUsdRate} isLive={isLive} liveStatus={binanceStatus} onEdit={(item) => onOpen("account", { account: item })} />
          ))}
        </section>
      ) : (
        <section className="surface-card">
          <EmptyState icon={Wallet} title="Agrega tus cuentas" text="Puedes registrar bancos, Binance, efectivo u otra cuenta donde guardes dinero." action="Agregar cuenta" onAction={() => onOpen("account")} />
        </section>
      )}

      <div className="account-start-note">
        <ShieldCheck size={17} />
        <span>El saldo inicial es lo que tenías en la fecha de apertura, no el saldo de hoy. Desde esa fecha, los ingresos, gastos y transferencias que registres actualizarán el saldo estimado. Los movimientos antiguos sin cuenta no se asignan automáticamente.</span>
      </div>

      <section className="surface-card recent-card">
        <div className="section-heading">
          <div><span className="section-kicker">BINANCE · SOLO LECTURA</span><h3>Activos de Binance</h3></div>
          {visibleBinance && <span className="text-muted">{visibleBinance.fetchedAt ? `Consulta: ${dateTimeLabel(visibleBinance.fetchedAt) || "sin fecha"}` : "Actualizado"}</span>}
        </div>
        {visibleBinance?.assets?.length ? (
          <>
            <div className="binance-assets-list">
              {visibleBinance.assets.map((asset) => (
                <div className="binance-asset-row" key={asset.asset}>
                  <span className="binance-asset-symbol">{asset.asset}</span>
                  <span>{numberFormat.format(asset.free)} libre · {numberFormat.format(asset.locked)} bloqueado</span>
                  <strong>{asset.valueUsd === null ? "Sin precio USD" : formatUsd(asset.valueUsd)}</strong>
                </div>
              ))}
            </div>
            {visibleBinance.unpricedCount > 0 && <div className="soft-tip"><CircleAlert size={16} /><span>{visibleBinance.unpricedCount} activo(s) no tuvieron precio público en USD/USDT y no se suman al total.</span></div>}
            {visibleBinance.priceWarning && <p className="binance-warning">{visibleBinance.priceWarning}</p>}
            {!["fresh", "loading", "cached"].includes(binanceStatus) && <div className="soft-tip"><CircleAlert size={16} /><span>Mostrando el último saldo guardado; {binanceError || "la consulta actual no está disponible"}.</span></div>}
          </>
        ) : binanceStatus === "not-configured" ? (
          <EmptyState icon={CreditCard} title="Conexión de Binance aún no configurada" text="Crea una API key de solo lectura y guarda sus secretos en el servidor; nunca se escriben en la app." action="Ver ajustes e instrucciones" onAction={() => onOpen("settings")} />
        ) : binanceStatus === "auth-required" ? (
          <EmptyState icon={ShieldCheck} title="La consulta necesita tu sesión segura" text="Inicia sesión con la cuenta autorizada para consultar el saldo de Binance." />
        ) : binanceStatus === "loading" ? (
          <div className="binance-loading"><span className="spinner" />Consultando Binance de forma segura…</div>
        ) : (
          <EmptyState icon={CircleAlert} title="No se pudo actualizar Binance" text={binanceError || "Comprueba la conexión e inténtalo otra vez."} action="Reintentar" onAction={onRefreshBinance} />
        )}
      </section>

      <section className="surface-card recent-card">
        <div className="section-heading">
          <div><span className="section-kicker">MOVIMIENTOS ENTRE TUS CUENTAS</span><h3>Transferencias recientes</h3></div>
          <button type="button" className="button button-soft button-small" onClick={() => onOpen("transfer")}><Plus size={15} />Transferir</button>
        </div>
        {transfers.length ? (
          <div className="transaction-list">
            {transfers.map((transfer) => (
              <article className="transaction-row" key={transfer.id}>
                <div className="transaction-icon transaction-income"><TrendingUp size={17} /></div>
                <div className="transaction-info">
                  <strong>{accountName(transfer.fromAccountId)} → {accountName(transfer.toAccountId)}</strong>
                  <span>{dateLabel(transfer.date)} · no cuenta como ingreso ni gasto</span>
                </div>
                <div className="transaction-amount">
                  <strong>{formatNative(transfer.fromAmount, transfer.fromCurrency)}</strong>
                  <small>llegaron {formatNative(transfer.toAmount, transfer.toCurrency)}</small>
                </div>
                {onDeleteTransfer && <button type="button" className="icon-button tiny-danger" aria-label="Eliminar transferencia" onClick={() => onDeleteTransfer(transfer)}><Trash2 size={14} /></button>}
              </article>
            ))}
          </div>
        ) : (
          <EmptyState icon={TrendingUp} title="Aquí aparecerán tus transferencias" text="Mover dinero entre tus cuentas no cambia tu ingreso ni tu gasto; solo actualiza ambos saldos." action="Registrar transferencia" onAction={() => onOpen("transfer")} />
        )}
      </section>
    </>
  );
}

function GoalView({ goals, goalStats, savedUsd, savings, onOpen, onDeleteGoal, onDeleteTransaction, referenceRate, euroUsdRate, accounts }) {
  return (
    <>
      <section className="welcome-row">
        <div><span className="eyebrow">AHORRO CON PROPÓSITO</span><h2>Metas, a tu manera.</h2><p>Crea metas distintas, como laptop o emergencia, y asigna cada aporte a una sola meta.</p></div>
        <button type="button" className="button button-primary" onClick={() => onOpen("goal")}><Plus size={16} />Crear meta</button>
      </section>

      {goals.length ? (
        <section className="goal-cards-grid">
          {goals.map((goal) => {
            const goalSaved = goalStats[goal.id] || 0;
            const target = Number(goal.targetAmount) || 0;
            const remaining = Math.max(0, target - goalSaved);
            const progress = target > 0 ? Math.min(100, Math.round((goalSaved / target) * 100)) : 0;
            const goalSavings = savings.filter((item) => (item.goalId || goals[0]?.id) === goal.id);
            const todayIso = localIso();
            const hasTargetDate = targetDateValid(goal.targetDate);
            const targetPassed = hasTargetDate && goal.targetDate < todayIso;
            let perPeriod = null;
            if (hasTargetDate && !targetPassed && remaining > 0) {
              const days = Math.max(1, Math.ceil((parseLocalDate(goal.targetDate) - parseLocalDate(todayIso)) / 86400000));
              perPeriod = remaining / Math.max(1, Math.ceil(days / 15));
            }
            return (
              <article className="goal-card" key={goal.id}>
                <div className="goal-card-top">
                  <span className="goal-label"><PiggyBank size={16} />{goal.name}</span>
                  <button type="button" className="button button-quiet button-small" onClick={() => onOpen("goal", { goal })}><Settings size={14} />Editar</button>
                </div>
                {target > 0 ? (
                  <>
                    <div className="goal-card-amounts"><strong>{formatUsd(goalSaved)}</strong><span>de {formatUsd(target)}</span></div>
                    <div className="progress-track"><div className="progress-fill" style={{ width: `${progress}%` }} /></div>
                    <div className="goal-foot"><span>{progress}% logrado</span><span>Faltan {formatUsd(remaining)}</span></div>
                    {perPeriod !== null && <div className="goal-date"><TrendingUp size={14} />Cerca de {formatUsd(perPeriod)} por quincena para la fecha elegida.</div>}
                    {targetPassed && remaining > 0 && <div className="goal-date goal-date-warning"><CircleAlert size={14} />La fecha objetivo ya pasó. Edítala para recalcular el ahorro por quincena.</div>}
                    {goal.targetDate && <div className="goal-date"><CalendarDays size={14} />Meta: {dateLabel(goal.targetDate)}</div>}
                  </>
                ) : (
                  <div className="goal-not-set"><span>Define el monto objetivo para ver el progreso.</span></div>
                )}
                <div className="goal-actions">
                  <button type="button" className="button button-primary" onClick={() => onOpen("saving", { goalId: goal.id })}><Plus size={15} />Aportar</button>
                  <span className="goal-contribution-count">{goalSavings.length} aporte{goalSavings.length === 1 ? "" : "s"}</span>
                  {goalSavings.length === 0 && <button type="button" className="icon-button tiny-danger" aria-label={`Eliminar meta ${goal.name}`} onClick={() => onDeleteGoal(goal)}><Trash2 size={14} /></button>}
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="surface-card"><EmptyState icon={PiggyBank} title="Crea tu primera meta" text="Puedes tener una meta para la laptop, otra para emergencias y las que necesites." action="Crear meta" onAction={() => onOpen("goal")} /></section>
      )}

      <section className="surface-card recent-card">
        <div className="section-heading"><div><span className="section-kicker">TODAS LAS METAS</span><h3>Aportes registrados</h3></div><span className="count-badge">{formatUsd(savedUsd)} acumulados</span></div>
        {savings.length ? (
          <div className="transaction-list">{[...savings].sort((a, b) => String(b.date).localeCompare(String(a.date))).map((item) => <TransactionRow key={item.id} item={item} referenceRate={referenceRate} euroUsdRate={euroUsdRate} onDelete={onDeleteTransaction} accounts={accounts} />)}</div>
        ) : (
          <EmptyState icon={PiggyBank} title="Aún no hay aportes" text="Cuando registres uno, elige a qué meta pertenece. El total de cuentas no se suma dos veces." action={goals.length ? "Aportar a una meta" : "Crear meta"} onAction={() => goals.length ? onOpen("saving", { goalId: goals[0].id }) : onOpen("goal")} />
        )}
      </section>
    </>
  );
}

function SettingsModal({ data, cloudReady, syncStatus, bcvRates, bcvStatus, bcvError, binanceData, binanceStatus, binanceError, onRefreshRates, onRefreshBinance, onClose, onSaveRate, onSaveEuroRate, onExport, onImportFile, onSignOut }) {
  const [rate, setRate] = useState(data.settings.referenceRate ? String(data.settings.referenceRate) : "");
  const [euroRate, setEuroRate] = useState(data.settings.euroUsdRate ? String(data.settings.euroUsdRate) : "");
  const fileRef = useRef(null);
  const CloudIcon = cloudReady ? Cloud : CloudOff;
  // Si la sesión no está autorizada, no mostrar saldos cacheados de Binance.
  const visibleBinance = binanceStatus === "auth-required" ? null : binanceData;
  return (
    <ModalShell title="Ajustes y respaldo" subtitle="Configura la tasa de referencia y cuida una copia de tus datos." onClose={onClose} wide>
      <div className="settings-content">
        <div className="settings-block">
          <div className="section-heading settings-rate-heading">
            <div><h3>Tasas oficiales BCV</h3><p>Se consultan al abrir la app y se actualizan periódicamente.</p></div>
            <button type="button" className="button button-quiet button-small" onClick={onRefreshRates}><RefreshCw size={14} />Actualizar</button>
          </div>
          {bcvRates ? (
            <div className="bcv-rate-grid">
              <div><span>USD · Bs por dólar</span><strong>{numberFormat.format(bcvRates.usd)}</strong></div>
              <div><span>EUR · Bs por euro</span><strong>{numberFormat.format(bcvRates.eur)}</strong></div>
              <small>{bcvStatus === "stale" ? "No se pudo actualizar; mostrando la última tasa guardada." : `Vigente: ${bcvRates.effectiveDate || "fecha no informada"} · ${bcvRates.source || "BCV"}`}</small>
            </div>
          ) : (
            <div className="bcv-rate-empty">{bcvStatus === "loading" ? "Consultando al BCV…" : bcvError || "No hay tasas guardadas. Se puede ingresar una tasa manual."}</div>
          )}
          {bcvError && bcvRates && <small className="bcv-rate-error">{bcvError}</small>}
          {data.settings?.referenceRate > 0 && (bcvStatus === "stale" || bcvStatus === "error") && (
            <small className="bcv-manual-note">La consulta al BCV no está disponible: se está usando tu tasa manual de respaldo ({numberFormat.format(data.settings.referenceRate)} Bs/USD).</small>
          )}
        </div>
        <div className="settings-block">
          <h3>Tasa manual de respaldo</h3>
          <p>La app usa el BCV en línea mientras esté disponible. Si la consulta falla o queda desactualizada, tu tasa manual tiene prioridad sobre la última tasa guardada en caché. Cada movimiento conserva su tasa histórica.</p>
          <div className="settings-rate-row">
            <TextField label="Tasa referencial (Bs/USD)" value={rate} onChange={setRate} placeholder="Escribe la tasa del día" inputMode="decimal" />
            <button type="button" className="button button-primary settings-save" onClick={() => onSaveRate(parseMoney(rate))}>Guardar tasa</button>
          </div>
          <div className="settings-rate-row settings-euro-manual">
            <TextField label="Respaldo manual (USD por EUR)" value={euroRate} onChange={setEuroRate} placeholder="Ej. 1,15" inputMode="decimal" />
            <button type="button" className="button button-primary settings-save" onClick={() => onSaveEuroRate(parseMoney(euroRate))}>Guardar EUR</button>
          </div>
        </div>
        <div className="settings-block">
          <div className="section-heading settings-rate-heading">
            <div><h3>Binance · API solo lectura</h3><p>La clave privada permanece en el servidor; la app solo consulta saldos.</p></div>
            <button type="button" className="button button-quiet button-small" onClick={onRefreshBinance}><RefreshCw size={14} />Consultar</button>
          </div>
          {visibleBinance ? (
            <div className="binance-settings-status">
              <strong>{formatUsd(visibleBinance.totalUsd)}</strong>
              <span>{binanceStatus === "fresh" ? "Lectura actual" : binanceStatus === "cached" ? "Último saldo guardado" : "No se pudo actualizar"}{visibleBinance.fetchedAt ? ` · ${dateTimeLabel(visibleBinance.fetchedAt) || "sin fecha"}` : ""}</span>
            </div>
          ) : (
            <div className="bcv-rate-empty">
              {binanceStatus === "loading" ? "Consultando Binance…" : binanceStatus === "not-configured" ? "Configura la API de solo lectura en las variables del servidor; no hay campos para pegar claves en esta pantalla." : binanceError || "La conexión aún no está disponible."}
            </div>
          )}
          {binanceStatus === "not-configured" && (
            <ol className="setup-steps">
              <li>En Binance crea una API key con permiso de lectura únicamente. Desactiva trading y retiros.</li>
              <li>En local, coloca <code>BINANCE_API_KEY</code> y <code>BINANCE_API_SECRET</code> en <code>.env.local</code>, sin prefijo <code>VITE_</code>, y reinicia el servidor.</li>
              <li>En Vercel, configura esas variables como secretos del servidor y define <code>BINANCE_OWNER_USER_ID</code>. No compartas la secret key por chat.</li>
            </ol>
          )}
          {binanceError && binanceStatus !== "not-configured" && <small className="bcv-rate-error">{binanceError}</small>}
        </div>
        <div className="settings-block settings-cloud-block">
          <div className="settings-cloud-heading"><span className="settings-icon"><CloudIcon size={18} /></span><div><h3>{cloudReady ? "Sincronización con Supabase" : "Modo local por ahora"}</h3><p>{cloudReady ? `Estado: ${syncStatus === "saved" ? "sincronizado" : syncStatus === "saving" ? "guardando cambios" : syncStatus === "offline" ? "sin conexión; cambios guardados localmente" : syncStatus === "error" ? "hay cambios pendientes de sincronizar" : "conectando"}.` : "Esta versión guarda datos en este navegador. Configura Supabase para compartirlos entre celular y computadora."}</p></div></div>
          {!cloudReady && (
            <ol className="setup-steps">
              <li>Crea un proyecto en Supabase y elige el plan gratuito si está disponible.</li>
              <li>Ejecuta <code>supabase/schema.sql</code> en el SQL Editor.</li>
              <li>Agrega la URL y clave publicable a <code>.env.local</code>.</li>
              <li>Publica la app por HTTPS y abre la misma cuenta en ambos dispositivos.</li>
            </ol>
          )}
          <a className="text-link" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Abrir Supabase ↗</a>
        </div>
        <div className="settings-block">
          <h3>Copia de seguridad</h3>
          <p>Exporta un archivo privado para guardar en OneDrive o mover tus datos a otro dispositivo.</p>
          <div className="backup-actions">
            <button type="button" className="button button-soft" onClick={onExport}><Download size={16} />Exportar JSON</button>
            <button type="button" className="button button-quiet" onClick={() => fileRef.current?.click()}><ReceiptText size={16} />Importar respaldo</button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                // Permite volver a elegir el mismo archivo después de un error.
                event.target.value = "";
                onImportFile(file);
              }}
            />
          </div>
          <small className="privacy-note"><ShieldCheck size={14} />El respaldo incluye montos, deudas e historial. Guárdalo de forma privada.</small>
        </div>
        {cloudReady && (
          <button type="button" className="button button-quiet signout-button" onClick={onSignOut}><LogOut size={16} />Cerrar sesión</button>
        )}
      </div>
    </ModalShell>
  );
}

function BottomNav({ active, onChange }) {
  const items = [
    { id: "home", label: "Inicio", icon: Home },
    { id: "period", label: "Quincena", icon: CalendarDays },
    { id: "accounts", label: "Cuentas", icon: Wallet },
    { id: "debts", label: "Deudas", icon: CreditCard },
    { id: "goal", label: "Metas", icon: PiggyBank },
  ];
  return (
    <nav className="bottom-nav" aria-label="Navegación principal">
      {items.map(({ id, label, icon: Icon }) => (
        <button type="button" key={id} className={active === id ? "nav-active" : ""} onClick={() => onChange(id)}>
          <Icon size={19} strokeWidth={active === id ? 2.4 : 1.8} /><span>{label}</span>
        </button>
      ))}
    </nav>
  );
}

function App() {
  const now = new Date();
  const [period, setPeriod] = useState({ year: now.getFullYear(), month: now.getMonth(), half: now.getDate() <= 15 ? 1 : 2 });
  const [activeTab, setActiveTab] = useState("home");
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState("");
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!CLOUD_READY);
  const [hydrated, setHydrated] = useState(!CLOUD_READY);
  const [syncStatus, setSyncStatus] = useState(CLOUD_READY ? "loading" : "local");
  const [initialLoad] = useState(() => loadStoredData(LOCAL_KEY));
  const [data, setData] = useState(() => initialLoad.data || emptyData());
  const [storageIssue, setStorageIssue] = useState(() => (initialLoad.unavailable ? "unavailable" : initialLoad.corrupt ? "corrupt" : ""));
  const [bcvRates, setBcvRates] = useState(() => readBcvCache());
  const [bcvStatus, setBcvStatus] = useState(() => (readBcvCache() ? "cached" : "loading"));
  const [bcvError, setBcvError] = useState("");
  const [binanceP2PData, setBinanceP2PData] = useState(() => readBinanceP2PCache());
  const [binanceP2PStatus, setBinanceP2PStatus] = useState(() => (readBinanceP2PCache() ? "cached" : "loading"));
  const [binanceP2PError, setBinanceP2PError] = useState("");
  const [binanceData, setBinanceData] = useState(null);
  const [binanceStatus, setBinanceStatus] = useState("loading");
  const [binanceError, setBinanceError] = useState("");
  const dataRef = useRef(data);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef(null);
  const revRef = useRef(0);
  const lastPushedRef = useRef("");
  const epochRef = useRef(0);
  const pushStateRef = useRef({ inFlight: false, queued: false });
  const bcvFetchRef = useRef(false);
  const binanceFetchRef = useRef(false);
  const binanceP2PFetchRef = useRef(false);

  useEffect(() => {
    if (initialLoad.corrupt) backupCorrupt(initialLoad.raw);
  }, [initialLoad]);

  async function refreshBcvRates() {
    if (bcvFetchRef.current) return;
    bcvFetchRef.current = true;
    setBcvError("");
    if (!readBcvCache()) setBcvStatus("loading");
    try {
      const response = await fetch("/api/bcv-rates", {
        cache: "no-store",
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `HTTP ${response.status}`);
      const next = sanitizeBcvCache({
        usd: payload.usd,
        eur: payload.eur,
        effectiveDate: payload.effectiveDate,
        source: payload.source || "BCV",
        fetchedAt: payload.fetchedAt || new Date().toISOString(),
      });
      if (!next) throw new Error("La respuesta no contiene tasas USD y EUR válidas.");
      setBcvRates(next);
      setBcvStatus("fresh");
      writeBcvCache(next);
    } catch (error) {
      setBcvError(error?.name === "TimeoutError" ? "La consulta al BCV tardó demasiado." : error.message || "No se pudieron actualizar las tasas.");
      setBcvStatus(readBcvCache() ? "stale" : "error");
    } finally {
      bcvFetchRef.current = false;
    }
  }

  async function refreshBinance() {
    if (binanceFetchRef.current) return;
    const currentSession = sessionRef.current;
    if (CLOUD_READY && !currentSession?.access_token) {
      setBinanceData(null);
      setBinanceError("");
      setBinanceStatus("auth-required");
      return;
    }
    const cacheUserId = currentSession?.user?.id || "";
    binanceFetchRef.current = true;
    setBinanceError("");
    if (!readBinanceCache(cacheUserId)) setBinanceStatus("loading");
    try {
      const headers = currentSession?.access_token ? { Authorization: `Bearer ${currentSession.access_token}` } : {};
      const response = await fetch("/api/binance-balances", {
        cache: "no-store",
        headers,
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(payload.error || `HTTP ${response.status}`);
        error.status = response.status;
        error.code = payload.code;
        throw error;
      }
      const next = sanitizeBinanceCache({
        totalUsd: payload.totalUsd,
        unpricedCount: payload.unpricedCount,
        priceWarning: payload.priceWarning,
        assets: payload.assets,
        source: payload.source || "Binance · API solo lectura",
        fetchedAt: payload.fetchedAt || new Date().toISOString(),
      });
      if (!next) throw new Error("La respuesta de Binance no tiene saldos válidos.");
      // Ignorar respuestas de una sesión que ya cambió.
      if ((sessionRef.current?.user?.id || "") !== cacheUserId) return;
      setBinanceData(next);
      setBinanceStatus("fresh");
      writeBinanceCache(next, cacheUserId);
    } catch (error) {
      if ((sessionRef.current?.user?.id || "") !== cacheUserId) return;
      setBinanceError(error?.name === "TimeoutError" ? "La consulta a Binance tardó demasiado." : error.message || "No se pudo consultar Binance.");
      if (error.code === "NOT_CONFIGURED") {
        setBinanceData(null);
        setBinanceStatus("not-configured");
      } else if (error.status === 401) {
        setBinanceData(null);
        setBinanceStatus("auth-required");
      } else {
        setBinanceStatus(readBinanceCache(cacheUserId) ? "stale" : "error");
      }
    } finally {
      binanceFetchRef.current = false;
    }
  }

  async function refreshBinanceP2PRate() {
    if (binanceP2PFetchRef.current) return;
    binanceP2PFetchRef.current = true;
    setBinanceP2PError("");
    if (!readBinanceP2PCache()) setBinanceP2PStatus("loading");
    try {
      const response = await fetch("/api/binance-p2p-rate", {
        cache: "no-store",
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(payload.error || `HTTP ${response.status}`);
        error.code = payload.code;
        throw error;
      }
      const next = sanitizeBinanceP2PCache(payload);
      if (!next) throw new Error("La respuesta P2P de Binance no contiene una tasa USDT/VES válida.");
      setBinanceP2PData(next);
      setBinanceP2PStatus("fresh");
      writeBinanceP2PCache(next);
    } catch (error) {
      setBinanceP2PError(error?.name === "TimeoutError" ? "La consulta P2P tardó demasiado." : error.message || "No se pudo consultar la tasa P2P.");
      setBinanceP2PStatus(readBinanceP2PCache() ? "stale" : "error");
    } finally {
      binanceP2PFetchRef.current = false;
    }
  }

  function refreshAccountBalances() {
    refreshBinance();
    refreshBinanceP2PRate();
  }

  useEffect(() => {
    refreshBcvRates();
    const interval = window.setInterval(refreshBcvRates, 30 * 60 * 1000);
    const onFocus = () => {
      const cached = readBcvCache();
      const fetchedAt = cached?.fetchedAt ? new Date(cached.fetchedAt).getTime() : 0;
      if (Date.now() - fetchedAt > 15 * 60 * 1000) refreshBcvRates();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  useEffect(() => {
    refreshBinanceP2PRate();
    const interval = window.setInterval(refreshBinanceP2PRate, 2 * 60 * 1000);
    const refreshIfStale = () => {
      const cached = readBinanceP2PCache();
      const fetchedAt = cached?.fetchedAt ? new Date(cached.fetchedAt).getTime() : 0;
      if (Date.now() - fetchedAt > 60 * 1000) refreshBinanceP2PRate();
    };
    window.addEventListener("focus", refreshIfStale);
    window.addEventListener("online", refreshIfStale);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshIfStale);
      window.removeEventListener("online", refreshIfStale);
    };
  }, []);

  useEffect(() => {
    const userId = session?.user?.id || "";
    if (CLOUD_READY && !session?.access_token) {
      setBinanceData(null);
      setBinanceError("");
      setBinanceStatus("auth-required");
      return undefined;
    }
    const cached = readBinanceCache(userId);
    setBinanceData(cached);
    setBinanceStatus(cached ? "cached" : "loading");
    setBinanceError("");
    refreshBinance();
    const interval = window.setInterval(refreshBinance, 5 * 60 * 1000);
    const onFocus = () => {
      const current = readBinanceCache(userId);
      const fetchedAt = current?.fetchedAt ? new Date(current.fetchedAt).getTime() : 0;
      if (Date.now() - fetchedAt > 3 * 60 * 1000) refreshBinance();
    };
    const onOnline = () => refreshBinance();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
    };
  }, [session?.user?.id, session?.access_token]);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      setHydrated(true);
      setSyncStatus("local");
      return undefined;
    }
    let active = true;
    const { data: authData } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession);
        setAuthReady(true);
      }
    });
    supabase.auth.getSession().then(({ data: sessionData }) => {
      if (active) {
        setSession(sessionData.session);
        setAuthReady(true);
      }
    }).catch(() => setAuthReady(true));
    return () => {
      active = false;
      authData.subscription.unsubscribe();
    };
  }, []);

  // Al cambiar de usuario se Reinician los cursores de sincronización para evitar
  // que un temporizador o push de la cuenta A escriba en la cuenta B.
  useEffect(() => {
    if (!supabase) return;
    epochRef.current += 1;
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    dirtyRef.current = false;
    pushStateRef.current.queued = false;
    revRef.current = 0;
    lastPushedRef.current = "";
    if (!session?.user?.id) {
      const empty = emptyData();
      dataRef.current = empty;
      setData(empty);
      setBinanceData(null);
      setBinanceError("");
      setBinanceStatus("loading");
    }
  }, [session?.user?.id]);

  useEffect(() => {
    if (!supabase) {
      setHydrated(true);
      setSyncStatus("local");
      return undefined;
    }
    const userId = session?.user?.id;
    if (!userId) {
      setHydrated(false);
      return undefined;
    }
    let cancelled = false;
    const epoch = epochRef.current;
    setHydrated(false);
    setSyncStatus("loading");
    dirtyRef.current = false;
    pushStateRef.current.queued = false;

    const stored = loadStoredData(userKey(userId));
    if (stored.corrupt) {
      backupCorrupt(stored.raw);
      setStorageIssue("corrupt");
    }
    if (stored.unavailable) setStorageIssue("unavailable");
    const local = stored.data || null;
    const pending = readPending(userId);

    async function loadCloudData() {
      try {
        const { data: row, error } = await supabase
          .from("user_budget")
          .select("data, updated_at")
          .eq("user_id", userId)
          .maybeSingle();
        if (error) throw error;
        if (cancelled || epochRef.current !== epoch) return;
        const remoteRaw = row?.data;
        const remoteData = remoteRaw && typeof remoteRaw === "object" && !Array.isArray(remoteRaw)
          ? normalizeData(remoteRaw)
          : null;
        const decision = decideHydration({ remoteData, localData: local, pending });
        const next = normalizeData(decision.data || emptyData());
        dataRef.current = next;
        setData(next);
        const wrote = writeStored(userKey(userId), next);
        if (!wrote) setStorageIssue("write-failed");
        if (decision.clearPending) clearPending(userId);
        if (decision.shouldPush) {
          // Incluye: snapshot pendiente distinto al remoto, datos solo locales o cuenta nueva.
          queueCloudSave(next, true);
        } else {
          dirtyRef.current = false;
          lastPushedRef.current = snapshotString(next);
          setSyncStatus("saved");
        }
      } catch {
        if (cancelled || epochRef.current !== epoch) return;
        const fallback = normalizeData(pending?.snapshot || local || emptyData());
        dataRef.current = fallback;
        setData(fallback);
        writeStored(userKey(userId), fallback);
        if (pending?.snapshot) {
          dirtyRef.current = true;
          revRef.current = Math.max(revRef.current, Number(pending.rev) || 1);
        }
        setSyncStatus(navigator.onLine ? "error" : "offline");
      } finally {
        if (!cancelled && epochRef.current === epoch) setHydrated(true);
      }
    }
    loadCloudData();
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!supabase || !session?.user?.id || !hydrated) return undefined;
    const userId = session.user.id;
    const epoch = epochRef.current;
    const channel = supabase
      .channel(`mi-quincena-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_budget", filter: `user_id=eq.${userId}` },
        (payload) => {
          if (epoch !== epochRef.current || sessionRef.current?.user?.id !== userId) return;
          if (!payload.new?.data || typeof payload.new.data !== "object" || Array.isArray(payload.new.data)) return;
          const remote = normalizeData(payload.new.data);
          if (shouldIgnoreRealtime({
            dirty: dirtyRef.current,
            inFlight: pushStateRef.current.inFlight,
            pending: Boolean(readPending(userId)),
            incoming: remote,
            lastPushed: lastPushedRef.current,
            current: dataRef.current,
          })) return;
          dataRef.current = remote;
          setData(remote);
          writeStored(userKey(userId), remote);
          lastPushedRef.current = snapshotString(remote);
          setSyncStatus("saved");
        },
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [session?.user?.id, hydrated]);

  // Cola single-flight: solo un push a la vez; si hay cambios nuevos, sube el último snapshot.
  // dirty/pending solo se limpian cuando la revisión confirmada es la más reciente.
  async function drainPush() {
    if (!supabase) return;
    const state = pushStateRef.current;
    if (state.inFlight) {
      state.queued = true;
      return;
    }
    state.inFlight = true;
    try {
      while (true) {
        const userId = sessionRef.current?.user?.id;
        const epoch = epochRef.current;
        if (!userId) break;
        if (!navigator.onLine) {
          if (epoch === epochRef.current) setSyncStatus("offline");
          break;
        }
        const snapshot = dataRef.current;
        const rev = revRef.current;
        const snapshotText = snapshotString(snapshot);
        setSyncStatus("saving");
        let result;
        try {
          result = await supabase
            .from("user_budget")
            .upsert({ user_id: userId, data: snapshot, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
        } catch (thrown) {
          result = { error: thrown };
        }
        if (epoch !== epochRef.current || sessionRef.current?.user?.id !== userId) break;
        if (result?.error) {
          console.error("[sync] No se pudo subir el presupuesto:", result.error.message || result.error);
          setSyncStatus(navigator.onLine ? "error" : "offline");
          break;
        }
        lastPushedRef.current = snapshotText;
        if (rev === revRef.current) {
          dirtyRef.current = false;
          clearPending(userId);
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = null;
          setSyncStatus("saved");
          break;
        }
        // Llegaron cambios más recientes mientras se subía: el bucle sube el snapshot actual.
      }
    } finally {
      state.inFlight = false;
      if (state.queued) {
        state.queued = false;
        if (dirtyRef.current && navigator.onLine && sessionRef.current?.user?.id) {
          window.clearTimeout(saveTimerRef.current);
          saveTimerRef.current = window.setTimeout(() => drainPush(), 0);
        }
      }
    }
  }

  function queueCloudSave(snapshot, immediate = false) {
    const userId = sessionRef.current?.user?.id;
    if (!supabase || !userId) return;
    revRef.current += 1;
    dirtyRef.current = true;
    writePending(userId, { rev: revRef.current, snapshot, savedAt: new Date().toISOString() });
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    if (!navigator.onLine) {
      setSyncStatus("offline");
      return;
    }
    setSyncStatus("saving");
    if (immediate) drainPush();
    else saveTimerRef.current = window.setTimeout(() => drainPush(), 550);
  }

  function commit(change) {
    const next = normalizeData(typeof change === "function" ? change(dataRef.current) : change);
    dataRef.current = next;
    setData(next);
    const userId = sessionRef.current?.user?.id;
    const wrote = writeStored(userId ? userKey(userId) : LOCAL_KEY, next);
    setStorageIssue((previous) => {
      if (!wrote) return "write-failed";
      return previous === "write-failed" ? "" : previous;
    });
    if (!supabase || !userId) {
      setSyncStatus("local");
      return;
    }
    queueCloudSave(next, false);
  }

  async function reconcileFromRemote() {
    const userId = sessionRef.current?.user?.id;
    if (!supabase || !userId || dirtyRef.current || pushStateRef.current.inFlight || !navigator.onLine) return;
    const epoch = epochRef.current;
    try {
      const { data: row, error } = await supabase
        .from("user_budget")
        .select("data")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      if (epoch !== epochRef.current || dirtyRef.current || pushStateRef.current.inFlight) return;
      if (!row?.data || typeof row.data !== "object" || Array.isArray(row.data)) return;
      const remote = normalizeData(row.data);
      const remoteText = snapshotString(remote);
      lastPushedRef.current = remoteText;
      if (remoteText === snapshotString(dataRef.current)) return;
      dataRef.current = remote;
      setData(remote);
      writeStored(userKey(userId), remote);
      setSyncStatus("saved");
    } catch {
      // Se conserva el estado local; se reintentará en la próxima sincronización.
    }
  }

  function syncNow() {
    if (!supabase || !sessionRef.current?.user?.id) return;
    window.clearTimeout(saveTimerRef.current);
    if (dirtyRef.current) drainPush();
    else reconcileFromRemote();
  }

  useEffect(() => {
    if (!supabase || !session?.user?.id) return undefined;
    const userId = session.user.id;
    const onOnline = () => {
      if (sessionRef.current?.user?.id !== userId) return;
      if (dirtyRef.current) {
        window.clearTimeout(saveTimerRef.current);
        drainPush();
      } else {
        reconcileFromRemote();
      }
    };
    const onOffline = () => setSyncStatus("offline");
    const flush = () => {
      if (sessionRef.current?.user?.id === userId && dirtyRef.current && navigator.onLine) {
        window.clearTimeout(saveTimerRef.current);
        drainPush();
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
      else if (sessionRef.current?.user?.id === userId && !dirtyRef.current) reconcileFromRemote();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!notice) return undefined;
    const timeout = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  // Avanza la quincena automáticamente cuando cambia el día mientras la app sigue abierta.
  useEffect(() => {
    let lastToday = localIso();
    const roll = () => {
      const today = localIso();
      if (today === lastToday) return;
      lastToday = today;
      const date = parseLocalDate(today);
      setPeriod({ year: date.getFullYear(), month: date.getMonth(), half: date.getDate() <= 15 ? 1 : 2 });
    };
    window.addEventListener("focus", roll);
    document.addEventListener("visibilitychange", roll);
    const interval = window.setInterval(roll, 60 * 1000);
    return () => {
      window.removeEventListener("focus", roll);
      document.removeEventListener("visibilitychange", roll);
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (CLOUD_READY && !hydrated) return;
    const current = dataRef.current;
    const next = ensureFixedPlans(current, period.year, period.month);
    if (next !== current) commit(next);
  }, [period.year, period.month, data.fixedExpenses, hydrated]);

  const bounds = periodBounds(period);
  // Si el BCV falló o quedó desactualizado, la tasa manual de respaldo tiene prioridad.
  const effectiveRates = resolveEffectiveRates({ bcvRates, bcvStatus, settings: data.settings });
  const referenceRate = effectiveRates.referenceRate;
  const euroUsdRate = effectiveRates.euroUsdRate;
  const accounts = Array.isArray(data.accounts) ? data.accounts : emptyData().accounts;
  const goals = Array.isArray(data.goals) ? data.goals : emptyData().goals;
  const periodPlans = useMemo(() => data.plans.filter((item) => item.periodKey === bounds.key), [data.plans, bounds.key]);
  const pendingExpensePlans = useMemo(
    () => data.plans
      .filter((item) => !item.paid && item.category !== "Ahorro")
      .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate))),
    [data.plans],
  );
  const periodIncomes = useMemo(() => data.incomes.filter((item) => item.periodKey === bounds.key), [data.incomes, bounds.key]);
  const periodTransactions = useMemo(
    () => data.transactions.filter((item) => item.periodKey === bounds.key).sort((a, b) => String(b.date).localeCompare(String(a.date))),
    [data.transactions, bounds.key],
  );
  const expenseTransactions = periodTransactions.filter((item) => item.kind !== "saving");
  const savingTransactions = periodTransactions.filter((item) => item.kind === "saving");
  const incomeAgg = aggregateUsd(periodIncomes, referenceRate, euroUsdRate);
  const plannedAgg = aggregateUsd(periodPlans, referenceRate, euroUsdRate);
  const pendingAgg = aggregateUsd(periodPlans.filter((item) => !item.paid), referenceRate, euroUsdRate);
  const spentAgg = aggregateUsd(expenseTransactions, referenceRate, euroUsdRate);
  const savingAgg = aggregateUsd(savingTransactions, referenceRate, euroUsdRate);
  const metrics = {
    income: incomeAgg,
    planned: plannedAgg,
    pending: pendingAgg,
    spent: spentAgg,
    saving: savingAgg,
    incomeCount: periodIncomes.length,
    available: incomeAgg.value - spentAgg.value - savingAgg.value - pendingAgg.value,
    missingRates: incomeAgg.missing + plannedAgg.missing + spentAgg.missing + savingAgg.missing,
  };
  const savedAgg = aggregateUsd(data.transactions.filter((item) => item.kind === "saving"), referenceRate, euroUsdRate);
  const savedUsd = savedAgg.value;
  const savings = data.transactions.filter((item) => item.kind === "saving");
  const goalStats = Object.fromEntries(goals.map((goal) => [
    goal.id,
    aggregateUsd(
      savings.filter((item) => (item.goalId || goals[0]?.id) === goal.id),
      referenceRate,
      euroUsdRate,
    ).value,
  ]));
  const primaryGoal = goals[0] ? { ...goals[0], savedUsd: goalStats[goals[0].id] || 0 } : null;
  const visibleBinance = binanceStatus === "auth-required" ? null : binanceData;
  const dashboardAccounts = useMemo(() => accounts.map((account) => ({
    id: account.id,
    name: account.name,
    type: account.type,
    currency: account.currency,
    rate: effectiveAccountRate(account, referenceRate, euroUsdRate),
    balance: isLiveBinanceAccount(account) && visibleBinance
      ? Number(visibleBinance.totalUsd) || 0
      : accountBalance(account, data, referenceRate, euroUsdRate),
    openingDate: account.openingDate || "",
    accountSubtitle: isLiveBinanceAccount(account) && visibleBinance ? "Spot · solo lectura" : "",
    referenceText: isLiveBinanceAccount(account) && visibleBinance ? "SPOT WALLET" : "",
    footerText: isLiveBinanceAccount(account) && visibleBinance
      ? `ACTUALIZADO · ${dateTimeLabel(visibleBinance.fetchedAt) || "AHORA"}`
      : "",
  })), [accounts, visibleBinance, data, referenceRate, euroUsdRate]);
  const p2pRate = Number(binanceP2PData?.rateVESPerUSDT) || 0;
  const generalTotals = generalBalanceUsd(dashboardAccounts, p2pRate, referenceRate, euroUsdRate);
  const binanceGeneralStatus = binanceStatus === "fresh"
    ? "BINANCE · EN VIVO"
    : ["cached", "stale"].includes(binanceStatus)
      ? "BINANCE · DATO GUARDADO"
      : binanceStatus === "auth-required"
        ? "BINANCE · INICIA SESIÓN"
        : "BINANCE · NO DISPONIBLE";
  const generalWallet = {
    id: "general-total",
    name: "Total general",
    type: "general",
    currency: "USD",
    balance: generalTotals.missing ? null : Math.round(generalTotals.value * 100) / 100,
    openingDate: "",
    rate: 0,
    accountSubtitle: `${binanceGeneralStatus} · P2P BUY USDT/VES`,
    referenceText: "TOTAL GENERAL",
    footerText: p2pRate ? `1 USDT ≈ Bs ${numberFormat.format(p2pRate)} · ${binanceP2PStatus === "fresh" ? "LIVE" : "CACHÉ"}` : "P2P RATE UNAVAILABLE",
  };
  const dashboardWallets = [generalWallet, ...dashboardAccounts];
  const dashboardTransactions = useMemo(() => [
    ...data.transactions.map((item) => ({
      id: `movement:${item.id}`,
      title: item.title,
      category: item.category,
      date: item.date,
      amount: item.amount,
      currency: item.currency,
      direction: item.kind === "saving" ? "saving" : "expense",
      usdAmount: toUsd(item.amount, item.currency, item.rate, referenceRate, euroUsdRate),
    })),
    ...data.incomes.map((item) => ({
      id: `income:${item.id}`,
      title: item.concept,
      category: "Income",
      date: item.date,
      amount: item.amount,
      currency: item.currency,
      direction: "income",
      usdAmount: toUsd(item.amount, item.currency, item.rate, referenceRate, euroUsdRate),
    })),
  ].sort((left, right) => String(right.date).localeCompare(String(left.date))), [
    data.transactions,
    data.incomes,
    referenceRate,
    euroUsdRate,
  ]);
  const currentMonthKey = localIso().slice(0, 7);
  const monthlyBudget = aggregateUsd(
    data.plans.filter((item) => String(item.dueDate).startsWith(currentMonthKey)),
    referenceRate,
    euroUsdRate,
  ).value;
  const monthlySpent = aggregateUsd(
    data.transactions.filter((item) => item.kind !== "saving" && String(item.date).startsWith(currentMonthKey)),
    referenceRate,
    euroUsdRate,
  ).value;

  function shift(amount) {
    setPeriod((current) => shiftPeriod(current, amount));
  }

  function openModal(type, details = {}) {
    setModal({ type, ...details });
  }

  function closeModal() {
    setModal(null);
  }

  function notify(message) {
    setNotice(message);
  }

  function saveIncome(form) {
    const item = { id: uid(), ...form, periodKey: periodKeyForDate(form.date), createdAt: new Date().toISOString() };
    commit((current) => ({
      ...current,
      settings: settingsWithRate(current.settings, form.rate, form.currency),
      incomes: [item, ...current.incomes],
    }));
    closeModal();
    notify("Ingreso agregado a la quincena.");
  }

  function savePlan(form) {
    const item = {
      id: uid(),
      title: form.title,
      category: form.category,
      amount: form.amount,
      currency: form.currency,
      rate: form.rate,
      dueDate: form.dueDate,
      periodKey: periodKeyForDate(form.dueDate),
      note: form.note,
      paid: false,
      debtId: null,
      goalId: form.category === "Ahorro" ? form.goalId || null : null,
      createdAt: new Date().toISOString(),
    };
    commit((current) => ({
      ...current,
      settings: settingsWithRate(current.settings, form.rate, form.currency),
      plans: [item, ...current.plans],
    }));
    const date = parseLocalDate(form.dueDate);
    setPeriod({ year: date.getFullYear(), month: date.getMonth(), half: date.getDate() <= 15 ? 1 : 2 });
    closeModal();
    notify("Pago agregado al plan de su quincena.");
  }

  // Aplica un pago real a una deuda: el saldo baja siempre; la cuota solo avanza si el pago la cubre.
  function applyDebtPayment(debt, plan, transaction, rates) {
    const converted = toCurrency(
      transaction.amount,
      transaction.currency,
      transaction.rate,
      debt.currency,
      debt.rate,
      rates.referenceRate,
      rates.euroUsdRate,
    );
    const amountInDebtCurrency = converted === null ? 0 : converted;
    const result = applyPaymentToDebt(debt, plan, {
      amountInDebtCurrency,
      date: transaction.date,
      paidAmount: transaction.amount,
      paidCurrency: transaction.currency,
    });
    return {
      debt: result.debt,
      settled: result.settled,
      // Se guarda el monto realmente aplicado al saldo (sin el excedente de un sobrepago) para poder revertir exacto.
      amountInDebtCurrency: result.appliedAmount,
      remainingBefore: result.remainingBefore,
    };
  }

  function saveExpense(form) {
    const baseItem = {
      id: uid(),
      title: form.title,
      category: form.category,
      amount: form.amount,
      currency: form.currency,
      rate: form.rate,
      date: form.date,
      periodKey: periodKeyForDate(form.date),
      method: form.method,
      note: form.note,
      accountId: form.accountId || "",
      kind: "expense",
      planId: form.planId || null,
      debtId: null,
      createdAt: new Date().toISOString(),
    };
    const rates = { referenceRate, euroUsdRate };
    let resultMessage = "Gasto real registrado.";
    commit((current) => {
      const plan = baseItem.planId
        ? current.plans.find((item) => item.id === baseItem.planId && !item.paid)
        : null;
      if (!plan) {
        return {
          ...current,
          settings: settingsWithRate(current.settings, form.rate, form.currency),
          transactions: [{ ...baseItem, planId: null }, ...current.transactions],
        };
      }
      const tx = { ...baseItem, title: baseItem.title || plan.title, planId: plan.id, debtId: plan.debtId || null };
      let plans = current.plans.map((item) => (
        item.id === plan.id
          ? { ...item, paid: true, paidAt: tx.date, paidAmount: tx.amount, paidCurrency: tx.currency, paidRate: tx.rate }
          : item
      ));
      let debts = current.debts;
      const debt = plan.debtId ? current.debts.find((item) => item.id === plan.debtId) : null;
      if (debt) {
        const payment = applyDebtPayment(debt, plan, tx, rates);
        tx.paymentSettled = payment.settled;
        tx.paymentDebtAmount = payment.amountInDebtCurrency;
        tx.paymentDebtRemainingBefore = payment.remainingBefore;
        debts = current.debts.map((item) => (item.id === debt.id ? payment.debt : item));
        if (payment.debt.balanceAmount <= 0) {
          plans = plans.filter((item) => item.paid || item.debtId !== debt.id);
        }
        resultMessage = payment.settled
          ? "Gasto registrado y cuota de la deuda actualizada."
          : "Gasto registrado como pago parcial: el saldo bajó, pero la cuota sigue pendiente.";
      } else {
        resultMessage = "Gasto registrado y pago planificado marcado como pagado.";
      }
      return {
        ...current,
        settings: settingsWithRate(current.settings, form.rate, form.currency),
        plans,
        debts,
        transactions: [tx, ...current.transactions],
      };
    });
    closeModal();
    notify(resultMessage);
  }

  function saveContribution(form) {
    const goal = (dataRef.current.goals || []).find((item) => item.id === form.goalId);
    const item = {
      id: uid(),
      title: `Ahorro · ${goal?.name || "meta"}`,
      category: "Ahorro",
      amount: form.amount,
      currency: form.currency,
      rate: form.rate,
      date: form.date,
      periodKey: periodKeyForDate(form.date),
      method: form.method,
      note: form.note,
      accountId: form.accountId || "",
      goalId: form.goalId,
      kind: "saving",
      createdAt: new Date().toISOString(),
    };
    commit((current) => ({
      ...current,
      settings: settingsWithRate(current.settings, form.rate, form.currency),
      transactions: [item, ...current.transactions],
    }));
    closeModal();
    notify(`¡Aporte guardado para ${goal?.name || "tu meta"}!`);
  }

  function saveGoal(form) {
    const exists = (dataRef.current.goals || []).some((goal) => goal.id === form.id);
    commit((current) => ({
      ...current,
      goals: exists
        ? (current.goals || []).map((goal) => goal.id === form.id ? { ...goal, ...form } : goal)
        // Las metas nuevas van al final: la primera meta sigue siendo la original para los aportes antiguos sin meta asignada.
        : [...(current.goals || []), { ...form, createdAt: new Date().toISOString() }],
    }));
    closeModal();
    notify(exists ? "Meta actualizada." : "Meta creada.");
  }

  function saveDebt(form) {
    const debt = {
      id: uid(),
      name: form.name,
      provider: form.provider,
      balanceAmount: form.balanceAmount,
      installmentAmount: form.installmentAmount,
      currency: form.currency,
      rate: form.rate,
      totalInstallments: form.totalInstallments,
      installmentsRemaining: form.installmentsRemaining,
      installmentsPaid: 0,
      nextDueDate: form.nextDueDate,
      frequency: form.frequency,
      createdAt: new Date().toISOString(),
    };
    commit((current) => ({
      ...current,
      settings: settingsWithRate(current.settings, form.rate, form.currency),
      debts: [debt, ...current.debts],
    }));
    closeModal();
    notify("Deuda agregada. Planifica la próxima cuota cuando quieras.");
  }

  function saveCasheaPurchase(form) {
    const debtId = uid();
    const frequencyDays = Math.max(1, Math.floor(Number(form.frequencyDays) || 14));
    const installmentCount = Math.max(1, Math.floor(Number(form.installmentsTotal) || 1));
    const paidAlready = Math.min(installmentCount, Math.max(0, Math.floor(Number(form.installmentsPaidAlready) || 0)));
    const remaining = Math.max(0, Number(form.remainingPurchaseUsd ?? (Number(form.installmentUsd) || 0) * installmentCount) || 0);
    // Cuotas redondeadas a 2 decimales; la última absorbe el residuo para que la suma sea exacta.
    const baseAmount = Math.round((remaining / installmentCount) * 100) / 100;
    const amounts = Array.from({ length: installmentCount }, (_, offset) => (
      offset === installmentCount - 1
        ? Math.max(0, Math.round((remaining - baseAmount * (installmentCount - 1)) * 100) / 100)
        : baseAmount
    ));
    const schedule = Array.from({ length: installmentCount }, (_, offset) => {
      const installmentIndex = offset + 1;
      const dueDate = addDays(form.firstDueDate, frequencyDays * offset);
      const paid = installmentIndex <= paidAlready;
      return {
        installmentIndex,
        dueDate,
        amount: amounts[offset],
        currency: "USD",
        paid,
        paidAt: null,
        paidAmount: null,
        paidCurrency: null,
      };
    });
    const installmentsRemaining = schedule.filter((entry) => !entry.paid).length;
    const installmentsPaid = schedule.filter((entry) => entry.paid).length;
    const balanceAmount = Math.round(schedule.filter((entry) => !entry.paid).reduce((sum, entry) => sum + entry.amount, 0) * 100) / 100;
    const debt = {
      id: debtId,
      name: form.name,
      provider: "Cashea",
      purchaseAmount: form.purchaseAmount,
      purchaseCurrency: form.purchaseCurrency,
      purchaseRate: form.purchaseRate,
      purchaseTotalUsd: form.purchaseUsd,
      initialAmount: form.initialAmount,
      initialCurrency: form.initialCurrency,
      initialRate: form.initialRate,
      initialUsd: form.initialUsd,
      initialDate: form.initialDate,
      balanceAmount,
      installmentAmount: baseAmount,
      currency: "USD",
      rate: 0,
      totalInstallments: installmentCount,
      installmentsRemaining,
      installmentsPaid,
      nextDueDate: schedule.find((entry) => !entry.paid)?.dueDate || "",
      frequency: "14days",
      frequencyDays,
      schedule,
      createdAt: new Date().toISOString(),
    };
    const initialTransaction = form.initialAmount > 0
      ? {
          id: uid(),
          title: `Cashea · ${form.name} · inicial`,
          category: "Cashea",
          amount: form.initialAmount,
          currency: form.initialCurrency,
          rate: form.initialRate,
          date: form.initialDate,
          periodKey: periodKeyForDate(form.initialDate),
          method: form.initialCurrency === "VES" ? "Pago móvil" : form.initialCurrency === "EUR" ? "EUR" : "USD efectivo",
          note: "Pago inicial de compra Cashea",
          accountId: form.accountId || "",
          kind: "expense",
          debtId,
          isDebtInitial: true,
          createdAt: new Date().toISOString(),
        }
      : null;
    const installmentPlans = schedule.filter((entry) => !entry.paid).map((entry) => ({
      id: uid(),
      title: `Cashea · ${form.name} · cuota ${entry.installmentIndex}/${installmentCount}`,
      category: "Cashea",
      amount: entry.amount,
      currency: "USD",
      rate: 0,
      dueDate: entry.dueDate,
      periodKey: periodKeyForDate(entry.dueDate),
      note: `Calculada desde la inicial del ${dateLabel(form.initialDate)}`,
      paid: false,
      debtId,
      installmentIndex: entry.installmentIndex,
      createdAt: new Date().toISOString(),
    }));
    commit((current) => ({
      ...current,
      settings: settingsWithRate(
        current.settings,
        ["VES", "EUR"].includes(form.initialCurrency) ? form.initialRate : 0,
        form.initialCurrency,
      ),
      debts: [debt, ...current.debts],
      plans: [...installmentPlans, ...current.plans],
      transactions: initialTransaction ? [initialTransaction, ...current.transactions] : current.transactions,
    }));
    const nextDate = parseLocalDate(schedule.find((entry) => !entry.paid)?.dueDate || form.initialDate);
    setPeriod({ year: nextDate.getFullYear(), month: nextDate.getMonth(), half: nextDate.getDate() <= 15 ? 1 : 2 });
    setActiveTab("debts");
    closeModal();
    notify(`Compra Cashea agregada: ${installmentCount} cuotas programadas cada ${frequencyDays} días.`);
  }

  function saveFixedExpense(form) {
    const fixedExpense = {
      id: uid(),
      name: form.name,
      category: form.category,
      amount: form.amount,
      currency: form.currency,
      rate: form.rate,
      allocation: form.allocation,
      dueDay: form.dueDay,
      active: true,
      createdAt: new Date().toISOString(),
    };
    commit((current) => {
      const next = {
        ...current,
        settings: settingsWithRate(current.settings, ["VES", "EUR"].includes(form.currency) ? form.rate : 0, form.currency),
        fixedExpenses: [fixedExpense, ...(current.fixedExpenses || [])],
      };
      return ensureFixedPlans(next, period.year, period.month);
    });
    closeModal();
    notify("Gasto fijo guardado; se repetirá cada mes desde este mes en adelante.");
  }

  function saveAccount(form) {
    const exists = (dataRef.current.accounts || []).some((account) => account.id === form.id);
    commit((current) => ({
      ...current,
      // La tasa de la cuenta es solo respaldo: no se copia como tasa manual global.
      accounts: exists
        ? (current.accounts || []).map((account) => account.id === form.id ? { ...account, ...form } : account)
        : [form, ...(current.accounts || [])],
    }));
    closeModal();
    notify(exists ? "Cuenta actualizada." : "Cuenta agregada.");
  }

  function saveTransfer(form) {
    const transfer = { id: uid(), ...form, createdAt: new Date().toISOString() };
    commit((current) => ({
      ...current,
      settings: current.settings,
      transfers: [transfer, ...(current.transfers || [])],
    }));
    closeModal();
    notify("Transferencia registrada; los dos saldos se actualizaron.");
  }

  function payPlan(plan, form) {
    const kind = plan.category === "Ahorro" ? "saving" : "expense";
    const baseTransaction = {
      id: uid(),
      title: form.title,
      category: plan.category,
      amount: form.amount,
      currency: form.currency,
      rate: form.rate,
      date: form.date,
      periodKey: periodKeyForDate(form.date),
      method: form.method,
      note: form.note,
      accountId: form.accountId || "",
      kind,
      planId: plan.id,
      debtId: plan.debtId || null,
      goalId: kind === "saving" ? plan.goalId || null : null,
      createdAt: new Date().toISOString(),
    };
    const rates = { referenceRate, euroUsdRate };
    let resultMessage = kind === "saving" ? "Aporte guardado como real." : "Pago registrado con el monto real.";
    commit((current) => {
      const tx = { ...baseTransaction };
      let plans = current.plans.map((item) => (
        item.id === plan.id
          ? { ...item, paid: true, paidAt: form.date, paidAmount: form.amount, paidCurrency: form.currency, paidRate: form.rate }
          : item
      ));
      const debt = plan.debtId ? current.debts.find((item) => item.id === plan.debtId) : null;
      if (!debt) {
        return {
          ...current,
          settings: settingsWithRate(current.settings, form.rate, form.currency),
          plans,
          transactions: [tx, ...current.transactions],
        };
      }
      const payment = applyDebtPayment(debt, plan, tx, rates);
      tx.paymentSettled = payment.settled;
      tx.paymentDebtAmount = payment.amountInDebtCurrency;
      tx.paymentDebtRemainingBefore = payment.remainingBefore;
      // Si la deuda queda saldada, se cancelan los pendientes que aún quedaban de esa deuda.
      if (payment.debt.balanceAmount <= 0) {
        plans = plans.filter((item) => item.paid || item.debtId !== debt.id);
      }
      resultMessage = payment.settled
        ? "Pago registrado y deuda actualizada."
        : "Pago parcial registrado: el saldo bajó, pero la cuota sigue pendiente.";
      if (payment.debt.balanceAmount <= 0) resultMessage = "Pago registrado: la deuda quedó saldada.";
      return {
        ...current,
        settings: settingsWithRate(current.settings, form.rate, form.currency),
        plans,
        transactions: [tx, ...current.transactions],
        debts: current.debts.map((item) => (item.id === debt.id ? payment.debt : item)),
      };
    });
    closeModal();
    notify(resultMessage);
  }

  function submitModal(form) {
    if (modal.type === "income") saveIncome(form);
    else if (modal.type === "plan") savePlan(form);
    else if (modal.type === "expense") saveExpense(form);
    else if (modal.type === "saving") saveContribution(form);
    else if (modal.type === "goal") saveGoal(form);
    else if (modal.type === "debt") saveDebt(form);
    else if (modal.type === "cashea") saveCasheaPurchase(form);
    else if (modal.type === "fixed") saveFixedExpense(form);
    else if (modal.type === "pay") payPlan(modal.plan, form);
    else if (modal.type === "account") saveAccount(form);
    else if (modal.type === "transfer") saveTransfer(form);
  }

  function planNextDebt(debt) {
    if (Number(debt.balanceAmount) <= 0) {
      notify("Esta deuda ya está saldada.");
      return;
    }
    const existing = dataRef.current.plans.find((item) => item.debtId === debt.id && !item.paid);
    if (existing) {
      const date = parseLocalDate(existing.dueDate);
      setPeriod({ year: date.getFullYear(), month: date.getMonth(), half: date.getDate() <= 15 ? 1 : 2 });
      setActiveTab("period");
      notify("Esa próxima cuota ya está en la lista de pagos.");
      return;
    }
    const nextEntry = Array.isArray(debt.schedule) ? debt.schedule.find((entry) => !entry.paid) : null;
    const dueDate = nextEntry?.dueDate || (isIsoDate(debt.nextDueDate) ? debt.nextDueDate : fieldDateFor(period));
    const totalInstallments = Math.max(1, Number(debt.totalInstallments) || 1);
    const nextInstallment = Math.min(totalInstallments, Math.max(1, totalInstallments - Number(debt.installmentsRemaining || 0) + 1));
    const liveRate = debt.currency === "EUR" ? euroUsdRate : debt.currency === "VES" ? referenceRate : 0;
    const item = {
      id: uid(),
      title: `${debt.provider} · ${debt.name} (cuota ${nextInstallment}/${totalInstallments})`,
      category: CATEGORIES.includes(debt.provider) ? debt.provider : "Deudas",
      amount: Number(nextEntry?.amount ?? debt.installmentAmount) || 0,
      currency: debt.currency,
      rate: liveRate || Number(debt.rate) || 0,
      dueDate,
      periodKey: periodKeyForDate(dueDate),
      note: "Cuota vinculada a deuda",
      paid: false,
      debtId: debt.id,
      createdAt: new Date().toISOString(),
    };
    commit((current) => ({ ...current, plans: [item, ...current.plans] }));
    const date = parseLocalDate(dueDate);
    setPeriod({ year: date.getFullYear(), month: date.getMonth(), half: date.getDate() <= 15 ? 1 : 2 });
    setActiveTab("period");
    notify("Próxima cuota agregada a la quincena correspondiente.");
  }

  function deletePlan(item) {
    if (!window.confirm(`¿Eliminar el pendiente “${item.title}”?`)) return;
    commit((current) => ({ ...current, plans: current.plans.filter((plan) => plan.id !== item.id) }));
    notify("Pendiente eliminado.");
  }

  function deleteDebt(debt) {
    if (!window.confirm(`¿Eliminar la deuda “${debt.name}”, sus cuotas pendientes y su pago inicial?`)) return;
    commit((current) => ({
      ...current,
      debts: current.debts.filter((item) => item.id !== debt.id),
      plans: current.plans.filter((item) => item.debtId !== debt.id),
      // También se elimina el movimiento inicial automático para no dejar registros huérfanos.
      transactions: current.transactions.filter((item) => !(item.debtId === debt.id && item.isDebtInitial)),
    }));
    notify("Deuda eliminada junto con su inicial y cuotas pendientes.");
  }

  function deleteTransfer(transfer) {
    if (!window.confirm("¿Eliminar esta transferencia? Los saldos de ambas cuentas volverán a como estaban.")) return;
    commit((current) => ({
      ...current,
      transfers: (current.transfers || []).filter((item) => item.id !== transfer.id),
    }));
    notify("Transferencia eliminada; los saldos se recalcularon.");
  }

  function deleteFixedExpense(fixedExpense) {
    if (!window.confirm(`¿Dejar de repetir “${fixedExpense.name}” y eliminar sus pagos fijos pendientes?`)) return;
    commit((current) => ({
      ...current,
      fixedExpenses: (current.fixedExpenses || []).filter((item) => item.id !== fixedExpense.id),
      plans: current.plans.filter((item) => item.fixedExpenseId !== fixedExpense.id || item.paid),
    }));
    notify("Gasto fijo eliminado. Los pagos ya realizados se conservaron.");
  }

  function deleteGoal(goal) {
    const currentGoals = dataRef.current.goals || [];
    const contributions = dataRef.current.transactions.filter((item) => item.kind === "saving" && (item.goalId || currentGoals[0]?.id) === goal.id);
    if (contributions.length) {
      notify("No se puede eliminar una meta con aportes; edítala o conserva su historial.");
      return;
    }
    if (!window.confirm(`¿Eliminar la meta “${goal.name}”?`)) return;
    commit((current) => ({ ...current, goals: (current.goals || []).filter((item) => item.id !== goal.id) }));
    notify("Meta eliminada.");
  }

  function deleteIncome(item) {
    if (!window.confirm(`¿Eliminar el ingreso “${item.concept}”?`)) return;
    commit((current) => ({ ...current, incomes: current.incomes.filter((income) => income.id !== item.id) }));
    notify("Ingreso eliminado.");
  }

  function deleteTransaction(item) {
    if (item.isDebtInitial) {
      notify("El pago inicial se elimina junto con la compra Cashea desde la pestaña Deudas.");
      return;
    }
    if (!window.confirm(`¿Eliminar el movimiento “${item.title}”?`)) return;
    const rates = { referenceRate, euroUsdRate };
    commit((current) => {
      const linkedDebt = item.debtId ? current.debts.find((debt) => debt.id === item.debtId) : null;
      const linkedPlan = item.planId ? current.plans.find((plan) => plan.id === item.planId) : null;
      let debts = current.debts;
      if (linkedDebt) {
        const computed = toCurrency(item.amount, item.currency, item.rate, linkedDebt.currency, linkedDebt.rate, rates.referenceRate, rates.euroUsdRate);
        const amountInDebtCurrency = Number.isFinite(Number(item.paymentDebtAmount)) ? Number(item.paymentDebtAmount) : (computed ?? 0);
        const settled = typeof item.paymentSettled === "boolean"
          ? item.paymentSettled
          : debtPaymentSettled(linkedDebt, linkedPlan, amountInDebtCurrency);
        const reversed = reversePaymentFromDebt(linkedDebt, linkedPlan, {
          amountInDebtCurrency,
          settled,
          remainingBefore: item.paymentDebtRemainingBefore,
        });
        debts = current.debts.map((debt) => (debt.id === linkedDebt.id ? reversed : debt));
      }
      return {
        ...current,
        transactions: current.transactions.filter((transaction) => transaction.id !== item.id),
        plans: item.planId
          ? current.plans.map((plan) => (
              plan.id === item.planId
                ? { ...plan, paid: false, paidAt: null, paidAmount: undefined, paidCurrency: undefined, paidRate: undefined }
                : plan
            ))
          : current.plans,
        debts,
      };
    });
    notify("Movimiento eliminado; los saldos vinculados se revirtieron.");
  }

  function saveReferenceRate(rate) {
    const value = Number(rate);
    if (!Number.isFinite(value) || value <= 0) {
      notify("Escribe una tasa Bs/USD mayor que cero.");
      return;
    }
    commit((current) => ({ ...current, settings: { ...current.settings, referenceRate: value } }));
    closeModal();
    notify("Tasa manual Bs/USD guardada.");
  }

  function saveEuroRate(rate) {
    const value = Number(rate);
    if (!Number.isFinite(value) || value <= 0) {
      notify("Escribe una tasa USD/EUR mayor que cero.");
      return;
    }
    commit((current) => ({ ...current, settings: { ...current.settings, euroUsdRate: value } }));
    closeModal();
    notify("Respaldo manual USD/EUR guardado.");
  }

  function exportBackup() {
    const payload = {
      app: "Mi Quincena",
      version: 1,
      exportedAt: new Date().toISOString(),
      data,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `mi-quincena-respaldo-${localIso()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    notify("Copia de respaldo descargada.");
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_BYTES) {
        notify("Respaldo rechazado: el archivo supera el límite de 5 MB.");
        return;
      }
      const text = await file.text();
      const result = parseBackupJson(text);
      if (!result.ok) {
        // Se rechaza completo: no se toca el estado actual ni se pierde nada.
        notify(`Respaldo inválido: ${result.errors[0] || "revisa que sea un archivo exportado por Mi Quincena."}`);
        return;
      }
      const imported = normalizeData(result.data);
      if (!window.confirm("Importar reemplazará los datos actuales por los del respaldo. ¿Continuar?")) return;
      commit(imported);
      closeModal();
      notify("Respaldo importado.");
    } catch {
      notify("No se pudo leer el archivo. Verifica que sea un respaldo JSON válido.");
    }
  }

  async function signOut() {
    if (!supabase) return;
    const userId = sessionRef.current?.user?.id || "";
    window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = null;
    // Último intento de subir cambios pendientes antes de cerrar la sesión.
    if (userId && dirtyRef.current && navigator.onLine) {
      try { await drainPush(); } catch { /* el pendiente queda guardado para el próximo inicio */ }
    }
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (error) {
      console.error("[auth] No se pudo cerrar sesión en el servidor:", error?.message || error);
      try { await supabase.auth.signOut({ scope: "local" }); } catch { /* ignorar */ }
    }
    if (userId) {
      // Limpia la copia local del usuario al salir; el pendiente solo se conserva si no se pudo subir.
      if (!dirtyRef.current) clearPending(userId);
      removeItem(userKey(userId));
      removeItem(binanceCacheKey(userId));
    }
    setModal(null);
    setBinanceData(null);
    setBinanceError("");
    setBinanceStatus(CLOUD_READY ? "auth-required" : "loading");
    setStorageIssue("");
    setSession(null);
    notify("Sesión cerrada.");
  }

  if (CLOUD_READY && !authReady) return <LoadingScreen />;
  if (CLOUD_READY && !session) return <AuthScreen />;
  if (CLOUD_READY && !hydrated) return <LoadingScreen />;

  const modalContent = modal?.type === "settings"
    ? (
        <SettingsModal
          data={data}
          cloudReady={CLOUD_READY}
          syncStatus={syncStatus}
          bcvRates={bcvRates}
          bcvStatus={bcvStatus}
          bcvError={bcvError}
          binanceData={binanceData}
          binanceStatus={binanceStatus}
          binanceError={binanceError}
          onRefreshRates={refreshBcvRates}
          onRefreshBinance={refreshBinance}
          onClose={closeModal}
          onSaveRate={saveReferenceRate}
          onSaveEuroRate={saveEuroRate}
          onExport={exportBackup}
          onImportFile={importBackup}
          onSignOut={signOut}
        />
    )
    : modal
      ? <RecordModal key={`${modal.type}-${modal.plan?.id || modal.account?.id || modal.goal?.id || ""}`} modal={modal} period={period} referenceRate={referenceRate} euroUsdRate={euroUsdRate} goals={goals} accounts={accounts} pendingPlans={pendingExpensePlans} onClose={closeModal} onSubmit={submitModal} />
      : null;

  const legacyContent = activeTab === "period" ? (
    <PeriodView
      period={period}
      onShift={shift}
      periodPlans={periodPlans}
      periodIncomes={periodIncomes}
      periodTransactions={periodTransactions}
      fixedExpenses={data.fixedExpenses || []}
      metrics={metrics}
      referenceRate={referenceRate}
      euroUsdRate={euroUsdRate}
      accounts={accounts}
      onOpen={openModal}
      onPay={(plan) => openModal("pay", { plan })}
      onDeletePlan={deletePlan}
      onDeleteTransaction={deleteTransaction}
      onDeleteIncome={deleteIncome}
      onDeleteFixed={deleteFixedExpense}
    />
  ) : activeTab === "accounts" ? (
    <AccountsView
      accounts={accounts}
      data={data}
      referenceRate={referenceRate}
      euroUsdRate={euroUsdRate}
      savedUsd={savedUsd}
      binanceData={binanceData}
      binanceStatus={binanceStatus}
      binanceError={binanceError}
      onRefreshBinance={refreshAccountBalances}
      onOpen={openModal}
      onDeleteTransfer={deleteTransfer}
    />
  ) : activeTab === "debts" ? (
    <DebtsView debts={data.debts} plans={data.plans} referenceRate={referenceRate} euroUsdRate={euroUsdRate} onOpen={openModal} onPlanNext={planNextDebt} onDelete={deleteDebt} />
  ) : activeTab === "goal" ? (
    <GoalView goals={goals} goalStats={goalStats} savedUsd={savedUsd} savings={savings} onOpen={openModal} onDeleteGoal={deleteGoal} onDeleteTransaction={deleteTransaction} referenceRate={referenceRate} euroUsdRate={euroUsdRate} accounts={accounts} />
  ) : null;
  const email = session?.user?.email || "";
  const metadataName = session?.user?.user_metadata?.first_name || session?.user?.user_metadata?.name || "";
  const rawUserName = metadataName || (email ? email.split("@")[0].split(/[._-]/)[0] : "there");
  const userName = String(rawUserName).slice(0, 1).toUpperCase() + String(rawUserName).slice(1);

  return (
    <DashboardExperience
      userName={userName}
      userEmail={email}
      accounts={dashboardWallets}
      transactions={dashboardTransactions}
      monthlyBudget={monthlyBudget}
      monthlySpent={monthlySpent}
      legacyView={activeTab === "home" ? null : activeTab}
      legacyContent={legacyContent}
      syncStatus={syncStatus}
      cloudReady={CLOUD_READY}
      bcvRates={bcvRates}
      bcvStatus={bcvStatus}
      bcvError={bcvError}
      p2pRateData={binanceP2PData}
      p2pRateStatus={binanceP2PStatus}
      p2pRateError={binanceP2PError}
      storageIssue={storageIssue}
      manualRateActive={effectiveRates.manualActive}
      modalOpen={Boolean(modal)}
      notice={notice}
      onTopUp={() => openModal("income")}
      onSend={() => openModal("expense")}
      onExchange={() => openModal("transfer")}
      onSettings={() => openModal("settings")}
      onSync={syncNow}
      onRefreshRates={refreshBcvRates}
      onRefreshP2P={refreshBinanceP2PRate}
      onSignOut={signOut}
      onLegacyView={setActiveTab}
      onBackToHome={() => setActiveTab("home")}
    >
      {modalContent}
    </DashboardExperience>
  );
}

export default App;
