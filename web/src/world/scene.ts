// Every vehicle near a place, on its track and in three dimensions. Runs in the worker.
import { DAY, dayOf } from '../clock'
import { Group, GROUPS, keyDay, Mode, xToLon, yToLat, type Axle, type Fleet, type Spot, type Vehicle } from '../sim'
import { KX, KY, local, toLocal, type Local } from './geo'
import type { Land } from './land'
import { liveryOf } from './livery'
import { Structure, type Rails } from './rails'
import { DESIGNS, pivots, trainOf } from './stock'

export const enum Shape { Coach, Double, Loco, Tram, Bus, Boat, Cabin, Slope }
export const SHAPES = 8
export interface SceneRequest { from: number; to: number; origin: { lon: number; lat: number }; centre: { lon: number; lat: number }; reach: number; groups: boolean[]; selected: number }
/** Per car: front and rear axle at both moments (12), length, shape, colours, cab ends (1 front, 2 rear), hidden in a tunnel, group, design (-1 without one), turned around. */
export interface SceneFrame { from: number; to: number; data: Float32Array; keys: Float64Array; count: number; tally: Int32Array; at: { lon: number; lat: number } }
export const STRIDE3 = 20

let space = new Float32Array(STRIDE3 * 1024), names = new Float64Array(1024)
const looks = new Map<string, number>()
interface Made { length: number; pivots: [number, number]; design: number; turned: boolean }
const made = new Map<string, Made[] | undefined>()
/** The cars of the train that runs a service, with their real measurements. */
function carsOf(f: Fleet, v: Vehicle): Made[] | undefined {
  if (v.mode !== Mode.Train) return undefined
  const label = f.tripLabel[v.trip]!, formation = f.tripFormation[v.trip]!, key = `${f.pack} ${label} ${formation} ${v.group}`
  if (!made.has(key)) made.set(key, trainOf(v.mode, f.text(label, 3), f.text(label, 0) || f.text(label, 1), v.group <= Group.RegioExpress, f.meta.formations[formation] ?? undefined)?.cars.map((c) => ({ ...c, length: DESIGNS[c.design]!.plan.length, pivots: pivots(c) })))
  return made.get(key)
}

export function scene(q: SceneRequest, fleets: (Fleet | undefined)[], rails: Rails, land: Land): SceneFrame {
  const frame = local(q.origin.lon, q.origin.lat), day = dayOf(q.from), sec = q.from - day * DAY, tally = new Int32Array(GROUPS)
  let n = 0
  for (const f of fleets) {
    if (!f) continue
    f.update(day, sec)
    for (const v of f.active.values()) {
      tally[v.group]!++
      const chosen = v.key === q.selected
      if (!q.groups[v.group] && !chosen) continue
      const own = keyDay(v.key) * DAY
      let a = f.locate(v, q.from - own)
      const now = a && { ...a }
      let b = f.locate(v, q.to - own)
      a = now ?? b; b ??= a
      if (!a || !b) continue
      const lon = xToLon(a.x), lat = yToLat(a.y), away = Math.hypot((lon - q.centre.lon) * KX, (lat - q.centre.lat) * KY)
      if (away > q.reach + v.length && !chosen) continue
      n = put(f, v, a, b, away, n, frame, rails, land)
    }
  }
  return { from: q.from, to: q.to, data: space.slice(0, n * STRIDE3), keys: names.slice(0, n), count: n, tally, at: q.origin }
}

