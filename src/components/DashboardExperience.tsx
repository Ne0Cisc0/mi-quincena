import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  CircleAlert,
  Cloud,
  CloudOff,
  CreditCard,
  PiggyBank,
  RefreshCw,
  Settings,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import {
  useDashboardStore,
  type AnalyticsRange,
  type DashboardAccount,
  type DashboardFlow,
  type DashboardTransaction,
} from "../store/dashboardStore";
import { BalanceCardCarousel } from "./BalanceCardCarousel";
import { BottomNav, type MainDestination } from "./BottomNav";
import { BudgetCard } from "./BudgetCard";
import { AnalyticsChart, type ChartPoint } from "./AnalyticsChart";
import { OverviewSheet } from "./OverviewSheet";
import { QuickActions } from "./QuickActions";
import { TransactionsSheet } from "./TransactionsSheet";
import type { ChartCategory } from "./types";

type LegacyView = "period" | "accounts" | "debts" | "goal";

interface DashboardExperienceProps {
  userName: string;
  userEmail?: string;
  avatarUrl?: string;
  accounts: DashboardAccount[];
  transactions: DashboardTransaction[];
  monthlyBudget: number;
  monthlySpent: number;
  legacyView: LegacyView | null;
  legacyContent?: ReactNode;
  syncStatus: string;
  cloudReady: boolean;
  bcvRates: { usd: number; eur: number; effectiveDate?: string } | null;
  bcvStatus: string;
  bcvError: string;
  p2pRateData: { rateVESPerUSDT: number; offerCount: number; fetchedAt: string; source: string } | null;
  p2pRateStatus: string;
  p2pRateError: string;
  storageIssue: string;
  manualRateActive: boolean;
  modalOpen: boolean;
  notice: string;
  onTopUp: () => void;
  onSend: () => void;
  onExchange: () => void;
  onSettings: () => void;
  onSync: () => void;
  onRefreshRates: () => void;
  onRefreshP2P: () => void;
  onSignOut: () => void;
  onLegacyView: (view: LegacyView) => void;
  onBackToHome: () => void;
  children?: ReactNode;
}

const ranges: AnalyticsRange[] = ["This Week", "Month", "Year"];

const categoryLabels: Record<string, string> = {
  Mercado: "Groceries",
  Transporte: "Transport",
  Hogar: "Home",
  Servicios: "Bills",
  Salud: "Health",
  Educación: "Education",
  Ocio: "Entertainment",
  Cashea: "Installments",
  Krece: "Installments",
  Deudas: "Debt payment",
  Familia: "Family",
  Otros: "Other",
};

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateLabel(date: Date, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-US", options).format(date);
}

function analyticsPoints(
  transactions: DashboardTransaction[],
  range: AnalyticsRange,
  now: Date,
): ChartPoint[] {
  if (range === "This Week") {
    const first = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    const mondayOffset = (first.getDay() + 6) % 7;
    first.setDate(first.getDate() - mondayOffset);
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(first);
      day.setDate(first.getDate() + index);
      const key = localDateKey(day);
      const value = transactions.reduce((sum, item) => (
        item.direction === "expense" && item.date === key ? sum + (item.usdAmount || 0) : sum
      ), 0);
      return { key, label: dateLabel(day, { weekday: "short" }), value };
    });
  }

  if (range === "Year") {
    return Array.from({ length: 12 }, (_, index) => {
      const month = new Date(now.getFullYear(), index, 1, 12);
      const prefix = `${now.getFullYear()}-${String(index + 1).padStart(2, "0")}`;
      const value = transactions.reduce((sum, item) => (
        item.direction === "expense" && item.date.startsWith(prefix) ? sum + (item.usdAmount || 0) : sum
      ), 0);
      return { key: prefix, label: dateLabel(month, { month: "short" }), value };
    });
  }

  const daysInMonth = now.getDate();
  return Array.from({ length: daysInMonth }, (_, index) => {
    const day = new Date(now.getFullYear(), now.getMonth(), index + 1, 12);
    const key = localDateKey(day);
    const value = transactions.reduce((sum, item) => (
      item.direction === "expense" && item.date === key ? sum + (item.usdAmount || 0) : sum
    ), 0);
    return { key, label: String(index + 1), value };
  });
}

function filteredTransactions(transactions: DashboardTransaction[], range: AnalyticsRange, now: Date) {
  let start: string;
  let end = localDateKey(now);
  if (range === "This Week") {
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    start = localDateKey(monday);
  } else if (range === "Year") {
    start = `${now.getFullYear()}-01-01`;
    end = `${now.getFullYear()}-12-31`;
  } else {
    start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  }
  return transactions.filter((item) => item.date >= start && item.date <= end);
}

