import { create } from 'zustand';

export type DesktopRightTab = 'now-playing' | 'lyrics' | 'queue';
export type DesktopSidebarFilter = 'all' | 'playlists' | 'albums' | 'artists';

interface DesktopUiState {
  sidebarCollapsed: boolean;
  compactLibrary: boolean;
  sidebarFilter: DesktopSidebarFilter;
  sidebarSort: 'recent' | 'alpha';
  sidebarSearchOpen: boolean;
  sidebarSearchQuery: string;

  rightPanelOpen: boolean;
  rightPanelTab: DesktopRightTab;
  fullCanvasOpen: boolean;

  createPlaylistOpen: boolean;
  commandPaletteOpen: boolean;
  profileMenuOpen: boolean;
  appMenuOpen: boolean;

  desktopSearchQuery: string;
  hoveredHomeColor: string | null;
  volume: number;

  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  setCompactLibrary: (compact: boolean) => void;
  setSidebarFilter: (filter: DesktopSidebarFilter) => void;
  setSidebarSort: (sort: 'recent' | 'alpha') => void;
  setSidebarSearchOpen: (open: boolean) => void;
  setSidebarSearchQuery: (query: string) => void;

  setRightPanelOpen: (open: boolean) => void;
  toggleRightPanel: (tab?: DesktopRightTab) => void;
  setRightPanelTab: (tab: DesktopRightTab) => void;
  setFullCanvasOpen: (open: boolean) => void;
  toggleFullCanvas: () => void;

  setCreatePlaylistOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  setProfileMenuOpen: (open: boolean) => void;
  toggleProfileMenu: () => void;
  setAppMenuOpen: (open: boolean) => void;
  toggleAppMenu: () => void;
  closeTransientMenus: () => void;

  setDesktopSearchQuery: (query: string) => void;
  setHoveredHomeColor: (color: string | null) => void;
  setDesktopVolume: (volume: number) => void;
}

export const useDesktopUiStore = create<DesktopUiState>((set) => ({
  sidebarCollapsed: true,
  compactLibrary: false,
  sidebarFilter: 'all',
  sidebarSort: 'recent',
  sidebarSearchOpen: false,
  sidebarSearchQuery: '',

  rightPanelOpen: true,
  rightPanelTab: 'now-playing',
  fullCanvasOpen: false,

  createPlaylistOpen: false,
  commandPaletteOpen: false,
  profileMenuOpen: false,
  appMenuOpen: false,

  desktopSearchQuery: '',
  hoveredHomeColor: null,
  volume: 1,

  setSidebarCollapsed: (collapsed) =>
    set({ sidebarCollapsed: collapsed, sidebarSearchOpen: false }),
  toggleSidebarCollapsed: () =>
    set((state) => ({
      sidebarCollapsed: !state.sidebarCollapsed,
      sidebarSearchOpen: false,
    })),
  setCompactLibrary: (compact) => set({ compactLibrary: compact }),
  setSidebarFilter: (filter) => set({ sidebarFilter: filter }),
  setSidebarSort: (sort) => set({ sidebarSort: sort }),
  setSidebarSearchOpen: (open) =>
    set((state) => ({
      sidebarSearchOpen: open,
      sidebarSearchQuery: open ? state.sidebarSearchQuery : '',
    })),
  setSidebarSearchQuery: (query) => set({ sidebarSearchQuery: query }),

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
  setFullCanvasOpen: (open) => set({ fullCanvasOpen: open }),
  toggleFullCanvas: () => set((state) => ({ fullCanvasOpen: !state.fullCanvasOpen })),

  setCreatePlaylistOpen: (open) => set({ createPlaylistOpen: open }),
  setCommandPaletteOpen: (open) =>
    set({ commandPaletteOpen: open, profileMenuOpen: false, appMenuOpen: false }),
  toggleCommandPalette: () =>
    set((state) => ({
      commandPaletteOpen: !state.commandPaletteOpen,
      profileMenuOpen: false,
      appMenuOpen: false,
    })),
  setProfileMenuOpen: (open) =>
    set((state) => ({
      profileMenuOpen: open,
      appMenuOpen: open ? false : state.appMenuOpen,
    })),
  toggleProfileMenu: () =>
    set((state) => ({
      profileMenuOpen: !state.profileMenuOpen,
      appMenuOpen: false,
    })),
  setAppMenuOpen: (open) =>
    set((state) => ({
      appMenuOpen: open,
      profileMenuOpen: open ? false : state.profileMenuOpen,
    })),
  toggleAppMenu: () =>
    set((state) => ({
      appMenuOpen: !state.appMenuOpen,
      profileMenuOpen: false,
    })),
  closeTransientMenus: () => set({ profileMenuOpen: false, appMenuOpen: false }),

  setDesktopSearchQuery: (query) => set({ desktopSearchQuery: query }),
  setHoveredHomeColor: (color: string | null) => set({ hoveredHomeColor: color }),
  setDesktopVolume: (volume) =>
    set({ volume: Math.max(0, Math.min(1, volume)) }),
}));
