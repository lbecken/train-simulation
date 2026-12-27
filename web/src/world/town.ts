// The other vehicles of the 3D view: trams, the metro, buses, boats, funiculars and cable cars. Measurements in metres,
// as in stock.ts. Shapes and plain colours only: no names, logos or lettering.
import { Mode } from '../sim'
import type { P3, Sheet } from './build'
import { bogie, cab, car, colours, DESIGNS, doors, even, gear, METRE, NARROW, row, set, train, trainOf, type Area, type Bogie, type CarPlan, type Door, type Livery, type Nose, type Outline, type Pane, type Tone, type Train } from './stock'

export { DESIGNS, pivots } from './stock'

/** Fills a side with windows, leaving out the doors. */
function glaze(from: number, to: number, low: number, high: number, openings: Door[], pitch: number, post = 0.09): Pane[] {
  const fill = (side?: 1 | -1) => {
    const out: Pane[] = []
    let a = from
    for (const d of [...openings.filter((d) => !d.side || !side || d.side === side).sort((p, q) => p.at - q.at), { at: to + 1, wide: 2 - 0.2 }]) {
      const b = Math.min(to, d.at - d.wide / 2 - 0.1)
      if (b - a > 0.35) out.push(...row(low, high, even(a, b, Math.max(1, Math.round((b - a) / pitch)), post), side ? { side } : {}))
      a = Math.max(a, d.at + d.wide / 2 + 0.1)
    }
    return out
  }
  return openings.some((d) => d.side) ? [...fill(1), ...fill(-1)] : fill()
}

// ---------------------------------------------------------------- trams

const tramBody = (half: number): Outline => [[half - 0.1, 0.18], [half - 0.02, 0.3], [half, 0.6], [half, 2.5], [half - 0.05, 2.82], [half - 0.2, 3.08], [half - 0.55, 3.22], [0.3, 3.27], [0, 3.27]]
const soft = { power: 2.3, coupler: undefined, plough: false, wiper: [1.32, 2.2] as [number, number] }
const ROOFING = { low: 2.96, high: 3.265, wide: 2, tone: 'roof' as const, layer: 1.6 }
/** Rounded, with a large leaning windscreen. */
const SWEPT: Nose = { ...soft, sweep: 0.4, round: 0.5, soft: 0.34, profile: [[0.18, 0.4], [0.42, 0.09], [0.7, 0], [1.0, 0.05], [1.4, 0.24], [2.0, 0.6], [2.6, 1.02], [3.0, 1.5], [3.27, 2.3]],
  marks: [ROOFING, { low: 1.1, high: 3.08, wide: 1.06, wideTop: 0.88, tone: 'mask', layer: 2, round: 0.28 }, { low: 1.18, high: 2.62, wide: 1.0, wideTop: 0.9, tone: 'screen', layer: 3, round: 0.24 }, { low: 2.72, high: 2.94, wide: 0.56, tone: 'display', layer: 3, round: 0.04 }], lamps: [{ y: 0.8, z: 0.86, wide: 0.34, high: 0.15, tilt: 0.4 }] }
const POINTED: Nose = { ...SWEPT, sweep: 0.62, power: 2, round: 0.7, profile: [[0.18, 0.5], [0.45, 0.1], [0.8, 0], [1.15, 0.12], [1.7, 0.52], [2.3, 1.0], [2.8, 1.5], [3.1, 2.0], [3.27, 2.9]] }
/** Fairly upright, wide and dark from side to side. */
const UPRIGHT: Nose = { ...soft, sweep: 0.26, round: 0.36, soft: 0.24, profile: [[0.18, 0.28], [0.45, 0.04], [0.75, 0], [1.2, 0.08], [2.6, 0.46], [3.0, 0.62], [3.27, 1.2]],
  marks: [ROOFING, { low: 1.02, high: 3.12, wide: 1.14, wideTop: 1.02, tone: 'mask', layer: 2, round: 0.14 }, { low: 1.14, high: 2.6, wide: 1.06, wideTop: 1.0, tone: 'screen', layer: 3, round: 0.12 }, { low: 2.72, high: 2.98, wide: 0.72, tone: 'display', layer: 3, round: 0.04 }], lamps: [{ y: 0.82, z: 0.82, wide: 0.36, high: 0.13, tilt: 0.12 }] }
/** A low bumper that reaches forward under a windscreen in a dark frame. */
const CHIN: Nose = { ...UPRIGHT, sweep: 0.3, round: 0.4, profile: [[0.18, 0.24], [0.46, 0.02], [0.8, 0], [1.1, 0.1], [1.36, 0.36], [3.0, 1.0], [3.27, 1.7]],
  marks: [ROOFING, { low: 0.92, high: 3.2, wide: 1.2, wideTop: 1.06, tone: 'mask', layer: 2, round: 0.12 }, { low: 1.36, high: 2.66, wide: 1.06, wideTop: 1.0, tone: 'screen', layer: 3, round: 0.12 }, { low: 2.76, high: 3.0, wide: 0.72, tone: 'display', layer: 3, round: 0.04 }], lamps: [{ y: 0.84, z: 1.08, wide: 0.34, high: 0.11, tilt: 0.3 }] }

/** One piece of a tram between two joints. Doors: where, and how wide. */
interface Piece { l: number; doors?: [number, number][]; bogie?: number; axle?: boolean; arm?: number }
interface Layout { half: number; nose: Nose; /** Doors on the right only. */ one?: boolean; end: Piece; mid: Piece[]; gauge?: 1; door?: Area['tone']; fairing?: Tone; pitch?: number }
function tram(livery: Livery, y: Layout): Train {
  const outline = tramBody(y.half), side = y.one ? { side: -1 as const } : {}
  const piece = (p: Piece, end?: 'front' | 'rear') => {
    const at = (x: number) => (end === 'rear' ? p.l - x : x), openings = (p.doors ?? []).flatMap(([x, wide]) => doors(0.32, 2.44, wide, [at(x)], { sill: 0.1, ...side }))
    const bogies: Bogie[] = p.bogie === undefined ? p.axle ? [bogie(0.25, 0, 0.29, { hidden: true, axles: 1 }), bogie(p.l - 0.25, 0, 0.29, { hidden: true, axles: 1 })] : [] : [bogie(at(p.bogie), 1.85, 0.3, { hidden: true })]
    const from = end === 'front' ? 2.35 : 0.36, to = p.l - (end === 'rear' ? 1.75 : 0.36), pane = cab(1.35, 2.2, 1.24, 2.5, 0.5)
    return car({ outline, roofFrom: 2.96 }, { length: p.l, gaps: [end === 'front' ? 0 : 0.27, end === 'rear' ? 0 : 0.27], bogies, doors: openings, gauge: y.gauge,
      ...(end === 'front' ? { nose: set(y.nose, 0.04), pivots: [p.bogie!, p.l] as [number, number] } : end === 'rear' ? { tail: set(y.nose, 0.04), pivots: [0, p.l - p.bogie!] as [number, number] } : { pivots: [0, p.l] as [number, number] }),
      windows: [...(end === 'front' ? [pane] : []), ...glaze(from, to, 1.06, 2.46, openings, y.pitch ?? 1.55)], band: [{ from: end === 'front' ? 2.2 : 0, to: end === 'rear' ? p.l - 1.6 : p.l, low: 0.98, high: 2.56, tone: 'band' }],
      areas: [...bogies.filter((b) => b.base).map((b): Area => ({ from: b.at - 1.45, to: b.at + 1.45, low: 0.18, high: 0.64, tone: 'sill' })), ...(y.door ? openings.map((d): Area => ({ from: d.at - d.wide / 2 - 0.22, to: d.at + d.wide / 2 + 0.22, low: 0.18, high: 0.98, tone: y.door! })) : [])],
      roof: end ? [{ from: end === 'front' ? 3 : 0.8, to: p.l - (end === 'front' ? 0.8 : 3), wide: 1.7, high: 3.52, ...(y.fairing ? { tone: y.fairing } : {}) }] : p.arm ? [{ from: p.arm > p.l / 2 ? 0.6 : p.arm + 1.4, to: p.arm > p.l / 2 ? p.arm - 1.4 : p.l - 0.6, wide: 1.5, high: 3.52 }] : [{ from: 0.6, to: p.l - 0.6, wide: 1.75, high: 3.6, ...(y.fairing ? { tone: y.fairing } : {}) }],
      pantographs: p.arm ? [p.arm] : [] })
  }
  const front = piece(y.end, 'front'), known = new Map<Piece, CarPlan>()
  const mid = y.mid.map((p) => { let c = known.get(p); if (!c) known.set(p, (c = piece(p))); return c })
  return train(livery, [front, ...mid, y.one ? piece(y.end, 'rear') : { back: front }], 'tram')
}
const W = 1.3, S = 0.8 // double and single doors
const FD: Piece = { l: 7.3, doors: [[1.75, W], [5.55, W]] }, FB: Piece = { l: 3.9, bogie: 1.95 }, FP: Piece = { l: 3.9, bogie: 1.95, arm: 1.6 }
const FLEXITY = (nose: Nose, half: number, more: Partial<Layout> = {}): Layout => ({ half, nose, one: true, end: { l: 6.6, bogie: 4.7, doors: [[2.75, S]] }, mid: [FD, FP, FD, FB, FD], ...more })
const SHORT = (nose: Nose, half: number, more: Partial<Layout> = {}): Layout => ({ ...FLEXITY(nose, half, more), mid: [FD, { ...FP, l: 3.8 }, FD] })
const CD: Piece = { l: 6.6, doors: [[3.3, W]], axle: true }, CP: Piece = { ...CD, arm: 1.6 }
const COBRA: Layout = { half: 1.2, nose: POINTED, one: true, end: { l: 8.1, bogie: 2.6, doors: [[2.9, S], [6.2, W]] }, mid: [CD, CP, CD] }
const TD: Piece = { l: 6.65, doors: [[1.72, W], [4.78, W]] }, TB: Piece = { l: 4.45, bogie: 2.22, arm: 1.5 }, TX: Piece = { l: 4.45, bogie: 2.22 }
const TRAMLINK = (half: number, k = 1, more: Partial<Layout> = {}): Layout => ({ half, nose: UPRIGHT, end: { l: 7.6 * k, bogie: 5.05 * k, doors: [[2.75, S]] }, mid: [{ ...TD, l: 6.65 * k }, { ...TB, l: 4.45 * k, bogie: 2.22 * k }, { l: 6.78 * k, doors: [[3.39 * k, W]] }, { ...TX, l: 4.45 * k, bogie: 2.22 * k }, { ...TD, l: 6.65 * k }], ...more })
const ND: Piece = { l: 6.04, doors: [[1.55, W], [4.49, W]] }, NB: Piece = { l: 4.5, bogie: 2.25 }
const TINA: Layout = { half: 1.15, nose: CHIN, one: true, gauge: 1, end: { l: 9.92, bogie: 2.95, doors: [[5.4, W], [8.3, W]] }, mid: [{ ...NB, arm: 1.5 }, ND, NB, ND, { ...NB }], door: 'door' }

