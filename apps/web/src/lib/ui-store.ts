import { create } from 'zustand';

interface UiState {
  cartOpen: boolean;
  searchOpen: boolean;
  menuOpen: boolean;
  quickView: string | null;
  /** Opens one panel and closes the others, so two never stack. */
  show: (panel: 'cart' | 'search' | 'menu' | null) => void;
  view: (slug: string | null) => void;
}

/** Interface state only. Carts, sessions and everything else that matters live on the server. */
export const useUi = create<UiState>((set) => ({
  cartOpen: false,
  searchOpen: false,
  menuOpen: false,
  quickView: null,
  show: (panel) => set({ cartOpen: panel === 'cart', searchOpen: panel === 'search', menuOpen: panel === 'menu', quickView: null }),
  view: (slug) => set({ quickView: slug, cartOpen: false, searchOpen: false, menuOpen: false }),
}));
