// The trains of the 3D view: which cars they are made of, with their measurements in metres. Lengths along a car count
// from its front, heights from the top of the rail. Shapes and plain colours only: no names, logos or lettering.
import { Mode } from '../sim'
import type { Sheet } from './build'

export type Tone = 'body' | 'second' | 'line' | 'sill' | 'band' | 'roof' | 'door' | 'front' | 'mask' | 'skirt' | 'first'
  | 'glass' | 'screen' | 'lamp' | 'display' | 'dark' | 'frame' | 'rubber' | 'metal' | 'steel' | 'grille' | 'seam' | 'gear' | 'insulator'
/** Half a cross-section from the floor to the middle of the roof: half width, height. */
export type Outline = [number, number][]
export interface Area { from?: number; to?: number; low: number; high: number; tone: Tone; layer?: number }
/** `lean`: metres its front edge moves back for every metre up. */
export interface Pane { from: number; to: number; low: number; high: number; tone?: Tone; round?: number; lean?: number; side?: 1 | -1 }
/** `side`: only on the left (1) or on the right (-1). */
export interface Door { at: number; wide: number; low: number; high: number; tone?: Tone; sill?: number; side?: 1 | -1 }
/** `other`: it belongs to the neighbouring car, which rests on it as well. `hidden`: only the wheels show. `road`: tyres under round arches. */
export interface Bogie { at: number; base: number; wheel: number; axles?: number; hidden?: boolean; other?: boolean; road?: boolean }
export interface Mark { low: number; high: number; wide: number; wideTop?: number; tone: Tone; layer?: number; round?: number }
export interface Lamp { y: number; z: number; wide: number; high: number; tilt?: number }
/** A cab front: how far its middle line lies behind the foremost point at each height, and how it bends away sideways. */
export interface Nose {
  profile: [number, number][]; sweep: number; power: number; round: number; soft: number; marks: Mark[]; lamps: Lamp[]
  /** Dark crash boxes beside the coupler. */
  guard?: boolean; top?: number; coupler?: 'auto' | 'buffers'; plough?: boolean; wiper?: [number, number]; mirror?: number
}
export interface CarPlan {
  length: number; outline: Outline; gaps: [number, number]; nose?: Nose; tail?: Nose; bogies: Bogie[]; pivots?: [number, number]
  windows: Pane[]; doors: Door[]; areas?: Area[]; band?: Area[]; first?: Area[]; boxes?: { from: number; to: number; y: number; low: number; high: number; tone?: Tone }[]
  roof: { from: number; to: number; wide: number; high: number; tone?: Tone }[]; roofFrom?: number; pantographs?: number[]; facing?: 1 | -1; gangway?: 'coach'; gauge?: 1
  /** Height below which the body is open around the wheels. */
  open?: number
  /** The two poles of a trolleybus. */
  poles?: number
  /** Anything that measurements cannot describe, drawn from the middle of the vehicle; `bare` leaves out the body. */
  draw?: (s: Sheet, fine: boolean) => void; bare?: boolean
  /** A funicular whose cabins turn to stay level: the frame follows the slope as a whole. */
  rigid?: boolean
}
export interface Livery { colours: Partial<Record<Tone, string>> & { body: string }; areas: Area[]; /** The stripes run on around the front. */ around?: boolean }
/** One car as it is built: a plan in its colours. `kind` is the simpler shape that stands for it far away. */
export interface Design { plan: CarPlan; livery: Livery; kind: 'coach' | 'double' | 'loco' | 'tram' | 'bus' | 'boat' | 'cabin' | 'slope' }
export interface Train { cars: { design: number; turned: boolean }[]; length: number }

// ---------------------------------------------------------------- colours

export const colours = (body: string, more: Partial<Record<Tone, string>> = {}, areas: Area[] = [], around = false): Livery => {
  const roof = more.roof ?? '#53585d', part = (i: number) => Math.min(255, Math.round(parseInt(roof.slice(i, i + 2), 16) * 1.12 + 8)).toString(16).padStart(2, '0')
  return { colours: { body, band: '#23272b', roof, door: body, front: body, mask: '#0f1113', skirt: body, gear: `#${part(1)}${part(3)}${part(5)}`, ...more }, areas, around }
}
const RED = '#cf1319', WHITE = '#e6e7e4'
const SBB = colours(WHITE, { second: '#aab6c2', line: RED, front: RED, door: '#c3161b', roof: '#474d55', sill: '#2c3034' })
const LONG = colours('#e4e5e3', { second: '#aab6c2', line: '#b9bdbf', front: RED, door: '#c3161b', roof: '#5b6065', sill: '#3a3e42' })
const LOCO = colours('#c9151c', { front: '#c9151c', roof: '#6a6e71', skirt: '#4a4d50', sill: '#b9bcbc' })
const ZVV = colours('#e3e5e6', { band: '#1c2f63', line: '#1c2f63', front: RED, door: '#c3161b', roof: '#6d7276' })
const BLS = colours('#b4bcc0', { line: '#dde06a', front: '#e3e35f', door: '#8fc31f', roof: '#8d979c', skirt: '#a7afb3' })
const SOB = colours('#ecebe6', { line: '#a3623a', front: '#a3623a', door: '#a3623a', roof: '#4d4f52', sill: '#33353a' })
const COPPER = colours('#a9673f', { line: '#8a5030', front: '#a9673f', door: '#6d4029', roof: '#4b4a4a', sill: '#3b3937' })
const THURBO = colours('#ecedec', { line: '#c9cdce', front: '#ecedec', door: '#178a93', roof: '#6c7276', sill: '#178a93' })
const RHB = colours('#c81a22', { line: '#c81a22', front: '#c81a22', door: '#b9bdbf', roof: '#8c9296', second: '#e6e4df' }, [{ low: 0.92, high: 1.04, tone: 'second' }], true)
const TPF = colours('#e8e9e8', { line: '#4a4f54', front: '#2e3337', door: '#b3202a', roof: '#565b60', sill: '#b3202a' })
const REGIONALPS = colours('#e7e8e6', { line: '#c42230', front: '#c42230', door: '#c42230', roof: '#5a5f64' })
const LEMAN = colours('#e8eaeb', { line: '#d2d6d8', front: '#1d2a44', door: '#c8202c', roof: '#6e7479', sill: '#1d2a44' })
const ICE = colours('#eceded', { line: '#eceded', front: '#eceded', door: '#dfe1e1', roof: '#a9adb0', second: '#c8202c' }, [{ low: 1.24, high: 1.36, tone: 'second' }])
const TGV = colours('#c9ced3', { line: '#aeb5bc', front: '#2a3350', door: '#a11f3a', roof: '#7f868d', second: '#31406b' }, [{ low: 0.95, high: 1.3, tone: 'second' }])
const PENDOLINO = colours('#e6e7e5', { line: RED, front: RED, door: '#c3161b', roof: '#5a6066', sill: '#43484c' })
const RAILJET = colours('#7a1420', { line: '#5a0f18', front: '#b3121d', door: '#54585c', roof: '#5a5e61', second: '#46494d' }, [{ low: 1.0, high: 1.32, tone: 'second' }])
const FOREIGN = colours('#d3d6d8', { door: '#c0392b', roof: '#7a8085', second: '#4b5c6e' }, [{ low: 1.0, high: 1.3, tone: 'second' }])
const NIGHT = colours('#1f2c52', { door: '#1f2c52', roof: '#565c63', second: '#c7ccd2' }, [{ low: 1.1, high: 1.2, tone: 'second' }])
const ZB = colours('#e8e9e7', { line: '#c51f2b', front: '#c51f2b', door: '#c51f2b', roof: '#565b60', sill: '#c51f2b' })
const MGB = colours('#c91f28', { front: '#c91f28', door: '#ebeae6', roof: '#7b8185', second: '#ebeae6' }, [{ low: 0.62, high: 1.22, tone: 'second' }, { low: 2.86, high: 3.04, tone: 'second' }], true)
const BOB = colours('#24418a', { front: '#24418a', door: '#dfe3e6', roof: '#3a4048', second: '#f1c62c' }, [{ low: 1.5, high: 2.95, tone: 'second' }, { low: 0.98, high: 1.05, tone: 'line' }])
const MOB = colours('#1d3f73', { door: '#1d3f73', roof: '#7a7f83', second: '#e9e6da' }, [{ low: 1.7, high: 3.0, tone: 'second' }])
const RBS = colours('#e2571b', { door: '#23272a', front: '#e2571b', roof: '#5b6064', second: '#eceae4' }, [{ low: 0.95, high: 1.15, tone: 'second' }], true)
const APPENZELL = colours('#c9202b', { door: '#c9202b', front: '#c9202b', roof: '#5b6064', second: '#e8e8e4' }, [{ low: 0.7, high: 1.25, tone: 'second' }], true)
const AARGAU = colours('#e9ebec', { door: '#0f62a6', front: '#0f62a6', roof: '#62686d', line: '#0f62a6' })
const CHABLAIS = colours('#e7eae5', { door: '#4d983c', front: '#4d983c', roof: '#666c70', line: '#4d983c' })
const SZU = colours('#cc2a26', { door: '#e9e9e5', front: '#cc2a26', roof: '#5b6064', second: '#f0a01d' }, [{ low: 0.7, high: 1.0, tone: 'second' }], true)
const FORCH = colours('#c9252c', { door: '#e9e9e5', roof: '#6b7074', second: '#e9e9e5' }, [{ low: 2.75, high: 3.0, tone: 'second' }])
const LEB = colours('#e8ebe6', { door: '#2f8d4d', front: '#2f8d4d', roof: '#666c70', line: '#2f8d4d' })
const NSTCM = colours('#c62a2a', { door: '#e6a21c', roof: '#696e72', second: '#e6a21c' }, [{ low: 0.7, high: 1.0, tone: 'second' }], true)
const JURA = colours('#c8242d', { door: '#e9e6da', roof: '#696e72', second: '#e9e6da' }, [{ low: 1.35, high: 2.75, tone: 'second' }])
const SEELAND = colours('#ea7a1b', { door: '#ece9e2', front: '#ea7a1b', roof: '#5b6064', second: '#ece9e2' }, [{ low: 0.7, high: 1.1, tone: 'second' }], true)
const TICINO = colours('#2c5fa3', { door: '#e8ebee', roof: '#686e73', second: '#e8ebee' }, [{ low: 1.35, high: 2.8, tone: 'second' }])
const WENGEN = colours('#2b6a3e', { door: '#edc83f', roof: '#626a63', second: '#edc83f' }, [{ low: 1.4, high: 2.8, tone: 'second' }])
const BIERE = colours('#2c6f4a', { door: '#e9ebe5', roof: '#666c70', second: '#e9ebe5' }, [{ low: 2.7, high: 2.95, tone: 'second' }])
const NEUCHATEL = colours('#3f8a3f', { door: '#ece6cf', roof: '#666c70', second: '#ece6cf' }, [{ low: 1.35, high: 2.8, tone: 'second' }])
const LUGANO = colours('#ecebe8', { door: '#dd6f1c', front: '#dd6f1c', roof: '#666c70', line: '#dd6f1c' })
const RIVIERA = colours('#e6ecee', { door: '#2d8fb5', front: '#2d8fb5', roof: '#666c70', line: '#2d8fb5' })
const RACKRED = colours('#bf2a2c', { door: '#bf2a2c', roof: '#7a7f83', second: '#e8e4da' }, [{ low: 1.4, high: 2.8, tone: 'second' }])
const JUNGFRAU = colours('#c8202b', { door: '#d9b13a', roof: '#6d7276', second: '#d9b13a' }, [{ low: 1.2, high: 1.35, tone: 'second' }], true)
const GORNER = colours('#8a5a2b', { door: '#8a5a2b', roof: '#7a7f83', second: '#ece8dd' }, [{ low: 1.3, high: 2.8, tone: 'second' }])
const PLAIN = colours('#e6e8e9', { door: '#5b7285', front: '#5b7285', roof: '#6b7074', line: '#5b7285' })

