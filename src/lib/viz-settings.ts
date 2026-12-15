export const SCENES = ['Eclipse', 'Silk', 'Ridge', 'Spectrum', 'Caustic', 'Atlas', 'Waveform', 'Radial', 'Spectrogram', 'Waterfall'] as const
export type Scene = typeof SCENES[number]

export const COLORS = {
  Theme: null,
  Ember: ['#ed3a36', '#ffe4a1'],
  Orchid: ['#ed54cd', '#ffcb75'],
  Tide: ['#26ecc4', '#deefff'],
  Silver: ['#a0b8d2', '#fff5e8'],
  Glacier: ['#5c80ff', '#44ffe3'],
  Nebula: ['#995aff', '#ff669d'],
  Solar: ['#ff4921', '#ffcf65'],
} as const

export interface VizSettings {
  scene: Scene
  color: keyof typeof COLORS
  follow: boolean
  bars: boolean
  ring: boolean
  bubbles: boolean
  atmosphere: boolean
  rotation: boolean
  particles: boolean
  grid: boolean
  mirrorBars: boolean
  eco: boolean
  ringSpeed: number
  glow: number
  intensity: number
  seed: number
}

export const DEFAULT_VIZ: VizSettings = {
  scene: 'Eclipse', color: 'Theme', follow: false,
  bars: true, ring: false, bubbles: true, atmosphere: true, rotation: true,
  particles: true, grid: false, mirrorBars: true, eco: false,
  ringSpeed: 0.5, glow: 0.65, intensity: 0.7, seed: 0,
}

export function normalizeViz(raw: unknown): VizSettings {
  const v = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const out = { ...DEFAULT_VIZ }
  if (SCENES.includes(v.scene as Scene)) out.scene = v.scene as Scene
  if (typeof v.color === 'string' && Object.hasOwn(COLORS, v.color)) out.color = v.color as VizSettings['color']
  for (const key of ['follow', 'bars', 'ring', 'bubbles', 'atmosphere', 'rotation',
    'particles', 'grid', 'mirrorBars', 'eco'] as const) {
    if (typeof v[key] === 'boolean') out[key] = v[key]
  }
  for (const key of ['ringSpeed', 'glow', 'intensity', 'seed'] as const) {
    const n = v[key]
    if (typeof n === 'number' && Number.isFinite(n)) {
      out[key] = key === 'seed' ? n >>> 0 : Math.min(1, Math.max(0, n))
    }
  }
  if (!out.ring && !out.bars) out.bars = true
  return out
}

// Keep explicit v0/v1 layer choices in the classic scene. New profiles open on Eclipse.
export function migrateViz(raw: unknown): VizSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_VIZ }
  return normalizeViz({ ring: true, grid: true, mirrorBars: false, ...raw, scene: 'Spectrum' })
}
