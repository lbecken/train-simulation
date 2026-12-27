// Every vehicle near a place, on its track and in three dimensions. Runs in the worker.
import { DAY, dayOf } from '../clock'
import { Group, GROUPS, keyDay, Mode, xToLon, yToLat, type Axle, type Fleet, type Spot, type Vehicle } from '../sim'
import { KX, KY, local, toLocal, type Local } from './geo'
import type { Land } from './land'
import { COAT_OF } from './livery'
import { Structure, type Rails } from './rails'
import { DESIGNS, pivots, vehicleOf } from './town'

export const enum Shape { Coach, Double, Loco, Tram, Bus, Boat, Cabin, Slope }
export const SHAPES = 8
export interface SceneRequest { from: number; to: number; origin: { lon: number; lat: number }; centre: { lon: number; lat: number }; reach: number; groups: boolean[]; selected: number; /** The vehicle in whose cab the camera sits, and the stretch of its line that is known already. */ ride?: { key: number; hop: number } }
/** Per car: front and rear axle at both moments (12), length, shape, colours, cab ends (1 front, 2 rear), hidden in a tunnel, group, design, turned around. */
export interface SceneFrame { from: number; to: number; data: Float32Array; keys: Float64Array; count: number; tally: Int32Array; at: { lon: number; lat: number }; ride?: Ride; /** The vehicle whose cab was asked for, if it is not on its way. */ gone?: number }
export const STRIDE3 = 20
/** Where the front of a vehicle is on its line at both moments, and the line itself if it was not known yet. */
export interface Ride { key: number; mode: Mode; hop: number; s0: number; s1: number; line?: Line3 }
/** The line around a vehicle: per point its place (3), height above sea level, whether it lies in a tunnel, the free width to the left and to the right, and the distance to the middle of a stop. `gates` are the ends of tunnels, where they start and where they end. */
export interface Line3 { hop: number; first: number; step: number; count: number; data: Float32Array; gates: { s: number; into: boolean }[]; at: { lon: number; lat: number } }
export const RIDE = 8
/** For each mode of transport: metres between two points of the line, and how far it is shown ahead. */
const LINE: [number, number][] = [[10, 1200], [4, 500], [5, 400], [20, 1500], [5, 500], [10, 900]]

let space = new Float32Array(STRIDE3 * 1024), names = new Float64Array(1024)
interface Made { length: number; pivots: [number, number]; design: number; turned: boolean }
const made = new Map<string, Made[]>()
/** The cars of the vehicle that runs a service, with their real measurements. */
function carsOf(f: Fleet, v: Vehicle): Made[] {
  const label = f.tripLabel[v.trip]!, formation = f.tripFormation[v.trip]!, share = v.mode === Mode.Boat ? Math.imul(v.trip, 0x9e3779b1) >>> 29 : 0, key = `${f.pack} ${label} ${formation} ${v.group} ${share}`
  let cars = made.get(key)
  if (!cars) made.set(key, (cars = vehicleOf(v.mode, f.text(label, 3), f.text(label, 1), f.text(label, 0), v.group <= Group.RegioExpress, f.meta.formations[formation] ?? undefined, share).cars.map((c) => ({ ...c, length: DESIGNS[c.design]!.plan.length, pivots: pivots(c) }))))
  return cars
}

export function scene(q: SceneRequest, fleets: (Fleet | undefined)[], rails: Rails, land: Land): SceneFrame {
  const frame = local(q.origin.lon, q.origin.lat), day = dayOf(q.from), sec = q.from - day * DAY, tally = new Int32Array(GROUPS)
  let n = 0, ride: Ride | undefined
  buses.length = slopes.length = 0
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
      if (v.key === q.ride?.key) ride = cab(f, v, a, b, q.ride.hop, frame, q.origin, rails, land)
      const lon = xToLon(a.x), lat = yToLat(a.y), away = Math.hypot((lon - q.centre.lon) * KX, (lat - q.centre.lat) * KY)
      if (away > q.reach + v.length && !chosen) continue
      n = put(f, v, a, b, away, n, frame, rails, land)
    }
  }
  apart()
  return { from: q.from, to: q.to, data: space.slice(0, n * STRIDE3), keys: names.slice(0, n), count: n, tally, at: q.origin, ride, gone: q.ride && !ride ? q.ride.key : undefined }
}