// ---------------------------------------------------------------- building blocks

/** Windows of one height from a flat list: from, to, from, to… */
export const row = (low: number, high: number, at: number[], more: Partial<Pane> = {}): Pane[] => Array.from({ length: at.length / 2 }, (_, i) => ({ from: at[2 * i]!, to: at[2 * i + 1]!, low, high, ...more }))
/** `n` equal openings between two points. */
export const even = (from: number, to: number, n: number, post = 0.3) => Array.from({ length: n }, (_, i) => { const w = (to - from + post) / n; return [from + w * i, from + w * (i + 1) - post] }).flat()
export const doors = (low: number, high: number, wide: number, at: number[], more: Partial<Door> = {}): Door[] => at.map((x) => ({ at: x, wide, low, high, ...more }))
export const gear = (high: number, wide: number, at: number[]) => Array.from({ length: at.length / 2 }, (_, i) => ({ from: at[2 * i]!, to: at[2 * i + 1]!, wide, high }))
export const bogie = (at: number, base: number, wheel: number, more: Partial<Bogie> = {}): Bogie => ({ at, base, wheel, ...more })
/** Moves a front back, to leave room for the coupler or the buffers that belong to the length of the car. */
export const set = (n: Nose, by: number): Nose => ({ ...n, profile: n.profile.map(([z, d]) => [z, d + by]) })
type Loose = Partial<CarPlan> & { length: number }
/** Joins the common part of a family and one car; dark bands connect the windows that stand between two doors. */
export function car(kit: Partial<CarPlan> & { outline: Outline; bands?: boolean }, part: Loose): CarPlan {
  const { bands, ...rest } = kit, p: CarPlan = { gaps: [0.3, 0.3], windows: [], doors: [], bogies: [], roof: [], ...rest, ...part, areas: [...(kit.areas ?? []), ...(part.areas ?? [])] }
  if (bands) {
    const groups: Area[] = []
    for (const w of [...p.windows].sort((a, b) => a.low - b.low || a.from - b.from)) {
      if (w.tone || w.lean) continue
      const last = groups[groups.length - 1]
      if (last && last.low === w.low - 0.07 && w.from - last.to! < 2.4 && !p.doors.some((d) => d.at > last.to! - 0.3 && d.at < w.from + 0.3 && d.high > w.low)) last.to = w.to + 0.09
      else groups.push({ from: w.from - 0.09, to: w.to + 0.09, low: w.low - 0.07, high: w.high + 0.07, tone: 'band' })
    }
    p.band = groups
  }
  return p
}

export const DESIGNS: Design[] = []
const cache = new Map<CarPlan, Map<Livery, number>>()
function design(plan: CarPlan, livery: Livery, kind: Design['kind']) {
  let m = cache.get(plan)
  if (!m) cache.set(plan, (m = new Map()))
  let id = m.get(livery)
  if (id === undefined) m.set(livery, (id = DESIGNS.push({ plan, livery, kind }) - 1))
  return id
}
type Part = CarPlan | { back: CarPlan } | { plan: CarPlan; livery: Livery; back?: boolean; kind?: Design['kind'] }
export function train(livery: Livery, parts: Part[], kind: Design['kind'] = 'coach'): Train {
  const cars = parts.map((p) => 'outline' in p ? { design: design(p, livery, kind), turned: false } : 'back' in p && typeof p.back === 'object' ? { design: design(p.back, livery, kind), turned: true } : 'plan' in p ? { design: design(p.plan, p.livery, p.kind ?? kind), turned: !!p.back } : never())
  return { cars, length: cars.reduce((s, c) => s + DESIGNS[c.design]!.plan.length, 0) }
}
const never = (): never => { throw new Error('unknown part') }
const twice = (t: Train): Train => ({ cars: [...t.cars, ...t.cars], length: t.length * 2 })

// ---------------------------------------------------------------- cross-sections

const SINGLE: Outline = [[1.24, 0.4], [1.38, 0.58], [1.44, 1.15], [1.44, 2.5], [1.39, 3.05], [1.24, 3.48], [0.88, 3.8], [0.4, 3.92], [0, 3.95]]
const DOUBLE: Outline = [[1.18, 0.34], [1.33, 0.48], [1.4, 0.95], [1.4, 3.0], [1.33, 3.62], [1.14, 4.12], [0.78, 4.42], [0.36, 4.54], [0, 4.56]]
const FAST: Outline = [[1.18, 0.4], [1.36, 0.58], [1.45, 1.2], [1.44, 2.3], [1.35, 3.0], [1.14, 3.5], [0.76, 3.8], [0.36, 3.92], [0, 3.95]]
const TILT: Outline = [[1.12, 0.4], [1.3, 0.6], [1.415, 1.25], [1.39, 2.15], [1.26, 2.85], [1.02, 3.35], [0.66, 3.63], [0.3, 3.73], [0, 3.75]]
const COACH: Outline = [[1.36, 1.03], [1.41, 1.2], [1.41, 2.85], [1.35, 3.35], [1.14, 3.72], [0.74, 3.96], [0.34, 4.04], [0, 4.05]]
const ELECTRIC: Outline = [[1.4, 0.84], [1.5, 1.05], [1.5, 2.3], [1.37, 3.1], [1.16, 3.56], [0.78, 3.82], [0.36, 3.91], [0, 3.92]]
const WIDE: Outline = [[1.3, 0.36], [1.43, 0.52], [1.5, 1.1], [1.5, 2.4], [1.42, 2.95], [1.22, 3.36], [0.82, 3.64], [0.38, 3.74], [0, 3.76]]
export const METRE: Outline = [[1.12, 0.36], [1.26, 0.52], [1.325, 1.05], [1.325, 2.4], [1.26, 2.9], [1.08, 3.26], [0.72, 3.48], [0.34, 3.56], [0, 3.58]]
const HIGH: Outline = [[1.28, 0.86], [1.34, 1.04], [1.34, 2.5], [1.27, 2.95], [1.08, 3.28], [0.72, 3.5], [0.34, 3.58], [0, 3.6]]

// ---------------------------------------------------------------- fronts

const sharp = { sweep: 0.42, power: 2.6, round: 0.5, soft: 0.26, coupler: 'auto' as const, guard: true }
/** The round front of the first FLIRT trains. */
const ROUND: Nose = { ...sharp, profile: [[0.4, 0.5], [0.7, 0.1], [1.0, 0], [1.45, 0.1], [1.95, 0.45], [2.5, 1.05], [3.0, 1.7], [3.4, 2.4], [3.7, 3.05], [3.95, 4.2]], wiper: [1.6, 2.4], top: 3.72,
  marks: [{ low: 0.98, high: 3.34, wide: 1.0, wideTop: 1.42, tone: 'front', round: 0.2 }, { low: 3.34, high: 3.94, wide: 2, tone: 'roof' }, { low: 1.52, high: 3.66, wide: 0.95, wideTop: 0.82, tone: 'mask', layer: 2, round: 0.25 }, { low: 1.62, high: 3.05, wide: 0.88, wideTop: 0.79, tone: 'screen', layer: 3, round: 0.2 }, { low: 3.2, high: 3.42, wide: 0.42, tone: 'display', layer: 3 }],
  lamps: [{ y: 0.93, z: 1.14, wide: 0.34, high: 0.13, tilt: 0.4 }] }
