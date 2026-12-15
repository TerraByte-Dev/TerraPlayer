import { create } from 'zustand'
import type { Track, PlaylistSummary, Tag, LibraryFolder, ScanSummary } from '@/lib/ipc'
import { hub } from '@/lib/ipc'
import { describeDrop } from '@/lib/library-core'
import { usePlayerStore } from './player'

// Preserve occurrence identity across both queue orders, including duplicates.
function syncQueuedMetadata(tracks: Track[]) {
  const state = usePlayerStore.getState()
  if (!state.queue.length && !state.upNext.length) return
  const fresh = new Map(tracks.map(t => [t.id, t]))
  const replacements = new Map<Track, Track>()
  function refresh(t: Track) {
    const match = fresh.get(t.id)
    if (!match || match.path !== t.path) return t
    if (!replacements.has(t)) replacements.set(t, { ...t, ...match })
    return replacements.get(t)!
  }
  usePlayerStore.setState({
    queue: state.queue.map(refresh), shuffledQueue: state.shuffledQueue.map(refresh),
    upNext: state.upNext.map(refresh),
  })
}

export type SidebarView =
  | { kind: 'all' }
  | { kind: 'playlist'; playlistId: number; name: string }
  | { kind: 'tag'; tagId: number; tagName: string }

interface LibraryState {
  tracks: Track[]
  playlists: PlaylistSummary[]
  tags: Tag[]
  folders: LibraryFolder[]
  loading: boolean
  error: string | null
  lastSummary: ScanSummary | null
  sidebarView: SidebarView
  selectedTrackId: number | null
  /** Track the list should scroll into view once, then clear — set after a drop. */
  revealTrackId: number | null
  rightPanelOpen: boolean
  panelMode: 'metadata' | 'queue' | 'downloader'
  driveBytes: number
  /** Bumped when a single tag membership changes outside TagPanel (swipe mode), so tag views refetch. */
  tagEpoch: number

  load: () => Promise<void>
  refreshTrack: (path: string) => Promise<void>
  loadPlaylists: () => Promise<void>
  loadTags: () => Promise<void>
  renamePlaylist: (id: number, name: string) => Promise<void>
  renameTag: (id: number, name: string) => Promise<void>
  addFolder: () => Promise<void>
  addFolderByPath: (path: string) => Promise<void>
  addPaths: (paths: string[]) => Promise<void>
  clearReveal: () => void
  bumpTagEpoch: () => void
  removeFolder: (path: string, keepTracks: boolean) => Promise<void>
  removeTrackFromLibrary: (id: number) => Promise<void>
  deleteTrack: (id: number) => Promise<void>
  clearError: () => void
  setSidebarView: (v: SidebarView) => void
  selectTrack: (id: number | null) => void
  toggleRightPanel: () => void
  openPanel: (mode: 'metadata' | 'queue' | 'downloader') => void
  closeDownloaderPanel: () => void
  visibleTracks: () => Track[]
  selectedTrack: () => Track | null
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  tracks: [],
  playlists: [],
  tags: [],
  folders: [],
  loading: false,
  error: null,
  lastSummary: null,
  sidebarView: { kind: 'all' },
  selectedTrackId: null,
  revealTrackId: null,
  rightPanelOpen: false,
  panelMode: 'metadata' as 'metadata' | 'queue' | 'downloader',
  driveBytes: 0,
  tagEpoch: 0,

  load: async () => {
    set({ loading: true, error: null })
    try {
      // scanLibrary must finish first — it may insert into library_folders on first run,
      // and listFolders run in parallel would read before that insert completes.
      const { playlists, tracks, summary, totalBytes } = await hub.scanLibrary()
      const [tags, folders] = await Promise.all([
        hub.listTags(),
        hub.listFolders(),
      ])
      syncQueuedMetadata(tracks)
      // Drop a stale selection if its track no longer exists, so tag edits can't
      // land on a different song that may have inherited a reused row.
      const { selectedTrackId } = get()
      const stillExists = selectedTrackId != null && tracks.some((t) => t.id === selectedTrackId)
      set({
        playlists, tracks, tags, folders, loading: false, lastSummary: summary, driveBytes: totalBytes,
        selectedTrackId: stillExists ? selectedTrackId : null,
      })
    } catch (e) {
      set({ loading: false, error: String(e) })
    }
  },

  refreshTrack: async (path: string) => {
    const updated = await hub.refreshTrack(path)
    if (!updated) return
    syncQueuedMetadata([updated])
    set((s) => ({
      tracks: s.tracks.map((t) => (t.path === path ? updated : t)),
    }))
  },

  loadTags: async () => {
    const tags = await hub.listTags()
    set({ tags })
  },

  loadPlaylists: async () => {
    const playlists = await hub.listPlaylists()
    set({ playlists })
  },

  // Rename throws (rejects) on an empty/duplicate name — the DB guards too — so
  // callers can surface the message inline. On success we refresh the sidebar
  // list and patch the active view so its header retitles to the new name.
  renamePlaylist: async (id, name) => {
    const updated = await hub.renamePlaylist(id, name)
    await get().loadPlaylists()
    const { sidebarView } = get()
    if (sidebarView.kind === 'playlist' && sidebarView.playlistId === id) {
      set({ sidebarView: { ...sidebarView, name: updated.name } })
    }
  },

