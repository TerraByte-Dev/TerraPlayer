import { ScenePreview } from './SceneCanvas'
import { useVizStore } from '@/store/visualizer'
import React, { useEffect, useLayoutEffect, useState, useCallback, useMemo, useRef } from 'react'
import { LocateFixed, Pencil, Search, Maximize2, ArrowUp, ArrowDown, ChevronUp, ChevronDown, Play, Pause, FolderPlus, Music, X, AlertCircle, ListPlus, ListEnd, FolderOpen, Tag, ListMusic, ListX, Trash2 } from 'lucide-react'
import { useLibraryStore } from '@/store/library'
import { usePlayerStore } from '@/store/player'
import { useContextMenuStore } from '@/store/contextMenu'
import { fmtDuration, hub } from '@/lib/ipc'
import type { Track } from '@/lib/ipc'
import VectorGridCover from './VectorGridCover'

// 'added' is backed by track.id — AUTOINCREMENT, never reused, so it's the one
// total and stable record of the order songs entered the library.
type SortKey = 'added' | 'title' | 'artist' | 'album' | 'duration' | 'playlist'

const ROW_HEIGHT = 42
const OVERSCAN = 8   // rows rendered outside viewport for smooth scrolling

const SORT_KEYS: SortKey[] = ['added', 'title', 'artist', 'album', 'duration', 'playlist']
const SORT_STORAGE_KEY = 'tp-track-sort'

// Remember the chosen sort across launches. "Order added" is only the default for
// someone who has never picked anything — otherwise every session would throw
// away the column they sorted by last time.
function readSort(): { key: SortKey; asc: boolean } {
  try {
    const raw = localStorage.getItem(SORT_STORAGE_KEY)
    if (raw) {
      const saved = JSON.parse(raw) as { key?: unknown; asc?: unknown }
      if (SORT_KEYS.includes(saved.key as SortKey) && typeof saved.asc === 'boolean') {
        return { key: saved.key as SortKey, asc: saved.asc }
      }
    }
  } catch { /* unreadable or malformed — fall back to the default */ }
  return { key: 'added', asc: true }
}

function writeSort(key: SortKey, asc: boolean): void {
  try { localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify({ key, asc })) } catch { /* non-fatal */ }
}

