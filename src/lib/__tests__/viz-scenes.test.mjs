import test from 'node:test'
import assert from 'node:assert/strict'
import { BANDS, bandEdges, createBandReader, classify, SoundFrame } from '../viz-audio.ts'
import { DEFAULT_VIZ, migrateViz, normalizeViz } from '../viz-settings.ts'
import { EXPORT_KIND, parseSettingsExport } from '../settings-schema.ts'

test('band edges map the same bass and treble frequencies across output devices', () => {
  for (const rate of [32000, 44100, 48000, 96000]) {
    const edges = bandEdges(rate, 2048)
    assert.equal(edges.length, BANDS + 1)
    assert.ok(edges.every((x, i) => x >= 1 && x <= 1024 && (!i || x >= edges[i - 1])))
    assert.ok(Math.abs(edges[16] * rate / 2048 - 144) < 24)
    assert.ok(Math.abs(edges[47] * rate / 2048 - 3015) < 50)
  }
})

test('band reader reuses its output and separates bass from high notes', () => {
  let bin = 3
  const read = createBandReader({
    context: { sampleRate: 48000 }, fftSize: 2048, frequencyBinCount: 1024,
    getByteFrequencyData(buf) { buf.fill(0); buf[bin] = 240 },
  })
  const frame = read()
  assert.ok(frame.slice(0, 16).includes(240))
  assert.ok(frame.slice(16).every(x => x === 0))
  bin = 370
  assert.equal(frame, read())
  assert.ok(frame.slice(47).includes(240))
  assert.ok(frame.slice(0, 47).every(x => x === 0))
})

test('a fresh attack registers behind a sustained loud note and then decays', () => {
  const s = new SoundFrame()
  const data = new Uint8Array(BANDS)
  data[23] = 255
  for (let i = 0; i < 50; i++) s.update(data, 1 / 60, false)
  assert.equal(s.pulse, 0)
  data.fill(240, 0, 12)
  s.update(data, 1 / 60, false)
  assert.ok(s.pulse > 0.9)
  assert.ok(s.bass > s.treble)
  for (let i = 0; i < 60; i++) s.update(data, 1 / 60, false)
  assert.ok(s.pulse < 0.01)
  assert.ok(s.bands.every(x => x >= 0 && x <= 1))
})

test('time-based decay matches at 30 and 60 Hz', () => {
  function simulate(rate) {
    const s = new SoundFrame()
    const buf = new Uint8Array(BANDS).fill(180)
    for (let i = 0; i < rate; i++) s.update(buf, 1 / rate, false)
    buf.fill(0)
    for (let i = 0; i < rate / 5; i++) s.update(buf, 1 / rate, false)
    return s.bands[4]
  }
  assert.ok(Math.abs(simulate(30) - simulate(60)) < 0.00001)
})

test('sound profiles map to distinct scenes and ignore silence and opt-out', () => {
  assert.equal(classify(0.75, 0.05).scene, 'Eclipse')
  assert.equal(classify(0.06, 0.01).scene, 'Silk')
  assert.equal(classify(0.34, 0.12).scene, 'Ridge')
  assert.equal(classify(0.19, 0.36).scene, 'Spectrum')
  const s = new SoundFrame()
  const buf = new Uint8Array(BANDS)
  for (let i = 0; i < 250; i++) s.update(buf, 1 / 30, true)
  buf.fill(192, 0, 15)
  for (let i = 0; i < 250; i++) s.update(buf, 1 / 30, false)
  for (let i = 0; i < 200; i++) s.update(buf, 1 / 30, true)
  assert.equal(s.profile, null)
  for (let i = 0; i < 15; i++) s.update(buf, 1 / 30, true)
  assert.equal(s.profile.scene, 'Eclipse')
  buf.fill(0).fill(255, 50)
  for (let i = 0; i < 250; i++) s.update(buf, 1 / 30, true)
  assert.equal(s.profile.scene, 'Eclipse')
})

test('legacy visualizer options survive, invalid data cannot mask store actions or blank Spectrum', () => {
  const legacy = migrateViz({ bars: false, glow: 0.2, colors: 'legacy', reset: 1234 })
  assert.equal(legacy.scene, 'Spectrum')
  assert.equal(legacy.ring, true)
  assert.equal(legacy.bars, false)
  assert.equal(legacy.glow, 0.2)
  assert.ok(!('reset' in legacy) && !('colors' in legacy))
  const bad = normalizeViz({ color: '__proto__', scene: 'fog', particles: 1, bars: false, ring: false, glow: 4, ringSpeed: -1 })
  assert.deepEqual(bad, { ...DEFAULT_VIZ, glow: 1, ringSpeed: 0 })
})

test('visualizer settings round-trip in backups including zero and false values', () => {
  const visualizer = { ...DEFAULT_VIZ, scene: 'Ridge', color: 'Solar', glow: 0, particles: false, follow: true, eco: true, seed: 3 }
  const read = v => parseSettingsExport(JSON.stringify({ kind: EXPORT_KIND, visualizer: v })).visualizer
  assert.deepEqual(read(visualizer), visualizer)
  assert.deepEqual(read(undefined), DEFAULT_VIZ)
})

test('live scopes reuse one packet and retain only six seconds of frequency history', () => {
  const read = createBandReader({
    context: { sampleRate: 48000 }, fftSize: 2048, frequencyBinCount: 1024,
    getByteFrequencyData(buf) { buf.fill(255) },
    getByteTimeDomainData(buf) { buf.fill(153) },
  }, true)
  const packet = read()
  assert.equal(read(), packet)
  assert.equal(packet.length, 576)
  const s = new SoundFrame()
  for (let i = 0; i < 361; i++) s.update(packet, 1 / 30, false)
  assert.equal(s.head, 1)
  assert.equal(s.history.length, 180 * BANDS)
  assert.ok(s.history.every(x => x > 0.99))
  assert.ok(s.wave.every(x => x === 153))
})

test('all studio scenes survive backup and restore', () => {
  for (const scene of ['Caustic', 'Atlas', 'Waveform', 'Radial', 'Spectrogram', 'Waterfall']) {
    const visualizer = { ...DEFAULT_VIZ, scene, color: 'Ember', eco: true }
    assert.deepEqual(parseSettingsExport(JSON.stringify({ kind: EXPORT_KIND, visualizer })).visualizer, visualizer)
  }
})
