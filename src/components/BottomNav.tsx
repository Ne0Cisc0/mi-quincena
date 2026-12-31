import { CalendarDays, CreditCard, House, PiggyBank, Wallet } from "lucide-react";

export type MainDestination = "home" | "period" | "accounts" | "debts" | "goal";

interface BottomNavProps {
  active: MainDestination | null;
  onNavigate: (destination: MainDestination) => void;
}

const destinations = [
  { id: "home", label: "Inicio", Icon: House },
  { id: "period", label: "Quincena", Icon: CalendarDays },
  { id: "accounts", label: "Cuentas", Icon: Wallet },
  { id: "debts", label: "Deudas", Icon: CreditCard },
  { id: "goal", label: "Metas", Icon: PiggyBank },
] as const;

export function BottomNav({ active, onNavigate }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Navegación principal">
      {destinations.map(({ id, label, Icon }) => (
        <button
          type="button"
          className={active === id ? "bottom-nav-item is-active" : "bottom-nav-item"}
          aria-current={active === id ? "page" : undefined}
          aria-label={label}
          key={id}
          onClick={() => onNavigate(id)}
        >
          <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
