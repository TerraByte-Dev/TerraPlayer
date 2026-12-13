import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_VIZ, migrateViz, normalizeViz, type VizSettings } from '@/lib/viz-settings'

interface VizState extends VizSettings {
  update: (patch: Partial<VizSettings>) => void
  reset: () => void
}

export const useVizStore = create<VizState>()(
  persist(
    (set) => ({
      ...DEFAULT_VIZ,
      update: (patch) => set((state) => normalizeViz({ ...state, ...patch })),
      reset: () => set({ ...DEFAULT_VIZ }),
    }),
    {
      name: 'tplay-visualizer',
      version: 2,
      migrate: migrateViz,
      merge: (saved, current) => ({ ...current, ...normalizeViz(saved) }),
    }
  )
)

// Both windows can edit the scene. Listen even while fullscreen is closed in the main window.
window.addEventListener('storage', (e) => {
  if (e.key === 'tplay-visualizer') useVizStore.persist.rehydrate()
})