/** The angular front of the newer ones. */
const ANGLED: Nose = { ...sharp, profile: [[0.4, 0.55], [0.92, 0.2], [1.1, 0.06], [1.5, 0], [1.72, 0.1], [3.7, 2.0], [3.95, 2.45]], sweep: 0.36, round: 0.42, wiper: [1.8, 2.7], top: 3.8,
  marks: [{ low: 1.02, high: 3.36, wide: 1.2, wideTop: 1.4, tone: 'front', round: 0.12 }, { low: 3.36, high: 3.94, wide: 2, tone: 'roof' }, { low: 1.62, high: 3.84, wide: 1.1, wideTop: 0.88, tone: 'mask', layer: 2, round: 0.12 }, { low: 1.86, high: 3.16, wide: 0.98, wideTop: 0.86, tone: 'screen', layer: 3, round: 0.12 }, { low: 3.3, high: 3.52, wide: 0.46, tone: 'display', layer: 3 }],
  lamps: [{ y: 0.98, z: 1.36, wide: 0.42, high: 0.15, tilt: 0.3 }] }
const tall = (n: Nose, top: number): Nose => { const k = (z: number) => (z <= 1.5 ? z : 1.5 + ((z - 1.5) * (top - 1.5)) / (3.95 - 1.5)); return { ...n, profile: n.profile.map(([z, d]) => [k(z), d * (z > 1.7 ? 1.12 : 1)]), marks: n.marks.map((m) => ({ ...m, low: k(m.low), high: k(m.high) })), wiper: n.wiper && [k(n.wiper[0]), k(n.wiper[1])], top: n.top && k(n.top) } }
/** Long noses for fast trains. */
const BEAK: Nose = { sweep: 0.85, power: 2, round: 0.8, soft: 0.34, profile: [[0.4, 0.55], [0.75, 0.12], [1.02, 0], [1.3, 0.1], [1.7, 0.75], [2.2, 1.7], [2.8, 2.85], [3.3, 3.9], [3.7, 4.9], [3.95, 6]], wiper: [2.1, 2.7],
  marks: [{ low: 1.24, high: 3.4, wide: 1.12, wideTop: 1.45, tone: 'front', round: 0.4 }, { low: 3.4, high: 3.94, wide: 2, tone: 'roof' }, { low: 1.98, high: 3.7, wide: 0.98, wideTop: 0.82, tone: 'mask', layer: 2, round: 0.35 }, { low: 2.08, high: 3.1, wide: 0.88, wideTop: 0.76, tone: 'screen', layer: 3, round: 0.3 }],
  lamps: [{ y: 0.86, z: 1.52, wide: 0.3, high: 0.16, tilt: 0.5 }] }
const PENDEL: Nose = { ...BEAK, sweep: 0.7, round: 0.7, profile: [[0.4, 0.5], [0.8, 0.08], [1.15, 0], [1.5, 0.15], [2.0, 0.95], [2.5, 1.85], [2.95, 2.75], [3.35, 3.7], [3.6, 4.5], [3.75, 5.4]],
  marks: [{ low: 1.0, high: 1.78, wide: 1.1, wideTop: 1.05, tone: 'front', round: 0.2 }, { low: 1.82, high: 3.42, wide: 1.02, wideTop: 0.84, tone: 'mask', layer: 2, round: 0.3 }, { low: 1.92, high: 2.9, wide: 0.92, wideTop: 0.8, tone: 'screen', layer: 3, round: 0.25 }],
  lamps: [{ y: 0.82, z: 1.3, wide: 0.34, high: 0.15, tilt: 0.3 }] }
const ARROW: Nose = { ...BEAK, profile: [[0.4, 0.5], [0.8, 0.08], [1.1, 0], [1.5, 0.3], [2.0, 1.2], [2.6, 2.4], [3.2, 3.5], [3.7, 4.6], [4.1, 6]], marks: [{ low: 1.95, high: 3.3, wide: 0.95, wideTop: 0.75, tone: 'mask', layer: 2, round: 0.35 }, { low: 2.05, high: 3.1, wide: 0.86, wideTop: 0.7, tone: 'screen', layer: 3, round: 0.3 }], lamps: [{ y: 0.86, z: 1.42, wide: 0.36, high: 0.13, tilt: 0.35 }] }
/** Fairly upright fronts with a windscreen that leans back. */
const LEANING: Nose = { ...sharp, guard: false, sweep: 0.2, round: 0.3, soft: 0.2, profile: [[0.4, 0.3], [0.9, 0.05], [1.3, 0], [1.75, 0.06], [2.3, 0.4], [3.0, 1.0], [3.5, 1.55], [3.95, 2.3]], wiper: [1.85, 2.5], top: 3.3,
  marks: [{ low: 0.9, high: 1.74, wide: 1.2, tone: 'front', round: 0.1 }, { low: 1.7, high: 3.35, wide: 1.14, wideTop: 0.98, tone: 'mask', layer: 2, round: 0.15 }, { low: 1.84, high: 2.9, wide: 1.04, wideTop: 0.92, tone: 'screen', layer: 3, round: 0.14 }],
  lamps: [{ y: 0.86, z: 1.28, wide: 0.26, high: 0.2 }] }
const squeeze = (n: Nose, top: number, wide: number): Nose => { const k = (top - 0.4) / 3.55, z = (v: number) => 0.4 + (v - 0.4) * k; return { ...n, profile: n.profile.map(([a, d]) => [z(a), d * 0.8]), marks: n.marks.filter((m) => m.tone !== 'roof').map((m) => ({ ...m, low: z(m.low), high: z(m.high), wide: m.wide * wide, wideTop: (m.wideTop ?? m.wide) * wide })), lamps: n.lamps.map((l) => ({ ...l, y: l.y * wide, z: z(l.z) })), wiper: n.wiper && [z(n.wiper[0]), z(n.wiper[1])], top: n.top && z(n.top) } }
export const NARROW = squeeze(LEANING, 3.58, 0.92)
const CRYSTAL = squeeze(ANGLED, 3.58, 0.91)
const CAR: Nose = { ...LEANING, coupler: 'buffers', plough: false, profile: [[1.0, 0.1], [1.4, 0], [1.95, 0.1], [2.6, 0.55], [3.3, 1.15], [4.05, 2.0]], marks: [{ low: 1.05, high: 1.95, wide: 1.2, tone: 'front', round: 0.1 }, { low: 1.98, high: 3.2, wide: 1.14, wideTop: 1, tone: 'screen', layer: 3, round: 0.16 }], lamps: [{ y: 0.95, z: 1.52, wide: 0.24, high: 0.2 }], top: 3.42, wiper: [2.05, 2.7] }
const ENGINE: Nose = { ...CAR, sweep: 0.3, round: 0.34, profile: [[1.0, 0.18], [1.35, 0.02], [1.7, 0], [2.0, 0.08], [2.6, 0.62], [3.1, 1.12], [3.55, 1.7], [3.92, 2.6]], marks: [{ low: 2.02, high: 3.12, wide: 1.2, wideTop: 1.02, tone: 'mask', layer: 2, round: 0.2 }, { low: 2.1, high: 3.04, wide: 1.12, wideTop: 0.96, tone: 'screen', layer: 3, round: 0.18 }], lamps: [{ y: 0.98, z: 1.52, wide: 0.42, high: 0.17 }], top: 3.24, mirror: 2.5 }

/** The side windows of a cab. */
export const cab = (from: number, to: number, low: number, high: number, lean = 0.55): Pane => ({ from, to, low, high, lean, round: 0.22, tone: 'screen' })

// ---------------------------------------------------------------- multiple units of standard gauge

const FLIRT = { outline: SINGLE, roofFrom: 3.34, bands: true, areas: [{ low: 3.14, high: 3.34, tone: 'line' }, { low: 0.38, high: 0.62, tone: 'sill' }] as Area[] }
const LOW = [1.3, 2.6] as const, ENTRY = [0.52, 2.62] as const
const flirtEnd = (other: boolean, first: boolean) => car(FLIRT, { length: 21.25, nose: set(ROUND, 0.4), gaps: [0, 0.3], bogies: [bogie(5.5, 2.7, 0.43), bogie(21.25, 2.7, 0.38, { other })],
  windows: [cab(1.75, 3.25, 1.5, 2.55), ...row(...LOW, [6.8, 8.3, 11.1, 12.6, 13, 14.6, 17.2, 18.6, 19, 20.5])], doors: doors(...ENTRY, 1.3, [9.95, 16.05]), first: first ? [{ from: 6.7, to: 14.7, low: 2.72, high: 2.82, tone: 'first' }] : [], roof: gear(4.18, 1.7, [4.4, 6.2, 6.5, 9, 10.2, 12.4, 13.2, 14.4, 17, 18.8]) })
const flirtMid = (kind: 0 | 1) => car(FLIRT, { length: 15.9, bogies: [bogie(0, 2.7, 0.38, { other: true }), bogie(15.9, 2.7, 0.38)], windows: row(...LOW, kind ? [0.76, 2.2, 2.66, 4.2, 6.2, 7.7, 8.15, 9.6, 12.1, 13.3, 13.7, 15.1] : [0.76, 2.2, 2.66, 4.2, 8.1, 9.55, 12.1, 13.3, 13.7, 15.1]), doors: doors(...ENTRY, 1.3, [5.15, 10.75]),
  roof: gear(4.16, 1.6, kind ? [4.2, 8.4] : [6.8, 10.8]), pantographs: kind ? [] : [2.1] })