function put(f: Fleet, v: Vehicle, a: Spot, b: Spot, away: number, n: number, frame: Local, rails: Rails, land: Land): number {
  const label = f.tripLabel[v.trip]!, operator = f.text(label, 3), id = `${v.mode}|${operator}`, cars = carsOf(f, v)
  let look = looks.get(id)
  if (look === undefined) looks.set(id, (look = liveryOf(v.mode, operator)))
  const p = f.body(v, a, cars), r = f.body(v, b, cars), step = v.length / p.length
  if ((n + p.length) * STRIDE3 > space.length) { const s = new Float32Array(space.length * 2); s.set(space); space = s; const k = new Float64Array(names.length * 2); k.set(names); names = k }
  for (let i = 0; i < p.length; i++) {
    const o = n * STRIDE3, car = cars?.[i], kind = car && DESIGNS[car.design]!.kind
    let under = 0, k = 0
    for (const body of [p[i]!, r[i]!]) for (const axle of [body.front, body.rear]) {
      const lon = xToLon(axle.x), lat = yToLat(axle.y), other = axle === body.front ? body.rear : body.front, dx = (xToLon(other.x) - lon) * KX, dy = (yToLat(other.y) - lat) * KY
      const [x, y, z, hidden] = place(f, v, axle, k < 2 ? a : b, lon, lat, dx, dy, away, rails, land)
      if (hidden) under++
      space.set(toLocal(frame, x, y, z), o + 3 * k++)
    }
    space[o + 12] = car?.length ?? step - (p.length > 1 ? 0.5 : 0)
    space[o + 13] = v.mode === Mode.Tram ? Shape.Tram : v.mode === Mode.Bus ? Shape.Bus : v.mode === Mode.Boat ? Shape.Boat : v.mode === Mode.Cable ? Shape.Cabin : v.mode === Mode.Funicular ? Shape.Slope : kind === 'loco' ? Shape.Loco : kind === 'double' ? Shape.Double : Shape.Coach
    space[o + 14] = look
    space[o + 15] = (i === 0 ? 1 : 0) + (i === p.length - 1 ? 2 : 0)
    space[o + 16] = under === 4 ? 1 : 0
    space[o + 17] = v.group
    space[o + 18] = car?.design ?? -1
    space[o + 19] = car?.turned ? 1 : 0
    names[n++] = v.key
  }
  return n
}

function place(f: Fleet, v: Vehicle, axle: Axle, at: Spot, lon: number, lat: number, dx: number, dy: number, away: number, rails: Rails, land: Land): [number, number, number, boolean] {
  const ground = () => land.at(lon, lat, away < 1500) || 0
  if (v.mode === Mode.Bus || v.mode === Mode.Boat) return [lon, lat, ground(), false]
  if (v.mode === Mode.Cable) return [lon, lat, hang(f, land, at.vertex, at.along, lon, lat), false]
  const known = f.height(axle), on = rails.snap(lon * KX, lat * KY, dx, dy, known)
  if (on) return [on.x / KX, on.y / KY, on.z, on.structure === Structure.Tunnel]
  return [lon, lat, Number.isNaN(known) ? ground() + 0.3 : known, false]
}

/** Height of a cabin on its rope: straight between the stations, but never close to the ground on the way. */
function hang(f: Fleet, land: Land, a: number, along: number, lon: number, lat: number) {
  const end = (k: number) => land.at(xToLon(f.px[k]!), yToLat(f.py[k]!)) || 0, s = Math.min(1, 12 * Math.min(along, 1 - along))
  return Math.max(end(a) + (end(a + 1) - end(a)) * along + 4 + 6 * s, (land.at(lon, lat) || 0) + 4 + 8 * s)
}

/** The ropes of all cable cars near a place, as pairs of points. */
export function ropes(q: Pick<SceneRequest, 'origin' | 'centre' | 'reach'>, fleets: (Fleet | undefined)[], land: Land): Float32Array {
  const frame = local(q.origin.lon, q.origin.lat), out: number[] = [], seen = new Set<string>(), step = 1 / 28
  for (const f of fleets) if (f) for (let p = 0; p < f.patternMode.length; p++) {
    if (f.patternMode[p] !== Mode.Cable) continue
    for (let i = f.patternStart[p]!; i < f.patternStart[p + 1]! - 1; i++) {
      const path = f.patternPath[i]!
      for (let k = f.pathStart[path]!; k < f.pathStart[path + 1]! - 1; k++) {
        const x0 = xToLon(f.px[k]!), y0 = yToLat(f.py[k]!), x1 = xToLon(f.px[k + 1]!), y1 = yToLat(f.py[k + 1]!), name = x0 < x1 ? `${x0},${y0},${x1}` : `${x1},${y1},${x0}`
        if (seen.has(name) || Math.min(Math.hypot((x0 - q.centre.lon) * KX, (y0 - q.centre.lat) * KY), Math.hypot((x1 - q.centre.lon) * KX, (y1 - q.centre.lat) * KY)) > q.reach) continue
        seen.add(name)
        let last: number[] | null = null
        for (let t = 0; t < 1 + step / 2; t += step) {
          const lon = x0 + (x1 - x0) * t, lat = y0 + (y1 - y0) * t, at = toLocal(frame, lon, lat, hang(f, land, k, t, lon, lat) + 4.4)
          if (last) out.push(...last, ...at)
          last = [...at]
        }
      }
    }
  }
  return Float32Array.from(out)
}