const ZURI = colours('#2166b1', { second: '#eef1f2', door: '#eef1f2', roof: '#d9dde0', sill: '#1a3f6e', gear: '#c9ced2' }, [{ low: 2.56, high: 2.96, tone: 'second' }], true)
const ZURI_NEW = colours('#eef1f2', { second: '#2166b1', door: '#2166b1', roof: '#c6ccd1', sill: '#1a3f6e', front: '#eef1f2' }, [{ low: 0.18, high: 0.98, tone: 'second' }], true)
const BASEL = colours('#1d8a4a', { door: '#1d8a4a', roof: '#1a7a42', sill: '#2a2e30', gear: '#5e6a63' })
const BLT = colours('#e3c52f', { door: '#c5232c', roof: '#5c6063', sill: '#8d7b22' })
const BERN = colours('#d2232a', { door: '#d2232a', roof: '#43474a', sill: '#8f1a20' })
const GENEVA = colours('#eef0f0', { second: '#ee7a17', door: '#ee7a17', roof: '#8d9297', sill: '#5f6468' }, [{ low: 0.78, high: 0.98, tone: 'second' }], true)
const LAUSANNE = colours('#eef1f3', { second: '#1f74b7', door: '#1f74b7', roof: '#9aa1a7', sill: '#17568a' }, [{ low: 0.18, high: 0.72, tone: 'second' }], true)
const LIMMAT = colours('#eceeee', { second: '#23408f', door: '#eceeee', roof: '#8b9196', sill: '#6e757b' }, [{ low: 2.6, high: 2.7, tone: 'second' }, { low: 0.86, high: 0.94, tone: 'second' }], true)
const VILLAGE = colours('#7c2430', { second: '#ece3cd', door: '#7c2430', roof: '#6c7074' }, [{ low: 1.5, high: 2.4, tone: 'second' }], true)

const TRAMS = {
  zurich: tram(ZURI_NEW, FLEXITY(SWEPT, 1.2, { gauge: 1 })), cobra: tram(ZURI, { ...COBRA, gauge: 1 }), basel: tram(BASEL, FLEXITY(SWEPT, 1.15, { gauge: 1, fairing: 'body' })), short: tram(BASEL, SHORT(SWEPT, 1.15, { gauge: 1, fairing: 'body' })),
  combino: tram(BASEL, FLEXITY({ ...SWEPT, sweep: 0.3, round: 0.42 }, 1.15, { gauge: 1 })), tina: tram(BLT, TINA), waldenburg: tram(BLT, TRAMLINK(1.2, 1, { gauge: 1 })), bern: tram(BERN, TRAMLINK(1.15, 42.5 / 44.18, { gauge: 1 })), bernese: tram(BERN, FLEXITY({ ...SWEPT, sweep: 0.3, round: 0.42 }, 1.15, { gauge: 1 })),
  geneva: tram(GENEVA, TRAMLINK(1.15, 1, { gauge: 1 })), genevan: tram(GENEVA, FLEXITY({ ...SWEPT, sweep: 0.3, round: 0.42 }, 1.2, { one: false, gauge: 1 })), limmat: tram(LIMMAT, TRAMLINK(1.2, 1, { gauge: 1 })), lausanne: tram(LAUSANNE, TRAMLINK(1.32, 45 / 44.18)),
}

/** The driverless metro on rubber tyres: two cars, large windows at both ends. */
const METRO_BODY: Outline = [[1.08, 0.62], [1.2, 0.78], [1.225, 1.2], [1.225, 2.6], [1.17, 3.0], [0.98, 3.28], [0.6, 3.42], [0.3, 3.46], [0, 3.46]]
const METRO_NOSE: Nose = { ...soft, sweep: 0.3, round: 0.4, soft: 0.28, profile: [[0.62, 0.2], [0.85, 0.02], [1.2, 0], [1.7, 0.08], [2.7, 0.42], [3.1, 0.7], [3.46, 1.3]], marks: [{ low: 1.4, high: 3.12, wide: 1.1, wideTop: 0.98, tone: 'mask', layer: 2, round: 0.2 }, { low: 1.5, high: 2.72, wide: 1.02, wideTop: 0.96, tone: 'screen', layer: 3, round: 0.18 }, { low: 2.82, high: 3.02, wide: 0.5, tone: 'display', layer: 3 }], lamps: [{ y: 0.84, z: 1.12, wide: 0.3, high: 0.14 }], wiper: undefined }
const metroDoors = doors(1.02, 2.98, 1.65, [4.1, 8, 11.9], { sill: 0.2 })
const METRO_CAR = car({ outline: METRO_BODY, roofFrom: 3.02 }, { length: 15.35, nose: set(METRO_NOSE, 0.05), gaps: [0, 0.25], open: 0.8, bogies: [bogie(3.1, 2, 0.49), bogie(12.5, 2, 0.49)], pivots: [3.1, 15.35], doors: metroDoors, windows: glaze(1.5, 14.9, 1.62, 2.76, metroDoors, 1.4), band: [{ from: 1.3, to: 15.1, low: 1.54, high: 2.86, tone: 'band' }], roof: gear(3.62, 1.4, [4, 7, 9, 12]) })
const METRO = train(colours('#eef1f3', { second: '#1f74b7', door: '#1f74b7', roof: '#8f979d', skirt: '#1f74b7' }, [{ low: 0.62, high: 1.5, tone: 'second' }], true), [METRO_CAR, { back: METRO_CAR }], 'tram')
/** The light railway in the west of Lausanne: two halves on three bogies. */
const westDoors = doors(0.95, 2.9, 1.3, [4.2, 8.4, 12.6]), WEST = car({ outline: METRE, roofFrom: 3.02 }, { length: 15.5, nose: set(NARROW, 0.3), gaps: [0, 0.3], bogies: [bogie(4.1, 2, 0.35), bogie(15.5, 2, 0.35, { other: true })], pivots: [4.1, 15.5], doors: westDoors, windows: [cab(1.35, 2.3, 1.6, 2.5, 0.3), ...glaze(2.6, 15.1, 1.55, 2.62, westDoors, 1.5)], band: [{ from: 2.5, to: 15.2, low: 1.47, high: 2.7, tone: 'band' }], roof: gear(3.8, 1.5, [5, 9]), pantographs: [12.4] })
const WESTERN = train(LAUSANNE, [car(WEST, { ...WEST, bogies: [bogie(4.1, 2, 0.35), bogie(15.5, 2, 0.35)] }), { back: car(WEST, { ...WEST, pantographs: [] }) }], 'tram')
const PLAINFACE: Nose = { ...soft, sweep: 0.12, round: 0.14, soft: 0.14, profile: [[0.4, 0.06], [0.9, 0], [2.2, 0.03], [2.75, 0.3], [2.9, 0.8]], marks: [{ low: 1.42, high: 2.36, wide: 0.82, tone: 'screen', layer: 3, round: 0.08 }], lamps: [{ y: 0.6, z: 1.0, wide: 0.18, high: 0.18 }], wiper: undefined }
const LITTLE = car({ outline: [[0.92, 0.4], [1.0, 0.55], [1.02, 1.1], [1.02, 2.3], [0.96, 2.55], [0.75, 2.78], [0.4, 2.88], [0, 2.9]], roofFrom: 2.5 }, { length: 6.6, nose: set(PLAINFACE, 0.25), tail: set(PLAINFACE, 0.25), bogies: [bogie(3.3, 2.4, 0.33, { hidden: true })], pivots: [1.6, 5], gauge: 1, doors: doors(0.5, 2.36, 0.7, [1.1, 5.5]), windows: row(1.5, 2.3, even(1.75, 4.85, 3, 0.12)), roof: [] })
const HOTEL = train(VILLAGE, [LITTLE, LITTLE], 'tram')

