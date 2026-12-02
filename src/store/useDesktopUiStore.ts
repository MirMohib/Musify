import { create } from 'zustand';

export type DesktopRightTab = 'now-playing' | 'lyrics' | 'queue';

interface DesktopUiState {
  rightPanelOpen: boolean;
  rightPanelTab: DesktopRightTab;
  sidebarFilter: 'all' | 'playlists' | 'artists';
  createPlaylistOpen: boolean;
  commandPaletteOpen: boolean;
  volume: number;

  setRightPanelOpen: (open: boolean) => void;
  toggleRightPanel: (tab?: DesktopRightTab) => void;
  setRightPanelTab: (tab: DesktopRightTab) => void;
  setSidebarFilter: (filter: 'all' | 'playlists' | 'artists') => void;
  setCreatePlaylistOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  setDesktopVolume: (volume: number) => void;
}

export const useDesktopUiStore = create<DesktopUiState>((set) => ({
  rightPanelOpen: true,
  rightPanelTab: 'now-playing',
  sidebarFilter: 'all',
  createPlaylistOpen: false,
  commandPaletteOpen: false,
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
  setSidebarFilter: (filter) => set({ sidebarFilter: filter }),
  setCreatePlaylistOpen: (open) => set({ createPlaylistOpen: open }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  toggleCommandPalette: () =>
    set((state) => ({ commandPaletteOpen: !state.commandPaletteOpen })),
  setDesktopVolume: (volume) =>
    set({ volume: Math.max(0, Math.min(1, volume)) }),
}));