const FE = flirtEnd(false, true), FF = flirtEnd(true, false), FA = flirtMid(0), FB = flirtMid(1), FC = car(FA, { ...FA, pantographs: [] })
const flirt = (l: Livery, n = 4) => train(l, [FE, FA, ...Array.from({ length: n - 4 }, (_, i) => (i % 2 ? FC : FB)), FB, { back: FF }])

const NEWER = { outline: SINGLE, roofFrom: 3.38, bands: true, areas: [{ low: 3.18, high: 3.34, tone: 'line' }] as Area[] }
const newerEnd = (other: boolean) => car(NEWER, { length: 20.8, nose: set(ANGLED, 0.35), gaps: [0, 0.3], bogies: [bogie(5.1, 2.7, 0.43), bogie(20.8, 2.7, 0.38, { other })], doors: doors(0.5, 2.7, 1.3, [10.4]),
  windows: [cab(1.7, 2.95, 1.62, 2.75, 0.7), ...row(1.33, 2.65, [3.4, 3.9], { round: 0.12 }), ...row(1.33, 2.65, [6.0, 6.7, 7.2, 9.1, 11.6, 13, 13.4, 14.8, 15.1, 16.5, 16.8, 18.2, 18.7, 20.1])], roof: gear(4.22, 1.9, [3.4, 5.4, 5.8, 8.8, 9.4, 12.6, 14, 17.4]) })
const newerMid = (kind: 0 | 1) => car(NEWER, { length: 15.82, bogies: [bogie(0, 2.7, 0.38, { other: true }), bogie(15.82, 2.7, 0.38)], doors: doors(0.5, 2.7, 1.3, [kind ? 8.3 : 9]), pantographs: kind ? [13.9] : [],
  windows: row(1.33, 2.65, kind ? [0.9, 2.3, 2.75, 4, 4.6, 5.8, 6.4, 7.1, 9.5, 10.9, 11.7, 13, 13.5, 14.8] : [1.1, 2.4, 2.9, 4.2, 4.7, 6, 6.5, 7.8, 12, 13.3, 13.7, 15.1]), roof: gear(4.2, 1.9, kind ? [2, 5.8, 6.4, 10.6] : [2.6, 6.8, 7.4, 12.4]) })
const NE = newerEnd(false), NF = newerEnd(true), NA = newerMid(0), NB = newerMid(1)
const newer = (l: Livery, n = 6) => train(l, [NE, ...Array.from({ length: n - 2 }, (_, i) => (i % 2 ? NB : NA)), { back: NF }])

const crossEnd = (other: boolean) => car(FLIRT, { length: 21.35, nose: set(ANGLED, 0.35), gaps: [0, 0.3], bogies: [bogie(5.3, 2.7, 0.43), bogie(21.35, 2.7, 0.38, { other })], doors: doors(...ENTRY, 1.3, [9.4]), windows: [cab(1.7, 2.95, 1.62, 2.75, 0.7), ...row(1.36, 2.62, [6.4, 8.2, ...even(10.6, 20.6, 5)])], roof: gear(4.2, 1.9, [3.6, 8.6, 11, 16.6]) })
const crossMid = (n: 0 | 1) => car(FLIRT, { length: 17.93, bogies: [bogie(0, 2.7, 0.38, { other: true }), bogie(17.93, 2.7, 0.38)], doors: doors(...ENTRY, 1.3, [5.2]), windows: row(1.36, 2.62, [0.8, 2.3, 2.7, 4.2, ...even(6.4, 17.1, 5)]), roof: gear(4.2, 1.9, [3, 8, 9.4, 14]), pantographs: n ? [16] : [] })
const CE = crossEnd(false), CF = crossEnd(true), CA = crossMid(0), CB = crossMid(1), CROSS = train(COPPER, [CE, CA, CB, CA, CA, CB, CA, { back: CF }])

/** Double-deck units with two doors on every car. */
const DECK = { outline: DOUBLE, roofFrom: 4.0, bands: true, gaps: [0.32, 0.32] as [number, number], areas: [{ low: 2.42, high: 2.5, tone: 'second' }] as Area[] }
const DOWN = [1.14, 2.02] as const, UP = [3.02, 3.84] as const, HALF = [1.95, 2.75] as const
const deckEnd = (nose: Nose, l: number, power: boolean, first: boolean) => { const k = l / 26.2; return car(DECK, { length: l, nose: set(nose, 0.36), gaps: [0, 0.32], bogies: [bogie(4.4 * k, 2.7, 0.46), bogie(23.1 * k, 2.5, 0.42)], doors: doors(0.5, 2.56, 1.4, [9.1 * k, 19.3 * k]),
  windows: [cab(1.8, 3.35, 1.95, 3.05, 0.75), { from: 3.95, to: 4.6, low: 1.55, high: 2.85, tone: 'grille' }, ...row(...DOWN, even(10.5 * k, 17.9 * k, 5, 0.32)), ...row(...UP, [8.6 * k, 9.4 * k, ...even(10.4 * k, 17.8 * k, 5, 0.34), 18.5 * k, 19.4 * k]), ...row(...HALF, [21.1 * k, 22.1 * k, 23.1 * k, 24.4 * k])],
  first: first ? [{ from: 10.3 * k, to: 18 * k, low: 2.66, high: 2.76, tone: 'first' }] : [], pantographs: power ? [21.9 * k] : [], roof: gear(4.62, 1.5, [5, 7.4, 8, 9.6]) }) }
const deckMid = (l: number, first: boolean, power = false) => { const k = l / 24.9; return car(DECK, { length: l, bogies: [bogie(3.4 * k, 2.5, 0.42), bogie(21.4 * k, 2.5, 0.42)], doors: doors(0.5, 2.56, 1.4, [6 * k, 18.4 * k]),
  windows: [...row(...DOWN, even(7.4 * k, 17 * k, 6, 0.32)), ...row(...UP, [5.6 * k, 6.5 * k, ...even(7.4 * k, 17 * k, 6, 0.34), 17.9 * k, 18.8 * k]), ...row(...HALF, [0.85, 1.75, 2.5, 3.5, l - 3.5, l - 2.5, l - 1.75, l - 0.85])],
  first: first ? [{ from: 7.3 * k, to: 17.1 * k, low: 2.66, high: 2.76, tone: 'first' }] : [], pantographs: power ? [2.3] : [], roof: gear(4.62, 1.3, [1, 3, l - 3, l - 1]) }) }
function decks(l: Livery, nose: Nose, n: number, end: number, mid: number) {
  const a = deckEnd(nose, end, true, false), b = deckMid(mid, false), c = deckMid(mid, true)
  return train(l, [a, b, ...Array.from({ length: n - 4 }, (_, i) => (i === 1 ? b : c)), n > 4 ? b : c, { back: a }], 'double')
}
const KISS = tall(ANGLED, 4.56), KISSOLD = tall(ROUND, 4.56)
const DESIRO: Nose = { ...tall(LEANING, 4.56), marks: [{ low: 0.9, high: 1.95, wide: 1.18, tone: 'front', round: 0.1 }, { low: 1.95, high: 3.9, wide: 1.12, wideTop: 0.98, tone: 'mask', layer: 2, round: 0.2 }, { low: 2.1, high: 3.4, wide: 1.02, wideTop: 0.92, tone: 'screen', layer: 3, round: 0.18 }] }
const TWINDEXX: Nose = { ...tall({ ...LEANING, sweep: 0.5, round: 0.5, soft: 0.3 }, 4.56), marks: [{ low: 0.95, high: 4.1, wide: 1.2, wideTop: 1.02, tone: 'front', round: 0.3 }, { low: 1.85, high: 4.0, wide: 1.08, wideTop: 0.9, tone: 'mask', layer: 2, round: 0.3 }, { low: 2.0, high: 3.45, wide: 0.98, wideTop: 0.85, tone: 'screen', layer: 3, round: 0.25 }] }

const FAST11 = { outline: FAST, roofFrom: 3.4, bands: true, areas: [{ low: 3.18, high: 3.4, tone: 'line' }, { low: 0.38, high: 0.66, tone: 'sill' }] as Area[] }
const STEP = [0.86, 2.74] as const, VIEW = [1.5, 2.46] as const
const girunoEnd = (other: boolean) => car(FAST11, { length: 22.25, nose: set(BEAK, 0.1), gaps: [0, 0.3], bogies: [bogie(5.7, 2.75, 0.46), bogie(22.25, 2.7, 0.46, { other })], doors: [...doors(...STEP, 0.9, [15]), ...doors(0.95, 2.74, 0.62, [5.9], { tone: 'body' })],
  windows: [{ from: 4.25, to: 5.1, low: 1.95, high: 2.66, round: 0.12 }, ...row(...VIEW, [6.9, 8.4, 8.9, 10.4, 10.8, 12.3, 12.7, 13.5, 16.8, 17.5, 18.6, 20.1, 20.4, 21.6])], roof: gear(4.2, 1.6, [7, 9.4, 16.6, 19.6]) })
const girunoMid = (kind: 0 | 1, first: boolean) => car(FAST11, { length: 17.5, bogies: [bogie(0, 2.75, 0.46, { other: true }), bogie(17.5, 2.75, 0.46)], doors: doors(...STEP, 0.9, [11.5]),
  windows: row(...VIEW, kind ? [0.8, 2.2, 2.6, 4, 4.4, 5.8, 6.2, 7.6, 8.4, 10, 13, 14, 14.4, 15.1, 15.6, 16.8] : [3.7, 4.5, 5.1, 6.7, 7, 8.5, 8.9, 10.4, 13, 13.9, 14.3, 15, 15.6, 16.7]), first: first ? [{ from: 3.6, to: 10.5, low: 2.56, high: 2.66, tone: 'first' }] : [], roof: gear(4.2, 1.7, kind ? [3, 6.4] : [1, 2.6, 9, 12]), pantographs: kind ? [] : [15.4] })
