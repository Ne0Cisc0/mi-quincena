import { create } from "zustand";

export type DashboardView = "home" | "analytics";
export type NavigationDestination = DashboardView | "exchange" | "profile";
export type AnalyticsRange = "This Week" | "Month" | "Year";
export type DashboardFlow = "top-up" | "send" | "exchange";
export type DashboardCurrency = "USD" | "VES" | "EUR";

export interface DashboardTransaction {
  id: string;
  title: string;
  category: string;
  date: string;
  amount: number;
  currency: DashboardCurrency;
  direction: "income" | "expense" | "saving";
  usdAmount: number | null;
}

export interface DashboardAccount {
  id: string;
  name: string;
  type: string;
  currency: DashboardCurrency;
  balance: number | null;
  openingDate: string;
  rate?: number;
  accountSubtitle?: string;
  referenceText?: string;
  footerText?: string;
}

interface DashboardState {
  view: DashboardView;
  activeDestination: NavigationDestination;
  range: AnalyticsRange;
  activeCardIndex: number;
  activePointIndex: number | null;
  transactions: DashboardTransaction[];
  pendingFlow: DashboardFlow | null;
  setView: (view: DashboardView) => void;
  setActiveDestination: (destination: NavigationDestination) => void;
  setRange: (range: AnalyticsRange) => void;
  setActiveCardIndex: (index: number) => void;
  setActivePointIndex: (index: number | null) => void;
  setTransactions: (transactions: DashboardTransaction[]) => void;
  setPendingFlow: (flow: DashboardFlow | null) => void;
}

export const useDashboardStore = create<DashboardState>((set) => ({
  view: "home",
  activeDestination: "home",
  range: "Month",
  activeCardIndex: 0,
  activePointIndex: null,
  transactions: [],
  pendingFlow: null,
  setView: (view) => set({ view, activeDestination: view, activePointIndex: null }),
  setActiveDestination: (activeDestination) => set({ activeDestination }),
  setRange: (range) => set({ range, activePointIndex: null }),
  setActiveCardIndex: (activeCardIndex) => set({ activeCardIndex }),
  setActivePointIndex: (activePointIndex) => set({ activePointIndex }),
  setTransactions: (transactions) => set({ transactions }),
  setPendingFlow: (pendingFlow) => set({ pendingFlow }),
}));