function put(f: Fleet, v: Vehicle, a: Spot, b: Spot, away: number, n: number, frame: Local, rails: Rails, land: Land): number {
  const cars = carsOf(f, v), p = f.body(v, a, cars), r = f.body(v, b, cars)
  if ((n + p.length) * STRIDE3 > space.length) { const s = new Float32Array(space.length * 2); s.set(space); space = s; const k = new Float64Array(names.length * 2); k.set(names); names = k }
  for (let i = 0; i < p.length; i++) {
    const o = n * STRIDE3, car = cars[i]!, kind = DESIGNS[car.design]!.kind
    let under = 0, k = 0
    for (const body of [p[i]!, r[i]!]) for (const axle of [body.front, body.rear]) {
      const lon = xToLon(axle.x), lat = yToLat(axle.y), other = axle === body.front ? body.rear : body.front, dx = (xToLon(other.x) - lon) * KX, dy = (yToLat(other.y) - lat) * KY
      const [x, y, z, hidden] = place(f, v, axle, k < 2 ? a : b, lon, lat, dx, dy, axle === body.front ? -1 : 1, away, rails, land)
      if (hidden) under++
      space.set(toLocal(frame, x, y, z), o + 3 * k++)
    }
    space[o + 12] = car.length
    space[o + 13] = v.mode === Mode.Tram ? Shape.Tram : v.mode === Mode.Bus ? Shape.Bus : v.mode === Mode.Boat ? Shape.Boat : v.mode === Mode.Cable ? Shape.Cabin : v.mode === Mode.Funicular ? Shape.Slope : kind === 'loco' ? Shape.Loco : kind === 'double' ? Shape.Double : Shape.Coach
    space[o + 14] = COAT_OF[car.design]!
    space[o + 15] = (i === 0 ? 1 : 0) + (i === p.length - 1 ? 2 : 0)
    space[o + 16] = under === 4 ? 1 : 0
    space[o + 17] = v.group
    space[o + 18] = car.design
    space[o + 19] = car.turned ? 1 : 0
    names[n++] = v.key
  }
  if (v.mode === Mode.Bus || v.mode === Mode.Funicular) (v.mode === Mode.Bus ? buses : slopes).push({ first: n - p.length, cars: p.length, key: v.key, half: cars.reduce((s, c) => s + c.length, 0) / 2 })
  // cabins going up and down hang from two ropes
  if (v.mode === Mode.Cable) aside(n - p.length, p.length, ROPES, ROPES)
  return n
}

/** Metres to the right of the line between two stations for cabins, and of the middle of the road for buses. */
const ROPES = 2.4, LANE = 1.6
interface Placed { first: number; cars: number; key: number; half: number }
const buses: Placed[] = [], slopes: Placed[] = []
const clamp = (x: number) => Math.min(1, Math.max(0, x))

/** Middle and direction of vehicles at the first (0) or second (1) moment. */
const poses = (list: Placed[], m: number) => list.map((b) => { const a = b.first * STRIDE3 + 6 * m, z = (b.first + b.cars - 1) * STRIDE3 + 6 * m + 3, x = space[a]! - space[z]!, y = space[a + 1]! - space[z + 1]!, l = Math.hypot(x, y) || 1; return [(space[a]! + space[z]!) / 2, (space[a + 1]! + space[z + 1]!) / 2, x / l, y / l] as const })

/** Moves a vehicle sideways, to its right, at the first and at the second moment. */
function aside(first: number, cars: number, by0: number, by1: number) {
  for (const [m, by] of [[0, by0], [6, by1]] as const) {
    const way = (i: number): [number, number] => { const o = (first + i) * STRIDE3 + m, x = space[o]! - space[o + 3]!, y = space[o + 1]! - space[o + 4]!, l = Math.hypot(x, y) || 1; return [x / l, y / l] }
    const ways = Array.from({ length: cars }, (_, i) => way(i))
    for (let i = 0; i < cars; i++) for (const end of [0, 3]) {
      // both halves of a joint move the same way
      const near = ways[end ? i + 1 : i - 1] ?? ways[i]!, x = ways[i]![0] + near[0], y = ways[i]![1] + near[1], l = Math.hypot(x, y) || 1, o = (first + i) * STRIDE3 + m + end
      space[o] += (y / l) * by; space[o + 1] -= (x / l) * by
    }
  }
}

