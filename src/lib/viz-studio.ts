import { BANDS, type SoundFrame } from './viz-audio'
import type { Scene, VizSettings } from './viz-settings'

type Pen = CanvasRenderingContext2D
type Pair = readonly [string, string]
const { sin, cos, PI, min, max, abs } = Math
const tau = 2*PI

function disc(c: Pen, x: number, y: number, radius: number) {
  c.beginPath()
  c.arc(x, y, radius, 0, tau)
}

// Project the twisted ribbon in three dimensions. Adjacent strands share
// the same centreline, spectrum samples and local basis for each angle.
const count = 320
const path = new Float32Array((count + 1)*8)
const flecks = Float32Array.from({ length: 2100 }, (_, i) => {
  const x = sin((i+17)*34.89)*12872
  return x - Math.floor(x)
})
const blooms = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>()

function caustic(c: Pen, s: SoundFrame, v: VizSettings, colors: Pair, reduced: boolean) {
  const size = min(1000, 1000*c.canvas.width/c.canvas.height)
  const thumb = c.canvas.height <= 220
  const t = s.time*.54 + v.seed*2.01
  const motion = reduced ? .18 : 1
  const gain = 1.36*v.intensity*motion
  const hit = s.pulse*gain
  const bass = s.bass*gain
  const air = s.treble*gain
  const key = (s.mid-s.bass)*gain
  const ax = .42*sin(t*.78)+.36*key+.14
  const ay = .4*cos(t*.62)+.22*air
  const cx = cos(ax), sx = sin(ax), cy = cos(ay), sy = sin(ay)
  const spread = .211 + .062*hit + .075*s.mid*gain
  const [cold, hot] = colors
  if (v.atmosphere) {
    const halo = c.createRadialGradient(0,0,0,0,0,490)
    halo.addColorStop(0,'#00000000')
    halo.addColorStop(.58,'#152a48')
    halo.addColorStop(1,'#00000000')
    c.globalAlpha = .26
    c.fillStyle = halo
    c.fillRect(-500,-500,1000,1000)
  }
  const steps = thumb ? 80 : v.eco ? 160 : count
  const strands = thumb ? 21 : v.eco ? 47 : 81
  c.save()
  c.scale(size*.00093, size*.00093)
  c.rotate(.13*sin(t*.84)+.18*key)
  for (let j=0; j<=steps; j++) {
    const i = j*8
    const a = tau*j/steps
    const f = .5+.49*sin(2*a+t*.69)
    const e = s.bands[Math.floor(f*(BANDS-1))]*gain
    const theta = a+.23*sin(a*3-t*.81)+(v.rotation ? .34*t : 0)
    const twist = 3*a+.55*sin(2*a+t)+1.3*t+.4*key
    path[i] = cos(theta)
    path[i+1] = sin(theta)
    path[i+2] = .48+.08*sin(5*a+t*.5)+.045*cos(2*a-t)+.065*bass+.053*hit+.07*e+.041*sin(13*a+t)*air
    path[i+3] = .21*sin(2*a-.71*t)+.13*cos(3*a+t)+.06*sin(6*a+2*t)+.09*e
    path[i+4] = spread*cos(twist)
    path[i+5] = spread*sin(twist)
    path[i+6] = sin(4*a-2*t)
    path[i+7] = cos(4*a-2*t)
  }

  const power = (.64+1.2*v.glow) * (.7+.38*bass+.4*hit)
  const ink = c.createLinearGradient(-315,-210,315,210)
  ink.addColorStop(0, cold)
  ink.addColorStop(.26, cold)
  ink.addColorStop(.48, hot)
  ink.addColorStop(.69, hot)
  ink.addColorStop(1, cold)
  c.lineWidth = thumb ? 4 : 1.22
  for (let k=0; k<strands; k++) {
    const u = 2*k/(strands-1)-1
    const edge = abs(u)>.955
    const bend = .053*cos(3*u), shear = .053*sin(3*u)
    c.strokeStyle = edge ? (u<0 ? hot : cold) : ink
    c.globalAlpha = min(.86, power*(edge ? .45 : .071+.255*flecks[k]**4)*(thumb ? 2 : v.eco ? 1.32 : 1))
    c.beginPath()
    for (let j=0; j<=steps; j++) {
      const i = j*8
      const r = path[i+2]+path[i+4]*u+path[i+6]*bend+path[i+7]*shear
      const x = r*path[i], y = r*path[i+1], z = path[i+3]+path[i+5]*u
      const depth = y*sx+z*cx
      const lens = 1510/(3.15-x*sy-depth*cy)
      c.lineTo((x*cy-depth*sy)*lens,(y*cx-z*sx)*lens)
    }
    c.stroke()
  }
  if (v.particles && !thumb) {
    for (let k=0; k<flecks.length; k++) {
      const q = flecks[k], u = flecks[(k+573)%flecks.length]
      const i = (k%steps)*8
      const drift = (q**5)*(.26+hit*.28+.18*cos(t+q*63))
      const r = path[i+2]+path[i+4]*(u*2-1)+drift
      const x = r*path[i], y = r*path[i+1], z = path[i+3]+path[i+5]*(u*2-1)
      const depth = y*sx+z*cx
      const lens = 1510/(3.15-x*sy-depth*cy)
      const d = 1.35+3.5*u**8
      c.fillStyle = k%3 ? cold : hot
      c.globalAlpha = min(.9, (.16+.14*sin(t*7+k)+.3*air+.14*hit)*power)
      c.fillRect((x*cy-depth*sy)*lens, (y*cx-z*sx)*lens, d,d)
    }
  }
  c.restore()
  const canvas = c.canvas
  const edge = min(canvas.width,canvas.height)
  const x = (canvas.width-edge)/2, y = (canvas.height-edge)/2
  let reflection: HTMLCanvasElement | undefined
  if (!thumb && v.glow > 0) {
    let glow = blooms.get(canvas)
    if (!glow) {
      glow = document.createElement('canvas')
      blooms.set(canvas,glow)
    }
    const g = glow.getContext('2d')!
    for (const dim of [36, 112]) {
      // Separate small levels in one reusable surface.
      if (glow.width !== 112) glow.width = glow.height = 112
      g.drawImage(canvas,x,y,edge,edge,0,0,dim,dim)
      g.globalCompositeOperation = 'destination-in'
      const mask = g.createRadialGradient(dim/2,dim/2,0,dim/2,dim/2,dim/2)
      mask.addColorStop(.7,'#fff')
      mask.addColorStop(1,'#fff0')
      g.fillStyle = mask
      g.fillRect(0,0,dim,dim)
      g.globalCompositeOperation = 'source-over'
      c.globalAlpha = v.glow*(dim===112 ? .66 : .32)
      c.drawImage(glow,0,0,dim,dim,-size/2,-size/2,size,size)
    }
    reflection = glow
  }
  const radius = size*(.079+.019*bass+.011*hit)
  c.save()
  c.globalCompositeOperation = 'source-over'
  c.globalAlpha = 1
  disc(c,0,0,radius)
  c.clip()
  c.rotate(PI)
  c.fillStyle = '#020408'
  c.fillRect(-radius,-radius,2*radius,2*radius)
  // Reuse the bloom pass instead of snapshotting the entire canvas into itself.
  if (reflection) c.drawImage(reflection,-radius*1.12,-radius*1.12,2.24*radius,2.24*radius)
  const glass = c.createRadialGradient(0,0,0,0,0,radius)
  glass.addColorStop(0,'#01031088')
  glass.addColorStop(.78,'#07091b55')
  glass.addColorStop(.96,'#14203677')
  glass.addColorStop(1,'#d6f6ff88')
  c.fillStyle = glass
  c.fillRect(-radius,-radius,2*radius,2*radius)
  c.restore()
  const glint = c.createRadialGradient(-radius*.5,-radius*.6,0,-radius*.5,-radius*.6,radius*.2)
  glint.addColorStop(0,'#deffffaa')
  glint.addColorStop(1,'#8edbff00')
  c.fillStyle = glint
  disc(c,0,0,radius)
  c.fill()
  c.globalAlpha = .82
  c.strokeStyle = cold
  c.lineWidth = 1.8
  c.beginPath()
  c.arc(0,0,radius,3.5,4.3)
  c.stroke()
}

