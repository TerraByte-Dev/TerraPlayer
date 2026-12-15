import type { Scene } from './viz-settings.ts'

// Log-spaced from 30 Hz to 16 kHz. Append a short time trace for the live scopes.
export const BANDS = 64
export function bandEdges(sampleRate: number, fftSize: number) {
  return Uint16Array.from({ length: BANDS + 1 }, (_, i) =>
    Math.min(fftSize / 2, Math.max(1, Math.round(30 * (16000 / 30) ** (i / BANDS) * fftSize / sampleRate))))
}

export function createBandReader(analyser: AnalyserNode, trace = false) {
  const edges = bandEdges(analyser.context.sampleRate, analyser.fftSize)
  const raw = new Uint8Array(analyser.frequencyBinCount)
  const bands = new Uint8Array(BANDS + (trace ? 512 : 0))
  const samples = bands.subarray(BANDS)
  return () => {
    analyser.getByteFrequencyData(raw)
    for (let i = 0; i < BANDS; i++) {
      const end = Math.max(edges[i] + 1, edges[i + 1])
      let peak = 0
      for (let j = edges[i]; j < end && j < raw.length; j++) peak = Math.max(peak, raw[j])
      bands[i] = peak
    }
    if (trace) analyser.getByteTimeDomainData(samples)
    return bands
  }
}

// Nearest prototype over the share of spectral power below ~145 Hz and above ~3 kHz.
// Hand-picked anchors describe the mix, not a genre, artist or a recording's identity.
const PROFILES = [
  { label: 'Bass-led', low: 0.55, high: 0.10, scene: 'Eclipse' },
  { label: 'Mid-led', low: 0.13, high: 0.045, scene: 'Silk' },
  { label: 'Balanced', low: 0.30, high: 0.14, scene: 'Ridge' },
  { label: 'Bright', low: 0.15, high: 0.33, scene: 'Spectrum' },
] as const satisfies ReadonlyArray<{ label: string; low: number; high: number; scene: Scene }>
export type Profile = typeof PROFILES[number]

export function classify(low: number, high: number): Profile {
  let best: Profile = PROFILES[0]
  let distance = Infinity
  for (const p of PROFILES) {
    const d = (low - p.low) ** 2 + (high - p.high) ** 2
    if (d < distance) { best = p; distance = d }
  }
  return best
}

export class SoundFrame {
  readonly bands = new Float32Array(BANDS)
  readonly wave = new Uint8Array(512).fill(128)
  readonly history = new Float32Array(180 * BANDS)
  head = 0
  private elapsed = 0
  private previous = new Float32Array(BANDS)
  private flux = 0
  private cooldown = 0.25
  private seconds = 0
  private lowSum = 0
  private highSum = 0
  profile: Profile | null = null
  bass = 0
  mid = 0
  treble = 0
  pulse = 0
  time = 0

  // One update per fresh sample. Attack and release are time-based, including at 30 fps.
  update(data: Uint8Array, dt: number, follow: boolean) {
    const attack = 1 - Math.exp(-dt * 32)
    const release = 1 - Math.exp(-dt * 8)
    let low = 0, mid = 0, high = 0, rise = 0
    for (let i = 0; i < BANDS; i++) {
      const x = data[i] / 255
      const power = x * x
      const target = power * (1 + i / BANDS * 0.4)
      rise += Math.max(0, power - this.previous[i]) * (i < 16 ? 1.7 : 1)
      this.previous[i] = power
      const delta = Math.min(1, target) - this.bands[i]
      this.bands[i] += delta * (delta > 0 ? attack : release)
      if (i < 16) low += power
      else if (i < 47) mid += power
      else high += power
    }
    if (data.length >= BANDS + this.wave.length) {
      for (let i = 0; i < this.wave.length; i++) this.wave[i] = data[BANDS+i]
    }
    this.elapsed += dt
    while (this.elapsed >= 1/30) {
      this.elapsed -= 1/30
      this.head = (this.head + 1) % 180
      this.history.set(this.bands, this.head * BANDS)
    }
    this.bass += (low / 16 - this.bass) * attack
    this.mid += (mid / 31 - this.mid) * attack
    this.treble += (high / 17 - this.treble) * attack
    this.cooldown -= dt
    this.pulse *= Math.exp(-dt * 6)
    // Positive spectral flux catches a fresh attack even when the loudest bin stays saturated.
    if (this.cooldown <= 0 && rise > Math.max(0.65, this.flux * 1.85)) {
      this.pulse = Math.min(1, rise / 3)
      this.cooldown = 0.19
    }
    this.flux += (rise - this.flux) * (1 - Math.exp(-dt * 3))
    const total = low + mid + high
    if (follow && !this.profile && total > 0.4) {
      this.lowSum += dt * low / total
      this.highSum += dt * high / total
      this.seconds += dt
      // Lock for this track so the scene never flips back and forth between phrases.
      if (this.seconds >= 7) this.profile = classify(this.lowSum / this.seconds, this.highSum / this.seconds)
    }
  }
}