function overviewCategories(transactions: DashboardTransaction[]): ChartCategory[] {
  const totals = new Map<string, number>();
  for (const transaction of transactions) {
    if (transaction.direction !== "expense" || transaction.usdAmount === null) continue;
    const name = categoryLabels[transaction.category] || transaction.category;
    totals.set(name, (totals.get(name) || 0) + transaction.usdAmount);
  }
  return [...totals.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((left, right) => right.amount - left.amount)
    .slice(0, 7);
}

function ProfileSheet({
  userName,
  userEmail,
  syncStatus,
  cloudReady,
  bcvRates,
  bcvStatus,
  bcvError,
  p2pRateData,
  p2pRateStatus,
  p2pRateError,
  storageIssue,
  manualRateActive,
  onClose,
  onSettings,
  onSync,
  onRefreshRates,
  onRefreshP2P,
  onSignOut,
  onAnalytics,
  onLegacyView,
}: {
  userName: string;
  userEmail?: string;
  syncStatus: string;
  cloudReady: boolean;
  bcvRates: DashboardExperienceProps["bcvRates"];
  bcvStatus: string;
  bcvError: string;
  p2pRateData: DashboardExperienceProps["p2pRateData"];
  p2pRateStatus: string;
  p2pRateError: string;
  storageIssue: string;
  manualRateActive: boolean;
  onClose: () => void;
  onSettings: () => void;
  onSync: () => void;
  onRefreshRates: () => void;
  onRefreshP2P: () => void;
  onSignOut: () => void;
  onAnalytics: () => void;
  onLegacyView: (view: LegacyView) => void;
}) {
  const syncCopy: Record<string, string> = {
    local: "Saved on this device",
    saving: "Syncing changes…",
    saved: "Synced",
    offline: "Offline · saved locally",
    error: "Sync needs attention",
    loading: "Connecting…",
  };
  const ratesCopy = bcvRates
    ? `USD ${new Intl.NumberFormat("es-VE", { maximumFractionDigits: 2 }).format(bcvRates.usd)} Bs · EUR ${new Intl.NumberFormat("es-VE", { maximumFractionDigits: 2 }).format(bcvRates.eur)} Bs`
    : bcvError || (bcvStatus === "loading" ? "Updating official rates…" : "Rates unavailable");
  const p2pStatusCopy: Record<string, string> = {
    fresh: "Live",
    cached: "Last cached rate",
    stale: "Using cached rate",
    loading: "Updating P2P offers…",
    error: "Rate unavailable",
  };
  const p2pRateCopy = p2pRateData
    ? `1 USDT ≈ Bs ${new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(p2pRateData.rateVESPerUSDT)}`
    : p2pRateError || p2pStatusCopy[p2pRateStatus] || "Rate unavailable";

  return (
    <div className="profile-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="profile-sheet" role="dialog" aria-modal="true" aria-label="Profile and finance tools">
        <div className="profile-sheet-grip" />
        <header className="profile-heading">
          <div>
            <span className="profile-kicker">PROFILE</span>
            <h2>{userName}</h2>
            <p>{userEmail || "Your private finance space"}</p>
          </div>
          <button type="button" className="profile-close" aria-label="Close profile" onClick={onClose}>
            <X size={20} strokeWidth={1.75} />
          </button>
        </header>

        <button type="button" className="profile-status-row" onClick={cloudReady ? onSync : undefined}>
          {cloudReady ? <Cloud size={18} strokeWidth={1.75} /> : <CloudOff size={18} strokeWidth={1.75} />}
          <span>{cloudReady ? syncCopy[syncStatus] || "Cloud sync" : "Saved on this device"}</span>
          {cloudReady && <RefreshCw size={15} strokeWidth={1.75} />}
        </button>

        <div className="profile-rate-row">
          <div>
            <span>BCV reference</span>
            <strong>{ratesCopy}</strong>
            {manualRateActive && <small>Manual backup rate is active</small>}
          </div>
          <button type="button" aria-label="Refresh BCV rates" onClick={onRefreshRates}>
            <RefreshCw size={16} strokeWidth={1.75} />
          </button>
        </div>
        <div className="profile-rate-row">
          <div>
            <span>Binance P2P · Buy USDT · {p2pStatusCopy[p2pRateStatus] || "Rate status"}</span>
            <strong>{p2pRateCopy}</strong>
            {p2pRateData && <small>{p2pRateData.offerCount} public offers · median price</small>}
          </div>
          <button type="button" aria-label="Refresh Binance P2P rate" onClick={onRefreshP2P}>
            <RefreshCw size={16} strokeWidth={1.75} />
          </button>
        </div>

        {storageIssue && (
          <div className="profile-warning" role="status">
            <CircleAlert size={17} strokeWidth={1.75} />
            <span>
              {storageIssue === "corrupt"
                ? "Local data needs attention. Open Settings & backup to export or recover a copy."
                : storageIssue === "write-failed"
                  ? "Changes could not be saved locally. Export a backup from Settings."
                  : "Local storage is unavailable. Changes may not persist after closing this page."}
            </span>
          </div>
        )}

        <div className="profile-section-title">Your finances</div>
        <div className="profile-tools-list">
          <button type="button" onClick={() => onLegacyView("period")}><CalendarDays size={18} strokeWidth={1.75} /><span>Quincena & fixed expenses</span><ChevronLeft className="profile-tool-arrow" size={16} /></button>
          <button type="button" onClick={() => onLegacyView("accounts")}><Wallet size={18} strokeWidth={1.75} /><span>Accounts & Binance</span><ChevronLeft className="profile-tool-arrow" size={16} /></button>
          <button type="button" onClick={() => onLegacyView("debts")}><CreditCard size={18} strokeWidth={1.75} /><span>Debts & Cashea</span><ChevronLeft className="profile-tool-arrow" size={16} /></button>
          <button type="button" onClick={() => onLegacyView("goal")}><PiggyBank size={18} strokeWidth={1.75} /><span>Savings goals</span><ChevronLeft className="profile-tool-arrow" size={16} /></button>
          <button type="button" onClick={onAnalytics}><BarChart3 size={18} strokeWidth={1.75} /><span>Analytics</span><ChevronLeft className="profile-tool-arrow" size={16} /></button>
          <button type="button" onClick={onSettings}><Settings size={18} strokeWidth={1.75} /><span>Settings & backup</span><ChevronLeft className="profile-tool-arrow" size={16} /></button>
        </div>
        <div className="profile-privacy"><ShieldCheck size={15} strokeWidth={1.75} /> Your budget stays private on this device and account.</div>
        {cloudReady && <button type="button" className="profile-signout" onClick={onSignOut}>Sign out</button>}
      </section>
    </div>
  );
}

export default function DashboardExperience(props: DashboardExperienceProps) {
  const {
    userName,
    userEmail,
    avatarUrl,
    accounts,
    transactions,
    monthlyBudget,
    monthlySpent,
    legacyView,
    legacyContent,
    syncStatus,
    cloudReady,
    bcvRates,
    bcvStatus,
    bcvError,
    p2pRateData,
    p2pRateStatus,
    p2pRateError,
    storageIssue,
    manualRateActive,
    modalOpen,
    notice,
    onTopUp,
    onSend,
    onExchange,
    onSettings,
    onSync,
    onRefreshRates,
    onRefreshP2P,
    onSignOut,
    onLegacyView,
    onBackToHome,
    children,
  } = props;
  const view = useDashboardStore((state) => state.view);
  const range = useDashboardStore((state) => state.range);
  const dashboardTransactions = useDashboardStore((state) => state.transactions);
  const pendingFlow = useDashboardStore((state) => state.pendingFlow);
  const setView = useDashboardStore((state) => state.setView);
  const setRange = useDashboardStore((state) => state.setRange);
  const setActiveDestination = useDashboardStore((state) => state.setActiveDestination);
  const setTransactions = useDashboardStore((state) => state.setTransactions);
  const setPendingFlow = useDashboardStore((state) => state.setPendingFlow);
  const [profileOpen, setProfileOpen] = useState(false);
  const now = useMemo(() => new Date(), []);

  useEffect(() => setTransactions(transactions), [transactions, setTransactions]);
  useEffect(() => {
    if (!profileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setProfileOpen(false);
        setActiveDestination(view);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [profileOpen, setActiveDestination, view]);
  useEffect(() => {
    if (!modalOpen && pendingFlow) {
      setPendingFlow(null);
      setActiveDestination(view);
    }
  }, [modalOpen, pendingFlow, setActiveDestination, setPendingFlow, view]);

  const points = useMemo(
    () => analyticsPoints(dashboardTransactions, range, now),
    [dashboardTransactions, range, now],
  );
  const periodTransactions = useMemo(
    () => filteredTransactions(dashboardTransactions, range, now),
    [dashboardTransactions, range, now],
  );
  const categories = useMemo(() => overviewCategories(periodTransactions), [periodTransactions]);
  const monthLabel = dateLabel(now, { month: "long", year: "numeric" });
  const initials = userName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || "").join("") || "U";
  const activeNav: MainDestination | null = legacyView || (view === "home" ? "home" : null);

  function startFlow(flow: DashboardFlow) {
    setProfileOpen(false);
    if (flow === "top-up") {
      setPendingFlow(flow);
      setView("home");
      setActiveDestination("home");
      onLegacyView("accounts");
      onTopUp();
      return;
    }
    setPendingFlow(flow);
    setActiveDestination(flow === "exchange" ? "exchange" : "home");
    if (flow === "send") onSend();
    else onExchange();
  }

  function navigate(destination: MainDestination) {
    if (destination === "home") {
      setProfileOpen(false);
      onBackToHome();
      setView("home");
      setActiveDestination("home");
      return;
    }
    setProfileOpen(false);
    setView("home");
    setActiveDestination("home");
    onLegacyView(destination);
  }

  function openLegacy(viewName: LegacyView) {
    setProfileOpen(false);
    setView("home");
    setActiveDestination("home");
    onLegacyView(viewName);
  }

  function openAnalytics() {
    setProfileOpen(false);
    onBackToHome();
    setView("analytics");
    setActiveDestination("home");
  }

  function openSettings() {
    setProfileOpen(false);
    onSettings();
  }

  function openProfile() {
    setActiveDestination("profile");
    setProfileOpen(true);
  }

  const content = legacyView ? (
    <div className="legacy-view">
      <button type="button" className="legacy-back" onClick={onBackToHome}>
        <ChevronLeft size={18} strokeWidth={1.75} /> Back to Home
      </button>
      {legacyContent}
    </div>
  ) : view === "home" ? (
    <div className="home-view">
      <header className="home-header">
        <h1><span>Hello,</span><strong>{userName}</strong></h1>
        <button type="button" className="profile-avatar" aria-label="Open profile" onClick={openProfile}>
          {avatarUrl ? <img src={avatarUrl} alt="" /> : <span>{initials}</span>}
        </button>
      </header>
      <BalanceCardCarousel accounts={accounts} />
      <QuickActions onFlow={startFlow} />
      <TransactionsSheet transactions={dashboardTransactions} today={now} />
    </div>
  ) : (
    <div className="analytics-view">
      <header className="analytics-header">
        <span className="analytics-calendar"><CalendarDays size={20} strokeWidth={1.75} /></span>
        <h1>Analytics</h1>
        <span className="analytics-header-spacer" aria-hidden="true" />
      </header>
      <div className="segmented-control" role="tablist" aria-label="Analytics period">
        {ranges.map((item) => (
          <button
            type="button"
            role="tab"
            aria-selected={range === item}
            className={range === item ? "segment is-selected" : "segment"}
            key={item}
            onClick={() => setRange(item)}
          >
            {item}
          </button>
        ))}
      </div>
      <AnalyticsChart points={points} />
      <BudgetCard month={monthLabel} budget={monthlyBudget} spent={monthlySpent} />
      <OverviewSheet categories={categories} />
    </div>
  );

  return (
    <div className="app-root min-h-dvh bg-oil">
      <div className="app-frame">
        <main className={legacyView ? "app-content has-legacy-view" : "app-content"}>
          {content}
        </main>
      </div>
      <BottomNav active={activeNav} onNavigate={navigate} />
      {profileOpen && (
        <ProfileSheet
          userName={userName}
          userEmail={userEmail}
          syncStatus={syncStatus}
          cloudReady={cloudReady}
          bcvRates={bcvRates}
          bcvStatus={bcvStatus}
          bcvError={bcvError}
          p2pRateData={p2pRateData}
          p2pRateStatus={p2pRateStatus}
          p2pRateError={p2pRateError}
          storageIssue={storageIssue}
          manualRateActive={manualRateActive}
          onClose={() => {
            setProfileOpen(false);
            setActiveDestination(view);
          }}
          onSettings={openSettings}
          onSync={onSync}
          onRefreshRates={onRefreshRates}
          onRefreshP2P={onRefreshP2P}
          onSignOut={onSignOut}
          onAnalytics={openAnalytics}
          onLegacyView={openLegacy}
        />
      )}
      {notice && <div className="app-toast" role="status">{notice}</div>}
      {children}
    </div>
  );
}