const GE = girunoEnd(false), GF = girunoEnd(true), GA = girunoMid(1, true), GB = girunoMid(0, true), GC = girunoMid(1, false), GD = girunoMid(0, false)
const GIRUNO = train(SBB, [GE, GA, GA, GB, GC, GC, GC, GD, GC, GC, { back: GF }])

const LEAN = { outline: TILT, roofFrom: 3.2, bands: true, areas: [{ low: 3.02, high: 3.2, tone: 'line' }, { low: 0.38, high: 0.66, tone: 'sill' }] as Area[] }
function tilting(l: Livery, end: number, mid: number, firsts: number[]) {
  const e = car(LEAN, { length: end, nose: set(PENDEL, 0.1), gaps: [0, 0.35], bogies: [bogie(6.1, 2.7, 0.46), bogie(end - 3.7, 2.7, 0.46)], doors: [...doors(0.95, 2.66, 0.9, [end - 1.5]), ...doors(1.05, 2.6, 0.62, [6.6], { tone: 'body' })], windows: [{ from: 4.7, to: 5.6, low: 1.85, high: 2.5, round: 0.12 }, ...row(1.5, 2.36, even(8, end - 2.9, 9, 0.42))], roof: gear(3.86, 1.5, [9, 13, 18, 22]) })
  const m = (first: boolean, power: boolean) => car(LEAN, { length: mid, gaps: [0.35, 0.35], bogies: [bogie(3.7, 2.7, 0.46), bogie(mid - 3.7, 2.7, 0.46)], doors: doors(0.95, 2.66, 0.9, [1.5, mid - 1.5]), windows: row(1.5, 2.36, even(2.9, mid - 2.9, first ? 10 : 11, 0.42)), first: first ? [{ from: 2.8, to: mid - 2.8, low: 2.46, high: 2.55, tone: 'first' }] : [], roof: gear(3.86, 1.5, [7, 11, 15, 19]), pantographs: power ? [4.6] : [] })
  const one = m(true, false), two = m(false, false), current = m(false, true)
  return train(l, [e, current, ...[2, 3, 4].map((i) => (firsts.includes(i) ? one : two)), { back: current }, { back: e }])
}

const NPZ = { outline: SINGLE.map(([y, z]) => [y * 0.993, z * 0.95 + 0.03] as [number, number]), roofFrom: 3.2, bands: true, gaps: [0.35, 0.35] as [number, number], areas: [{ low: 3.02, high: 3.2, tone: 'line' }] as Area[] }
const dominoEnd = (power: boolean) => car(NPZ, { length: 25, nose: set(LEANING, 0.5), gaps: [0, 0.35], bogies: [bogie(3.9, 2.7, 0.46), bogie(21.7, 2.7, 0.46)], doors: doors(0.72, 2.66, 1.3, [7.1, 18.7]), windows: [cab(1.7, 2.7, 1.75, 2.55, 0.4), ...row(1.62, 2.6, [3.6, 4.6, ...even(8.4, 17.4, 6), 19.9, 21.3, 21.7, 23.1])], roof: gear(3.95, 1.5, [7, 11, 14, 17]), pantographs: power ? [22.6] : [] })
const DOMINO = train(SBB, [dominoEnd(true), car(NPZ, { length: 25, bogies: [bogie(3.6, 2.5, 0.42), bogie(21.4, 2.5, 0.42)], doors: doors(0.5, 2.6, 1.3, [7.3, 17.7]), windows: row(1.36, 2.6, [1.2, 2.6, 3, 4.4, ...even(8.7, 16.3, 5), 20.6, 22, 22.4, 23.8]), roof: gear(4, 1.7, [5, 9, 15, 19]) }), { back: dominoEnd(false) }])

const JOINT = { outline: WIDE, roofFrom: 3.14, bands: true, areas: [{ low: 2.96, high: 3.12, tone: 'line' }, { low: 0.34, high: 0.6, tone: 'sill' }] as Area[] }
const GNOSE = squeeze(LEANING, 3.76, 1.05), NNOSE = squeeze(ROUND, 3.76, 1.06)
/** Two halves on a short power car in the middle. */
function gtw(l: Livery, middle: boolean, narrow = false) {
  const kit = narrow ? { ...JOINT, outline: WIDE.map(([y, z]) => [y * 0.883, z] as [number, number]) } : JOINT, nose = set(narrow ? squeeze(LEANING, 3.76, 0.92) : GNOSE, 0.4)
  const end = car(kit, { length: 16.9, nose, gaps: [0, 0.2], bogies: [bogie(3.9, 2.1, 0.38)], pivots: [3.9, 16.9], doors: doors(0.46, 2.5, 1.3, [8.2, 14]), windows: [cab(1.7, 2.75, 1.45, 2.4, 0.4), ...row(1.24, 2.44, [4.9, 6.1, 6.4, 7.3, 9.2, 10.6, 11, 12.9, 15, 16.4])], roof: gear(3.95, 1.8, [4.5, 8.5]) })
  const mid = car(kit, { length: 14, gaps: [0.2, 0.2], bogies: [bogie(3.4, 2.1, 0.38)], pivots: [3.4, 14], doors: doors(0.46, 2.5, 1.3, [7.6]), windows: row(1.24, 2.44, [0.8, 2.3, 2.7, 4.2, 4.6, 6.4, 8.7, 10.3, 10.8, 12.4]), roof: gear(3.95, 1.8, [5, 9]) })
  const power = car(kit, { length: 5.6, gaps: [0.2, 0.2], bogies: [bogie(2.8, 2.1, 0.43)], pivots: [0, 5.6], windows: row(1.5, 2.7, [1, 2.4, 3.2, 4.6], { tone: 'grille' }), roof: gear(4.02, 1.9, [0.5, 5.1]), pantographs: [2.8] })
  return train(l, [end, ...(middle ? [mid] : []), power, { back: end }])
}
function nina(l: Livery, n: 3 | 4) {
  const end = (other: boolean) => car(JOINT, { length: 17.2, nose: set(NNOSE, 0.4), gaps: [0, 0.3], bogies: [bogie(3.95, 2.1, 0.38), bogie(17.2, 2.5, 0.38, { other })], doors: doors(0.46, 2.5, 1.3, [8, 13]), windows: [cab(1.5, 2.85, 1.35, 2.35), ...row(1.24, 2.44, [4.7, 6, 6.3, 7.1, 9.1, 10.5, 10.8, 12, 14, 15.2, 15.5, 16.5])], roof: gear(4.1, 1.8, [4, 8, 9, 13]) })
  const m = n === 3 ? 13.3 : 14.17, mid = (power: boolean) => car(JOINT, { length: m, bogies: [bogie(0, 2.5, 0.38, { other: true }), bogie(m, 2.5, 0.38)], doors: doors(0.46, 2.5, 1.3, [m / 2]), windows: row(1.24, 2.44, [...even(0.8, m / 2 - 1, 3), ...even(m / 2 + 1, m - 0.8, 3)]), roof: gear(4.1, 1.8, [4, 9]), pantographs: power ? [2.1] : [] })
  return train(l, [end(false), mid(true), ...(n === 4 ? [mid(false)] : []), { back: end(true) }])
}
const REGIOLIS = train(LEMAN, (() => {
  const end = (other: boolean) => car(FLIRT, { length: 19.9, nose: set(tall({ ...ROUND, sweep: 0.6 }, 3.95), 0.4), gaps: [0, 0.3], bogies: [bogie(4.7, 2.7, 0.43), bogie(19.9, 2.7, 0.42, { other })], doors: doors(...ENTRY, 1.5, [8.6, 15]), windows: [cab(1.75, 3.1, 1.5, 2.55), ...row(...LOW, [5.6, 7.4, 10, 11.6, 12, 13.7, 16.4, 17.6, 18, 19.1])], roof: gear(4.18, 1.9, [4, 9, 10, 15]) })
  const mid = (power: boolean) => car(FLIRT, { length: 16.1, bogies: [bogie(0, 2.7, 0.42, { other: true }), bogie(16.1, 2.7, 0.42)], doors: doors(...ENTRY, 1.5, [8]), windows: row(...LOW, [...even(0.9, 6.9, 3), ...even(9.1, 15.2, 3)]), roof: gear(4.18, 1.9, [3, 7, 9, 13]), pantographs: power ? [2] : [] })
  return [end(false), mid(true), mid(false), { back: end(true) }]
})())

// ---------------------------------------------------------------- engines and coaches of standard gauge

const buffers = 0.58
const engine = (l: number, apart: number, base: number, wheel: number, one = false, nose = ENGINE) => car({ outline: ELECTRIC, roofFrom: 3.12, areas: [{ low: 1.05, high: 1.16, tone: 'sill' }] }, { length: l, nose: set(nose, buffers), tail: one ? undefined : set(nose, buffers), gaps: [0, one ? 0.5 : 0], gangway: 'coach', bogies: [bogie((l - apart) / 2, base, wheel), bogie((l + apart) / 2, base, wheel)],
  windows: [cab(2.25, 3.05, 2.05, 2.8, 0.4), ...row(2.84, 3.04, even(4.9, l - (one ? 2 : 4.9), 5, 0.25), { tone: 'grille', round: 0.03 }), ...(one ? [] : [{ from: l - 3.05, to: l - 2.45, low: 2.05, high: 2.8, round: 0.1 }])], doors: doors(1.08, 2.86, 0.66, one ? [3.6] : [3.6, l - 3.6], { tone: 'body', sill: 0.58 }), pantographs: one ? [l - 3.6] : [5.3], facing: -1,
  roof: gear(4.12, 1.5, [6.6, 9.4, 10, 12.6]), boxes: [{ from: l / 2 - 2.6, to: l / 2 + 2.6, y: 1.38, low: 0.42, high: 1.04 }] })
