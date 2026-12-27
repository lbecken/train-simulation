// What the guide shows is counted here from the timetable itself, so its pictures always match the map.
import { Fleet, Group, GROUPS, keyTrip, Mode, latToY, makeKey, metresAt, xToLon } from '../sim'

export interface Pulse { arrive: number[]; leave: number[]; arrivals: number; departures: number; before: number; after: number }
export interface Leaving { time: number; line: string; group: number; to: string }
export interface Rhythm { /** Share of departures that are repeated one hour later, 0 to 1. */ again: number; /** Swiss stations with trains, and those with a train in every hour from 6 to 20. */ stations: number; steady: number }
export interface Stand { key: number; track: string; line: string; group: number; to: string; arr: number; dep: number; exact: boolean; starts: boolean; ends: boolean }
export interface Graph { stops: { name: string; km: number }[]; runs: { key: number; up: boolean; line: string; points: [number, number][] }[]; meets: [number, number, number][]; km: number }
export interface Event { time: number; mode: number; group: number; line: string; place: string; key: number }
export interface Meeting { arrivals: Event[]; departures: Event[] }
export interface Link { a: number; b: number; minutes: number }
export interface Profile { line: [number, number][]; stops: [string, number][] }
export interface Gotthard { base: number; mountain: number; key: number; time: number }
export interface Numbers { trips: number[]; groups: number[]; km: number[]; first: number; last: number; longest: { from: string; to: string; line: string; minutes: number; stops: number; key: number } }

export const byUic = (f: Fleet, uic: number) => f.stationUic.indexOf(uic)

/** Calls of trains at a station on one timetable day, with the trip and the number of the stop in it. */
function* calls(f: Fleet, station: number, day: number, mode = Mode.Train) {
  const { trip: trips } = f.day(day)
  const at = new Map<number, number[]>()
  for (let p = 0; p < f.patternMode.length; p++) if (f.patternMode[p] === mode) for (let i = f.patternStart[p]!; i < f.patternStart[p + 1]!; i++) if (f.stopStation[f.patternStop[i]!] === station) { const l = at.get(p); if (l) l.push(i - f.patternStart[p]!); else at.set(p, [i - f.patternStart[p]!]) }
  for (const trip of trips) for (const i of at.get(f.tripPattern[trip]!) ?? []) yield { trip, i, last: f.patternStart[f.tripPattern[trip]! + 1]! - f.patternStart[f.tripPattern[trip]!]! - 1 }
}

/** Long-distance arrivals and departures by minute of the hour, between two hours of the day. */
export function pulse(f: Fleet, uic: number, day: number, from = 7, to = 19): Pulse {
  const arrive = Array<number>(60).fill(0), leave = Array<number>(60).fill(0)
  for (const { trip, i, last } of calls(f, byUic(f, uic), day)) {
    if (f.labelGroup[f.tripLabel[trip]!]! > Group.Inter) continue
    const m = f.minutes(trip), a = m[2 * i]!, d = m[2 * i + 1]!
    if (i > 0 && a >= from * 60 && a < to * 60) arrive[a % 60]!++
    if (i < last && d >= from * 60 && d < to * 60) leave[d % 60]!++
  }
  const sum = (l: number[], ok: (m: number) => boolean) => l.reduce((s, n, m) => s + (ok(m % 30) ? n : 0), 0)
  return { arrive, leave, arrivals: sum(arrive, () => true), departures: sum(leave, () => true), before: sum(arrive, (m) => m >= 20), after: sum(leave, (m) => m < 10) }
}

/** Every train that leaves a station between two hours, with the minute of the day. */
export function leaving(f: Fleet, uic: number, day: number, from = 6, to = 21): Leaving[] {
  const out: Leaving[] = []
  for (const { trip, i, last } of calls(f, byUic(f, uic), day)) {
    const time = f.minutes(trip)[2 * i + 1]!, l = f.tripLabel[trip]!
    if (i < last && time >= from * 60 && time < to * 60) out.push({ time, line: f.text(l, 0) || f.text(l, 1), group: f.labelGroup[l]!, to: f.station(f.stopStation[f.patternStop[f.patternStart[f.tripPattern[trip]!]! + last]!]!) })
  }
  return out.sort((a, b) => a.time - b.time)
}

