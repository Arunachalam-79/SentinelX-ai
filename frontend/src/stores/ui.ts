import { create } from "zustand";
import type { Severity } from "../types";

export interface Toast { id: number; title: string; body?: string; severity?: Severity; href?: string }
interface UiState {
  sidebarCollapsed: boolean; mobileNav: boolean; searchOpen: boolean; toasts: Toast[];
  toggleSidebar: () => void; setMobileNav: (v: boolean) => void; setSearch: (v: boolean) => void;
  toast: (t: Omit<Toast, "id">) => void; dismiss: (id: number) => void;
}
let n = 0;
export const useUi = create<UiState>((set, get) => ({
  sidebarCollapsed: false, mobileNav: false, searchOpen: false, toasts: [],
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileNav: (v) => set({ mobileNav: v }), setSearch: (v) => set({ searchOpen: v }),
  toast: (t) => { const id = ++n; set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] })); setTimeout(() => get().dismiss(id), 6500); },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));
