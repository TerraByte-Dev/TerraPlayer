import React, { useEffect, useRef } from 'react'
import { currentAnalyser, FFT_SIZE } from '@/lib/audio'
import { DEFAULT_PALETTE, lerpStops, resolvePalette, type Palette } from '@/lib/viz-palette'
import { THEME_EVENT } from '@/lib/theme'
import { usePlayerStore } from '@/store/player'

const BAR_COUNT = 40
const SOURCE_BARS = BAR_COUNT / 2
const GAP = 2
const SEG_H = 2
const SEG_GAP = 1

function logBinRange(barIdx: number, barCount: number, binCount: number): [number, number] {
  const logMax = Math.log2(binCount)
  const lo = Math.round(Math.pow(2, (barIdx / barCount) * logMax))
  const hi = Math.round(Math.pow(2, ((barIdx + 1) / barCount) * logMax))
  return [Math.min(lo, binCount - 1), Math.min(Math.max(hi, lo + 1), binCount)]
}

function Visualizer({ height = 40 }: { height?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rafRef = useRef<number>(0)
  const peakRef = useRef<Float32Array>(new Float32Array(BAR_COUNT).fill(0))
  // The fullscreen scene covers the mini spectrum. Stop its analyser reads and draw loop.
  const isPlaying = usePlayerStore((s) => s.isPlaying && !s.vizFullscreen)
  const isPlayingRef = useRef(isPlaying)
  const startRef = useRef<(() => void) | null>(null)
  const paletteRef = useRef<Palette>(DEFAULT_PALETTE)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const H_CSS = height
    let W_CSS = 240

    // Re-run on window resize: a UI size (zoom) change fires one and changes devicePixelRatio, so a canvas
    // measured once would go blurry. Resizing the backing store resets the transform, hence setTransform.
    function measure() {
      const dpr = window.devicePixelRatio || 1
      W_CSS = canvas!.clientWidth || 240
      canvas!.width = W_CSS * dpr
      canvas!.height = H_CSS * dpr
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    measure()
    // Resizing the backing store clears the bitmap, so repaint once: a paused loop has stopped
    // itself and would otherwise leave the spectrum blank. start() is a no-op while it's running.
    const onResize = () => { measure(); startRef.current?.() }
    const observer = new ResizeObserver(onResize)
    observer.observe(canvas)
    window.addEventListener('resize', onResize)

    const binCount = FFT_SIZE / 2
    const dataArray = new Uint8Array(binCount)

    function draw() {
      if (isPlayingRef.current) currentAnalyser()?.getByteFrequencyData(dataArray)
      else dataArray.fill(0)

      ctx!.clearRect(0, 0, W_CSS, H_CSS)
      const pal = paletteRef.current

      const totalGap = (BAR_COUNT - 1) * GAP
      const barW = Math.max(1, (W_CSS - totalGap) / BAR_COUNT)

      let anyAlive = false
      for (let i = 0; i < BAR_COUNT; i++) {
        const sourceIdx = i < SOURCE_BARS ? SOURCE_BARS - 1 - i : i - SOURCE_BARS
        const [lo, hi] = logBinRange(sourceIdx, SOURCE_BARS, binCount)
        let maxBin = 0
        for (let b = lo; b < hi; b++) maxBin = Math.max(maxBin, dataArray[b])
        const val = Math.min(1, (maxBin / 255) ** 1.5 * 1.3)

        peakRef.current[i] = Math.max(val, peakRef.current[i] * 0.94)
        if (peakRef.current[i] > 0.002) anyAlive = true
        const barH = Math.max(2, peakRef.current[i] * H_CSS)
        const x = i * (barW + GAP)

        const totalSegs = Math.floor(H_CSS / (SEG_H + SEG_GAP))
        const segCount = Math.floor(barH / (SEG_H + SEG_GAP))

        for (let s = 0; s < segCount; s++) {
          const sy = H_CSS - (s + 1) * (SEG_H + SEG_GAP)
          const ratio = (s + 1) / totalSegs
          ctx!.fillStyle = lerpStops(pal.barStops, ratio)
          ctx!.fillRect(x, sy, barW, SEG_H)
        }

        // Peak indicator (1px line 2px above bar top)
        const py = H_CSS - peakRef.current[i] * H_CSS - 2
        ctx!.fillStyle = `rgba(${pal.accent2Str},1)`
        ctx!.fillRect(x, py, barW, 1)
      }

      // Keep animating while playing; when paused, let the bars decay out and
      // then stop re-queuing so an idle/paused player doesn't pin a CPU core at
      // 60fps for the whole session (this canvas is always mounted in PlayerBar).
      if (isPlayingRef.current || anyAlive) {
        rafRef.current = requestAnimationFrame(draw)
      } else {
        rafRef.current = 0
      }
    }

    const start = () => { if (!rafRef.current) rafRef.current = requestAnimationFrame(draw) }
    startRef.current = start
    start()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
      cancelAnimationFrame(rafRef.current); rafRef.current = 0; startRef.current = null
    }
  }, [height])

  // Theme palette: resolve on mount + on theme change (mutate the ref; the draw loop reads it next frame).
  useEffect(() => {
    const recompute = () => { paletteRef.current = resolvePalette() }
    recompute()
    window.addEventListener(THEME_EVENT, recompute)
    return () => window.removeEventListener(THEME_EVENT, recompute)
  }, [])

  // Restart the loop when playback resumes (it self-stops after the bars decay
  // while paused). isPlaying is already subscribed for the opacity class.
  useEffect(() => {
    isPlayingRef.current = isPlaying
    if (isPlaying) startRef.current?.()
  }, [isPlaying])

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height, display: 'block' }}
      className={`transition-opacity duration-700 ${isPlaying ? 'opacity-90' : 'opacity-15'}`}
    />
  )
}

// Memoized: the only prop is `height` (number), so this never reconciles when a
// parent (PlayerBar on a playback tick) re-renders with the same height.
export default React.memo(Visualizer)
