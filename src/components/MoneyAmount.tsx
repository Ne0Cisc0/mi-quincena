import type { DashboardCurrency } from "../store/dashboardStore";

interface MoneyAmountProps {
  value: number;
  currency?: DashboardCurrency;
  sign?: "auto" | "positive" | "negative" | "none";
  className?: string;
}

const currencyMark: Record<DashboardCurrency, string> = {
  USD: "$",
  VES: "Bs ",
  EUR: "€",
};

export function MoneyAmount({
  value,
  currency = "USD",
  sign = "auto",
  className = "",
}: MoneyAmountProps) {
  const amount = Number.isFinite(value) ? value : 0;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    useGrouping: true,
  }).format(Math.abs(amount));
  const [whole, cents = "00"] = formatted.split(".");
  const prefix = sign === "negative" || (sign === "auto" && amount < 0)
    ? "−"
    : sign === "positive"
      ? "+"
      : "";
  const label = `${prefix}${currencyMark[currency]}${whole}.${cents}`;

  return (
    <span className={`money-amount ${className}`.trim()} aria-label={label}>
      <span className="money-major">{prefix}{currencyMark[currency]}{whole}</span>
      <span className="money-cents">.{cents}</span>
    </span>
  );
}