function tramOf(operator: string, category: string, line: string): Train {
  const is = (...n: string[]) => n.includes(line)
  if (/Lausannoise/.test(operator)) return /^m?2$/i.test(line) ? METRO : /^m?1$/i.test(line) ? WESTERN : TRAMS.lausanne
  if (/Zürich/.test(operator)) return is('2', '4', '8', '9', '11', '17') ? TRAMS.zurich : TRAMS.cobra
  if (/Basler/.test(operator)) return is('3', '6', '8', '14') ? TRAMS.basel : is('16', '21', '15') ? TRAMS.short : TRAMS.combino
  if (/Baselland/.test(operator)) return is('19') ? TRAMS.waldenburg : TRAMS.tina
  if (/Bern/.test(operator)) return is('6', '7', '8') ? TRAMS.bern : TRAMS.bernese
  if (/Genev/.test(operator)) return is('14', '17', '18') ? TRAMS.geneva : TRAMS.genevan
  if (/Aargau/.test(operator)) return TRAMS.limmat
  if (/Glattal/.test(operator)) return TRAMS.cobra
  return /Resort|Alpin/.test(operator) ? HOTEL : category === 'M' ? METRO : TRAMS.limmat
}

// ---------------------------------------------------------------- buses

const BUS_BODY: Outline = [[1.16, 0.3], [1.25, 0.42], [1.275, 0.9], [1.275, 2.5], [1.25, 2.78], [1.12, 2.98], [0.8, 3.07], [0.35, 3.1], [0, 3.1]]
const BUS_FACE: Nose = { ...soft, sweep: 0.17, power: 2.6, round: 0.26, soft: 0.2, profile: [[0.3, 0.14], [0.5, 0.03], [0.85, 0], [1.2, 0.03], [2.4, 0.18], [2.85, 0.32], [3.0, 0.5], [3.1, 0.9]], wiper: [1.1, 1.9], mirror: 2.45,
  marks: [{ low: 0.98, high: 3.0, wide: 1.2, wideTop: 1.08, tone: 'mask', layer: 2, round: 0.14 }, { low: 1.04, high: 2.5, wide: 1.14, wideTop: 1.08, tone: 'screen', layer: 3, round: 0.12 }, { low: 2.6, high: 2.88, wide: 0.86, tone: 'display', layer: 3, round: 0.03 }], lamps: [{ y: 0.94, z: 0.7, wide: 0.36, high: 0.17, tilt: 0.18 }] }
const BUS_BACK: Nose = { ...soft, sweep: 0.1, power: 3, round: 0.16, soft: 0.14, wiper: undefined, profile: [[0.3, 0.1], [0.55, 0.01], [1.1, 0], [1.6, 0.03], [2.7, 0.12], [2.98, 0.3], [3.1, 0.6]],
  marks: [{ low: 1.62, high: 2.62, wide: 1.06, wideTop: 1.0, tone: 'screen', layer: 3, round: 0.1 }, { low: 0.55, high: 1.3, wide: 0.72, tone: 'grille', layer: 2, round: 0.05 }, { low: 2.68, high: 2.9, wide: 0.34, tone: 'display', layer: 3 }], lamps: [{ y: 1.04, z: 1.12, wide: 0.15, high: 0.46 }] }
interface Section { l: number; axles: number[]; doors: number[] }
function bus(livery: Livery, parts: Section[], more: { poles?: boolean; high?: number; body?: Outline; pitch?: number } = {}): Train {
  const n = parts.length, high = more.high ?? 3.3
  return train(livery, parts.map((p, i) => {
    const first = i === 0, last = i === n - 1, openings = doors(0.34, 2.46, 1.25, p.doors, { sill: 0.08, side: -1 }), driver: Pane[] = first ? [{ from: 0.62, to: 1.75, low: 1.06, high: 2.5, round: 0.14, tone: 'screen', side: 1, lean: 0.1 }] : []
    return car({ outline: more.body ?? BUS_BODY, roofFrom: 2.86, open: 1.1 }, { length: p.l, ...(first ? { nose: set(BUS_FACE, 0.02) } : {}), ...(last ? { tail: set(BUS_BACK, 0.02) } : {}), gaps: [first ? 0 : 0.42, last ? 0 : 0.42],
      bogies: p.axles.map((a) => bogie(a, 0, 0.48, { road: true })), pivots: n === 1 ? [p.axles[0]!, p.axles[1]!] : first ? [p.axles[0]!, p.l] : last ? [0, p.axles[0]!] : [0, p.l], doors: openings,
      windows: [...driver, ...glaze(first ? 1.85 : 0.55, p.l - (last ? 0.55 : 0.55), 1.2, 2.48, openings, more.pitch ?? 1.6, 0.07).filter((w) => !(first && w.side === -1 && w.to < 1.9))], band: [{ from: first ? 0.5 : 0, to: last ? p.l - 0.3 : p.l, low: 1.12, high: 2.58, tone: 'band' }],
      roof: [{ from: first ? 2.4 : 0.9, to: Math.max(2.2, p.l - (last ? 2.2 : 1.2)), wide: 1.8, high, tone: more.high ? 'roof' : 'gear' }], poles: more.poles && last ? (n === 1 ? 6 : 1.7) : undefined })
  }), 'bus')
}
const SOLO: Section[] = [{ l: 12.1, axles: [2.72, 8.62], doors: [1.32, 5.9] }], CITY: Section[] = [{ l: 12.1, axles: [2.72, 8.62], doors: [1.32, 5.7, 10.5] }]
const LONG: Section[] = [{ l: 10.9, axles: [2.8, 8.75], doors: [1.36, 5.8] }, { l: 7.84, axles: [4.5], doors: [2.4, 6.4] }]
const LONGER: Section[] = [{ l: 10.3, axles: [2.8, 8.2], doors: [1.36, 5.5] }, { l: 6.5, axles: [4.3], doors: [2.2] }, { l: 7.9, axles: [4.5], doors: [2.4, 6.5] }]
const VAN_FACE: Nose = { ...soft, sweep: 0.2, power: 2.4, round: 0.3, soft: 0.24, mirror: 1.7, wiper: [1.4, 1.9], profile: [[0.32, 0.16], [0.55, 0], [0.9, 0.05], [1.12, 0.4], [1.24, 0.95], [2.2, 1.75], [2.55, 2.15], [2.78, 3.1]], marks: [{ low: 1.26, high: 2.32, wide: 0.9, wideTop: 0.8, tone: 'screen', layer: 3, round: 0.12 }, { low: 0.62, high: 0.9, wide: 0.5, tone: 'grille', layer: 2, round: 0.05 }], lamps: [{ y: 0.74, z: 0.86, wide: 0.24, high: 0.2 }] }
const VAN_BACK: Nose = { ...BUS_BACK, profile: [[0.32, 0.1], [0.6, 0], [1.4, 0.02], [2.4, 0.14], [2.65, 0.3], [2.78, 0.6]], marks: [{ low: 1.4, high: 2.25, wide: 0.78, tone: 'screen', layer: 3, round: 0.08 }], lamps: [{ y: 0.86, z: 1.05, wide: 0.13, high: 0.4 }] }
const vanDoors = doors(0.42, 2.2, 1.0, [2.75], { side: -1, sill: 0.3 })
const VAN = car({ outline: [[0.9, 0.32], [0.98, 0.46], [1.01, 0.9], [1.0, 1.5], [0.93, 2.3], [0.78, 2.62], [0.4, 2.75], [0, 2.78]], roofFrom: 2.42, open: 0.86 }, { length: 7.4, nose: set(VAN_FACE, 0.02), tail: set(VAN_BACK, 0.02), bogies: [bogie(1.05, 0, 0.36, { road: true }), bogie(5.4, 0, 0.36, { road: true })], doors: vanDoors, windows: [cab(1.75, 2.45, 1.26, 2.1, 0.75), ...glaze(2.55, 7.0, 1.26, 2.14, vanDoors, 1.35)], band: [{ from: 2.5, to: 7.1, low: 1.2, high: 2.2, tone: 'band' }], roof: [{ from: 3.6, to: 5.4, wide: 1.2, high: 2.92 }] })

