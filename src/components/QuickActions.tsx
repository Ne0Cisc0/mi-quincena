import { ArrowDownToLine, ArrowLeftRight, Send } from "lucide-react";
import type { DashboardFlow } from "../store/dashboardStore";

interface QuickActionsProps {
  onFlow: (flow: DashboardFlow) => void;
}

const actions = [
  { flow: "top-up", label: "Ingreso", Icon: ArrowDownToLine, tone: "topup" },
  { flow: "send", label: "Egreso", Icon: Send, tone: "send" },
  { flow: "exchange", label: "Transferir", Icon: ArrowLeftRight, tone: "exchange" },
] as const;

export function QuickActions({ onFlow }: QuickActionsProps) {
  return (
    <section className="quick-actions" aria-label="Quick actions">
      {actions.map(({ flow, label, Icon, tone }) => (
        <button
          type="button"
          className={`quick-action quick-action-${tone}`}
          key={flow}
          onClick={() => onFlow(flow)}
        >
          <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </section>
  );
}