function history(s: SoundFrame, age: number, i: number) {
  return s.history[((s.head+180-age)%180)*BANDS+i]
}

function wave(c: Pen, s: SoundFrame, colors: Pair, w: number, h: number, gain: number) {
  let start = 0
  for (let i=1; i<128; i++) {
    if (s.wave[i-1]<128 && s.wave[i]>=128) { start=i; break }
  }
  const gradient = c.createLinearGradient(-w,0,w,0)
  gradient.addColorStop(0,colors[0])
  gradient.addColorStop(.5,'#fff')
  gradient.addColorStop(1,colors[1])
  c.strokeStyle = gradient
  c.beginPath()
  for (let i=0; i<384; i++) {
    const y = (s.wave[start+i]-128)/128
    c.lineTo(w*(2*i/383-1), h*min(1,max(-1,y*gain*1.25)))
  }
  c.globalAlpha = .16
  c.lineWidth = 13
  c.stroke()
  c.globalAlpha = .95
  c.lineWidth = 3
  c.stroke()
}

function radial(c: Pen, s: SoundFrame, colors: Pair, r: number, gain: number) {
  const inner = r*(.42+.035*s.pulse*gain)
  c.save()
  c.globalCompositeOperation = 'source-over'
  c.fillStyle = '#030917'
  disc(c,0,0,r*.84)
  c.fill()
  const gradient = c.createRadialGradient(0,0,inner,0,0,r)
  gradient.addColorStop(0,colors[0])
  gradient.addColorStop(.72,colors[1])
  gradient.addColorStop(1,'#fff8da')
  c.strokeStyle = gradient
  c.lineWidth = max(1.6,r*.0065)
  c.beginPath()
  for (let i=0; i<290; i++) {
    const angle = i*tau/290-PI/2
    const bin = i*63/290
    const k = Math.floor(bin)
    const level = s.bands[k]+(s.bands[k+1]-s.bands[k])*(bin-k)
    const end = inner+r*(.02+.49*min(1,level*gain))
    const x = cos(angle), y = sin(angle)
    c.moveTo(x*inner,y*inner)
    c.lineTo(x*end,y*end)
    c.moveTo(x*(end+6),y*(end+6))
    c.lineTo(x*(end+9),y*(end+9))
  }
  c.stroke()
  c.strokeStyle = colors[0]
  disc(c,0,0,inner*.91)
  c.stroke()
  wave(c,s,colors,inner*.8,inner*.42,gain)
  c.restore()
}

