import React from 'react'
import { Check, Dices, RotateCcw, X } from 'lucide-react'
import { COLORS, SCENES, type Scene, type VizSettings } from '@/lib/viz-settings'
import { useVizStore } from '@/store/visualizer'
import { ScenePreview } from './SceneCanvas'

export default function SceneControls({ active, close }: { active: Scene; close: () => void }) {
  const v = useVizStore()
  function toggle(key: keyof Pick<VizSettings, 'eco' | 'rotation' | 'particles' | 'bubbles' | 'grid' |
    'atmosphere' | 'ring' | 'bars' | 'mirrorBars' | 'follow'>, label: string, disabled = false) {
    return (
      <button className="viz-switch" role="switch" aria-checked={v[key]} disabled={disabled}
        onClick={() => v.update({ [key]: !v[key] })}>
        {label}<i />
      </button>
    )
  }
  return (
    <section className="viz-panel viz-glass" aria-label="Visualizer settings">
      <header>
        <strong>Visuals</strong>
        <button title="Reset visualizer" onClick={v.reset}><RotateCcw size={14} /> Reset</button>
        <button aria-label="Close settings" onClick={close}><X size={16} /></button>
      </header>
      <div className="viz-scroll">
        <div className="viz-choices">
          {SCENES.map((scene, i) => (
            <button key={scene} aria-pressed={active === scene} title={`${scene} (${i + 1})`}
              onClick={() => v.update({ scene, follow: false })}>
              <ScenePreview scene={scene} color={v.color} />
              <span>{scene}{active === scene && <Check size={13} />}</span>
            </button>
          ))}
        </div>
        {toggle('follow', 'Match scene to music')}
        {v.follow && <p className="viz-hint">Uses 7 seconds of sound on this device. Pick a scene to switch back to manual.</p>}
        <h3>Color</h3>
        <div className="viz-colors">
          {(Object.keys(COLORS) as VizSettings['color'][]).map(key => {
            const pair = COLORS[key] ?? ['var(--accent)', 'var(--accent2)']
            return (
              <button key={key} aria-pressed={key === v.color} onClick={() => v.update({ color: key })}>
                <i style={{ background: `linear-gradient(110deg,${pair[0]},${pair[1]})` }} />{key}
              </button>
            )
          })}
        </div>
        <h3>Response</h3>
        {([['intensity', 'Sensitivity'], ['glow', 'Glow'], ['ringSpeed', 'Motion']] as const).map(([key, label]) => (
          <label key={key}>
            {label}
            <input type="range" min="0" max="1" step="0.01" aria-label={label} value={v[key]}
              onChange={e => v.update({ [key]: Number(e.target.value) })} />
            <span>{Math.round(v[key] * 100)}%</span>
          </label>
        ))}
        <h3>Layers</h3>
        <div className="viz-layers">
          {active === 'Spectrum' && <>
            {toggle('bars', 'Bars', !v.ring)}
            {toggle('ring', 'Ring', !v.bars)}
            {toggle('mirrorBars', 'Mirror', !v.bars)}
          </>}
          {(active === 'Eclipse' || (active === 'Spectrum' && v.ring)) && toggle('rotation', 'Rotation')}
          {toggle('particles', 'Stars')}
          {toggle('bubbles', 'Embers')}
          {toggle('atmosphere', 'Atmosphere')}
          {toggle('grid', 'Grid')}
        </div>
        <div className="viz-foot">
          {toggle('eco', 'Eco mode · 30 fps')}
          {active !== 'Spectrum' && <button onClick={() => v.update({ seed: (v.seed + 1) % 1000 })}>
            <Dices size={15} /> Vary pattern
          </button>}
        </div>
      </div>
    </section>
  )
}
