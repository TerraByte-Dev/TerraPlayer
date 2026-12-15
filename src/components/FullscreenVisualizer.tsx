import React, { useEffect, useRef, useState } from 'react'
import { ListMusic, Pause, Play, SkipBack, SkipForward, SlidersHorizontal, Volume2, VolumeX, X } from 'lucide-react'
import { useVizStore } from '@/store/visualizer'
import { applyTheme } from '@/lib/theme'
import { SCENES } from '@/lib/viz-settings'
import type { Profile } from '@/lib/viz-audio'
import { usePlayerStore } from '@/store/player'
import { fmtDuration } from '@/lib/ipc'
import type { PlaybackSnapshot, QueueSnapshotTrack, VisualizerCommand } from '@/lib/ipc'
import VectorGridCover from './VectorGridCover'
import { SceneCanvas } from './SceneCanvas'
import SceneControls from './SceneControls'
import '@/styles/visualizer.css'

interface Props {
  source?: 'analyser' | 'ipc'
  onClose?: () => void
}

const EMPTY_QUEUE = { nowPlaying: null, upNext: [], comingUp: [] }

export default function FullscreenVisualizer({ source = 'analyser', onClose }: Props) {
  const [panel, setPanel] = useState<'settings' | 'queue' | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [awake, setAwake] = useState(true)
  const hide = useRef<number>()
  const root = useRef<HTMLDivElement>(null)
  const scene = useVizStore(s => s.scene)
  const follow = useVizStore(s => s.follow)
  const active = follow && profile ? profile.scene : scene
  const [ipcPlayback, setIpcPlayback] = useState<PlaybackSnapshot>({
    isPlaying: false, title: '', artist: '', coverUrl: null,
    currentTime: 0, duration: 0, volume: 0.8, queue: EMPTY_QUEUE,
  })
  const currentTrack = usePlayerStore((s) => s.currentTrack())
  const localPlaying = usePlayerStore((s) => s.isPlaying)
  const localCurrentTime = usePlayerStore((s) => s.currentTime)
  const localDuration = usePlayerStore((s) => s.duration)
  const localVolume = usePlayerStore((s) => s.volume)
  const localUpNext = usePlayerStore((s) => s.upNext)
  const localQueueIndex = usePlayerStore((s) => s.queueIndex)
  const localActiveQueue = usePlayerStore((s) => s.activeQueue())
  const toQueueTrack = (item: typeof localActiveQueue[number]): QueueSnapshotTrack => ({
    id: item.id, title: item.title, artist: item.artist,
    duration: item.duration, coverUrl: item.coverUrl,
  })

  const playback: PlaybackSnapshot = source === 'ipc'
    ? ipcPlayback
    : {
        isPlaying: localPlaying,
        title: currentTrack?.title ?? '',
        artist: currentTrack?.artist ?? '',
        coverUrl: currentTrack?.coverUrl ?? null,
        currentTime: localCurrentTime,
        duration: localDuration,
        volume: localVolume,
        queue: {
          nowPlaying: currentTrack ? toQueueTrack(currentTrack) : null,
          upNext: localUpNext.slice(0, 24).map(toQueueTrack),
          comingUp: localActiveQueue.slice(localQueueIndex + 1, localQueueIndex + 25).map(toQueueTrack),
        },
      }

  useEffect(() => {
    if (source !== 'ipc') return
    const off = window.hub.onPlaybackState(state => setIpcPlayback({
      ...state,
      volume: Number.isFinite(state.volume) ? state.volume : 0.8,
      queue: state.queue ?? EMPTY_QUEUE,
    }))
    window.hub.sendVisualizerCommand({ type: 'requestState' })
    const offTheme = window.hub.onThemeChange(id => applyTheme(id))
    return () => { off(); offTheme() }
  }, [source])

  function exit() {
    if (onClose) onClose()
    else window.hub.closeVisualizerPopout()
  }
  const held = useRef(false)
  const restoreVolume = useRef(.8)
  function wake() {
    setAwake(true)
    window.clearTimeout(hide.current)
    if (held.current) return
    hide.current = window.setTimeout(() => {
      root.current?.focus({ preventScroll: true })
      setPanel(null)
      setAwake(false)
    }, panel ? 9000 : 3000)
  }
  useEffect(() => {
    root.current?.focus()
    const release = () => {
      if (held.current) { held.current = false; wake() }
    }
    window.addEventListener('blur', release)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('blur', release)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [panel])
  useEffect(() => {
    if (awake) wake()
    return () => window.clearTimeout(hide.current)
  }, [panel, awake])

  function handleKey(e: React.KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    wake()
    if (e.key === 'Tab') {
      const controls = root.current!.querySelectorAll<HTMLElement>('button:enabled, input:enabled')
      const first = controls[0], last = controls[controls.length - 1]
      if (e.shiftKey && (e.target === first || e.target === root.current)) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && e.target === last) {
        e.preventDefault()
        first?.focus()
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (e.repeat) return
      if (panel) setPanel(null)
      else exit()
    } else if (e.key.toLowerCase() === 'v') {
      if (e.repeat) return
      setPanel(panel === 'settings' ? null : 'settings')
    } else if (/^[0-9]$/.test(e.key)) {
      useVizStore.getState().update({ scene: SCENES[(Number(e.key) + 9) % 10], follow: false })
    } else if ((e.target as HTMLElement).closest('input,button')) {
      if (e.key === ' ') e.stopPropagation()
    } else if (source === 'ipc' && e.key === ' ') {
      e.preventDefault()
      runCommand({ type: 'toggle' })
    }
  }

  function runCommand(command: VisualizerCommand) {
    window.hub.sendVisualizerCommand(command)
  }

  // The drawer renders a serialized snapshot in both modes, so a row is addressed by
  // section+index. In the popout that has to travel back over IPC to the window that
  // owns the store; in the in-app overlay the store is right here. `id` rides along
  // as the staleness guard either way (see removeComingUpAt).
  function removeQueueRow(section: 'upNext' | 'comingUp', index: number, id?: number) {
    if (source === 'ipc') {
      runCommand({ type: 'queueRemove', section, index, id })
      return
    }
    const store = usePlayerStore.getState()
    if (section === 'upNext') store.removeFromUpNext(index, id)
    else store.removeFromComingUp(index, id)
  }

  return (
    <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Music visualizer"
      className={`viz-stage fixed inset-0 no-drag ${awake ? '' : 'viz-sleep'}`}
      onPointerMove={wake} onKeyDown={handleKey} onWheel={wake} onPointerDownCapture={() => { held.current = true; wake() }}
      onContextMenu={e => e.preventDefault()}>
      <SceneCanvas ipc={source === 'ipc'} playing={playback.isPlaying}
        trackId={playback.queue.nowPlaying?.id} onProfile={setProfile} />
      <div className="viz-backdrop" onClick={() => { setPanel(null); root.current?.focus() }} />
      <div className="viz-hud">
        <div className="viz-top">
          <button className="viz-glass" aria-expanded={panel === 'settings'} title="Visuals (V)"
            onClick={() => setPanel(panel === 'settings' ? null : 'settings')}>
            <SlidersHorizontal size={15} />Visuals
          </button>
          <div className="viz-name">
            <span>{active}</span>
            {follow && <small>{profile ? profile.label : 'Listening…'}</small>}
          </div>
          <button className="viz-glass" aria-expanded={panel === 'queue'} title="Show queue"
            onClick={() => setPanel(panel === 'queue' ? null : 'queue')}>
            <ListMusic size={16} />Queue
          </button>
          <button className="viz-glass" onClick={exit} aria-label="Exit visualizer" title="Exit (Esc)"><X size={18} /></button>
        </div>
        <div className="viz-deck viz-glass">
          <div className="viz-track">
            <VectorGridCover src={playback.coverUrl} size={42} label={`A:${String(playback.queue.nowPlaying?.id ?? 0).padStart(3, '0')}`} />
            <div className="min-w-0">
              <small>{playback.isPlaying ? 'Now playing' : playback.title ? 'Paused' : 'No track selected'}</small>
              <p className="truncate" title={playback.title}>{playback.title || 'TerraPlayer'}</p>
              {playback.artist && <p className="truncate" title={playback.artist}>{playback.artist}</p>}
            </div>
          </div>
          <div className="viz-transport">
            <button aria-label="Previous" onClick={() => runCommand({ type: 'prev' })}><SkipBack size={17} /></button>
            <button className="viz-play" aria-label={playback.isPlaying ? 'Pause' : 'Play'} disabled={!playback.queue.nowPlaying && !playback.queue.upNext.length}
              onClick={() => runCommand({ type: 'toggle' })}>
              {playback.isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            </button>
            <button aria-label="Next" onClick={() => runCommand({ type: 'next' })}><SkipForward size={17} /></button>
          </div>
          <div className="viz-volume">
            <button aria-label={playback.volume ? 'Mute' : 'Unmute'} onClick={() => {
              if (playback.volume) restoreVolume.current = playback.volume
              runCommand({ type: 'volume', volume: playback.volume ? 0 : restoreVolume.current })
            }}>{playback.volume ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
            <input type="range" min={0} max={1} step={0.01} value={playback.volume} aria-label="Volume"
              onChange={e => runCommand({ type: 'volume', volume: Number(e.target.value) })} />
            <output>{Math.round(playback.volume * 100)}%</output>
          </div>
          <div className="viz-seek">
            <span>{fmtDuration(playback.currentTime)}</span>
            <input type="range" aria-label="Seek" min={0} max={playback.duration || 0} step={0.1}
              style={{ '--progress': `${playback.duration ? playback.currentTime / playback.duration * 100 : 0}%` } as React.CSSProperties}
              value={Math.min(playback.currentTime, playback.duration || 0)}
              onChange={e => runCommand({ type: 'seek', time: Number(e.target.value) })} />
            {fmtDuration(playback.duration)}
          </div>
        </div>
      </div>
      {panel === 'settings' && <SceneControls active={active} close={() => setPanel(null)} />}
      {panel === 'queue' && <FullscreenQueueDrawer queue={playback.queue} onRemove={removeQueueRow} />}
    </div>
  )
}

function FullscreenQueueDrawer({
  queue,
  onRemove,
}: {
  queue: PlaybackSnapshot['queue']
  onRemove: (section: 'upNext' | 'comingUp', index: number, id?: number) => void
}) {
  const hasItems = queue.nowPlaying || queue.upNext.length > 0 || queue.comingUp.length > 0

  return (
    <aside className="viz-panel viz-glass viz-queue">
      <div className="flex flex-col min-h-0">
        <div className="flex-1 overflow-y-auto px-3 py-2">
          {queue.nowPlaying && (
            <section className="mb-3">
              <p className="mb-1.5 font-mono text-[9px] uppercase tracking-[2px]" style={{ color: 'var(--accent2)' }}>NOW PLAYING</p>
              <FullscreenQueueRow track={queue.nowPlaying} current />
            </section>
          )}
          {queue.upNext.length > 0 && (
            <section className="mb-3">
              <p className="mb-1.5 font-mono text-[9px] uppercase tracking-[2px]" style={{ color: 'var(--accent2)' }}>UP NEXT</p>
              {queue.upNext.map((track, i) => (
                <FullscreenQueueRow
                  key={`up-${track.id ?? track.title}-${i}`}
                  track={track}
                  onRemove={() => onRemove('upNext', i, track.id)}
                />
              ))}
            </section>
          )}
          {queue.comingUp.length > 0 && (
            <section>
              <p className="mb-1.5 font-mono text-[9px] uppercase tracking-[2px]" style={{ color: 'var(--accent2)' }}>COMING UP</p>
              {queue.comingUp.map((track, i) => (
                <FullscreenQueueRow
                  key={`coming-${track.id ?? track.title}-${i}`}
                  track={track}
                  dim
                  onRemove={() => onRemove('comingUp', i, track.id)}
                />
              ))}
            </section>
          )}
          {!hasItems && (
            <div className="flex h-40 items-center justify-center font-term text-[12px]" style={{ color: 'rgb(var(--ink-rgb) / 0.6)' }}>
              queue is empty
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}

function FullscreenQueueRow({
  track,
  current,
  dim,
  onRemove,
}: {
  track: QueueSnapshotTrack
  current?: boolean
  dim?: boolean
  onRemove?: () => void
}) {
  const label = track.id ? `A:${String(track.id).padStart(3, '0')}` : 'A:000'
  return (
    <div
      className="mb-1.5 flex min-w-0 items-center gap-2 px-1.5 py-1.5"
      style={{
        background: current ? 'rgb(var(--accent-rgb) / 0.08)' : 'transparent',
        borderLeft: current ? '2px solid var(--accent)' : '2px solid transparent',
      }}
    >
      {/* The dim wraps the CONTENT, not the row: an X inside it would composite down to
          ~0.1 alpha and be invisible on exactly the rows it exists for. Same split QueuePanel
          uses, where the button is a sibling of the dimmed QueueRow. */}
      <div className={`flex min-w-0 flex-1 items-center gap-2 ${dim ? 'opacity-80' : ''}`}>
        <div className="flex-shrink-0">
          <VectorGridCover src={track.coverUrl} size={28} label={label} />
        </div>
        <div className="min-w-0 flex-1">
          <p
            className={`text-[12px] truncate leading-tight ${current ? 'phosphor-glow' : ''}`}
            style={{ color: current ? 'var(--accent)' : 'rgb(var(--ink-rgb) / 0.75)' }}
            title={track.title || undefined}
          >
            {current ? '▶ ' : ''}{track.title || '—'}
          </p>
          <p className="font-term text-[11px] truncate" style={{ color: 'rgb(var(--ink-rgb) / 0.40)' }} title={track.artist || undefined}>
            {track.artist || '—'}
          </p>
        </div>
        <span className="font-term text-[11px] flex-shrink-0 tabular-nums" style={{ color: 'rgb(var(--ink-rgb) / 0.6)' }}>
          {fmtDuration(track.duration)}
        </span>
      </div>
      {onRemove && (
        <button
          onClick={onRemove}
          title="remove from queue"
          aria-label={`remove ${track.title || 'track'} from queue`}
          className="flex-shrink-0 transition-opacity hover:opacity-70"
          style={{ color: 'rgb(var(--ink-rgb) / 0.6)' }}
        >
          <X size={11} />
        </button>
      )}
    </div>
  )
}
