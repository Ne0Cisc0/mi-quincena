import { BookOpen, Car, HeartPulse, House, MoreHorizontal, ShoppingCart, Utensils } from "lucide-react";
import type { ChartCategory } from "./types";
import { MoneyAmount } from "./MoneyAmount";

interface OverviewSheetProps {
  categories: ChartCategory[];
}

const categoryIcons = [ShoppingCart, Car, Utensils, House, HeartPulse, BookOpen, MoreHorizontal];

export function OverviewSheet({ categories }: OverviewSheetProps) {
  const maxAmount = Math.max(1, ...categories.map((category) => category.amount));
  return (
    <section className="overview-sheet">
      <header className="sheet-heading overview-heading">
        <h2>Overview</h2>
      </header>
      {categories.length ? (
        <div className="overview-list">
          {categories.map((category, index) => {
            const Icon = categoryIcons[index % categoryIcons.length];
            const width = Math.max(3, (category.amount / maxAmount) * 100);
            return (
              <article className={`overview-item overview-item-${index % 3}`} key={category.name}>
                <span className="overview-category-icon"><Icon size={17} strokeWidth={1.75} aria-hidden="true" /></span>
                <div className="overview-category-copy">
                  <div className="overview-category-header">
                    <strong>{category.name}</strong>
                    <MoneyAmount value={category.amount} className="overview-category-amount" />
                  </div>
                  <div className="overview-progress"><span style={{ width: `${width}%` }} /></div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="overview-empty">No spending in this period yet.</p>
      )}
    </section>
  );
}