const buffers = new WeakMap<SoundFrame, ImageData>()
const strips = new WeakMap<SoundFrame, HTMLCanvasElement>()
function spectrum(c: Pen, s: SoundFrame, colors: Pair, w: number, h: number, gain: number) {
  let strip = strips.get(s)
  if (!strip) {
    strip = document.createElement('canvas')
    strip.width = 180
    strip.height = BANDS
    strips.set(s,strip)
  }
  const g = strip.getContext('2d')!
  // One small, chronological log-frequency image. Newest samples are on the right.
  let pixels = buffers.get(s)
  if (!pixels) {
    pixels = g.createImageData(180,BANDS)
    buffers.set(s,pixels)
  }
  const palette = colors.map(value => value.startsWith('#')
    ? [1,3,5].map(i => parseInt(value.slice(i,i+2),16))
    : value.match(/\d+/g)!.map(Number))
  for (let age=0; age<180; age++) {
    for (let i=0; i<BANDS; i++) {
      const pos = ((63-i)*180+179-age)*4
      const v = min(1, Math.sqrt(history(s,age,i))*gain)
      const mix = min(1,max(0,v*3-1.72))
      for (let k=0; k<3; k++) pixels.data[pos+k] = 5+k*6+v*v*(palette[0][k]*(1-mix)+palette[1][k]*mix+max(0,v-.85)*500)
      pixels.data[pos+3] = 255
    }
  }
  g.putImageData(pixels,0,0)
  c.drawImage(strip,-w,-h,2*w,2*h)
  c.fillStyle = '#fafafa'
  c.fillRect(w-2,-h,2,h*2)
}

