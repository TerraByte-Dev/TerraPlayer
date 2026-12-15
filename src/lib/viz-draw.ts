import { drawStudio } from './viz-studio'
import { BANDS, SoundFrame } from './viz-audio'
import { COLORS, type VizSettings } from './viz-settings'
import { resolvePalette } from './viz-palette'

type Context = CanvasRenderingContext2D
const TAU = Math.PI * 2
const { sin, cos, abs, min, max, PI } = Math

export function sceneColors(color: VizSettings['color']) {
  const theme = resolvePalette()
  return COLORS[color] ?? [`rgb(${theme.accentStr})`, `rgb(${theme.accent2Str})`] as const
}
type Colors = ReturnType<typeof sceneColors>

// Stable positions. No random flicker, particle allocation or unbounded emitters.
function noise(i: number) {
  const n = sin(i * 375.83 + 255.91) * 43852.13
  return n - Math.floor(n)
}

const stars = Array.from({ length: 720 }, (_, i) => ({
  x: noise(i), y: noise(i + 971), size: 0.4 + 1.6 * noise(i + 2000) ** 4,
  speed: noise(i + 3000), phase: noise(i + 4000) * TAU,
}))

function band(s: SoundFrame, u: number) {
  const t = min(1, max(0, u)) * (BANDS - 1)
  const i = Math.floor(t)
  return s.bands[i] + (s.bands[min(i + 1, BANDS - 1)] - s.bands[i]) * (t - i)
}

function haze(c: Context, x: number, y: number, w: number, h: number, color: string, alpha: number) {
  if (alpha <= 0) return
  c.save()
  c.translate(x, y)
  c.scale(w, h)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, 'transparent')
  c.globalAlpha = min(1, alpha)
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

function disc(c: Context, r: number) {
  c.beginPath()
  c.arc(0, 0, r, 0, TAU)
}

function gradient(c: Context, w: number, colors: Colors) {
  const g = c.createLinearGradient(-w, 0, w, 0)
  g.addColorStop(0, colors[0])
  g.addColorStop(1, colors[1])
  return g
}

