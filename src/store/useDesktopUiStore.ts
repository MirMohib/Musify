import { create } from 'zustand';

export type DesktopRightTab = 'lyrics' | 'queue';

interface DesktopUiState {
  rightPanelOpen: boolean;
  rightPanelTab: DesktopRightTab;
  coverExpanded: boolean;
  createPlaylistOpen: boolean;
  searchInputFocusedNonce: number;
  volume: number;

  setRightPanelOpen: (open: boolean) => void;
  toggleRightPanel: (tab?: DesktopRightTab) => void;
  setRightPanelTab: (tab: DesktopRightTab) => void;
  toggleCoverExpanded: () => void;
  setCreatePlaylistOpen: (open: boolean) => void;
  requestSearchFocus: () => void;
  setDesktopVolume: (volume: number) => void;
}

export const useDesktopUiStore = create<DesktopUiState>((set) => ({
  rightPanelOpen: true,
  rightPanelTab: 'lyrics',
  coverExpanded: true,
  createPlaylistOpen: false,
  searchInputFocusedNonce: 0,
  volume: 1,

  setRightPanelOpen: (open) => set({ rightPanelOpen: open }),
  toggleRightPanel: (tab) =>
    set((state) => {
      if (tab && state.rightPanelOpen && state.rightPanelTab !== tab) {
        return { rightPanelTab: tab };
      }
      if (tab && !state.rightPanelOpen) {
        return { rightPanelOpen: true, rightPanelTab: tab };
      }
      return { rightPanelOpen: !state.rightPanelOpen };
    }),
  setRightPanelTab: (tab) => set({ rightPanelTab: tab, rightPanelOpen: true }),
  toggleCoverExpanded: () => set((state) => ({ coverExpanded: !state.coverExpanded })),
  setCreatePlaylistOpen: (open) => set({ createPlaylistOpen: open }),
  requestSearchFocus: () =>
    set((state) => ({ searchInputFocusedNonce: state.searchInputFocusedNonce + 1 })),
  setDesktopVolume: (volume) =>
    set({ volume: Math.max(0, Math.min(1, volume)) }),
}));
