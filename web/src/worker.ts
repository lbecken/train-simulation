// Runs the simulation away from the page, so the map stays smooth.
import { fetchPacked } from './data'
import { DAY, dayOf } from './clock'
import { Land } from './world/land'
import { Rails, type TrackTile } from './world/rails'
import { ropes, scene, type SceneFrame, type SceneRequest } from './world/scene'
import * as facts from './guide/facts'
import { Fleet, GROUPS, keyPack, Mode, type BoardRow, type Vehicle } from './sim'

export interface View { west: number; east: number; north: number; south: number }
export interface FrameRequest { from: number; to: number; view: View; detail: boolean; groups: boolean[]; selected: number }
export interface Frame { from: number; to: number; x: number; y: number; data: Float32Array; keys: Float64Array; count: number; tally: Int32Array }
export const STRIDE = 10

const fleets: (Fleet | undefined)[] = []
const WIDTH = [3, 3, 3, 2.9, 2.8, 2.4, 2.55, 9, 2.6]
const FILES = ['main', 'bus']
// drawn from bottom to top
const ORDER = [6, 8, 5, 7, 4, 3, 2, 1, 0]
let space = new Float32Array(STRIDE * 8192), names = new Float64Array(8192)

function frame(q: FrameRequest): Frame {
  const x0 = (q.view.west + q.view.east) / 2, y0 = (q.view.north + q.view.south) / 2, tally = new Int32Array(GROUPS), lists: Vehicle[][] = Array.from({ length: GROUPS }, () => [])
  const w = (q.view.east - q.view.west) * 0.2, h = (q.view.south - q.view.north) * 0.2
  const day = dayOf(q.from), sec = q.from - day * DAY
  for (const f of fleets) {
    if (!f) continue
    f.update(day, sec)
    for (const v of f.active.values()) { tally[v.group]!++; if (q.groups[v.group] || v.key === q.selected) lists[v.group]!.push(v) }
  }
  let n = 0
  const put = (key: number, a: { x: number; y: number; angle: number }, b: { x: number; y: number; angle: number }, length: number, group: number, kind: number) => {
    if ((n + 1) * STRIDE > space.length) { const s = new Float32Array(space.length * 2); s.set(space); space = s; const k = new Float64Array(names.length * 2); k.set(names); names = k }
    const o = n * STRIDE
    space[o] = a.x - x0; space[o + 1] = a.y - y0; space[o + 2] = b.x - x0; space[o + 3] = b.y - y0
    space[o + 4] = a.angle; space[o + 5] = b.angle; space[o + 6] = length; space[o + 7] = WIDTH[group]!; space[o + 8] = group; space[o + 9] = kind
    names[n++] = key
  }
  for (const g of ORDER) for (const v of lists[g]!) {
    const f = fleets[keyPack(v.key)]!, own = Math.floor((v.key - keyPack(v.key)) / 2 / 2 ** 21) - 1, t = q.from - own * DAY, u = q.to - own * DAY
    let a = f.locate(v, t), b = f.locate(v, u)
    if (!a && !b) continue
    a ??= b; b ??= a
    if ((a!.x < q.view.west - w && b!.x < q.view.west - w) || (a!.x > q.view.east + w && b!.x > q.view.east + w) || (a!.y < q.view.north - h && b!.y < q.view.north - h) || (a!.y > q.view.south + h && b!.y > q.view.south + h)) continue
    // the selected vehicle gets a dark and a light outline below its body
    for (const mark of v.key === q.selected ? [8, 4, 0] : [0]) {
      if (q.detail && v.mode !== Mode.Cable) {
        const p = f.body(v, a!), r = f.body(v, b!), step = v.length / p.length
        for (let i = 0; i < p.length; i++) put(v.key, p[i]!, r[i]!, step - (p.length > 1 && !mark ? 0.7 : 0), g, mark + (p.length === 1 ? 3 : i === 0 ? 1 : i === p.length - 1 ? 2 : 0))
      } else put(v.key, a!, b!, v.length, g, mark + 3)
    }
  }
  return { from: q.from, to: q.to, x: x0, y: y0, data: space.slice(0, n * STRIDE), keys: names.slice(0, n), count: n, tally }
}

const land = new Land()
let rails: Rails | undefined, relief: Promise<void> | undefined

const at = (time: number): [number, number] => [dayOf(time), time - dayOf(time) * DAY]
const heights = (base: string) => (relief ??= fetchPacked(`${base}data/relief.sns`).then(({ get }) => fleets[0]!.raise(get)))
const isRail = (m: number) => m === Mode.Train