export default function TrackList() {
  const {
    sidebarView, visibleTracks, selectTrack, selectedTrackId,
    loading, folders, addFolder, addFolderByPath, error, lastSummary, clearError,
    openPanel, rightPanelOpen, panelMode, playlists, loadPlaylists, revealTrackId, clearReveal,
    tracks: storeTracks, tagEpoch,
  } = useLibraryStore()
  // Narrow selectors instead of a selector-less usePlayerStore() — the latter
  // subscribes to EVERY store change, so the audio element's ~4×/sec currentTime
  // tick would re-render (and re-reconcile every visible row of) the whole
  // virtualized list during playback. Actions are stable refs; currentId is a
  // primitive that only changes on a real track change.
  const playTrack = usePlayerStore((s) => s.playTrack)
  const isPlaying = usePlayerStore((s) => s.isPlaying)
  const setPlaying = usePlayerStore((s) => s.setPlaying)
  const addToUpNext = usePlayerStore((s) => s.addToUpNext)
  const playNext = usePlayerStore((s) => s.playNext)
  const currentId = usePlayerStore((s) => s.currentTrack()?.id ?? null)
  const { openMenu } = useContextMenuStore()

  // asyncTracks holds results for tag/playlist views (requires IPC)
  const [asyncTracks, setAsyncTracks] = useState<Track[]>([])
  const [sortKey, setSortKey] = useState<SortKey>(() => readSort().key)
  const [sortAsc, setSortAsc] = useState(() => readSort().asc)
  const [tagViewLoading, setTagViewLoading] = useState(false)
  const [musicSuggestion, setMusicSuggestion] = useState<{ path: string; exists: boolean } | null>(null)
  const [showReadErrors, setShowReadErrors] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  // Virtualizer state
  const scrollRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportH, setViewportH] = useState(600)

  // Also on window resize: a UI size (zoom) change alters the list's height in CSS px, and waiting for the
  // next scroll would leave blank rows below the rendered window.
  useLayoutEffect(() => {
    const measure = () => { if (scrollRef.current) setViewportH(scrollRef.current.clientHeight) }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  useEffect(() => {
    if (folders.length === 0) {
      hub.suggestMusicFolder().then(setMusicSuggestion).catch(() => {})
    }
  }, [folders.length])

  const request = useRef(0)
  const loadAsyncTracks = useCallback(async (quiet = false) => {
    const token = ++request.current
    if (!quiet) setTagViewLoading(sidebarView.kind !== 'all')
    try {
      const rows = sidebarView.kind === 'tag' ? await hub.getTracksForTag(sidebarView.tagId)
        : sidebarView.kind === 'playlist' ? await hub.getTracksForPlaylist(sidebarView.playlistId) : []
      if (token === request.current) setAsyncTracks(rows)
    } catch (error) {
      if (token === request.current) useLibraryStore.setState({ error: String(error) })
    } finally {
      if (token === request.current) setTagViewLoading(false)
    }
  }, [sidebarView])

  useEffect(() => {
    loadAsyncTracks()
    return () => { request.current++ }
  }, [loadAsyncTracks, storeTracks])

  useEffect(() => {
    if (tagEpoch && sidebarView.kind === 'tag') loadAsyncTracks(true)
  }, [tagEpoch])

  // Sorted + filtered — memoized to avoid recomputing on every player tick
  const filtered = useMemo(() => {
    const base: Track[] = sidebarView.kind === 'all' ? visibleTracks() : asyncTracks
    // The library scan already returns ascending IDs and in-place metadata edits
    // preserve that order. Keep a shared reference for the common unfiltered view.
    const sorted = sidebarView.kind === 'all' && sortKey === 'added' && sortAsc ? base : [...base].sort((a, b) => {
      if (sortKey === 'added') {
        return sortAsc ? a.id - b.id : b.id - a.id
      }
      if (sortKey === 'duration') {
        const av = Number(a.duration ?? 0)
        const bv = Number(b.duration ?? 0)
        return sortAsc ? av - bv : bv - av
      }
      const av = String(a[sortKey] ?? '')
      const bv = String(b[sortKey] ?? '')
      return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av)
    })
    if (!searchQuery.trim()) return sorted
    const q = searchQuery.trim().toLowerCase()
    return sorted.filter((t) =>
      (t.title || '').toLowerCase().includes(q) ||
      (t.artist || '').toLowerCase().includes(q) ||
      (t.album || '').toLowerCase().includes(q)
    )
  }, [sidebarView, asyncTracks, storeTracks, visibleTracks, sortKey, sortAsc, searchQuery])

  // Each song's place in line: its 1-based rank by id across the whole library.
  // Derived from the library rather than from the rendered slice, so the id column
  // keeps naming the same song under every sort and inside playlist and tag views.
  // It's a rank, not an identity — deleting a song renumbers the ones added after
  // it, which is what "position in line" should do.
  const addOrder = useMemo(() => {
    const order = new Map<number, number>()
    storeTracks.forEach((t, i) => order.set(t.id, i + 1))
    return order
  }, [storeTracks])

  // Bring a just-dropped song into view. Under the default add-order sort it lands
  // at the very end of the list, which for any real library is far off-screen —
  // without this the drop looks like it did nothing.
  useEffect(() => {
    if (revealTrackId == null) return
    // The list is showing its scanning/empty state — the scroll container isn't
    // mounted yet. Keep the request pending rather than burning it: `filtered`
    // changes when the scan lands, which re-runs this with a real element.
    const el = scrollRef.current
    if (!el) return
    const index = filtered.findIndex((t) => t.id === revealTrackId)
    if (index >= 0) {
      el.scrollTop = Math.max(0, index * ROW_HEIGHT - el.clientHeight / 2)
    }
    clearReveal()
  }, [revealTrackId, filtered, clearReveal])

  // Virtualizer derived values — computed each render, not state
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
  const endIdx = Math.min(
    filtered.length - 1,
    Math.ceil((scrollTop + viewportH) / ROW_HEIGHT) + OVERSCAN
  )
  const visibleRows = filtered.slice(startIdx, endIdx + 1)
  const topPad = startIdx * ROW_HEIGHT
  const bottomPad = Math.max(0, (filtered.length - 1 - endIdx) * ROW_HEIGHT)

  function handleScrollEvent(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget
    setScrollTop(el.scrollTop)
    if (el.clientHeight !== viewportH) setViewportH(el.clientHeight)
  }

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortAsc((v) => { writeSort(key, !v); return !v })
    } else {
      setSortKey(key)
      setSortAsc(true)
      writeSort(key, true)
    }
  }

  const SortIcon = ({ k }: { k: SortKey }) =>
    sortKey === k
      ? sortAsc
        ? <ChevronUp size={10} style={{ color: 'var(--accent)' }} />
        : <ChevronDown size={10} style={{ color: 'var(--accent)' }} />
      : null

  const viewTitle =
    sidebarView.kind === 'all'
      ? 'All tracks'
      : sidebarView.kind === 'playlist'
      ? sidebarView.name
      : sidebarView.tagName

  function handleRowClick(track: Track) {
    selectTrack(track.id)
  }

  function handleRowDoubleClick(track: Track) {
    selectTrack(track.id)
    playTrack(track, filtered)
  }

  function handleCoverClick(e: React.MouseEvent, track: Track) {
    e.stopPropagation()
    selectTrack(track.id)
    const isCurrent = currentId === track.id
    if (isCurrent) {
      setPlaying(!isPlaying)
    } else {
      playTrack(track, filtered)
    }
  }

  function handleContextMenu(e: React.MouseEvent, track: Track) {
    e.preventDefault()
    const playlistItems = playlists.map((playlist) => ({
      label: `Add to ${playlist.name}`,
      icon: <ListMusic size={12} />,
      onClick: async () => {
        await hub.addTrackToPlaylist(playlist.id, track.id)
        await loadPlaylists()
        if (sidebarView.kind === 'playlist' && sidebarView.playlistId === playlist.id) {
          loadAsyncTracks()
        }
      },
    }))
    const removeFromPlaylistItem = sidebarView.kind === 'playlist'
      ? [{
          label: 'Remove from this playlist',
          icon: <X size={12} />,
          danger: true,
          onClick: async () => {
            await hub.removeTrackFromPlaylist(sidebarView.playlistId, track.id)
            await loadPlaylists()
            loadAsyncTracks()
          },
        }]
      : []
    openMenu(e.clientX, e.clientY, [
      {
        label: 'Play',
        icon: <Play size={12} />,
        onClick: () => { selectTrack(track.id); playTrack(track, filtered) },
      },
      {
        label: 'Play next',
        icon: <ListPlus size={12} />,
        onClick: () => { playNext(track); openPanel('queue') },
      },
      {
        label: 'Add to queue',
        icon: <ListEnd size={12} />,
        onClick: () => { addToUpNext(track); openPanel('queue') },
      },
      {
        label: 'Add to playlist…',
        icon: <ListMusic size={12} />,
        onClick: () => openMenu(e.clientX, e.clientY, [
          { label: '← Back to track', onClick: () => handleContextMenu(e, track) },
          { separator: true },
          ...playlistItems,
          { label: 'New playlist…', icon: <ListPlus size={12} />, onClick: () => {
            selectTrack(track.id)
            requestAnimationFrame(() => {
              document.querySelector<HTMLButtonElement>('[data-add-playlist][aria-expanded=false]')?.click()
              requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[placeholder="new playlist..."]')?.focus())
            })
          } },
        ]),
      },
      ...(removeFromPlaylistItem.length > 0 ? [{ separator: true }, ...removeFromPlaylistItem] : []),
      { separator: true },
      {
        label: 'View / edit tags',
        icon: <Tag size={12} />,
        onClick: () => { selectTrack(track.id) },
      },
      {
        label: 'Reveal in folder',
        icon: <FolderOpen size={12} />,
        onClick: () => window.hub.revealInFolder(track.path),
      },
      { separator: true },
      // Only offered for songs no library folder covers. For a folder-covered
      // track this would be undone by the next scan — and the tags would already
      // be gone — so there the way out is to stop scanning the folder.
      ...(track.loose
        ? [{
            label: 'Remove from library',
            icon: <ListX size={12} />,
            onClick: () => useLibraryStore.getState().removeTrackFromLibrary(track.id),
          }]
        : []),
      {
        label: 'Delete song',
        icon: <Trash2 size={12} />,
        danger: true,
        onClick: () => useLibraryStore.getState().deleteTrack(track.id),
      },
    ])
  }

  if (loading || tagViewLoading) {
    return (
      <div className="flex-1 flex items-center justify-center font-term text-[14px]"
        style={{ color: 'rgb(var(--ink-rgb) / 0.55)' }}>
        scanning...
      </div>
    )
  }

  // Onboarding only when there is genuinely nothing here. Songs dropped in as
  // loose files register no folder, so gating on folders alone would hide a real
  // library behind the "add a folder" screen.
  if (folders.length === 0 && storeTracks.length === 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-8 text-center library-welcome">
        <div className="welcome-art"><BannerArt /></div>
        <div>
          <h1>Your music, offline.</h1>
          <p>Drop songs or a folder anywhere to start your library.</p>
        </div>
        <div className="flex flex-col items-center gap-2 w-full max-w-[220px]">
          <button
            onClick={addFolder}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 font-term text-[14px] tracking-[1px] transition-colors"
            style={{ border: '1px solid var(--accent)', color: 'var(--accent)', background: 'rgb(var(--accent-rgb) / 0.08)' }}
          >
            <FolderPlus size={14} />
            Choose folder
          </button>
          {musicSuggestion?.exists && (
            <button
              onClick={() => addFolderByPath(musicSuggestion.path)}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 font-term text-[14px] transition-colors"
              title={musicSuggestion.path}
              style={{
                border: '1px solid rgb(var(--accent-rgb) / 0.25)',
                color: 'rgb(var(--ink-rgb) / 0.55)',
                background: 'rgb(var(--accent-rgb) / 0.03)',
              }}
            >
              <Music size={14} />
              Use my Music folder
            </button>
          )}
        </div>
        {error && (
          <p className="font-term text-[13px] max-w-xs" style={{ color: '#FF3030' }}>{error}</p>
        )}
      </div>
    )
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden library-view">
      {error && (
        <div className="flex items-start gap-2 px-4 py-2.5 text-[12px]"
          style={{
            background: 'rgba(255,48,48,0.06)',
            borderBottom: '1px solid rgba(255,48,48,0.20)',
            color: '#FF3030',
          }}>
          <AlertCircle size={13} className="flex-shrink-0 mt-px" />
          <span className="flex-1 font-term">{error}</span>
          <button onClick={clearError} className="flex-shrink-0 hover:opacity-70 transition-opacity">
            <X size={12} />
          </button>
        </div>
      )}

      {!error && lastSummary && lastSummary.folders > 0 && lastSummary.scanned === 0 && (
        <div className="flex items-start gap-2 px-4 py-2.5 text-[12px]"
          style={{
            background: 'rgba(255,176,0,0.06)',
            borderBottom: '1px solid rgba(255,176,0,0.20)',
            color: '#FFB000',
          }}>
          <AlertCircle size={13} className="flex-shrink-0 mt-px" />
          <span className="font-term flex-1">
            no audio files found — supports{' '}
            <code className="font-mono" style={{ color: '#FFB000' }}>.mp3</code>
            {' '}and{' '}
            <code className="font-mono" style={{ color: '#FFB000' }}>.m4a</code>
          </span>
        </div>
      )}

      {lastSummary && lastSummary.errors.length > 0 && (
        <div className="px-4 py-2 text-[11px]"
          style={{ borderBottom: '1px solid rgb(var(--accent-rgb) / 0.06)', color: 'rgb(var(--ink-rgb) / 0.40)' }}>
          <button
            onClick={() => setShowReadErrors((v) => !v)}
            className="font-term hover:opacity-80 transition-opacity"
          >
            {lastSummary.errors.length} folder{lastSummary.errors.length > 1 ? 's' : ''} couldn't be read
            {showReadErrors ? ' ▴' : ' ▾'}
          </button>
          {showReadErrors && (
            <ul className="mt-1 space-y-0.5 pl-2">
              {lastSummary.errors.map((e, i) => (
                <li key={i} className="font-term truncate" style={{ color: 'rgb(var(--ink-rgb) / 0.25)' }} title={e}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <header className="library-banner">
        <div className="library-summary">
          <span>{sidebarView.kind === 'all' ? 'Library' : sidebarView.kind} / {filtered.length} {filtered.length === 1 ? 'track' : 'tracks'}</span>
          <h1 title={viewTitle}>{viewTitle}</h1>
          <div className="library-actions">
            <button disabled={!filtered.length} onClick={() => playTrack(filtered[0], filtered)}>
              <Play size={13} fill="currentColor" /> {searchQuery ? 'Play results' : 'Play all'}
            </button>
            <button onClick={addFolder} title="Add folder"><FolderPlus size={15} /><span>Add folder</span></button>
          </div>
        </div>
        <button className="scene-launch" title="Open fullscreen visualizer" onClick={async () => {
          await window.hub.setMainFullscreen(true)
          usePlayerStore.getState().setVizFullscreen(true)
        }}>
          <BannerArt />
          <span><Maximize2 size={13} /> Visualizer</span>
        </button>
      </header>
      <div className="library-toolbar">
        <label>
          <Search size={15} />
          <input type="search" placeholder="Search tracks, artists, albums" aria-label="Search tracks, artists, albums"
            value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
        </label>
        {selectedTrackId !== null && !(rightPanelOpen && panelMode === 'metadata') && (
          <button title="Edit metadata & tags" aria-label="Edit metadata & tags" onClick={() => openPanel('metadata')}>
            <Pencil size={13} /><span>Edit track</span>
          </button>
        )}
        {currentId != null && <button title="Locate playing track" aria-label="Locate playing track" onClick={() => {
          setSearchQuery('')
          useLibraryStore.setState({ sidebarView: { kind: 'all' }, revealTrackId: currentId })
        }}><LocateFixed size={15} /></button>}
        <button title="Reverse sort order" onClick={() => handleSort(sortKey)}>
          <span>{sortKey === 'added' ? 'Order added' : sortKey === 'playlist' ? 'Path' : sortKey}</span>
          {sortAsc ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
        </button>
      </div>

      {/* Column headers */}
      <div
        className="library-columns select-none flex-shrink-0"
        style={{
          background: 'rgb(var(--accent-rgb) / 0.03)',
          borderBottom: '1px solid rgb(var(--accent-rgb) / 0.18)',
        }}
      >
        <button
          onClick={() => handleSort('added')}
          className="flex items-center gap-1 font-mono text-[9px] tracking-[1.5px] uppercase text-left transition-opacity hover:opacity-80"
          style={{ color: 'var(--accent2)' }}
          title="Order added"
        >
          id <SortIcon k="added" />
        </button>
        <span />
        {(['title', 'artist', 'album'] as SortKey[]).map((k) => (
          <button
            key={k}
            onClick={() => handleSort(k)}
            className="flex items-center gap-1 font-mono text-[9px] tracking-[1.5px] uppercase text-left transition-opacity hover:opacity-80"
            style={{ color: 'var(--accent2)' }}
          >
            {k} <SortIcon k={k} />
          </button>
        ))}
        <button
          onClick={() => handleSort('playlist')}
          className="flex items-center gap-1 font-mono text-[9px] tracking-[1.5px] uppercase text-left"
          style={{ color: 'var(--accent2)' }}
        >
          path <SortIcon k="playlist" />
        </button>
        <button
          onClick={() => handleSort('duration')}
          className="flex items-center justify-end gap-1 font-mono text-[9px] tracking-[1.5px] uppercase"
          style={{ color: 'var(--accent2)' }}
        >
          <SortIcon k="duration" /> dur
        </button>
      </div>

      {/* Virtualized track list */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto" onScroll={handleScrollEvent}>
        {filtered.length === 0 && (
          <div className="flex items-center justify-center h-32 font-term text-[14px]"
            style={{ color: 'rgb(var(--ink-rgb) / 0.30)' }}>
            no tracks found
          </div>
        )}

        {/* Top spacer */}
        {topPad > 0 && <div style={{ height: topPad }} />}

        {visibleRows.map((track, relIdx) => {
          const idx = startIdx + relIdx
          const isCurrentTrack = currentId === track.id
          const isSelected = selectedTrackId === track.id
          // Falls back to the row number for tracks the library view hasn't loaded
          // (tag/playlist results fetched before the first scan lands).
          const slot = addOrder.get(track.id) ?? idx + 1

          return (
            <div
              key={track.id}
              onClick={() => handleRowClick(track)}
              onDoubleClick={() => handleRowDoubleClick(track)}
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === 'Enter') handleRowDoubleClick(track)
              }}
              onContextMenu={(e) => handleContextMenu(e, track)}
              className="library-row cursor-pointer select-none transition-colors group"
              style={{
                height: ROW_HEIGHT,
                borderLeft: isSelected || isCurrentTrack ? '2px solid var(--accent)' : '2px solid transparent',
                background: isSelected
                  ? 'rgb(var(--accent-rgb) / 0.15)'
                  : isCurrentTrack
                  ? 'rgb(var(--accent-rgb) / 0.08)'
                  : undefined,
              }}
            >
              {/* ID / play indicator */}
              <span style={{ color: isCurrentTrack ? 'var(--accent)' : undefined }}>
                {isCurrentTrack ? <i aria-label={isPlaying ? 'Playing' : 'Paused'} className={isPlaying ? 'tape-level running' : 'tape-level'}><b /><b /><b /><b /></i> : String(slot).padStart(4, '0')}
              </span>

              {/* Cover */}
              <div className="relative cursor-pointer w-[30px]" onClick={(e) => handleCoverClick(e, track)} onDoubleClick={e => e.stopPropagation()}>
                <VectorGridCover src={track.coverUrl} label={`A:${String(track.id).padStart(3, '0')}`} size={30} />
                <div
                  className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                    isCurrentTrack ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                  style={{ background: 'rgba(0,0,0,0.5)' }}
                >
                  {isCurrentTrack && isPlaying
                    ? <Pause size={10} className="fill-current" style={{ color: '#fff' }} />
                    : <Play size={10} className="fill-current" style={{ color: '#fff' }} />
                  }
                </div>
              </div>

              {/* Title */}
              <span
                className="truncate"
                style={{ color: isCurrentTrack ? 'var(--accent)' : '#eee8d9' }}
                title={track.title || undefined}
              >
                {track.title || '—'}
              </span>

              {/* Artist */}
              <span className="truncate" title={track.artist || undefined}>
                {track.artist || '—'}
              </span>

              {/* Album */}
              <span className="truncate" title={track.album || undefined}>
                {track.album || '—'}
              </span>

              {/* Path */}
              <span className="truncate" title={`./${track.playlist || ''}`}>
                ./{track.playlist || ''}
              </span>

              {/* Duration */}
              <span
                className="font-term text-[12px] text-right tabular-nums"
                style={{ color: isCurrentTrack ? 'var(--accent)' : undefined }}
              >
                {fmtDuration(track.duration)}
              </span>
            </div>
          )
        })}

        {/* Bottom spacer */}
        {bottomPad > 0 && <div style={{ height: bottomPad }} />}
      </div>
    </div>
  )
}

function BannerArt() {
  const scene = useVizStore(s => s.scene)
  const color = useVizStore(s => s.color)
  const hidden = usePlayerStore(s => s.vizFullscreen)
  return hidden ? null : <ScenePreview scene={scene} color={color} large />
}
