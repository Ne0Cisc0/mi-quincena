import { ArrowDownLeft, ArrowUpRight, PiggyBank, ReceiptText } from "lucide-react";
import type { DashboardTransaction } from "../store/dashboardStore";
import { MoneyAmount } from "./MoneyAmount";

interface TransactionsSheetProps {
  transactions: DashboardTransaction[];
  today: Date;
}

const categoryNames: Record<string, string> = {
  Mercado: "Groceries",
  Transporte: "Transport",
  Hogar: "Home",
  Servicios: "Bills",
  Salud: "Health",
  Educación: "Education",
  Ocio: "Entertainment",
  Ahorro: "Savings",
  Cashea: "Installments",
  Deudas: "Debt payment",
  Familia: "Family",
  Otros: "Other",
};

function shortDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

function transactionIcon(transaction: DashboardTransaction) {
  if (transaction.direction === "income") return ArrowDownLeft;
  if (transaction.direction === "saving") return PiggyBank;
  return transaction.category === "Mercado" ? ReceiptText : ArrowUpRight;
}

export function TransactionsSheet({ transactions, today }: TransactionsSheetProps) {
  const latest = [...transactions]
    .sort((left, right) => right.date.localeCompare(left.date))
    .slice(0, 8);
  const todayLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(today);

  return (
    <section className="transactions-sheet">
      <header className="sheet-heading">
        <h2>Transactions</h2>
        <span>Today, {todayLabel}</span>
      </header>
      {latest.length ? (
        <div className="transaction-list">
          {latest.map((transaction) => {
            const Icon = transactionIcon(transaction);
            const category = categoryNames[transaction.category] || transaction.category;
            const isIncome = transaction.direction === "income";
            return (
              <article className="transaction-item" key={`${transaction.direction}-${transaction.id}`}>
                <span className={`transaction-item-icon transaction-icon-${transaction.direction}`}>
                  <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="transaction-item-copy">
                  <strong>{transaction.title}</strong>
                  <span>{category} <i aria-hidden="true">·</i> {shortDate(transaction.date)}</span>
                </div>
                <MoneyAmount
                  value={transaction.amount}
                  currency={transaction.currency}
                  sign={isIncome ? "positive" : "negative"}
                  className={`transaction-item-amount transaction-amount-${transaction.direction}`}
                />
              </article>
            );
          })}
        </div>
      ) : (
        <div className="transactions-empty">
          <ReceiptText size={20} strokeWidth={1.75} aria-hidden="true" />
          <p>No transactions yet</p>
        </div>
      )}
    </section>
  );
}