const RE460 = engine(18.5, 11, 2.8, 0.55), RE450 = engine(18.4, 10.6, 2.9, 0.53, true), TAURUS = engine(19.28, 9.9, 3, 0.575, false, { ...ENGINE, sweep: 0.5, round: 0.5, soft: 0.34 })

const PULLED = { outline: COACH, roofFrom: 3.42, bands: true, gangway: 'coach' as const, gaps: [0.52, 0.52] as [number, number], roof: gear(4.16, 1.2, [5, 7, 12.6, 14.4, 19.6, 21.4]), areas: [{ low: 1.03, high: 1.12, tone: 'sill' }] as Area[], boxes: [{ from: 7.4, to: 11, y: 1.36, low: 0.46, high: 1.06 }, { from: 14.6, to: 18.6, y: 1.36, low: 0.5, high: 1.06 }] }
const coach = (n: number, first = false) => car(PULLED, { length: 26.4, bogies: [bogie(3.7, 2.5, 0.46), bogie(22.7, 2.5, 0.46)], doors: doors(1.1, 3.02, 0.86, [1.6, 24.8]), windows: row(1.95, 2.86, even(2.7, 23.7, n, 0.44)), first: first ? [{ from: 2.6, to: 23.8, low: 2.98, high: 3.08, tone: 'first' }] : [] })
const SECOND = coach(11), FIRST = coach(9, true), DINER = car(PULLED, { length: 26.4, bogies: [bogie(3.7, 2.5, 0.46), bogie(22.7, 2.5, 0.46)], doors: doors(1.1, 3.02, 0.86, [24.8]), windows: row(1.95, 2.86, [2.4, 3.2, 5.4, 6.4, ...even(8.6, 23.6, 7, 0.44)]) })
const STEER = car(PULLED, { length: 26.4, nose: set(CAR, buffers), gaps: [0, 0.52], bogies: [bogie(3.9, 2.5, 0.46), bogie(22.7, 2.5, 0.46)], doors: doors(1.1, 3.02, 0.86, [5.2, 24.8]), windows: [cab(2.1, 3.2, 2, 2.8, 0.5), ...row(1.95, 2.86, even(6.4, 23.7, 9, 0.44))] })
const HIGHER = { ...DECK, gangway: 'coach' as const, gaps: [0.52, 0.52] as [number, number], areas: [{ low: 2.36, high: 2.5, tone: 'line' }] as Area[] }
const stacked = (first: boolean, nose?: Nose, l = 26.8, n = 7) => car(HIGHER, { length: l, nose: nose && set(nose, buffers), gaps: [nose ? 0 : 0.52, 0.52], bogies: [bogie(3.4, 2.5, 0.46), bogie(l - 3.4, 2.5, 0.46)], doors: doors(0.5, 2.5, 1.3, [6.4, l - 6.4]), windows: [...(nose ? [cab(1.9, 3.1, 1.95, 2.95, 0.5)] : row(...HALF, [0.95, 2, 2.6, 3.9])), ...row(...DOWN, even(7.7, l - 7.7, n - 1, 0.34)), ...row(...UP, even(nose ? 7 : 5.2, l - 5.2, nose ? n : n + 1, 0.36)), ...row(...HALF, [l - 3.9, l - 2.6, l - 2, l - 0.95])],
  first: first ? [{ from: 7.6, to: l - 7.6, low: 2.62, high: 2.72, tone: 'first' }] : [], roof: gear(4.64, 1.2, [...(nose ? [6, 8.6] : [1.4, 4]), l - 4, l - 1.4]) })
const DECK2 = stacked(false), DECK1 = stacked(true), DECKBAR = stacked(false, undefined, 26.8, 5), DECKNOSE: Nose = { ...tall({ ...CAR, profile: [[0.4, 0.3], [0.9, 0.04], [1.3, 0], [2, 0.2], [2.7, 0.8], [3.4, 1.55], [3.95, 2.4]] }, 4.56), marks: [{ low: 1.0, high: 1.95, wide: 1.2, tone: 'front', round: 0.1 }, { low: 2.0, high: 3.5, wide: 1.1, wideTop: 0.95, tone: 'screen', layer: 3, round: 0.2 }] }, DECKSTEER = stacked(false, DECKNOSE)
const SHUTTLE = train(ZVV, [{ plan: RE450, livery: LOCO, kind: 'loco' }, DECK2, DECK1, { back: stacked(false, DESIRO) }], 'double')

const INTER = { outline: FAST, roofFrom: 3.5, bands: true, gaps: [0.35, 0.35] as [number, number], areas: [{ low: 3.3, high: 3.5, tone: 'line' }] as Area[] }
function express(l: Livery, n: number, length: number, end: number, nose: Nose) {
  const e = car(INTER, { length: end, nose: set(nose, 0.1), gaps: [0, 0.35], bogies: [bogie(5.6, 2.6, 0.46), bogie(end - 4.3, 2.6, 0.46)], doors: doors(0.9, 2.8, 0.9, [end - 1.6]), windows: [{ from: 5.2, to: 6, low: 1.9, high: 2.6 }, ...row(1.55, 2.5, even(8, end - 3, 10, 0.4))], roof: gear(4.05, 1.6, [9, 13, 18, 22]) })
  const m = (first: boolean, power: boolean) => car(INTER, { length, bogies: [bogie(length * 0.16, 2.6, 0.46), bogie(length * 0.84, 2.6, 0.46)], doors: doors(0.9, 2.8, 0.9, [1.6, length - 1.6]), windows: row(1.55, 2.5, even(3, length - 3, first ? 11 : 12, 0.4)), first: first ? [{ from: 2.9, to: length - 2.9, low: 2.62, high: 2.71, tone: 'first' }] : [], roof: gear(4.05, 1.6, [7, 11, 17, 21]), pantographs: power ? [length * 0.16] : [] })
  const one = m(true, false), two = m(false, false), current = m(false, true)
  return train(l, [e, ...Array.from({ length: n - 2 }, (_, i) => (i < 3 ? one : i === 4 || i === n - 4 ? current : two)), { back: e }])
}
const DUPLEX = train(TGV, (() => {
  const kit = { ...DECK, areas: [] as Area[], gaps: [0.25, 0.25] as [number, number] }, power = car({ outline: ELECTRIC.map(([y, z], i) => (i ? [y * 0.95, z] : [1.3, 0.6]) as [number, number]), roofFrom: 3.2 }, { length: 22.15, nose: set({ ...ARROW, coupler: undefined, profile: [[0.6, 0.4], [1.0, 0], [1.5, 0.35], [2.0, 1.3], [2.6, 2.7], [3.2, 4], [3.92, 6]] }, 0.05), gaps: [0, 0.4], bogies: [bogie(5.8, 3, 0.46), bogie(19.8, 3, 0.46)], doors: doors(1.06, 2.8, 0.66, [8.2], { tone: 'body', sill: 0.6 }), windows: [{ from: 5.6, to: 6.4, low: 2.05, high: 2.7 }, ...row(1.7, 2.7, [11, 13, 14, 16], { tone: 'grille' })], roof: gear(4.1, 1.6, [12, 18]), pantographs: [10.4] })
  const trailer = (l: number, first: boolean, a: Bogie) => car(kit, { length: l, bogies: [a, bogie(l, 3, 0.46)], doors: doors(0.6, 2.5, 0.9, [l - 3]), windows: [...row(...DOWN, even(2.6, l - 4.2, 6, 0.4)), ...row(...UP, even(2, l - 2.2, 8, 0.4))], first: first ? [{ from: 2.5, to: l - 4, low: 2.62, high: 2.72, tone: 'first' }] : [] })
  const joint = bogie(0, 3, 0.46, { other: true }), a = trailer(21.85, true, bogie(3.15, 3, 0.46)), b = trailer(18.7, true, joint), c = trailer(18.7, false, joint)
  const z = car(a, { ...a, first: [], areas: [], bogies: [a.bogies[0]!, { ...a.bogies[1]!, other: true }] }), motor = { plan: power, livery: TGV, kind: 'loco' as const }
  return [motor, a, b, b, c, c, c, c, { back: z }, { ...motor, back: true }]
})(), 'double')

// ---------------------------------------------------------------- metre gauge