// Height is 1000 scene units, with the origin at the center. All scenes also
// render directly into the little, static scene-picker canvases.
export function drawScene(c: Context, s: SoundFrame, v: VizSettings, colors: Colors, reduced: boolean) {
  const { width, height } = c.canvas
  const w = 500 * width / height
  const scene = v.follow && s.profile ? s.profile.scene : v.scene
  const power = v.intensity * (reduced ? 0.35 : 1.3)
  const strike = reduced ? 0 : power * s.pulse
  const t = s.time + v.seed * 1.781
  const detail = v.eco || height < 400 ? 0.55 : 0.8
  const [a, b] = colors
  c.save()
  c.fillStyle = '#020408'
  c.fillRect(0, 0, width, height)
  c.translate(width / 2, height / 2)
  c.scale(height / 1000, height / 1000)
  c.globalCompositeOperation = 'lighter'

  if (v.atmosphere && scene !== 'Caustic') {
    haze(c, -w * 0.25, 40, w, 590, a, 0.075 + power * s.mid * 0.14)
    haze(c, w * 0.31, -50, w, 620, b, 0.085 + strike * 0.045)
  }
  if (v.grid) {
    c.strokeStyle = a
    c.globalAlpha = 0.08
    c.beginPath()
    for (let i = 0; i < w; i += 54) {
      c.moveTo(i, -500); c.lineTo(i, 500)
      c.moveTo(-i, -500); c.lineTo(-i, 500)
    }
    for (let i = -486; i <= 486; i += 54) { c.moveTo(-w, i); c.lineTo(w, i) }
    c.stroke()
  }
  if (v.particles || v.bubbles) {
    c.fillStyle = b
    for (let i = 0; i < stars.length * detail; i++) {
      const star = stars[i]
      const rising = i % 6 === 0
      if (rising ? !v.bubbles : !v.particles) continue
      const x = (star.x * 2 - 1) * w
      const y = 500 - ((star.y * 1000 + t * star.speed * (rising ? 36 : 3)) % 1000)
      const size = star.size * (rising ? 1.4 : 1) * (1 + s.treble * power * 2)
      c.globalAlpha = min(1, 0.26 + sin(star.phase + t * 1.8) * 0.18 + strike * 0.35)
      c.fillRect(x, y, size, size)
      if (i % 35 === 0) {
        c.fillRect(x - size * 2, y, size * 5, size * 0.55)
        c.fillRect(x, y - size * 2, size * 0.55, size * 5)
      }
    }
  }

  if (drawStudio(c, scene, s, v, colors, reduced)) {
    c.restore()
    return
  }
  if (scene === 'Eclipse') {
    const r = 182 + s.bass * power * 63 + strike * 14
    const turn = v.rotation ? t * 0.18 : 0
    const g = gradient(c, r, colors)
    c.save()
    c.scale(min(1, w / 420), min(1, w / 420))
    if (v.atmosphere) {
      haze(c, 0, 0, w * 1.25, 78, b, v.glow * 0.15)
      haze(c, 0, 0, w * 1.4, 4, a, v.glow * (0.35 + strike * 0.24))
    }
    haze(c, -r * 0.8, 30, 365, 360, a, v.glow * 0.38)
    haze(c, r * 0.8, -30, 365, 360, b, v.glow * 0.42)
    // Spectral rays and detached points ride the same bands as the plasma.
    c.strokeStyle = g
    c.fillStyle = g
    c.globalAlpha = 0.35
    c.lineWidth = 1.1
    c.beginPath()
    const rays = Math.round(420 * detail)
    for (let i = 0; i < rays; i++) {
      const z = i / rays * TAU
      const amp = band(s, abs(z / PI - 1)) * power
      const angle = z + turn
      const x = cos(angle), y = sin(angle)
      const len = r + 4 + (10 + amp * 185) * stars[i].speed
      c.moveTo(x * (r + 1), y * (r + 1))
      c.lineTo(x * len, y * len)
      if (v.particles) {
        const p = len + (stars[i].x * 280 + t * 27) % 280 + strike * 26
        c.fillRect(x * p, y * p, 1 + amp * 3, 1 + amp * 3)
      }
    }
    c.stroke()
    // Offset strands wrap continuously around the dark disc. Low, middle and high
    // bands drive radius, folds and fine ripples independently.
    const steps = Math.round(300 * detail)
    const layers = Math.round(detail * 32)
    for (let k = 0; k <= layers; k++) {
      const d = k / layers
      c.globalAlpha = (0.29 - 0.21 * d) / detail
      c.lineWidth = 1 + (1 - d) * 0.45
      c.beginPath()
      for (let i = 0; i <= steps; i++) {
        const z = i / steps * TAU
        const f = band(s, abs(z / PI - 1))
        const curl = sin(z * 3 + t + 3 * d) + 0.65 * sin(5 * z - t * 1.3 - 4 * d)
          + 0.34 * cos(11 * z + t * 1.8 + d * 5) + s.treble * power * sin(23 * z + t * 4)
        const radius = r + 1 + abs(curl + 0.45) * (8 + 38 * d + power * (f * 57 + s.mid * 62))
        const angle = z + turn + 0.15 * d
        c.lineTo(cos(angle) * radius, sin(angle) * radius)
      }
      c.closePath()
      c.stroke()
    }
    // Concentrate light at two moving points instead of blurring every stroke.
    const flare = sin(t * 0.52) * 0.45 - 0.22
    for (const side of [-1, 1]) {
      const x = cos(flare) * r * side, y = sin(flare) * r * side
      const color = side < 0 ? a : b
      haze(c, x, y, 200, 52, color, v.glow * 0.6)
      haze(c, x, y, 380, 3.5, color, v.glow)
      haze(c, x, y, 55, 45, '#fff', v.glow * 0.8)
    }
    disc(c, r)
    c.globalCompositeOperation = 'source-over'
    c.globalAlpha = 1
    c.fillStyle = '#010407'
    c.fill()
    c.strokeStyle = g
    c.lineWidth = 2.6
    c.stroke()
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha = v.glow * 0.25
    c.lineWidth = 9
    c.stroke()
    c.globalAlpha = 0.13
    c.lineWidth = 1
    disc(c, r - 10)
    c.stroke()
    c.restore()
  } else if (scene === 'Silk') {
    const layers = Math.round(66 * detail)
    c.strokeStyle = gradient(c, w * 0.72, colors)
    haze(c, 0, 0, w, 300, b, v.glow * 0.16)
    for (let k = 0; k <= layers; k++) {
      const d = k / layers
      const offset = d * PI
      c.globalAlpha = (0.095 + 0.32 * d ** 6) / detail
      c.lineWidth = 1.35 + v.glow * 0.65
      c.beginPath()
      const steps = Math.round(220 * detail)
      for (let j = 0; j <= steps; j++) {
        const u = j / steps
        const env = sin(PI * u)
        const tone = band(s, 0.5 + 0.48 * cos(u * TAU + d * 0.6))
        const wave = sin(9 * u + t * 0.84 + offset) + 0.48 * cos(15 * u - 1.2 * t + offset * 1.5)
        const fold = sin(20 * u + t * 1.4 - offset) * (0.25 + power * tone * 0.95)
        const y = (wave + fold) * env * (104 + s.bass * power * 90 + strike * 20)
          + (d - 0.5) * (46 + s.mid * power * 150) + sin(5 * u + t) * 32
        c.lineTo((2 * u - 1) * w, y)
      }
      c.stroke()
    }
  } else if (scene === 'Ridge') {
    const radius = 128 + power * s.bass * 36
    c.save()
    c.translate(0, -112)
    haze(c, 0, 0, 500, 400, b, v.glow * 0.5)
    disc(c, radius)
    c.clip()
    const sun = c.createLinearGradient(0, -radius, 0, radius)
    sun.addColorStop(0, b); sun.addColorStop(1, a)
    c.fillStyle = sun
    c.globalAlpha = 0.92
    for (let i = 0; i < 24; i++) c.fillRect(-radius, -radius + i * 14, radius * 2, max(2, 14 - i * 0.65))
    c.restore()
    const rows = Math.round(48 * detail)
    const g = gradient(c, w * 0.82, colors)
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
    c.fillStyle = '#02070d'
    for (let row = 0; row <= rows; row++) {
      const d = row / rows
      c.beginPath()
      for (let i = 0; i <= 160; i++) {
        const x = i / 80 - 1
        const z = d * 9 - t
        const u = abs(x) * (1 - d * 0.48)
        const hills = 0.53 + 0.28 * sin(10 * u + z) + 0.14 * sin(21 * x - z) + 0.08 * cos(49 * x + z)
        const amplitude = 140 + power * band(s, 1 - u) * 226 + strike * 40
        const y = 56 + d ** 1.8 * 550 - (0.18 + min(1, u * 3.8)) * amplitude * hills * (1 - 0.45 * d)
        c.lineTo(x * w, y)
      }
      c.lineTo(w, 600); c.lineTo(-w, 600)
      c.fill()
      c.strokeStyle = g
      c.globalAlpha = 0.25 + 0.7 * (1 - d)
      c.lineWidth = (1.2 + 1.5 * d + v.glow) / detail
      c.stroke()
      c.globalAlpha = 1
    }
  } else {
    // Legacy layers share the frame vertically so the bars never bury the ring.
    const base = v.ring && v.bars ? 349 : 274
    const span = v.ring ? 235 : 615
    const g = c.createLinearGradient(0, base, 0, base - span)
    g.addColorStop(0, a); g.addColorStop(1, b)
    c.globalAlpha = 1
    if (v.bars) {
      const n = v.mirrorBars ? BANDS * 2 : BANDS
      const step = w * 1.86 / n
      c.fillStyle = g
      haze(c, 0, base, w, span, a, v.glow * 0.16)
      for (let i = 0; i < n; i++) {
        const j = v.mirrorBars ? (i < BANDS ? BANDS - 1 - i : i - BANDS) : i
        const x = -w * 0.93 + i * step
        const h = 3 + span * min(1, s.bands[j] * power * 1.23)
        c.globalAlpha = 0.86
        c.fillRect(x, base - h, step * 0.72, h)
        c.globalAlpha = 0.18
        c.fillRect(x, base + 6, step * 0.72, h * 0.24)
        c.globalAlpha = 1
        c.fillRect(x, base - h - 8, step * 0.72, 3)
      }
    }
    if (v.ring) {
      c.translate(0, v.bars ? -143 : 0)
      const r = min(v.bars ? 124 : 199, w * 0.44)
      c.strokeStyle = gradient(c, r, colors)
      haze(c, 0, 0, r * 2, r * 2, b, v.glow * 0.26)
      c.lineWidth = 2
      disc(c, r - 8)
      c.stroke()
      c.beginPath()
      for (let i = 0; i < BANDS * 2; i++) {
        const angle = i * PI / BANDS + (v.rotation ? t * 0.22 : 0)
        const j = i < BANDS ? BANDS - 1 - i : i - BANDS
        const len = r * (1.025 + s.bands[j] * power * 0.72)
        c.moveTo(cos(angle) * r, sin(angle) * r)
        c.lineTo(cos(angle) * len, sin(angle) * len)
      }
      c.lineWidth = r * 0.028
      c.stroke()
    }
  }
  c.restore()
}

export function drawPreview(canvas: HTMLCanvasElement, v: VizSettings, colors: Colors) {
  const c = canvas.getContext('2d')
  if (!c) return
  const s = new SoundFrame()
  for (let i = 0; i < BANDS; i++) s.bands[i] = 0.12 + noise(i) * 0.6
  for (let i = 0; i < s.wave.length; i++) s.wave[i] = 128 + 57*sin(i*.064) + 24*sin(i*.18)
  for (let i = 0; i < s.history.length; i++) s.history[i] = s.bands[i%BANDS] * (.6 + .35*sin(i*.028))
  s.bass = 0.3
  s.mid = 0.22
  s.time = 3.5
  drawScene(c, s, v, colors, false)
}