const POST = colours('#fcc700', { second: '#c9202b', door: '#fcc700', roof: '#e9b900', gear: '#d4a800', sill: '#fcc700' }, [{ low: 0.98, high: 1.06, tone: 'second' }])
const ZBUS = colours('#eef1f2', { second: '#2166b1', door: '#eef1f2', roof: '#dfe4e7' }, [{ low: 0.3, high: 0.98, tone: 'second' }], true), LBUS = colours('#eef1f3', { second: '#1b4f9c', line: '#d0232b', door: '#eef1f3', roof: '#e6eaec' }, [{ low: 0.72, high: 1.0, tone: 'second' }, { low: 2.6, high: 2.84, tone: 'line' }])
const two = (body: string, second: string, roof = '#d9dddf', low = 0.3, high = 0.86) => colours(body, { second, door: body, roof }, [{ low, high, tone: 'second' }], true)
const BUS_PLAIN = two('#e9ebec', '#7f8f9b')
/** Colours of the larger bus companies; all others are white and grey. */
const COATS: [RegExp, Livery][] = [
  [/PostAuto|CarPostal/, POST], [/Verkehrsbetriebe Zürich$|Glattal/, ZBUS], [/Basler/, colours('#1d8a4a', { door: '#1d8a4a', roof: '#1a7a42' })], [/Baselland/, two('#e3c52f', '#c5232c', '#c9ae28')], [/Betriebe Bern|betriebe Bern/, colours('#d2232a', { door: '#d2232a', roof: '#3f4346' })],
  [/Luzern AG/, LBUS], [/Genev/, two('#eef0f0', '#ee7a17')], [/Lausannoise/, two('#eef1f3', '#1f74b7')], [/Winterthur/, two('#d3262d', '#eceeee', '#c02027')], [/Gallen/, two('#eceeec', '#2f8b48')], [/Zugerland/, two('#eef1f3', '#1d63ad')],
  [/RBS/, two('#e2571b', '#eceae4', '#c94c16')], [/Biel/, two('#eceeee', '#c8232c')], [/LIECHTENSTEIN/, two('#b3cf2e', '#6e7c2a', '#9db628')], [/FART/, two('#2c5fa3', '#e8ebee', '#cfd6dc')], [/fribourgeois|TPF/, two('#e8e9e8', '#3a3f45')], [/Neuch/, two('#eceee9', '#3f8a3f')],
]
/** Lines that run under two wires, and lines with the longest vehicles. */
const WIRES: [RegExp, RegExp][] = [[/Verkehrsbetriebe Zürich$/, /^(31|32|33|34|46|72|83)$/], [/betriebe Bern/, /^(11|12|20)$/], [/Luzern AG/, /^([124-8])$/], [/Gallen/, /^[1-4]$/], [/Winterthur/, /^[123]$/], [/Genev/, /^(2|3|6|7|10|19)$/], [/Lausannoise/, /^([1-46-9]|21|25)$/], [/Neuchâtelois SA \(tn/, /^10[127]$/], [/TPF \(tf/, /^[123]$/], [/Biel/, /^[14]$/], [/Schaffhausen/, /^1$/], [/Vevey-Montreux/, /^201$/]]
const THREE: [RegExp, RegExp][] = [[/Verkehrsbetriebe Zürich$/, /^3[12]$/], [/betriebe Bern/, /^20$/], [/Luzern AG/, /^1$/], [/Basler/, /^(36|50)$/]]
const TWO: [RegExp, RegExp][] = [[/Verkehrsbetriebe Zürich$/, /^(61|62|69|80|89|94)$/], [/betriebe Bern/, /^1\d$/], [/Basler/, /^(30|31|34|38|48)$/], [/Genev/, /^\d\d?$/], [/Lausannoise/, /^\d\d?$/], [/Glattal/, /^7\d\d$/], [/Winterthur/, /^\d$/], [/Gallen/, /^\d$/], [/Luzern AG/, /^\d\d?$/]]
const buses = new Map<string, Train>()
function busOf(operator: string, category: string, line: string): Train {
  const has = (list: [RegExp, RegExp][]) => list.some(([o, l]) => o.test(operator) && l.test(line)), coat = COATS.find(([o]) => o.test(operator))?.[1] ?? BUS_PLAIN, poles = has(WIRES)
  return busIn(coat, category === 'RUB' || /Ortsbus|Taxi/i.test(operator) ? 'van' : has(THREE) ? 'three' : poles || has(TWO) ? 'two' : coat === POST || coat === BUS_PLAIN ? 'one' : 'city', poles)
}
function busIn(coat: Livery, size: 'van' | 'one' | 'city' | 'two' | 'three', poles: boolean): Train {
  const key = `${coat.colours.body}${coat.colours.second}|${size}|${poles}`
  let t = buses.get(key)
  if (!t) buses.set(key, (t = size === 'van' ? train(coat, [VAN], 'bus') : bus(coat, size === 'three' ? LONGER : size === 'two' ? LONG : size === 'city' ? CITY : SOLO, { poles, ...(poles || size === 'three' ? { high: 3.45 } : {}) })))
  return t
}
// every combination there can be, so that they have the same numbers in the worker and on the page
for (const [, coat] of [...COATS, [/x/, BUS_PLAIN] as const]) for (const size of ['van', 'one', 'city', 'two', 'three'] as const) for (const poles of [false, true]) if (!(poles && (size === 'van' || size === 'one' || size === 'city'))) busIn(coat, size, poles)

// ---------------------------------------------------------------- boats

const SHIP = colours('#f4f4f0', { second: '#b49468', line: '#24476e', sill: '#24476e', skirt: '#4b2a26', roof: '#e2e4e2', door: '#d8b25a', gear: '#cfd3d4' })
const STEAMER = colours('#f6f5ef', { second: '#b08d5f', line: '#c9a24a', sill: '#2b3036', skirt: '#5a2a24', roof: '#e8e8e2', door: '#e0b04e', gear: '#d2d4d0' })
const MOUETTE = colours('#f0c020', { second: '#b49468', line: '#c62a2a', sill: '#c62a2a', skirt: '#5a2a24', roof: '#c62a2a', door: '#c62a2a' }), FERRY = colours('#eef0ee', { second: '#6d7276', line: '#1f5f9c', sill: '#1f5f9c', skirt: '#4b2a26', roof: '#dfe2e2', door: '#1f5f9c' })

interface Hull { l: number; w: number; free: number; sheer?: number; bow?: number; rake?: number; stern?: 'round' | 'square' | 'bow' }
const breadth = (h: Hull, t: number) => {
  if (h.stern === 'bow') { const u = Math.max(0, (Math.abs(t - 0.5) - 0.36) / 0.14); return 1 - 0.34 * u ** 2 }
  const b = h.bow ?? 0.32, u = Math.max(0, (t - 1 + b) / b), v = Math.max(0, (0.1 - t) / 0.1)
  return Math.max(0.012, Math.min(1 - u ** 2.1, h.stern === 'square' ? 1 - 0.16 * v * v : Math.sqrt(Math.max(0, 1 - v ** 2.5))))
}
/** Height of the deck's edge, rising towards the bow. */
const edge = (h: Hull, t: number) => h.free + (h.sheer ?? 0.5) * Math.max(0, (t - 0.55) / 0.45) ** 2
/** Points of the deck's edge from stern to bow, on one side. */
const rim = (h: Hull, side: 1 | -1, t0 = 0, t1 = 1, n = 24, inset = 0, up = 0): P3[] => Array.from({ length: n + 1 }, (_, i) => { const t = t0 + ((t1 - t0) * i) / n; return [along(h, t, 1), side * Math.max(0.01, (breadth(h, t) * h.w) / 2 - inset), edge(h, t) + up] })
const along = (h: Hull, t: number, high: number) => -h.l / 2 + t * (h.l - (h.rake ?? 1)) + (h.rake ?? 1) * high * Math.max(0, (t - 0.7) / 0.3) ** 1.5
function hull(s: Sheet, h: Hull, fine: boolean, deck: Tone = 'second') {
  const ts = fine ? [0, 0.004, 0.012, 0.025, 0.045, 0.07, 0.1, 0.14, 0.2, 0.3, 0.4, 0.5, 0.58, 0.64, 0.7, 0.75, 0.8, 0.84, 0.88, 0.915, 0.945, 0.97, 0.99, 1] : [0, 0.02, 0.1, 0.4, 0.68, 0.8, 0.9, 1]
  for (const side of [1, -1] as const) s.grid(ts.map((t) => { const b = (breadth(h, t) * h.w) / 2, z = edge(h, t), flare = 1 - 0.32 * Math.max(0, (t - 0.6) / 0.4); return [[1, z], [0.997, z - 0.2], [0.985 * flare ** 0.3, z * 0.6], [0.96 * flare ** 0.7, 0.42], [0.94 * flare, 0.16], [0.8 * flare, -0.6]].map(([k, q]): P3 => [along(h, t, Math.max(0, q!) / z), side * b * k!, q!]) }), (p) => [Math.min(p[0], h.l * 0.3), 0, 0.4], (_, k) => (k === 0 ? 'line' : k < 3 ? 'body' : k === 3 ? 'sill' : 'skirt'))
  if (h.stern !== 'round') for (const e of h.stern === 'bow' ? [0, 1] : [0]) { const b = (breadth(h, e) * h.w) / 2, x = along(h, e, 1), z = edge(h, e), n: P3 = [e ? 1 : -1, 0, 0]; s.flat([x, -b, z], [x, b, z], [x, b * 0.97, 0.42], [x, -b * 0.97, 0.42], n, 'body'); s.flat([x, -b * 0.97, 0.42], [x, b * 0.97, 0.42], [x, b * 0.8, -0.6], [x, -b * 0.8, -0.6], n, 'sill') }
  const n = fine ? 24 : 9; s.deck(rim(h, 1, 0, 1, n, 0, -0.04), rim(h, -1, 0, 1, n, 0, -0.04), 1, deck)
}
/** A railing along a row of points. */
function rail(s: Sheet, points: P3[], tone: Tone = 'body', high = 1.02) {
  for (let i = 0; i < points.length; i++) { const p = points[i]!, q = points[i + 1]; s.bar(p, [p[0], p[1], p[2] + high], 0.045, tone); if (q) for (const k of [0.4, 0.7, 1]) s.bar([p[0], p[1], p[2] + high * k], [q[0], q[1], q[2] + high * k], k === 1 ? 0.06 : 0.03, tone) }
}
const around = (x0: number, x1: number, y: number, z: number, step = 2): P3[][] => { const n = Math.max(1, Math.round((x1 - x0) / step)); return [1, -1].map((h) => Array.from({ length: n + 1 }, (_, i): P3 => [x0 + ((x1 - x0) * i) / n, h * y, z])).concat([[[x0, -y, z], [x0, 0, z], [x0, y, z]]]) }
/** A deckhouse with a row of windows; `round` ends it in a half circle towards the bow. */
function house(s: Sheet, fine: boolean, x0: number, x1: number, y: number, z0: number, z1: number, o: { low?: number; high?: number; pitch?: number; round?: boolean; roof?: number; tone?: Tone; blind?: boolean } = {}) {
  const low = z0 + (o.low ?? 0.85), high = z0 + (o.high ?? 1.95), parts = fine ? Math.max(1, Math.round((x1 - x0 - 0.5) / (o.pitch ?? 1.5))) : 1, w = (x1 - x0 - 0.5) / parts, tone = o.tone ?? 'body'
  s.box(x0, x1, -y, y, z0, z1, tone)
  for (let i = 0; i < parts; i++) for (const h of [1, -1]) { const a = x0 + 0.25 + w * i + 0.07, b = a + w - 0.14, k = h * (y + 0.015); s.flat([a, k, low], [b, k, low], [b, k, high], [a, k, high], [0, h, 0], 'glass') }
  for (const [x, e] of [[x0, -1], [x1, 1]] as const) if (!(e > 0 && o.round) && !o.blind) { const m = fine ? Math.max(1, Math.round((2 * y) / 1.5)) : 1, q = (2 * y - 0.4) / m; for (let i = 0; i < m; i++) { const a = -y + 0.2 + q * i + 0.06, b = a + q - 0.12, k = x + e * 0.015; s.flat([k, a, low], [k, b, low], [k, b, high], [k, a, high], [e, 0, 0], 'glass') } }
  if (o.round) { const n = fine ? 26 : 10; s.post(x1, 0, z0, z1, y, y, tone, n); s.post(x1, 0, low, high, y + 0.015, y + 0.015, 'glass', n, null) }
  const r = o.roof ?? 0.25; s.box(x0 - r, x1 + (o.round ? 0 : r), -y - r, y + r, z1, z1 + 0.1, 'roof'); if (o.round) s.post(x1, 0, z1, z1 + 0.1, y + r, y + r, 'roof', fine ? 26 : 10)
}
function wheelhouse(s: Sheet, fine: boolean, x: number, z: number, y: number, l = 2.6) {
  house(s, fine, x - l / 2, x + l / 2, y, z, z + 2.25, { low: 1.0, high: 1.95, pitch: 0.9, roof: 0.3 }); s.box(x - 0.1, x + 0.1, -0.12, 0.12, z + 2.35, z + 2.5, 'lamp')
}
/** An awning on posts. */
function awning(s: Sheet, fine: boolean, x0: number, x1: number, y: number, z0: number, z1: number, tone: Tone = 'roof') { s.box(x0, x1, -y, y, z1, z1 + 0.08, tone); const n = Math.max(1, Math.round((x1 - x0) / 3)); if (fine) for (let i = 0; i <= n; i++) for (const h of [1, -1]) s.bar([x0 + 0.1 + ((x1 - x0 - 0.2) * i) / n, h * (y - 0.12), z0], [x0 + 0.1 + ((x1 - x0 - 0.2) * i) / n, h * (y - 0.12), z1], 0.07, 'body') }
const mast = (s: Sheet, x: number, z0: number, z1: number, tone: Tone = 'second') => s.post(x, 0, z0, z1, 0.11, 0.05, tone, 8)
const vessel = (l: number, half: number, top: number, draw: CarPlan['draw']): CarPlan => ({ length: l, outline: [[half, 0], [half, 1], [half, top - 0.1], [0.1, top - 0.05], [0, top]], gaps: [0, 0], bogies: [], pivots: [l * 0.3, l * 0.7], windows: [], doors: [], roof: [], draw, bare: true })

/** A saloon steamer of the years around 1910, with paddle wheels amidships. */
const paddle = (l: number, w: number): CarPlan => vessel(l, w / 2 + 3.6, 13.8, (s, fine) => {
  const h: Hull = { l, w, free: 1.75, sheer: 1.0, bow: 0.36, rake: 0.6, stern: 'round' }, k = l / 78, y = w / 2, up = 4.35, px = -1 * k, r = 3.05
  hull(s, h, fine)
  // paddle boxes, with the vents that fan out over the wheel
  for (const e of [1, -1]) {
    const a = e * (y - 0.4), b = e * (y + 3.3), n = fine ? 36 : 14
    s.wheel(px, 1.25, r, Math.min(a, b), Math.max(a, b), 'body', n); s.wheel(px, 1.25, r + 0.07, Math.min(b, b - e * 0.22), Math.max(b, b - e * 0.22), 'line', n)
    s.box(px - 8.4 * k, px + 8.4 * k, Math.min(a, b), Math.max(a, b), 1.45, 1.75, 'body'); s.box(px - 8.5 * k, px + 8.5 * k, Math.min(b, b + e * 0.06), Math.max(b, b + e * 0.06), 1.5, 1.66, 'line')
    if (fine) for (let i = 1; i < 12; i++) { const t = (i / 12) * Math.PI, c = Math.cos(t), q = Math.sin(t), f = b + e * 0.012; if (q > 0.24) s.bar([px + c * 1.35, f, 1.25 + q * 1.35], [px + c * 2.55, f, 1.25 + q * 2.55], 0.2, 'grille') }
    if (fine) { s.wheel(px, 1.25, 0.75, Math.min(b, b + e * 0.03), Math.max(b, b + e * 0.03), 'line', 24); for (const [x0, x1] of [[px - 8.3 * k, px - r - 0.1], [px + r + 0.1, px + 8.3 * k]] as const) rail(s, [[x0, b - e * 0.1, 1.75], [(x0 + x1) / 2, b - e * 0.1, 1.75], [x1, b - e * 0.1, 1.75]]) }
  }
  // main deck, promenade deck and saloon
  house(s, fine, -l * 0.41, l * 0.2, y - 0.75, 1.72, up - 0.15, { low: 0.8, high: 1.9, pitch: 1.55 })
  s.deck([[-l * 0.43, y - 0.1, up], [l * 0.33, y - 0.35, up]], [[-l * 0.43, -y + 0.1, up], [l * 0.33, -y + 0.35, up]], 1, 'second'); s.box(-l * 0.43, l * 0.33, -y + 0.3, y - 0.3, up - 0.2, up - 0.02, 'body')
  if (fine) for (const x of [0.225, 0.26, 0.295, 0.325]) for (const e of [1, -1]) s.bar([l * x, e * (y - 0.6), 1.8], [l * x, e * (y - 0.6), up - 0.1], 0.1, 'body')
  house(s, fine, -l * 0.33, -l * 0.115, y - 1.25, up, up + 2.45, { low: 0.75, high: 1.95, pitch: 1.3, round: false, roof: 0.75 })
  awning(s, fine, -l * 0.42, -l * 0.33, y - 0.5, up, up + 2.45); awning(s, fine, l * 0.13, l * 0.32, y - 0.6, up, up + 2.45)
  wheelhouse(s, fine, l * 0.095, up + 0.75, 1.35, 2.3); s.box(l * 0.07, l * 0.12, -y + 0.2, y - 0.2, up + 0.62, up + 0.76, 'second'); s.box(l * 0.065, l * 0.07, -1.2, 1.2, up, up + 0.7, 'body')
  // funnel with a dark top, raked a little
  const f0: P3 = [l * 0.03, 0, up], f1: P3 = [l * 0.022, 0, 12], at = (t: number): P3 => [f0[0] + (f1[0] - f0[0]) * t, 0, f0[2] + (f1[2] - f0[2]) * t], n = fine ? 28 : 12
  s.pipe(f0, at(0.82), 0.72, 'door', n); s.pipe(at(0.82), f1, 0.73, 'dark', n); if (fine) { s.pipe(at(0.8), at(0.83), 0.78, 'body', n); s.pipe(at(0.05), at(0.08), 0.8, 'body', n); s.pipe([f0[0] + 0.8, 0, up + 1], [f0[0] + 0.7, 0, 10.5], 0.07, 'metal', 8) }
  for (const x of [l * 0.05, -l * 0.02]) for (const e of [1, -1]) if (fine) { s.post(x, e * 1.7, up, up + 1.5, 0.16, 0.16, 'body', 12); s.pipe([x, e * 1.7, up + 1.5], [x + 0.35, e * 1.7, up + 1.75], 0.3, 'body', 14, 'dark') }
  mast(s, l * 0.3, up, 13.6); mast(s, -l * 0.24, up + 2.5, 11.5); if (fine) for (const e of [1, -1]) { s.bar([l * 0.3, 0, 13.2], [l * 0.17, e * (y - 0.6), up + 0.9], 0.03, 'dark'); s.bar([l * 0.3, 0, 13.2], [l * 0.47, 0, 3.1], 0.03, 'dark') }
  if (fine) {
    for (const e of [1, -1] as const) { rail(s, rim(h, e, 0.02, 0.09, 4, 0.1)); rail(s, rim(h, e, 0.74, 0.985, 10, 0.1)) }
    for (const p of around(-l * 0.43, l * 0.33, y - 0.15, up)) rail(s, p); s.bar([-l * 0.5 + 0.4, 0, 1.75], [-l * 0.5 - 0.5, 0, 4.6], 0.07, 'second')
    for (const e of [1, -1]) { const x = -l * 0.2; s.pipe([x - 2, e * (y - 0.5), up + 3.0], [x + 2, e * (y - 0.5), up + 3.0], 0.55, 'body', 12); s.box(x - 2.2, x + 2.2, e * (y - 0.5) - 0.6, e * (y - 0.5) + 0.6, up + 3.05, up + 3.2, 'second') }
    for (let x = l * 0.15; x < l * 0.31; x += 2.2) for (const e of [1, -1]) { s.box(x, x + 1.5, e * 1.4 - 0.25, e * 1.4 + 0.25, up + 0.42, up + 0.48, 'second'); s.box(x, x + 1.5, e * 1.12 - 0.03, e * 1.12 + 0.03, up + 0.5, up + 0.9, 'second') }
  }
})
/** Motor ships: one or two closed decks, an open deck above and the wheelhouse in front. */
const motor = (l: number, w: number, storeys: 1 | 2): CarPlan => { const top = 1.5 + storeys * 2.55; return vessel(l, w / 2, top + 5.2, (s, fine) => {
  const h: Hull = { l, w, free: 1.5, sheer: 0.7, bow: 0.3, rake: 1.6, stern: 'square' }, y = w / 2
  hull(s, h, fine)
  house(s, fine, -l * 0.4, l * 0.19, y - 0.45, 1.46, 3.95, { low: 0.75, high: 2.0, pitch: 1.7, round: true, roof: 0.4 })
  if (storeys === 2) house(s, fine, -l * 0.27, l * 0.12, y - 1.05, 4.05, 6.5, { low: 0.7, high: 2.0, pitch: 1.7, round: true, roof: 0.6 })
  s.box(-l * 0.4, l * 0.15, -y + 0.7, y - 0.7, top - 0.02, top + 0.06, 'second')
  wheelhouse(s, fine, l * 0.15, top + 0.05, 1.45); if (storeys === 1) awning(s, fine, -l * 0.3, l * 0.02, y - 1.1, top, top + 2.3)
  s.box(-l * 0.2, -l * 0.2 + 1.7, -0.7, 0.7, top, top + (storeys === 2 ? 2.4 : 2.9), 'door', 0.12); mast(s, l * 0.1, top + 2.2, top + 5, 'body'); if (fine) s.bar([l * 0.1, -0.7, top + 3.6], [l * 0.1, 0.7, top + 3.6], 0.06, 'body')
  if (fine) {
    for (const e of [1, -1] as const) { rail(s, rim(h, e, 0.02, 0.1, 3, 0.1)); rail(s, rim(h, e, 0.72, 0.985, 9, 0.1)) }
    for (const p of around(-l * 0.4, l * 0.13, y - 0.75, top + 0.05)) rail(s, p); if (storeys === 2) for (const p of around(-l * 0.4, -l * 0.27, y - 0.6, 4.05)) rail(s, p)
    for (let x = -l * 0.36; x < l * 0.04; x += 1.9) for (const e of [1, -1]) if (Math.abs(x + l * 0.18) > 2) s.box(x, x + 0.5, e * (y - 2.1) - 0.7, e * (y - 2.1) + 0.7, top + 0.45, top + 0.52, 'second')
  }
}) }
/** A low, long boat under glass, for the river, where the bridges are close to the water. */
const low = (l: number, w: number): CarPlan => vessel(l, w / 2, 3.4, (s, fine) => {
  const h: Hull = { l, w, free: 0.95, sheer: 0.25, bow: 0.22, rake: 1.2, stern: 'square' }, y = w / 2
  hull(s, h, fine); house(s, fine, -l * 0.4, l * 0.24, y - 0.25, 0.92, 2.55, { low: 0.25, high: 1.45, pitch: 1.5, roof: 0.05 })
  s.flat([l * 0.24, -y + 0.25, 1.2], [l * 0.24, y - 0.25, 1.2], [l * 0.19, y - 0.4, 2.66], [l * 0.19, -y + 0.4, 2.66], [0.9, 0, 0.42], 'glass'); s.box(l * 0.17, l * 0.17 + 0.25, -0.1, 0.1, 2.65, 2.95, 'lamp')
  if (fine) for (const e of [1, -1] as const) rail(s, rim(h, e, 0.78, 0.985, 6, 0.08), 'metal', 0.8)
})
/** A small open boat with a roof. */
const small = (l: number, w: number): CarPlan => vessel(l, w / 2, 3.9, (s, fine) => {
  const h: Hull = { l, w, free: 0.95, sheer: 0.45, bow: 0.42, rake: 0.7, stern: 'square' }, y = w / 2
  hull(s, h, fine); awning(s, true, -l * 0.4, l * 0.2, y - 0.1, 0.9, 2.75); s.box(-l * 0.4, l * 0.2, -y + 0.08, y - 0.08, 0.9, 1.35, 'line'); s.box(-l * 0.38, l * 0.18, -y + 0.35, y - 0.35, 1.3, 1.37, 'second')
  s.flat([l * 0.23, -y + 0.3, 1.2], [l * 0.23, y - 0.3, 1.2], [l * 0.19, y - 0.35, 2.76], [l * 0.19, -y + 0.35, 2.76], [0.95, 0, 0.3], 'glass'); mast(s, l * 0.1, 2.8, 3.8, 'metal'); s.box(l * 0.1 - 0.07, l * 0.1 + 0.07, -0.07, 0.07, 3.75, 3.88, 'lamp')
  if (fine) for (let x = -l * 0.36; x < l * 0.14; x += 1.05) for (const e of [1, -1]) s.box(x, x + 0.4, Math.min(e * 0.25, e * (y - 0.4)), Math.max(e * 0.25, e * (y - 0.4)), 1.72, 1.78, 'second')
})
/** A car ferry with a ramp at both ends, and cars on it. */
const CARS: Tone[] = ['mask', 'metal', 'body', 'door', 'steel', 'front']
const auto = (s: Sheet, fine: boolean, x: number, y: number, z: number, tone: Tone) => {
  s.box(x - 2.15, x + 2.15, y - 0.88, y + 0.88, z + 0.28, z + 0.82, tone, 0.06); s.box(x - 1.5, x + 0.95, y - 0.8, y + 0.8, z + 0.8, z + 1.42, 'glass', 0.3); s.box(x - 1.15, x + 0.6, y - 0.52, y + 0.52, z + 1.42, z + 1.46, tone)
  if (fine) for (const a of [-1.35, 1.35]) for (const h of [1, -1]) s.wheel(x + a, z + 0.32, 0.32, y + h * 0.7, y + h * 0.9, 'rubber', 14)
}
const FERRYBOAT = vessel(49.5, 6.5, 11.4, (s, fine) => {
  const h: Hull = { l: 49.5, w: 13, free: 1.6, sheer: 0, rake: 0, stern: 'bow' }
  hull(s, h, fine)
  for (const e of [1, -1]) { // walls beside the cars, and the ramps
    s.box(-15, 15, Math.min(e * 5.2, e * 6.45), Math.max(e * 5.2, e * 6.45), 1.58, 4.6, 'body'); for (let x = -13; x < 13; x += fine ? 2.6 : 26) { const k = e * 6.465; s.flat([x, k, 2.5], [Math.min(13, x + (fine ? 1.5 : 26)), k, 2.5], [Math.min(13, x + (fine ? 1.5 : 26)), k, 3.6], [x, k, 3.6], [0, e, 0], 'glass') }
    s.box(Math.min(e * 24.2, e * 24.6), Math.max(e * 24.2, e * 24.6), -3.6, 3.6, 1.5, 3.9, 'line'); if (fine) for (const y of [-3.2, 0, 3.2]) s.bar([e * 24.65, y, 1.6], [e * 24.65, y, 3.9], 0.14, 'metal')
    if (fine) for (const p of [[[e * 15, 5.9, 1.6], [e * 18, 5.8, 1.6], [e * 21, 5.1, 1.6], [e * 24, 4.2, 1.6]], [[e * 15, -5.9, 1.6], [e * 18, -5.8, 1.6], [e * 21, -5.1, 1.6], [e * 24, -4.2, 1.6]]] as P3[][]) rail(s, p)
  }
  s.box(-12, 12, -6.45, 6.45, 4.6, 4.75, 'roof'); house(s, fine, -8.5, 8.5, 4.6, 4.75, 7.2, { low: 0.7, high: 1.9, pitch: 1.6, roof: 0.4 }); wheelhouse(s, fine, 0, 7.3, 1.7, 3.6); mast(s, -1.2, 9.6, 11.3, 'body')
  for (const e of [1, -1]) s.box(-6.5, -5, e * 3.4 - 0.5, e * 3.4 + 0.5, 7.2, 8.7, 'door', 0.1); if (fine) for (const p of around(-12, 12, 6.3, 4.75)) rail(s, p); if (fine) rail(s, [[12, -6.3, 4.75], [12, 0, 4.75], [12, 6.3, 4.75]])
  let i = 0; for (const y of [-3.5, -1.15, 1.15, 3.5]) for (let x = -19; x < 20; x += 5.4) if ((i++ * 7) % 5 && (fine || Math.abs(x) > 11)) auto(s, fine, x + (i % 3) * 0.2, y, 1.58, CARS[(i * 5) % CARS.length]!)
})
const one = (l: Livery, p: CarPlan) => train(l, [p], 'boat')
const BOATS = { large: one(STEAMER, paddle(78.5, 8.5)), steamer: one(STEAMER, paddle(60, 7)), motor: one(SHIP, motor(48, 10, 2)), liner: one(SHIP, motor(33, 7, 1)), launch: one(SHIP, motor(22, 5, 1)), river: one(SHIP, low(27.5, 3.7)), small: one(SHIP, small(14, 3.6)), mouette: one(MOUETTE, small(12, 3.2)), ferry: one(FERRY, FERRYBOAT) }
/** `share`: a number from 0 to 7 that stays the same for a sailing, since the timetable does not name the ship. */
function boatOf(operator: string, category: string, line: string, share: number): Train {
  if (category === 'FAE' || /Fähre Horgen/.test(operator)) return BOATS.ferry
  if (/CGN/.test(operator)) return /^N/.test(line) ? BOATS.motor : share < 5 ? BOATS.large : BOATS.motor
  if (/Vierwaldst/.test(operator)) return line === '3600' && share < 3 ? BOATS.steamer : share < 6 ? BOATS.motor : BOATS.liner
  if (/Mouettes/.test(operator)) return BOATS.mouette
  if (/ZSG/.test(operator)) return line === '3733' ? BOATS.river : share === 0 ? BOATS.steamer : share < 5 ? BOATS.motor : BOATS.liner
  if (/BLS/.test(operator)) return share < 3 ? BOATS.steamer : BOATS.motor
  if (/Bodensee|Untersee|Neuchâtel|Bielersee/.test(operator)) return share < 3 ? BOATS.motor : BOATS.liner
  return /Zuger|Lugano|Walensee|Hallwil/.test(operator) ? BOATS.liner : /Eglisau|Sils|Reichenau|Joux|Greifensee|Seestern/.test(operator) ? BOATS.small : BOATS.launch
}

// ---------------------------------------------------------------- funiculars and cable cars

const RED = colours('#c9252c', { second: '#eceae4', door: '#c9252c', roof: '#7d8387', gear: '#9ea4a8' }, [{ low: 0.5, high: 0.8, tone: 'second' }], true)
const LIFT_BODY: Outline = [[0.98, 0.5], [1.08, 0.62], [1.1, 1.2], [1.1, 2.6], [1.04, 2.95], [0.85, 3.2], [0.5, 3.32], [0, 3.35]]
const LIFT_FACE: Nose = { ...soft, sweep: 0.2, round: 0.26, soft: 0.2, wiper: undefined, profile: [[0.5, 0.12], [0.8, 0], [1.6, 0.02], [2.8, 0.14], [3.1, 0.34], [3.35, 0.9]], marks: [{ low: 1.24, high: 2.9, wide: 0.96, wideTop: 0.9, tone: 'mask', layer: 2, round: 0.14 }, { low: 1.32, high: 2.82, wide: 0.9, wideTop: 0.85, tone: 'screen', layer: 3, round: 0.12 }], lamps: [{ y: 0.72, z: 1.0, wide: 0.2, high: 0.14 }] }
/** Cars whose floor climbs with the track while walls and doors stay upright. */
const incline = (l: number, n: number): CarPlan => { const d = doors(0.72, 2.72, 1.0, Array.from({ length: n }, (_, i) => (l * (i + 0.5)) / n), { sill: 0.2 }); return car({ outline: LIFT_BODY, roofFrom: 3.0 }, { length: l, nose: set(LIFT_FACE, 0.1), tail: set(LIFT_FACE, 0.1), bogies: [bogie(1.9, 1.5, 0.25), bogie(l - 1.9, 1.5, 0.25)], open: 0.6, doors: d, windows: glaze(0.7, l - 0.7, 1.35, 2.72, d, 1.0, 0.1), band: [{ from: 0.5, to: l - 0.5, low: 1.27, high: 2.82, tone: 'band' }], roof: [] }) }
const FUNICULAR = train(RED, [incline(13, 5)], 'slope'), CITYLIFT = train(RED, [incline(8, 3)], 'slope')
/** Round cabins that turn in their frame and stay level on any slope. */
const BARRELS = train(colours('#c9252c', { second: '#d8dbdc', roof: '#4a4f53' }), [{ length: 17.5, outline: [[1.5, 0], [1.5, 3], [0.1, 4], [0, 4.1]], gaps: [0, 0], bogies: [], pivots: [2.5, 15], windows: [], doors: [], roof: [], bare: true, rigid: true, draw: (s, fine) => {
  s.box(-8.6, 8.6, -1.0, 1.0, 0.35, 0.72, 'frame'); const n = fine ? 40 : 14
  for (let i = 0; i < 4; i++) { const x = -6.3 + i * 4.2, z = 2.3; s.wheel(x, z, 1.75, -1.3, 1.3, 'body', n); for (const h of [1, -1]) { s.wheel(x, z, 1.62, Math.min(h * 1.3, h * 1.33), Math.max(h * 1.3, h * 1.33), 'second', n); s.wheel(x, z, 1.4, Math.min(h * 1.33, h * 1.35), Math.max(h * 1.33, h * 1.35), 'glass', n) } if (i < 3) s.box(x + 1.7, x + 2.5, -0.9, 0.9, 1.3, 2.0, 'frame') }
  for (const x of [-6.8, 6.8]) for (const h of [1, -1]) s.wheel(x, 0.3, 0.3, h * 0.5, h * 0.62, 'steel', fine ? 20 : 8)
} }], 'slope')
const funicularOf = (operator: string): Train => (/Stoos/.test(operator) ? BARRELS : /Poly|Marzili|fribourgeois|Heimwehfluh|Reichenbach|Giessbach|KWO|Zürich|Luzern|Luganesi|Université|Mühlegg|Dolder|Neuch/.test(operator) ? CITYLIFT : FUNICULAR)

/** Height of the rope above the floor of a cabin, as in scene.ts. */
const ROPE = 4.4
const POD = (half: number, high: number): Outline => [[half * 0.72, 0], [half * 0.94, 0.14], [half, high * 0.42], [half * 0.97, high * 0.72], [half * 0.8, high * 0.92], [half * 0.4, high * 0.99], [0, high]]
const podFace = (high: number, half: number): Nose => ({ ...soft, sweep: 0.16, power: 2.4, round: 0.34, soft: 0.36, wiper: undefined, profile: [[0, 0.3], [0.2, 0.06], [high * 0.42, 0], [high * 0.75, 0.12], [high * 0.92, 0.36], [high, 0.8]], marks: [{ low: high * 0.34, high: high * 0.84, wide: half * 0.86, tone: 'screen', layer: 3, round: 0.14 }], lamps: [] })
const pod = (l: number, half: number, high: number, wheels: number): CarPlan => { const d = doors(0.14, high * 0.88, Math.min(1.3, l * 0.4), [l / 2], { sill: 0.3, side: 1 }); return car({ outline: POD(half, high), roofFrom: high * 0.9 }, { length: l, nose: podFace(high, half), tail: podFace(high, half), pivots: [l * 0.2, l * 0.8], doors: d, windows: glaze(0.35, l - 0.35, high * 0.34, high * 0.84, d, 1.2, 0.08),
  draw: (s, fine) => { const w = wheels * 0.34
    s.box(-0.35, 0.35, -0.3, 0.3, high - 0.05, high + 0.18, 'metal'); for (const h of [1, -1]) s.bar([h * 0.12, 0, high + 0.1], [0, -0.28 * (wheels > 4 ? 0 : 1), ROPE - 0.25], 0.09, 'metal')
    s.box(-w, w, -0.08, 0.08, ROPE - 0.3, ROPE - 0.16, 'metal'); if (fine) for (let i = 0; i < wheels; i++) s.wheel(-w + 0.17 + ((2 * w - 0.34) * i) / Math.max(1, wheels - 1), ROPE - 0.02, 0.14, -0.06, 0.06, 'dark', 14)
  } }) }
const CHAIR: CarPlan = { length: 1.4, outline: [[1.15, 0], [1.15, 2], [0.1, 4.3], [0, ROPE]], gaps: [0, 0], bogies: [], pivots: [0.3, 1.1], windows: [], doors: [], roof: [], bare: true, draw: (s, fine) => {
  s.box(-0.25, 0.3, -1.05, 1.05, 0.95, 1.05, 'dark'); s.flat([-0.25, -1.05, 1.0], [-0.25, 1.05, 1.0], [-0.42, 1.05, 1.62], [-0.42, -1.05, 1.62], [0.96, 0, 0.26], 'dark'); s.flat([-0.27, -1.05, 1.0], [-0.27, 1.05, 1.0], [-0.44, 1.05, 1.62], [-0.44, -1.05, 1.62], [-0.96, 0, -0.26], 'body')
  for (const h of [1, -1]) { s.bar([-0.3, h * 1.1, 1.0], [-0.42, h * 1.1, 2.4], 0.06, 'metal'); s.bar([-0.42, h * 1.1, 2.4], [0, 0, 2.7], 0.06, 'metal') } s.bar([0, 0, 2.7], [0, -0.1, ROPE], 0.08, 'metal'); s.box(-0.3, 0.3, -0.08, 0.08, ROPE - 0.1, ROPE + 0.08, 'metal')
  if (fine) { s.bar([0.42, -1.05, 1.3], [0.42, 1.05, 1.3], 0.05, 'metal'); s.bar([0.5, -1.0, 0.45], [0.5, 1.0, 0.45], 0.05, 'metal'); for (const y of [-0.5, 0.5]) s.bar([0.42, y, 1.3], [0.5, y, 0.45], 0.035, 'metal') }
} }
const hung = (l: Livery, p: CarPlan) => train(l, [p], 'cabin'), SILVER = colours('#d7dadb', { door: '#c4c8ca', roof: '#8b9195' }), CABINS = { big: hung(RED, pod(6.6, 1.65, 2.6, 8)), cabin: hung(RED, pod(4.2, 1.15, 2.4, 6)), gondola: hung(SILVER, pod(2.3, 1.0, 2.2, 2)), chair: hung(RED, CHAIR) }
const LIFT = train(SILVER, [car({ outline: [[1.0, 0], [1.05, 0.05], [1.05, 1.1], [1.05, 2.3], [1.0, 2.4], [0.3, 2.45], [0, 2.45]], roofFrom: 2.35 }, { length: 2.2, pivots: [0.4, 1.8], gaps: [0, 0], windows: row(0.3, 2.2, even(0.1, 2.1, 2, 0.08)) })], 'cabin')
const cabinOf = (operator: string, category: string): Train => (category === 'ASC' ? LIFT : category === 'SL' ? CABINS.chair : category === 'GB' ? CABINS.gondola : /Schilthorn|schilthorn|Titlis|Säntis|Fräkm|Aletsch|Andermatt|Corvatsch|Diavolezza|Zermatt|Männlichen|Weggis|Davos|Arosa|verbier|Grindelwald|Saastal|Laax|Finanz|Engadin/.test(operator) ? CABINS.big : CABINS.cabin)

export const COUNT = DESIGNS.length
/** The vehicle that runs a service, from what the timetable tells about it. `share`: from 0 to 7, the same for one trip. */
export function vehicleOf(mode: number, operator: string, category: string, line: string, long: boolean, formation?: { name: string; cars: string }, share = 0): Train {
  switch (mode) {
    case Mode.Tram: return tramOf(operator, category, line)
    case Mode.Bus: return busOf(operator, category, line)
    case Mode.Boat: return boatOf(operator, category, line, share)
    case Mode.Funicular: return funicularOf(operator)
    case Mode.Cable: return cabinOf(operator, category)
    default: return trainOf(mode, operator, line || category, long, formation)!
  }
}