/** Buses keep to the right, and those at the same place in the same direction stand side by side. Funiculars make room for each other. */
function apart() {
  for (const list of [buses, slopes]) {
    const road = list === buses, by = list.map(() => (road ? [LANE, LANE] : [0, 0]))
    for (const m of [0, 1]) {
      const at = poses(list, m)
      for (let i = 0; i < list.length; i++) for (let k = 0; k < i; k++) {
        const p = at[i]!, q = at[k]!, dx = p[0] - q[0], dy = p[1] - q[1]
        if (Math.abs(dx) > 40 || Math.abs(dy) > 40) continue
        const along = Math.abs(dx * q[2] + dy * q[3]) - list[i]!.half - list[k]!.half, across = Math.abs(dy * q[2] - dx * q[3]), same = p[2] * q[2] + p[3] * q[3]
        // grows smoothly while they approach, so that nothing jumps
        if (road) by[list[i]!.key > list[k]!.key ? i : k]![m] -= 3.1 * clamp((7 - along) / 6) * clamp((3 - across) / 1.4) * clamp((same - 0.3) / 0.4)
        else if (same < 0) for (const x of [i, k]) by[x]![m] += (Math.max(0, 3 - across) / 2) * clamp((12 - along) / 10)
      }
    }
    list.forEach((b, i) => aside(b.first, b.cars, Math.max(by[i]![0]!, LANE - 9.3), Math.max(by[i]![1]!, LANE - 9.3)))
  }
}

/** What the camera at the front of a vehicle needs to know about the way ahead. */
function cab(f: Fleet, v: Vehicle, a: Spot, b: Spot, known: number, frame: Local, origin: { lon: number; lat: number }, rails: Rails, land: Land): Ride {
  const [step, ahead] = LINE[v.mode]!, length = carsOf(f, v).reduce((s, c) => s + c.length, 0), way = f.line(v, a, b, length, 60, ahead, step), ride: Ride = { key: v.key, mode: v.mode, hop: a.hop, s0: way.s0, s1: way.s1 }
  if (known === a.hop || way.points.length < 2) return ride
  const n = way.points.length, data = new Float32Array(n * RIDE), rail = v.mode === Mode.Train || v.mode === Mode.Tram, side = v.mode === Mode.Bus ? LANE : v.mode === Mode.Cable ? ROPES : 0
  const lay = (p: Axle, dx: number, dy: number) => { const k = Math.floor(p.vertex); return place(f, v, p, { ...a, vertex: k, along: p.vertex - k }, xToLon(p.x), yToLat(p.y), dx, dy, 1, 0, rails, land) }
  const way2 = (i: number): [number, number] => { const p = way.points[Math.max(0, i - 1)]!, q = way.points[Math.min(n - 1, i + 1)]!; return [(xToLon(q.x) - xToLon(p.x)) * KX, (yToLat(q.y) - yToLat(p.y)) * KY] }
  const free: [number, number][] = [], under: boolean[] = []
  for (let i = 0; i < n; i++) {
    const p = way.points[i]!, [dx, dy] = way2(i), l = Math.hypot(dx, dy) || 1, nx = dy / l, ny = -dx / l
    let [x, y, z, deep] = lay(p, dx, dy)
    if (rail && !deep && rails.snap(x * KX, y * KY, dx, dy, z) === null) deep = f.under(p)
    data.set(toLocal(frame, x + (nx * side) / KX, y + (ny * side) / KY, z), i * RIDE)
    const near = p.stop < length / 2 + 25
    // how far the tunnel reaches to each side: up to the outermost track beside this one, and past the platforms at a stop
    const room = (hand: 1 | -1) => { let last = 0; for (let d = 0.8; d < (near ? 17 : 13) && (near || d - last < 5.6); d += 0.7) if (rails.snap(x * KX + nx * d * hand, y * KY + ny * d * hand, dx, dy, z, 0.5)) last = d; return last + (near ? 5.6 : 2.7) }
    under.push(deep); free.push(deep ? [room(-1), room(1)] : [2.7, 2.7])
    data[i * RIDE + 3] = z; data[i * RIDE + 4] = deep ? 1 : 0; data[i * RIDE + 7] = Math.max(0, p.stop - length / 2)
  }
  // the walls run smoothly: first as wide as the widest place nearby, then evened out
  const wide = free.map((_, i) => [0, 1].map((k) => Math.max(...free.slice(Math.max(0, i - 2), i + 3).map((x) => x[k]!))))
  for (let i = 0; i < n; i++) for (const k of [0, 1]) { const w = wide.slice(Math.max(0, i - 1), i + 2); data[i * RIDE + 5 + k] = w.reduce((s, x) => s + x[k]!, 0) / w.length }
  const gates: Line3['gates'] = []
  for (let i = 0; i + 1 < n; i++) {
    if (under[i] === under[i + 1]) continue
    // find the end of the tunnel to half a metre
    let lo = 0, hi = step
    const [dx, dy] = way2(i)
    for (let k = 0; k < 5; k++) { const mid = (lo + hi) / 2; if (lay(way.on((way.first + i) * step + mid), dx, dy)[3] === under[i]) lo = mid; else hi = mid }
    gates.push({ s: (way.first + i) * step + hi, into: under[i + 1]! })
  }
  ride.line = { hop: a.hop, first: way.first, step, count: n, data, gates, at: origin }
  return ride
}