/** How regular a day is: a departure is repeated if the same line leaves for the same next stop exactly an hour later. */
export function rhythm(f: Fleet, day: number): Rhythm {
  const seen = new Set<string>(), all: [string, number][] = [], hours = new Map<number, number>()
  for (const trip of f.day(day).trip) {
    const p = f.tripPattern[trip]!
    if (f.patternMode[p] !== Mode.Train) continue
    const a = f.patternStart[p]!, b = f.patternStart[p + 1]!, m = f.minutes(trip), line = f.text(f.tripLabel[trip]!, 0)
    for (let i = a; i < b - 1; i++) {
      const station = f.stopStation[f.patternStop[i]!]!, uic = f.stationUic[station]!, time = m[2 * (i - a) + 1]!, hour = Math.floor(time / 60)
      if (uic < 8500000 || uic >= 8600000) continue
      const what = `${station} ${line} ${f.stopStation[f.patternStop[i + 1]!]!}`
      seen.add(`${what} ${time}`)
      if (hour >= 7 && hour < 18) all.push([what, time])
      hours.set(station, (hours.get(station) ?? 0) | (hour >= 6 && hour < 20 ? 1 << (hour - 6) : 0))
    }
  }
  return { again: all.filter(([what, time]) => seen.has(`${what} ${time + 60}`)).length / Math.max(1, all.length), stations: hours.size, steady: [...hours.values()].filter((h) => h === (1 << 14) - 1).length }
}

/** Who stands at which track from when to when, in seconds of the day. A train that turns round is one bar. */
export function stands(f: Fleet, uic: number, day: number, from: number, to: number): Stand[] {
  const d = f.day(day), station = byUic(f, uic), out = new Map<number, Stand>()
  for (const { trip, i, last } of calls(f, station, day)) {
    const m = f.minutes(trip)
    if (m[2 * i + 1]! * 60 < from - 5400 || m[2 * i]! * 60 > to + 5400) continue
    const v = f.vehicle(trip, day), l = f.tripLabel[trip]!, stop = f.patternStop[v.first + i]!
    out.set(trip, { key: v.key, track: f.platform(stop), line: f.text(l, 0) || f.text(l, 1), group: v.group, to: f.station(f.stopStation[f.patternStop[v.first + last]!]!), arr: v.arr[i]!, dep: v.dep[i]!, exact: v.dep[i]! % 60 !== 0, starts: i === 0, ends: i === last })
  }
  for (const [trip, s] of out) {
    const next = d.next.get(trip), after = next === undefined ? undefined : out.get(next)
    if (s.ends && after?.starts) { after.arr = s.arr; after.starts = false; out.delete(trip) }
  }
  return [...out.values()].filter((s) => s.dep >= from && s.arr <= to && !s.ends).sort((a, b) => a.dep - b.dep)
}

/** At which second of the minute trains are planned to leave. The source has steps of six seconds. */
export function departureSeconds(f: Fleet) {
  const out = Array<number>(10).fill(0)
  for (const s of f.planned()) out[Math.floor((s % 60) / 6)]!++
  return out
}

/** The graphic timetable of a line: time across, distance down, one stroke per train. */
export function graph(f: Fleet, a: number, b: number, day: number, from: number, to: number, line?: string): Graph {
  const A = byUic(f, a), B = byUic(f, b), where = (p: number, s: number) => { for (let i = f.patternStart[p]!; i < f.patternStart[p + 1]!; i++) if (f.stopStation[f.patternStop[i]!] === s) return i - f.patternStart[p]!; return -1 }
  const ends = new Map<number, [number, number]>()
  for (let p = 0; p < f.patternMode.length; p++) if (f.patternMode[p] === Mode.Train) { const i = where(p, A), j = where(p, B); if (i >= 0 && j >= 0) ends.set(p, [i, j]) }
  const trips = [...f.day(day).trip].filter((t) => ends.has(f.tripPattern[t]!) && (!line || f.text(f.tripLabel[t]!, 0) === line))
  // the train with the most stops says how far apart the stations are
  let best = -1, most = 0
  for (const t of trips) { const [i, j] = ends.get(f.tripPattern[t]!)!; if (j - i > most) { most = j - i; best = f.tripPattern[t]! } }
  if (best < 0) return { stops: [], runs: [], meets: [], km: 0 }
  const km = new Map<number, number>(), stops: Graph['stops'] = [], [i0, i1] = ends.get(best)!
  for (let i = i0, d = 0; i <= i1; i++) { const at = f.patternStart[best]! + i, s = f.stopStation[f.patternStop[at]!]!; km.set(s, d / 1000); stops.push({ name: f.station(s), km: d / 1000 }); const path = f.patternPath[at]!; d += i < i1 && path >= 0 ? f.pathLength[path]! : 0 }
  const runs: Graph['runs'] = []
  for (const trip of trips) {
    const v = f.vehicle(trip, day), [i, j] = ends.get(f.tripPattern[trip]!)!, points: [number, number][] = []
    for (let k = Math.min(i, j); k <= Math.max(i, j); k++) { const at = km.get(f.stopStation[f.patternStop[v.first + k]!]!); if (at !== undefined) points.push([v.arr[k]!, at], [v.dep[k]!, at]) }
    points.shift(); points.pop() // arrival at the first and departure from the last station are not part of the ride
    if (points.length > 1 && points[points.length - 1]![0] > from && points[0]![0] < to) runs.push({ key: v.key, up: j < i, line: f.text(f.tripLabel[trip]!, 0), points })
  }
  const meets: Graph['meets'] = [], at = (r: Graph['runs'][number], t: number) => { const p = r.points; for (let k = 1; k < p.length; k++) if (t <= p[k]![0]) return p[k - 1]![1] + ((p[k]![1] - p[k - 1]![1]) * (t - p[k - 1]![0])) / (p[k]![0] - p[k - 1]![0] || 1); return p[p.length - 1]![1] }
  for (const r of runs) if (!r.up) for (const q of runs) if (q.up) {
    let lo = Math.max(r.points[0]![0], q.points[0]![0]), hi = Math.min(r.points[r.points.length - 1]![0], q.points[q.points.length - 1]![0])
    if (lo >= hi || at(r, lo) > at(q, lo) || at(r, hi) < at(q, hi)) continue
    for (let n = 0; n < 24; n++) { const mid = (lo + hi) / 2; if (at(r, mid) < at(q, mid)) lo = mid; else hi = mid }
    if (lo >= from && lo <= to) meets.push([lo, at(r, lo), r.key])
  }
  return { stops, runs, meets, km: stops[stops.length - 1]!.km }
}