function waterfall(c: Pen,s: SoundFrame,colors: Pair,w: number,h: number,gain: number) {
  c.save()
  c.globalCompositeOperation = 'source-over'
  const ink = c.createLinearGradient(0,-h,0,h)
  ink.addColorStop(0,colors[1])
  ink.addColorStop(.85,colors[0])
  ink.addColorStop(1,'#f5ffff')
  c.fillStyle = '#040811'
  c.strokeStyle = ink
  for (let age=75; age>=0; age--) {
    const depth = 1-age/75
    const z = depth/(2.6-1.6*depth)
    const left = w*(-.51-.74*z), span = w*(1.24+1.24*z)
    c.beginPath()
    for (let i=0; i<BANDS; i++) {
      const u = i/63
      const a = history(s,age,i)
      const value = .6*a+.2*history(s,age,max(0,i-1))+.2*history(s,age,min(63,i+1))
      const y = h*(-.31+z*1.33-.22*(u-.5)-min(1,gain*value)*(.61+.42*z))
      c.lineTo(left+span*u,y)
    }
    c.lineWidth = 2+z*1.5
    c.globalAlpha = .54+.46*depth
    c.stroke()
    c.lineTo(left+span,h*1.2)
    c.lineTo(left,h*1.2)
    c.globalAlpha = 1
    c.fill()
  }
  c.restore()
}

export function drawStudio(c: Pen, scene: Scene, s: SoundFrame, v: VizSettings, palette: Pair, reduced: boolean) {
  if (scene==='Eclipse' || scene==='Silk' || scene==='Ridge' || scene==='Spectrum') return false
  const colors: Pair = v.color==='Theme' ? ['#38d8ff','#ff8540'] : palette
  const w = 500*c.canvas.width/c.canvas.height
  const gain = (.2+1.28*v.intensity)*(reduced ? .55 : 1)
  c.globalAlpha = 1
  if (scene==='Caustic') caustic(c,s,v,colors,reduced)
  else if (scene==='Radial') radial(c,s,colors,min(w,500)*.93,gain)
  else if (scene==='Waveform') wave(c,s,colors,w,340,gain)
  else if (scene==='Waterfall') waterfall(c,s,colors,w,430,gain)
  else if (scene==='Spectrogram') spectrum(c,s,colors,w*.95,380,gain)
  else {
    // Give landscape windows a wide scope and stack the history plots alongside.
    const wide = w>600
    c.save()
    c.translate(wide ? -w*.5 : 0,wide ? 0 : -260)
    wave(c,s,colors,wide ? w*.48 : w,170,gain)
    radial(c,s,colors,wide ? min(422,w*.44) : min(210,w*.72),gain)
    c.restore()
    c.save()
    c.translate(wide ? w*.49 : 0,wide ? -233 : 78)
    spectrum(c,s,colors,w*(wide ? .465 : .94),wide ? 175 : 82,gain)
    c.translate(0,wide ? 470 : 264)
    c.beginPath()
    c.rect(-w*(wide ? .47 : 1),-220,2*w*(wide ? .47 : 1),460)
    c.clip()
    waterfall(c,s,colors,w*(wide ? .47 : 1),wide ? 208 : 143,gain)
    c.restore()
  }
  return true
}