const slim = { outline: METRE, roofFrom: 3.02, bands: true, gauge: 1 as const, areas: [{ low: 2.86, high: 3.0, tone: 'line' }, { low: 0.34, high: 0.56, tone: 'sill' }] as Area[] }
const small = (at: number, wheel = 0.38, base = 2) => bogie(at, base, wheel)
/** Low-floor units: `ends` and `mids` are the lengths of the cars, every car on its own two bogies. */
function metric(l: Livery, ends: number, mids: number[], o: { nose?: Nose; high?: boolean; doors?: number; outline?: Outline; base?: number } = {}) {
  const kit = { ...slim, outline: o.outline ?? METRE }, nose = set(o.nose ?? CRYSTAL, 0.4), low = o.high ? 1.62 : 1.18, top = 2.46, sill = o.high ? 0.72 : 0.46, base = o.base ?? 2
  const e = car(kit, { length: ends, nose, gaps: [0, 0.3], bogies: [small(4.2, 0.4, base), small(ends - 2.9, 0.36, base)], doors: doors(sill, 2.5, 1.25, o.doors === 2 && ends > 17 ? [6.9, ends - 5.6] : [ends * 0.6]), windows: [cab(1.65, 2.75, 1.45, 2.4, 0.5)], roof: gear(3.82, 1.6, [4, 7.4, 8.4, 12.4]) })
  const glaze = (p: CarPlan, from: number) => { const at = [from, ...p.doors.flatMap((d) => [d.at - 0.95, d.at + 0.95]), p.length - 0.75]; for (let i = 0; i < at.length; i += 2) { const w = at[i + 1]! - at[i]!; if (w > 0.7) p.windows.push(...row(low, top, even(at[i]!, at[i + 1]!, Math.max(1, Math.round(w / 1.75)), 0.28))) } return car(kit, p) }
  const m = (length: number, power: boolean) => glaze(car(kit, { length, bogies: [small(2.9, 0.36, base), small(length - 2.9, 0.36, base)], doors: doors(sill, 2.5, 1.25, [length / 2]), roof: gear(3.82, 1.6, [4, 8]), pantographs: power ? [2.6] : [] }), 0.75)
  const end = glaze({ ...e, pantographs: mids.length ? [] : [ends - 2.6] }, 3.4), middle = new Map(mids.map((x, i) => [`${x}${i === 0}`, m(x, i === 0)]))
  return train(l, [end, ...mids.map((x, i) => middle.get(`${x}${i === 0}`)!), { back: mids.length ? end : car(end, { ...end, pantographs: [], areas: [] }) }])
}
const CAPRICORN = train(RHB, (() => {
  const kit = { ...slim, outline: METRE.map(([y, z]) => [y * 1.008, z] as [number, number]) }, HI = [1.58, 2.52] as const, LO = [1.12, 2.52] as const, D = [0.5, 2.54] as const
  const a = car(kit, { length: 19.8, nose: set(CRYSTAL, 0.4), gaps: [0, 0.35], bogies: [small(4.2, 0.4), small(16.9, 0.35, 1.8)], doors: [...doors(...D, 1.2, [11.8]), ...doors(0.95, 2.5, 0.6, [2.95], { tone: 'body' })], windows: [cab(1.55, 2.5, 1.45, 2.42, 0.5), ...row(...HI, [4, 5.3, 5.45, 6.7, 6.85, 8]), ...row(...LO, [8.3, 9.7]), ...row(...HI, [13.2, 14.6, 15.2, 16.8, 17, 18.8])], roof: gear(3.76, 1.7, [4, 8.4, 9.4, 12]) })
  const b = car(kit, { length: 18.5, gaps: [0.35, 0.35], bogies: [small(2.9, 0.35, 1.8), small(15.6, 0.35, 1.8)], doors: doors(...D, 1.2, [9.3]), windows: [...row(...HI, [2.7, 4.1, 4.4, 5.8]), ...row(...LO, [6.4, 7.8, 10.8, 12.1, 12.3, 13.6]), ...row(...HI, [14.3, 15.8, 16, 17.4])], roof: gear(3.76, 1.7, [3, 7, 8, 11]) })
  const d = car(kit, { length: 19.63, nose: set(CRYSTAL, 0.4), gaps: [0, 0.35], bogies: [small(3.9, 0.4), small(16.8, 0.4)], doors: [...doors(...D, 1.2, [10.2]), ...doors(0.95, 2.5, 0.6, [2.95], { tone: 'body' })], windows: [cab(1.55, 2.5, 1.45, 2.42, 0.5), ...row(...HI, [4.1, 5.5, 5.8, 7.2, 7.5, 8.8, 12.2, 13.6, 13.9, 15.2, 15.5, 16.8]), ...row(1.5, 2.3, [17.4, 18.8], { tone: 'grille' })], roof: gear(3.76, 1.7, [4, 7, 8, 12, 12.6, 15]), pantographs: [17] })
  return [a, b, b, { back: d }]
})())
const ALLEGRA = metric(RHB, 16.9, [15.7], { nose: { ...NARROW, sweep: 0.36, round: 0.42, marks: NARROW.marks.map((m) => (m.tone === 'mask' ? { ...m, low: 1.45 } : m)) }, high: true, doors: 1 })
const RHB4 = car({ outline: HIGH.map(([y, z]) => [y * 1.045, z * 1.02] as [number, number]), roofFrom: 3.0, gauge: 1, areas: [{ low: 1.0, high: 1.12, tone: 'second' }] }, { length: 16, nose: set(squeeze({ ...ENGINE, plough: true, coupler: 'auto' }, 3.67, 0.95), 0.4), tail: set(squeeze({ ...ENGINE, plough: true, coupler: 'auto' }, 3.67, 0.95), 0.4), bogies: [small(2.9, 0.535, 2.4), small(8, 0.535, 2.4), small(13.1, 0.535, 2.4)], pivots: [2.9, 13.1], doors: doors(1.0, 2.7, 0.66, [3.3, 12.7], { tone: 'body', sill: 0.6 }), windows: [cab(2, 2.7, 1.95, 2.6, 0.3), { from: 13.3, to: 14, low: 1.95, high: 2.6 }, ...row(2.62, 2.84, even(4.4, 11.6, 4), { tone: 'grille', round: 0.03 })], pantographs: [4.4, 11.6], roof: gear(3.85, 1.4, [6, 10]) })
const hill = { outline: HIGH, roofFrom: 3.02, bands: true, gauge: 1 as const, gangway: 'coach' as const, gaps: [0.45, 0.45] as [number, number], boxes: [{ from: 6, to: 8.6, y: 1.24, low: 0.44, high: 0.9 }, { from: 10, to: 12.4, y: 1.24, low: 0.44, high: 0.9 }] }
const mountain = (n: number, l = 18.5, first = false, tallGlass = false) => car(hill, { length: l, bogies: [small(2.9, 0.375, 1.8), small(l - 2.9, 0.375, 1.8)], doors: doors(0.94, 2.72, 0.85, [1.35, l - 1.35]), windows: row(1.5, tallGlass ? 3.02 : 2.52, even(2.3, l - 2.3, n, 0.3)), first: first ? [{ from: 2.2, to: l - 2.2, low: 2.64, high: 2.72, tone: 'first' }] : [], roof: tallGlass ? [] : gear(3.74, 1.2, [5, 7, 11, 13]) })
const HILL2 = mountain(8), HILL1 = mountain(7, 18.5, true), PANORAMA = mountain(6, 18.8, false, true), HILLSTEER = car(hill, { length: 18.5, nose: set(squeeze(LEANING, 3.6, 0.93), 0.4), gaps: [0, 0.45], bogies: [small(3.2, 0.375, 1.8), small(15.6, 0.375, 1.8)], doors: doors(0.94, 2.72, 0.85, [4.4, 17.1]), windows: [cab(1.7, 2.6, 1.6, 2.4, 0.4), ...row(1.5, 2.52, even(5.6, 16.1, 6))] })
const ALBULA = train(RHB, [{ plan: RHB4, livery: RHB, kind: 'loco' }, HILL2, HILL2, HILL2, HILL2, HILL1, HILL1, { back: HILLSTEER }])
const BERNINA = train(RHB, [...ALLEGRAcars(), PANORAMA, PANORAMA, PANORAMA, PANORAMA])
const GLACIER = train(RHB, [{ plan: RHB4, livery: RHB, kind: 'loco' }, PANORAMA, PANORAMA, HILL1, PANORAMA, PANORAMA, PANORAMA])
const GLACIERMGB = train(RHB, [{ plan: RHB4, livery: MGB, kind: 'loco' }, PANORAMA, PANORAMA, HILL1, PANORAMA, PANORAMA, PANORAMA])
const MIXED = train(RHB, [...ALLEGRAcars(), HILL2, HILL2, HILL1])
function ALLEGRAcars(): Part[] { return ALLEGRA.cars.map((c) => ({ plan: DESIGNS[c.design]!.plan, livery: RHB, back: c.turned })) }
const KOMET = metric(MGB, 18.9, [18.1, 18.8], { nose: { ...NARROW, top: 3.2 }, high: true, base: 2.1 })
const BOBTRAIN = train(BOB, (() => {
  const kit = { ...slim, outline: METRE.map(([y, z]) => [y, z * 1.04] as [number, number]) }, HI = [1.72, 2.66] as const, LO = [1.16, 2.3] as const
  const end = car(kit, { length: 15.8, nose: set(squeeze({ ...ROUND, marks: ROUND.marks.map((m) => (m.tone === 'front' ? { ...m, high: 1.5 } : m)) }, 3.7, 0.92), 0.4), gaps: [0, 0.3], bogies: [small(4.4, 0.45, 2.54)], pivots: [4.4, 15.8], doors: doors(0.5, 2.6, 1.3, [10.5]), windows: [cab(1.6, 2.7, 1.6, 2.45), ...row(...HI, [3.7, 5.6, 5.8, 7.6]), ...row(...LO, [11.9, 13.4, 13.7, 15.1])], roof: gear(4, 1.6, [4, 6, 7, 11, 12, 14]) })
  const mid = car(kit, { length: 18.4, bogies: [small(3.1, 0.45, 2.54), small(15.3, 0.45, 2.54)], doors: doors(0.5, 2.6, 1.3, [9.2]), windows: [...row(...HI, [0.9, 2.5, 2.7, 4.1, 4.3, 5.7]), ...row(...LO, [6, 7.7, 10.9, 12.5]), ...row(...HI, [12.8, 14.2, 14.4, 15.8, 16, 17.5])], roof: gear(4, 1.6, [4, 6, 9, 10.4, 12.6, 15]), pantographs: [3, 15.4] })
  return [end, mid, { back: end }]
})())