const calls = {
  /** Every line of the network as GeoJSON for the map. */
  async network(base: string) {
    const { get } = await fetchPacked(`${base}data/lines.sns`), kind = get('kind'), start = get('start'), x = get('lon'), y = get('lat')
    const features = Array.from(kind, (k, i) => {
      const coordinates: [number, number][] = []
      for (let p = start[i]!; p < start[i + 1]!; p++) coordinates.push([x[p]! / 1e5, y[p]! / 1e5])
      return { type: 'Feature' as const, properties: { kind: k & 1 ? 1 : k & 2 ? 2 : k & 8 ? 8 : k }, geometry: { type: 'LineString' as const, coordinates } }
    })
    return { type: 'FeatureCollection' as const, features }
  },
  async load(pack: number, base: string) {
    if (fleets[pack]) return null
    fleets[pack] = new Fleet(await fetchPacked(`${base}data/${FILES[pack]}.sns`, (share) => postMessage({ progress: share, pack })), pack)
    const f = fleets[pack]!, trains = new Uint8Array(f.stationName.length)
    for (let p = 0; p < f.patternMode.length; p++) if (f.patternMode[p] === Mode.Train) for (let i = f.patternStart[p]!; i < f.patternStart[p + 1]!; i++) trains[f.stopStation[f.patternStop[i]!]!] = 1
    return { meta: { version: f.meta.version, start: f.meta.start, days: f.meta.days }, stations: Array.from({ length: f.stationName.length }, (_, i) => f.hit(i)), trains }
  },
  /** Prepares the trains of a day while the map is still loading. Other calls are answered in between. */
  async prepare(time: number) { while (!fleets[0]!.prepare(dayOf(time), 15)) await new Promise((next) => setTimeout(next)) },
  frame,
  board(pack: number, station: number, time: number, arrivals: boolean, limit: number): BoardRow[] {
    return fleets[pack]!.board(station, ...at(time), arrivals, limit, pack === 0 ? isRail : () => true)
  },
  /** Trams, buses, boats and cable cars within walking distance of a place. */
  nearby(x: number, y: number, time: number, limit: number): BoardRow[] {
    const rows: BoardRow[] = []
    for (const f of fleets) if (f) for (const s of f.near(x, y, 280)) rows.push(...f.board(s, ...at(time), false, limit, (m) => !isRail(m)))
    return rows.sort((a, b) => a.time - b.time).slice(0, limit)
  },
  vehicle: (key: number, time: number) => fleets[keyPack(key)]!.info(key, ...at(time)),
  /** The train with a number that is under way, or comes next, as in links. */
  numbered: (number: number, time: number) => fleets[0]!.numbered(number, ...at(time)),
  route: (key: number) => fleets[keyPack(key)]!.route(key),
  curve: (day: number) => fleets[0]!.curve(day, (g) => g <= 4),
  place: (key: number, station: number) => fleets[keyPack(key)]!.hit(station),
  /** Everything the 3D view needs before the first picture. */
  async enter(base: string, lon: number, lat: number) {
    rails ??= new Rails(base, land)
    const [height] = await Promise.all([land.settle(lon, lat), heights(base)])
    return height || 0
  },
  around: (lon: number, lat: number, reach: number) => rails!.around(lon, lat, reach),
  tracks: (key: string) => rails!.tile(key),
  forget: (key: string) => rails!.forget(key),
  ground: (lon: number, lat: number) => land.at(lon, lat, true),
  /** Heights of many places at once: lon, lat pairs. */
  heights: async (places: Float64Array) => { if (places.length) await land.settle(places[0]!, places[1]!); return Float32Array.from({ length: places.length / 2 }, (_, i) => land.at(places[2 * i]!, places[2 * i + 1]!)) },
  scene: (q: SceneRequest) => scene(q, fleets, rails!, land),
  ropes: (q: Pick<SceneRequest, 'origin' | 'centre' | 'reach'>) => ropes(q, fleets, land),
  /** Pictures of the guide. */
  leaving: (uic: number, day: number) => facts.leaving(fleets[0]!, uic, day),
  rhythm: (day: number) => facts.rhythm(fleets[0]!, day),
  pulse: (uic: number, day: number) => facts.pulse(fleets[0]!, uic, day),
  stands: (uic: number, day: number, from: number, to: number) => facts.stands(fleets[0]!, uic, day, from, to),
  departureSeconds: () => facts.departureSeconds(fleets[0]!),
  graph: (a: number, b: number, day: number, from: number, to: number) => facts.graph(fleets[0]!, a, b, day, from, to),
  meeting: (uic: number, day: number, from: number, to: number) => facts.meeting(fleets, uic, day, from, to),
  links: (hubs: number[], pairs: [number, number][], day: number) => facts.links(fleets[0]!, hubs, pairs, day),
  numbers: (day: number) => facts.numbers(fleets, day),
  gotthard: (day: number) => facts.gotthard(fleets[0]!, day),
  async profile(base: string, a: number, b: number) { await heights(base); return facts.profile(fleets[0]!, a, b) },
  search(query: string, limit: number) {
    const rail = fleets[0]?.search(query, limit) ?? [], rest = fleets[1]?.search(query, limit) ?? []
    return [...rail, ...rest].slice(0, limit)
  },
}
export type Calls = typeof calls

function buffers(name: keyof Calls, value: unknown): ArrayBuffer[] {
  if (name === 'frame' || name === 'scene') { const f = value as Frame | SceneFrame; const line = (f as SceneFrame).ride?.line; return [f.data.buffer as ArrayBuffer, f.keys.buffer as ArrayBuffer, ...(line ? [line.data.buffer as ArrayBuffer] : [])] }
  if (name === 'tracks') { const t = value as TrackTile; return [...[t.bed, t.rails, t.concrete, t.platforms, t.deepBed, t.deepRails].flatMap((m) => [m.position, m.normal, m.index, ...(m.uv ? [m.uv] : []), ...(m.parts ? [m.parts] : [])]), t.masts, t.wires].map((a) => a.buffer as ArrayBuffer) }
  return []
}

addEventListener('message', async (e: MessageEvent<{ id: number; name: keyof Calls; args: never[] }>) => {
  const { id, name, args } = e.data
  try {
    const value = await (calls[name] as (...a: never[]) => unknown)(...args)
    postMessage({ id, value }, { transfer: buffers(name, value) })
  } catch (error) { postMessage({ id, error: String(error) }) }
})