/** Trains that arrive at a place, and everything else that leaves within walking distance. */
export function meeting(fleets: (Fleet | undefined)[], uic: number, day: number, from: number, to: number, metres = 280): Meeting {
  const rail = fleets[0]!, station = byUic(rail, uic), x = rail.stationX[station]!, y = rail.stationY[station]!, arrivals: Event[] = [], departures: Event[] = []
  const events = (f: Fleet, s: number, arrive: boolean, ok: (mode: number) => boolean) => f.board(s, day, from, arrive, 400, ok).filter((r) => r.time * 60 <= to).map((r) => ({ time: r.time, mode: r.mode, group: r.group, line: r.line || r.cat, place: r.place, key: r.key }))
  arrivals.push(...events(rail, station, true, (m) => m === Mode.Train))
  // a bus that ends here is an arrival, even if it still calls at the stop across the square
  const away = (f: Fleet, key: number) => { const p = f.tripPattern[keyTrip(key)]!, s = f.stopStation[f.patternStop[f.patternStart[p + 1]! - 1]!]!; return Math.hypot(f.stationX[s]! - x, f.stationY[s]! - y) * metresAt(y) > metres }
  for (const f of fleets) if (f) for (const s of f.near(x, y, metres)) departures.push(...events(f, s, false, (m) => m !== Mode.Train).filter((e) => away(f, e.key)))
  const seen = new Set<number>()
  return { arrivals, departures: departures.sort((a, b) => a.time - b.time).filter((e) => !seen.has(e.key) && !!seen.add(e.key)) }
}

