import { MoneyAmount } from "./MoneyAmount";

interface BudgetCardProps {
  month: string;
  budget: number;
  spent: number;
}

export function BudgetCard({ month, budget, spent }: BudgetCardProps) {
  const left = budget - spent;
  return (
    <section className="budget-card" aria-label="Monthly budget summary">
      <div className="budget-card-period">
        <span>Monthly budget</span>
        <strong>{month}</strong>
      </div>
      <div className="budget-card-totals">
        <MoneyAmount value={spent} sign="negative" className="budget-spent" />
        <span className={left < 0 ? "budget-left budget-over" : "budget-left"}>
          <MoneyAmount value={left} className="budget-left-amount" /> left
        </span>
      </div>
    </section>
  );
}
