import React, { useEffect, useRef } from 'react'
import { getAnalyser } from '@/lib/audio'
import { THEME_EVENT, DISPLAY_EVENT, getReduceMotion } from '@/lib/theme'
import { createBandReader, SoundFrame, type Profile } from '@/lib/viz-audio'
import { drawPreview, drawScene, sceneColors } from '@/lib/viz-draw'
import { DEFAULT_VIZ, type Scene, type VizSettings } from '@/lib/viz-settings'
import { useVizStore } from '@/store/visualizer'

interface SceneProps {
  ipc: boolean
  playing: boolean
  trackId?: number
  onProfile: (p: Profile | null) => void
}

export function SceneCanvas({ ipc, playing, trackId, onProfile }: SceneProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const playingRef = useRef(playing)
  const refresh = useRef<() => void>()
  const follow = useVizStore(s => s.follow)

  useEffect(() => {
    playingRef.current = playing
    refresh.current?.()
  }, [playing])

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d', { alpha: false })!
    const read = ipc ? null : createBandReader(getAnalyser())
    const sound = new SoundFrame()
    onProfile(null)
    let colors = sceneColors(useVizStore.getState().color)
    let reduced = getReduceMotion()
    let packet: Uint8Array | undefined
    let raf = 0
    let lastDraw = 0
    let nextDraw = 0
    let lastSample = 0
    let dirty = true

    function schedule() {
      if (!raf && !document.hidden) raf = requestAnimationFrame(frame)
    }

    function frame(now: number) {
      raf = 0
      const v = useVizStore.getState()
      const playing = playingRef.current
      const interval = 1000 / (reduced ? 20 : v.eco ? 30 : 60)
      if (dirty || (playing && now >= nextDraw - 0.5)) {
        // Keep fractional time on displays that do not divide evenly into the frame cap.
        nextDraw = (dirty || now - nextDraw >= interval ? now : nextDraw) + interval
        const dt = lastDraw ? Math.min(0.1, (now - lastDraw) / 1000) : 0
        if (playing) {
          const data = read ? read() : packet
          if (data) {
            const before = sound.profile
            sound.update(data, lastSample ? Math.min(0.1, (now - lastSample) / 1000) : 1 / 60, follow)
            if (before !== sound.profile) onProfile(sound.profile)
            packet = undefined
            lastSample = now
          }
          if (!reduced) sound.time += dt * v.ringSpeed * (1.5 + sound.bass * v.intensity * 2)
        }
        drawScene(ctx, sound, v, colors, reduced)
        lastDraw = playing ? now : 0
        dirty = false
      }
      if (playing) schedule()
    }

    function invalidate() {
      dirty = true
      schedule()
    }
    function resize() {
      const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
      const cap = useVizStore.getState().eco ? 921600 : 2073600
      const scale = Math.min(window.devicePixelRatio, Math.sqrt(cap / (w * h)))
      canvas.width = Math.max(1, Math.round(w * scale))
      canvas.height = Math.max(1, Math.round(h * scale))
      invalidate()
    }
    function recolor() {
      colors = sceneColors(useVizStore.getState().color)
      reduced = getReduceMotion()
      invalidate()
    }
    const off = useVizStore.subscribe((next, prev) => {
      if (next.eco !== prev.eco) resize()
      if (next.color !== prev.color) recolor()
      invalidate()
    })
    const offAudio = ipc ? window.hub.onAudioFrame(data => { packet = data }) : undefined
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'tplay-reduce-motion') {
        document.documentElement.classList.toggle('reduce-motion', getReduceMotion())
        recolor()
      }
    }
    refresh.current = invalidate
    window.addEventListener('resize', resize)
    window.addEventListener(THEME_EVENT, recolor)
    window.addEventListener(DISPLAY_EVENT, recolor)
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', invalidate)
    resize()
    return () => {
      refresh.current = undefined
      cancelAnimationFrame(raf)
      off()
      offAudio?.()
      window.removeEventListener('resize', resize)
      window.removeEventListener(THEME_EVENT, recolor)
      window.removeEventListener(DISPLAY_EVENT, recolor)
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', invalidate)
    }
  }, [ipc, trackId, follow, onProfile])

  return <canvas ref={ref} className="absolute inset-0 w-full h-full" aria-hidden />
}

export function ScenePreview({ scene, color, large = false }: { scene: Scene; color: VizSettings['color']; large?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const draw = () => drawPreview(ref.current!, { ...DEFAULT_VIZ, scene }, sceneColors(color))
    draw()
    window.addEventListener(THEME_EVENT, draw)
    return () => window.removeEventListener(THEME_EVENT, draw)
  }, [scene, color])
  return <canvas ref={ref} width={large ? 960 : 320} height={large ? 438 : 146} aria-hidden />
}