/** The quickest direct ride between two hubs in daytime, in minutes. */
export function links(f: Fleet, hubs: number[], pairs: [number, number][], day: number): Link[] {
  const id = new Map(hubs.map((u, i) => [byUic(f, u), i])), best = new Map<string, number>(), name = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`)
  for (const trip of f.day(day).trip) {
    const p = f.tripPattern[trip]!, s = f.patternStart[p]!, n = f.patternStart[p + 1]! - s, on: [number, number][] = []
    if (f.patternMode[p] !== Mode.Train || f.labelGroup[f.tripLabel[trip]!]! > Group.Inter) continue
    for (let i = 0; i < n; i++) { const h = id.get(f.stopStation[f.patternStop[s + i]!]!); if (h !== undefined) on.push([h, i]) }
    if (on.length < 2) continue
    const m = f.minutes(trip)
    for (let x = 0; x < on.length; x++) for (let y = x + 1; y < on.length; y++) {
      const [a, i] = on[x]!, [b, j] = on[y]!, leave = m[2 * i + 1]!
      if (leave >= 420 && leave < 1140) best.set(name(a, b), Math.min(best.get(name(a, b)) ?? 1e9, m[2 * j]! - leave))
    }
  }
  return pairs.map(([a, b]) => ({ a, b, minutes: best.get(name(a, b)) ?? 0 }))
}

/** Services and kilometres of a day by kind of transport, and the longest ride. */
export function numbers(fleets: (Fleet | undefined)[], day: number): Numbers {
  const trips = Array<number>(6).fill(0), km = Array<number>(6).fill(0), groups = Array<number>(GROUPS).fill(0)
  let first = 1e9, last = 0, longest: Numbers['longest'] = { from: '', to: '', line: '', minutes: 0, stops: 0, key: 0 }
  for (const f of fleets) if (f) {
    const long = Array.from(f.patternMode, (_, p) => { let d = 0; for (let i = f.patternStart[p]!; i < f.patternStart[p + 1]! - 1; i++) { const path = f.patternPath[i]!; if (path >= 0) d += f.pathLength[path]! } return d / 1000 }), d = f.day(day)
    for (let i = 0; i < d.trip.length; i++) {
      const trip = d.trip[i]!, p = f.tripPattern[trip]!, mode = f.patternMode[p]!, minutes = d.end[i]! - d.start[i]!
      trips[mode]!++; km[mode]! += long[p]!; groups[f.labelGroup[f.tripLabel[trip]!]!]!++
      if (mode !== Mode.Train) continue
      first = Math.min(first, d.start[i]!); last = Math.max(last, d.end[i]!)
      if (minutes > longest.minutes) { const s = f.patternStart[p]!, e = f.patternStart[p + 1]! - 1, name = (k: number) => f.station(f.stopStation[f.patternStop[k]!]!); longest = { from: name(s), to: name(e), line: f.text(f.tripLabel[trip]!, 0) || f.text(f.tripLabel[trip]!, 1), minutes, stops: e - s + 1, key: makeKey(f.pack, trip, day) } }
    }
  }
  return { trips, groups, km, first, last, longest }
}

/** Height of the line between two stations as [kilometre, metres above the sea], and the stations on it. */
export function profile(f: Fleet, a: number, b: number): Profile {
  const A = byUic(f, a), B = byUic(f, b), line: Profile['line'] = [], stops: Profile['stops'] = []
  let best: [number, number] | null = null
  for (let p = 0; p < f.patternMode.length; p++) if (f.patternMode[p] === Mode.Train) {
    let i = -1, j = -1
    for (let k = f.patternStart[p]!; k < f.patternStart[p + 1]!; k++) { const s = f.stopStation[f.patternStop[k]!]; if (s === A) i = k; if (s === B && i >= 0) j = k }
    if (i >= 0 && j > i && (!best || j - i > best[1] - best[0])) best = [i, j]
  }
  if (!best) return { line, stops }
  let d = 0, next = 0
  for (let i = best[0]; i <= best[1]; i++) {
    stops.push([f.station(f.stopStation[f.patternStop[i]!]!), d / 1000])
    const path = f.patternPath[i]!
    if (path < 0 || i === best[1]) continue
    for (let k = f.pathStart[path]!; k < f.pathStart[path + 1]! - 1; k++) {
      if (d >= next) { const z = f.height({ x: f.px[k]!, y: f.py[k]!, path, vertex: k }); if (!Number.isNaN(z)) { line.push([d / 1000, z]); next = d + 400 } }
      d += Math.hypot(f.px[k + 1]! - f.px[k]!, f.py[k + 1]! - f.py[k]!) * metresAt(f.py[k]!)
    }
  }
  return { line, stops }
}

/** Trains of a day through the Gotthard, by the base tunnel and over the mountain, and one that is deep inside the base tunnel around a given hour. */
export function gotthard(f: Fleet, day: number, hour = 10): Gotthard {
  // both lines cross this latitude, the base tunnel further east. The Furka line lies to the west of them.
  const y = latToY(46.62), side = new Map<number, 'base' | 'mountain'>(), out: Gotthard = { base: 0, mountain: 0, key: 0, time: 0 }
  for (let p = 0; p < f.pathLength.length; p++) for (let k = f.pathStart[p]!; k < f.pathStart[p + 1]! - 1; k++) {
    if ((f.py[k]! - y) * (f.py[k + 1]! - y) >= 0) continue
    const lon = xToLon(f.px[k]!)
    if (lon > 8.68 && lon < 8.9) side.set(p, 'base'); else if (lon > 8.58 && lon < 8.68) side.set(p, 'mountain')
  }
  let least = 1e9
  for (const trip of f.day(day).trip) {
    const p = f.tripPattern[trip]!
    if (f.patternMode[p] !== Mode.Train) continue
    for (let i = f.patternStart[p]!; i < f.patternStart[p + 1]! - 1; i++) {
      const way = side.get(f.patternPath[i]!)
      if (!way) continue
      out[way]++
      const start = f.minutes(trip)[2 * (i - f.patternStart[p]!) + 1]! * 60
      if (way !== 'base' || Math.abs(start - hour * 3600) >= least) continue
      least = Math.abs(start - hour * 3600)
      const v = f.vehicle(trip, day), hop = i - f.patternStart[p]!, first = f.locate(v, v.dep[hop]! + 1)
      for (let t = v.dep[hop]! + 1; first && t < v.arr[hop + 1]!; t += 20) { const at = f.locate(v, t); if (at && (at.y - y) * (first.y - y) < 0) { out.key = v.key; out.time = t; break } }
    }
  }
  return out
}