function place(f: Fleet, v: Vehicle, axle: Axle, at: Spot, lon: number, lat: number, dx: number, dy: number, ahead: 1 | -1, away: number, rails: Rails, land: Land): [number, number, number, boolean] {
  const ground = () => land.at(lon, lat, away < 1500) || 0
  if (v.mode === Mode.Bus || v.mode === Mode.Boat) return [lon, lat, ground(), false]
  if (v.mode === Mode.Cable) return [lon, lat, hang(f, land, at.vertex, at.along, lon, lat), false]
  const known = f.height(axle)
  let on = rails.snap(lon * KX, lat * KY, dx, dy, known)
  // halfway up a funicular has a loop, where each car takes the track on its right
  if (on && v.mode === Mode.Funicular) for (let i = 0, l = (Math.hypot(dx, dy) || 1) * ahead; i < 3; i++) on = rails.snap(on.x + (dy / l) * 1.5, on.y - (dx / l) * 1.5, dx, dy, on.z, 1.6) ?? on
  if (on) return [on.x / KX, on.y / KY, on.z, on.structure === Structure.Tunnel]
  return [lon, lat, Number.isNaN(known) ? ground() + 0.3 : known, false]
}

/** Height of a cabin on its rope: straight between the stations, but never close to the ground on the way. */
function hang(f: Fleet, land: Land, a: number, along: number, lon: number, lat: number) {
  const end = (k: number) => land.at(xToLon(f.px[k]!), yToLat(f.py[k]!)) || 0, s = Math.min(1, 12 * Math.min(along, 1 - along))
  return Math.max(end(a) + (end(a + 1) - end(a)) * along + 4 + 6 * s, (land.at(lon, lat) || 0) + 4 + 8 * s)
}

/** The ropes of all cable cars near a place, two between any two stations, as pairs of points. */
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
        const ex = (x1 - x0) * KX, ey = (y1 - y0) * KY, l = Math.hypot(ex, ey) || 1
        for (const side of [ROPES, -ROPES]) {
          let last: number[] | null = null
          for (let t = 0; t < 1 + step / 2; t += step) {
            const lon = x0 + (x1 - x0) * t, lat = y0 + (y1 - y0) * t, at = toLocal(frame, lon, lat, hang(f, land, k, t, lon, lat) + 4.4)
            at[0] += (ey / l) * side; at[1] -= (ex / l) * side
            if (last) out.push(...last, ...at)
            last = [...at]
          }
        }
      }
    }
  }
  return Float32Array.from(out)
}
