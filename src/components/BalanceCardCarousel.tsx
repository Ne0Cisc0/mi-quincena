import { useRef, type UIEvent } from "react";
import { Wallet } from "lucide-react";
import { useDashboardStore, type DashboardAccount } from "../store/dashboardStore";
import { MoneyAmount } from "./MoneyAmount";

interface BalanceCardCarouselProps {
  accounts: DashboardAccount[];
}

function openedMonth(date: string): string {
  if (!date) return "LOCAL WALLET";
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return "LOCAL WALLET";
  return `OPENED ${new Intl.DateTimeFormat("en-US", { month: "2-digit", year: "2-digit" }).format(parsed)}`;
}

export function BalanceCardCarousel({ accounts }: BalanceCardCarouselProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const activeCardIndex = useDashboardStore((state) => state.activeCardIndex);
  const setActiveCardIndex = useDashboardStore((state) => state.setActiveCardIndex);
  const cards = accounts.length ? accounts : [{
    id: "local-wallet",
    name: "My wallet",
    type: "other",
    currency: "USD" as const,
    balance: 0,
    openingDate: "",
  }];

  function onScroll(event: UIEvent<HTMLDivElement>) {
    const track = event.currentTarget;
    const children = Array.from(track.children) as HTMLElement[];
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    children.forEach((card, index) => {
      const distance = Math.abs(card.offsetLeft - track.offsetLeft - track.scrollLeft);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });
    setActiveCardIndex(nearestIndex);
  }

  return (
    <section className="balance-carousel" aria-label="Account balances">
      <div
        ref={trackRef}
        className="balance-carousel-track"
        onScroll={onScroll}
        aria-label="Swipe to view your accounts"
      >
        {cards.map((account, index) => (
          <article
            className={`balance-card balance-card-tone-${index % 3}`}
            key={account.id}
            aria-label={`${account.name} balance`}
            aria-current={activeCardIndex === index ? "true" : undefined}
          >
            <div className="balance-card-top">
              <span className="balance-isotype" aria-hidden="true"><Wallet size={19} strokeWidth={1.75} /></span>
              <span className="balance-card-label">Balance</span>
              <span className="balance-account-name">{account.name}</span>
            </div>
            {account.accountSubtitle && <span className="balance-card-subtitle">{account.accountSubtitle}</span>}
            {account.balance === null
              ? <span className="balance-card-amount balance-card-amount-missing">—</span>
              : <MoneyAmount value={account.balance} currency={account.currency} className="balance-card-amount" />}
            <div className="balance-card-footer">
              <span className="account-reference">{account.referenceText || `WALLET REF · ${String(index + 1).padStart(4, "0")}`}</span>
              <span className="account-opened">{account.footerText || openedMonth(account.openingDate)}</span>
            </div>
            <span className="balance-card-orb" aria-hidden="true" />
          </article>
        ))}
      </div>
      {cards.length > 1 && (
        <div className="carousel-indicators" role="group" aria-label={`Account cards: ${activeCardIndex + 1} of ${cards.length}`}>
          {cards.map((account, index) => (
            <span className={index === activeCardIndex ? "carousel-indicator active" : "carousel-indicator"} key={account.id} />
          ))}
        </div>
      )}
    </section>
  );
}