  renameTag: async (id, name) => {
    const updated = await hub.renameTag(id, name)
    await get().loadTags()
    const { sidebarView } = get()
    if (sidebarView.kind === 'tag' && sidebarView.tagId === id) {
      set({ sidebarView: { ...sidebarView, tagName: updated.name } })
    }
  },

  addFolder: async () => {
    const picked = await hub.pickFolder()
    if (!picked) return
    await get().addFolderByPath(picked)
  },

  addFolderByPath: async (path: string) => {
    set({ error: null })
    try {
      await hub.addFolder(path)
      await get().load()
    } catch (e) {
      set({ error: String(e), loading: false })
    }
  },

  // Whatever was dropped on the window: folders become scan roots, loose audio
  // files are indexed on their own. Reading metadata takes real time, so show the
  // scanning state up front — it's also what disables the rescan buttons that
  // would otherwise start a competing scan mid-drop.
  addPaths: async (paths: string[]) => {
    set({ error: null, loading: true })
    try {
      const res = await hub.addPaths(paths)
      await get().load()
      // Point at the song either way: a drop whose file was already indexed is
      // still answered by scrolling to it, rather than looking like a no-op.
      // Compared loosely: the shell hands back a path whose drive-letter case and
      // separators needn't match the one the walk recorded. Same normalization as
      // main's isPathUnderAnyFolder, trailing separator included — the two must
      // agree about whether they're looking at the same file.
      const key = (p: string) => p.replace(/[\\/]+/g, '/').replace(/\/+$/, '').toLowerCase()
      const landed = res.revealPath
        ? get().tracks.find((t) => key(t.path) === key(res.revealPath!))
        : undefined
      if (landed) {
        // Back to all-tracks first: a loose file joins no playlist or tag, so
        // revealing it from inside one of those views would find nothing.
        set({ sidebarView: { kind: 'all' }, selectedTrackId: landed.id, revealTrackId: landed.id })
      }
      // Say what was turned away, whether or not something else landed —
      // otherwise a folder that registers fine hides the .flac dropped with it.
      const note = describeDrop(res, !!landed)
      if (note) set({ error: note })
    } catch (e) {
      set({ error: String(e) })
    } finally {
      set({ loading: false })
    }
  },

  clearReveal: () => set({ revealTrackId: null }),
  bumpTagEpoch: () => set((s) => ({ tagEpoch: s.tagEpoch + 1 })),

  removeFolder: async (path: string, keepTracks: boolean) => {
    try {
      await hub.removeFolder(path, keepTracks)
      await get().load()
    } catch (e) {
      set({ error: String(e), loading: false })
    }
  },

  // Take a song out of the library, leaving the file alone. Main refuses this for
  // anything a library folder still covers, since the next scan would just walk
  // it back in — surface that reason rather than looking like nothing happened.
  removeTrackFromLibrary: async (id: number) => {
    // Ask first, then purge. Purging up front would strip the song from the queue
    // even when main cancels or refuses, leaving playback edited for an action
    // that never happened.
    try {
      const res = await hub.removeTrackFromLibrary(id)
      if (res.cancelled) return
      if (!res.ok) {
        set({ error: res.reason ?? 'Could not remove that song.' })
        return
      }
      usePlayerStore.getState().purgeTrack(id)
      set((s) => ({
        tracks: s.tracks.filter((t) => t.id !== id),
        selectedTrackId: s.selectedTrackId === id ? null : s.selectedTrackId,
      }))
      get().loadPlaylists()
    } catch (e) {
      set({ error: String(e) })
    }
  },

  deleteTrack: async (id: number) => {
    // Purge from the player first (esp. if it's now-playing) so the <audio> src
    // changes and the file handle is released before main trashes it.
    usePlayerStore.getState().purgeTrack(id)
    const res = await hub.deleteTrack(id)
    if (res.cancelled) return
    if (res.ok) {
      set((s) => ({
        tracks: s.tracks.filter((t) => t.id !== id),
        selectedTrackId: s.selectedTrackId === id ? null : s.selectedTrackId,
      }))
      // Cascade removed playlist memberships — refresh the counts/views.
      get().loadPlaylists()
    } else {
      set({ error: res.reason ?? 'Could not delete the song.' })
    }
  },

  clearError: () => set({ error: null }),

  setSidebarView: (v) => set({ sidebarView: v }),
  selectTrack: (id) => set(id === null ? { selectedTrackId: null } : { selectedTrackId: id, rightPanelOpen: true, panelMode: 'metadata' }),
  toggleRightPanel: () => set((s) => ({ rightPanelOpen: !s.rightPanelOpen, panelMode: 'metadata' })),
  openPanel: (mode) => set({ rightPanelOpen: true, panelMode: mode }),
  closeDownloaderPanel: () => set((s) => (s.panelMode === 'downloader' ? { rightPanelOpen: false } : {})),

  visibleTracks: () => {
    const { sidebarView, tracks } = get()
    if (sidebarView.kind === 'all') return tracks
    return []
  },

  selectedTrack: () => {
    const { selectedTrackId, tracks } = get()
    return tracks.find((t) => t.id === selectedTrackId) ?? null
  },
}))