const thin = METRE.map(([y, z]) => [y * 0.95, z] as [number, number])
const DUKE = metric(ZB, 18, [18, 18, 18, 18, 18], { high: true, doors: 1 }), SPARROW = metric(ZB, 18.2, [17.6], { doors: 2 })
const rack = (l: Livery, a = 15.6) => metric(l, a, [], { high: true, nose: NARROW, outline: thin })
const goldenpass = train(MOB, [{ plan: RHB4, livery: MOB, kind: 'loco' }, PANORAMA, HILL1, PANORAMA, PANORAMA, { back: HILLSTEER }])

// ---------------------------------------------------------------- which train runs where

const F = { sbb4: flirt(SBB), sbb6: flirt(SBB, 6), sob: flirt(SOB), tpf: flirt(TPF), regionalps: flirt(REGIONALPS), plain: flirt(PLAIN) }
const MIKA = newer(BLS), MUTZ = decks(BLS, KISSOLD, 4, 26.2, 24.9), NINA = nina(BLS, 3), LOTSCH = nina(BLS, 4)
const KISS6 = decks(SBB, KISSOLD, 6, 25.7, 24.65), KISS4 = decks(SBB, KISSOLD, 4, 25.7, 24.5), KISSIR = decks(SBB, KISS, 6, 26.2, 24.88), DTZ = decks(SBB, DESIRO, 4, 25, 25), DOSTO8 = decks(LONG, TWINDEXX, 8, 26.2, 24.7), DOSTO4 = decks(LONG, TWINDEXX, 4, 26.2, 24.3)
const ICN = tilting(LONG, 27.65, 26.7, [3, 4]), ETR = tilting(PENDOLINO, 28.2, 26.2, [2, 3])
const THUR = gtw(THURBO, true), SEETAL = gtw(SBB, true, true)
const ICE4 = express(ICE, 13, 28.75, 28.9, ARROW), ICE3 = express(ICE, 8, 24.8, 25.7, ARROW)
const WORB = metric(RBS, 20, [19.8], { doors: 2 }), MANDARIN = metric(RBS, 19.8, [19.8], { doors: 2 }), WALZER = metric(APPENZELL, 17.6, [17], { doors: 1 }), TANGO = metric(APPENZELL, 17, [18], { doors: 1 }), FROSCH = metric(AARGAU, 19.5, [19.5], { doors: 2 })
const PAIR = new Map<Livery, Train>(), pair = (l: Livery, m: number[] = [], e = 18.4) => { let t = PAIR.get(l); if (!t) PAIR.set(l, (t = metric(l, e, m, { doors: 1 }))); return t }
const UETLI = flirt(SZU, 4), GRUYERE = metric(TPF, 17.4, [16.6], { doors: 1 }), GONDOLA = rack(WENGEN), RIGI = rack(RACKRED), ZAHN = rack(JUNGFRAU), GORNERGRAT = rack(GORNER), LOCAL = pair(PLAIN, [16])

/** Trains whose formation the timetable gives, by the name of the type. */
const NAMED: Record<string, (n: number) => Train> = {
  'RABe 523': (n) => (n > 4 ? F.sbb6 : F.sbb4), 'RABe 511': (n) => (n > 4 ? KISS6 : KISS4), 'RABe 512': () => KISSIR, 'RABe 514': () => DTZ, 'RABe 502': (n) => (n > 4 ? DOSTO8 : DOSTO4), 'RABDe 502': () => DOSTO8, 'RABe 524': (n) => (n > 4 ? F.sbb6 : F.sbb4),
  'RABe 520': () => SEETAL, 'RABe 521': () => F.sbb4, 'RABe 522': () => F.sbb4, 'RABe 526': () => THUR, 'RABe 526 Traverso': () => CROSS, 'RABe 501 Giruno': () => GIRUNO, 'RABDe 500 ICN': () => ICN, 'RABe 503': () => ETR, 'ETR 610': () => ETR,
  'RBDe 560 Domino': () => DOMINO, 'DPZ Re 450': () => SHUTTLE, 'Z 31500': () => REGIOLIS, 'TGV 2N2': () => DUPLEX, 'TGV POS': () => DUPLEX, 'ICE 4': () => ICE4, 'ICE 3': () => ICE3,
}
/** The usual train of the other operators: a word of the operator's name, then the lines it applies to (all when left out). */
const USUAL: [string, Train, RegExp?][] = [
  ['BLS', MIKA, /^(IR|RE1|RE9|RE7)/], ['BLS', MUTZ, /^S(1|3|31|11)$/], ['BLS', LOTSCH, /^(R|S(4|44|42|7|77))/], ['BLS', NINA],
  ['THURBO', THUR], ['Südostbahn', CROSS, /^IR/], ['Südostbahn', F.sob], ['fribourg', GRUYERE, /^S5/], ['fribourg', F.tpf], ['Regionalps', F.regionalps],
  ['Rhätische', GLACIER, /^GEX/], ['Rhätische', BERNINA, /^BEX/], ['Rhätische', ALBULA, /^IR/], ['Rhätische', MIXED, /^(RE7|RE5|RE9|R19|R16)$/], ['Rhätische', CAPRICORN],
  ['Zentralbahn', DUKE, /^(82|IR|RE)/], ['Zentralbahn', SPARROW], ['Matterhorn', GLACIERMGB, /^GEX/], ['Matterhorn', KOMET], ['Berner Oberland', twice(BOBTRAIN)], ['Oberland Bernois', goldenpass, /^(GPX|30)/], ['Oberland Bernois', pair(MOB, [16.4])],
  ['Bern-Solothurn', WORB, /^S/], ['Bern-Solothurn', MANDARIN], ['Appenzeller', TANGO, /^S2[12]/], ['Appenzeller', WALZER], ['Aargau Verkehr', FROSCH], ['Chablais', pair(CHABLAIS)], ['Uetliberg', UETLI], ['Forchbahn', pair(FORCH)],
  ['Echallens', pair(LEB, [], 21)], ['St-Cergue', pair(NSTCM)], ['Jura', pair(JURA, [16])], ['Ticinesi', pair(TICINO, [15])], ['Aare Seeland', pair(SEELAND, [16])], ['Bière', pair(BIERE, [16])], ['Neuch', pair(NEUCHATEL)], ['Ponte Tresa', pair(LUGANO, [16.6])], ['Vevey', pair(RIVIERA)],
  ['Wengernalp', GONDOLA], ['Jungfraubahn', ZAHN], ['Gornergrat', GORNERGRAT], ['Rigi', RIGI], ['Pilatus', RIGI], ['Martigny', F.regionalps], ['Vallée de Joux', F.sbb4], ['Lauterbrunnen', pair(BOB)], ['Sihltal', UETLI],
]

/** Coaches behind an engine, in the order the timetable gives. */
function hauled(name: string, cars: string): Train {
  const list = cars.match(/[^']'?/g) ?? [], home = name === 'Re 460' || name === 'Re 420', night = /[SC]/.test(cars), livery = home ? LONG : name.includes('1116') ? RAILJET : night ? NIGHT : FOREIGN, first = list[0] === 'L', last = list[list.length - 1] === 'L'
  const parts: Part[] = list.map((c, i): Part => {
    const back = i === list.length - 1, open = home && !(first && last) && (back ? first : i === 0 && last) // the end opposite the engine has a cab
    if (c === 'L') return { plan: home ? RE460 : TAURUS, livery: LOCO, kind: 'loco', back }
    const deck = c.endsWith("'"), k = c[0]
    if (open) return { plan: deck ? DECKSTEER : STEER, livery, back, kind: deck ? 'double' : 'coach' }
    return { plan: deck ? (k === '1' ? DECK1 : k === 'R' || k === 'F' ? DECKBAR : DECK2) : k === '1' ? FIRST : k === 'R' ? DINER : SECOND, livery, kind: deck ? 'double' : 'coach' }
  })
  return train(livery, parts)
}

const known = new Map<string, Train>()
/** The train that runs a service, from what the timetable tells about it. */
export function trainOf(mode: number, operator: string, line: string, long: boolean, formation?: { name: string; cars: string }): Train | undefined {
  if (mode !== Mode.Train) return undefined
  const key = formation ? `${formation.name}|${formation.cars}` : `|${operator}|${line}|${long}`
  let t = known.get(key)
  if (!t) {
    const unit = formation && NAMED[formation.name]
    t = unit ? unit(formation.cars.replace(/'/g, '').length) : formation ? hauled(formation.name, formation.cars) : USUAL.find(([word, , lines]) => operator.includes(word) && (!lines || lines.test(line)))?.[1] ?? (/SBB|TER/.test(operator + line) ? (long ? GIRUNO : F.sbb4) : LOCAL)
    known.set(key, t)
  }
  return t
}

// Hauled trains are put together on demand, but their cars must have the same numbers in the worker and on the page.
for (const c of ["L111R2222F2", "L2'1'R'F'2'2'"]) hauled('Re 460', c)
for (const n of ['Tf 1116', '']) for (const c of ['L12R2', "L1'2'R'2'"]) hauled(n, c)
hauled('', 'LSC2')

/** Where a car rests on the track, from its middle, front first. */
export function pivots(c: { design: number; turned: boolean }): [number, number] {
  const p = DESIGNS[c.design]!.plan, [a, b] = p.pivots ?? [p.bogies[0]!.at, p.bogies[p.bogies.length - 1]!.at], f = p.length / 2 - a, r = p.length / 2 - b
  return c.turned ? [-r, -f] : [f, r]
}
