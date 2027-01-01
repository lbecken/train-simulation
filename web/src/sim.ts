// The simulation: where is every vehicle at a given moment, and what does a station's board say.
// Pure functions over the packed timetable, so it can run in a worker and in tests.
import { parse, type Formation } from './data'
import { finish, settle } from './meets'

export const enum Mode { Train, Tram, Bus, Boat, Funicular, Cable }
export const enum Group { Long, Inter, RegioExpress, Suburban, Regional, Tram, Bus, Boat, Cable }
export const GROUPS = 9

export const lonToX = (lon: number) => (lon + 180) / 360
export const latToY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)
export const xToLon = (x: number) => x * 360 - 180
export const yToLat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI
/** Metres per mercator unit at a mercator y. */
export const metresAt = (y: number) => 40075016.686 / Math.cosh(Math.PI * (1 - 2 * y))

const LONG = new Set(['IC', 'EC', 'ICE', 'TGV', 'RJX', 'RJ', 'NJ', 'EN', 'ICN'])
export function groupOf(mode: number, cat: string): Group {
  if (mode === Mode.Tram) return Group.Tram
  if (mode === Mode.Bus) return Group.Bus
  if (mode === Mode.Boat) return Group.Boat
  if (mode === Mode.Funicular || mode === Mode.Cable) return Group.Cable
  if (LONG.has(cat)) return Group.Long
  if (cat === 'IR' || cat === 'PE') return Group.Inter
  if (cat === 'RE' || cat === 'TER') return Group.RegioExpress
  if (cat === 'S' || cat === 'SN') return Group.Suburban
  return Group.Regional
}
// Length in metres where no formation is published: typical values, shown as such in the interface.
const TYPICAL = [200, 180, 100, 75, 50, 37, 13, 40, 6]
const CAR = [25, 25, 25, 19, 17, 7.5, 13, 40, 6]
const DWELL = [40, 15, 12, 60, 30, 20]
/** Brisk average speed between two stops, metres per second. */
const BRISK = [35, 11, 17, 8, 8, 8]
const LAYOVER = [240, 60, 45, 240, 60, 30]
/** Longest wait between two services, in minutes, for which the vehicle stays at the platform. */
const STAY = [70, 25, 20, 40, 40, 0]

export interface BoardRow { key: number; time: number; line: string; cat: string; group: number; mode: number; place: string; via: string[]; platform: string; number: number; stop: string; day: number }
export interface StopInfo { name: string; station: number; arr: number; dep: number; platform: string; passed: boolean }
export interface VehicleInfo {
  key: number; line: string; cat: string; group: number; mode: number; number: number; operator: string; to: string; from: string
  stops: StopInfo[]; next: number; standing: boolean; speed: number; toNext: number; progress: number; formation: Formation | null; length: number; day: number
  x: number; y: number; visible: boolean; /** It is on the map now: under way, or waiting between two services. */ out: boolean
}
export interface Hit { pack: number; station: number; uic: number; name: string; x: number; y: number; visits: number }
/** A stop of one service, at the place on the line where the vehicle stands. `index` counts its stops, `slope` is the direction of the line there. */
export interface Call extends Hit { index: number; slope: number }
export interface Spot { x: number; y: number; angle: number; hop: number; vertex: number; along: number; standing: boolean }

/** A point on a path: the vertex number has a fraction for places between two vertices. */
export interface Axle { x: number; y: number; path: number; vertex: number }
export interface Car { x: number; y: number; angle: number; front: Axle; rear: Axle }
interface Piece { x0: number; y0: number; x1: number; y1: number; d0: number; d1: number; path: number; k0: number; k1: number }

export interface Vehicle {
  key: number; trip: number; mode: number; group: number; first: number; count: number
  arr: Float64Array; dep: Float64Array; length: number; cursor: number; pace?: { hop: number; at: Float64Array }
  /** First and last second at which it may leave each stop, and the printed arrivals, Infinity where the exact second is known. */ soonest: Float64Array; latest: Float64Array; due: Float64Array
  /** Rides on which it slows down to let another train pass: seconds after departure at every vertex, by hop. */ holds?: Map<number, Float64Array>
}

/** All services of one timetable day. `from` and `until` say when each vehicle is on the map, in seconds. */
interface Day { trip: Int32Array; start: Int32Array; end: Int32Array; from: Float64Array; until: Float64Array; next: Map<number, number>; prev: Map<number, number>; second: Set<number> }

const TRIPS = 2 ** 21
const OVERNIGHT = 32 * 60 // the few trains that run on after eight in the morning of the next day keep their planned seconds
const GAIN = 0.4 // metres per second, every second, that a train gets faster after it was held back
const EVENING = 20 * 3600 // from this time on the trains of the next day are prepared, so that midnight passes smoothly
export const makeKey = (pack: number, trip: number, day: number) => pack + 2 * (trip + TRIPS * (day + 1))
export const keyPack = (key: number) => key % 2
export const keyTrip = (key: number) => Math.floor(key / 2) % TRIPS
export const keyDay = (key: number) => Math.floor(key / 2 / TRIPS) - 1

export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export class Fleet {
  readonly meta
  readonly strings: string[]
  readonly stationName; readonly stationX: Float64Array; readonly stationY: Float64Array; readonly stationVisits; readonly stationUic
  readonly stopStation; readonly stopPlatform
  readonly patternMode; readonly patternStart; readonly patternStop; readonly patternPath
  readonly pathStart; readonly pathTime; readonly pathBase; readonly px: Float64Array; readonly py: Float64Array; readonly pathLength; readonly pathBefore; readonly pathAfter
  readonly timeStart; readonly timeValue; readonly timeEnd: Int32Array
  readonly blockStart; readonly blockKey; readonly blockEnd
  readonly label; readonly labels: number; readonly labelGroup: Uint8Array
  readonly service; readonly serviceBytes: number
  readonly tripPattern; readonly tripTime; readonly tripT0; readonly tripService; readonly tripLabel: Int32Array; readonly tripNumber; readonly tripFlag; readonly tripFormation
  readonly patternTrip: Int32Array
  private seconds = new Map<number, number>()
  private stationCalls?: { start: Int32Array; pattern: Int32Array; index: Int32Array }
  private days = new Map<number, Day>()
  private settled = new Map<number, Map<number, Vehicle>>()
  active = new Map<number, Vehicle>()
  private names?: string[]

  constructor(buffer: ArrayBuffer | ReturnType<typeof parse>, readonly pack: number) {
    const file = buffer instanceof ArrayBuffer ? parse(buffer) : buffer
    const i32 = (n: string) => file.get(n) as Int32Array
    this.meta = file.meta; this.strings = file.meta.strings
    this.stationName = i32('stationName'); this.stationVisits = i32('stationVisits'); this.stationUic = i32('stationUic')
    this.stationX = Float64Array.from(i32('stationLon'), (v) => lonToX(v / 1e6)); this.stationY = Float64Array.from(i32('stationLat'), (v) => latToY(v / 1e6))
    this.stopStation = i32('stopStation'); this.stopPlatform = i32('stopPlatform')
    this.patternMode = file.get('patternMode'); this.patternStart = i32('patternStart'); this.patternStop = i32('patternStop'); this.patternPath = i32('patternPath')
    this.pathStart = i32('pathStart'); this.pathTime = file.get('pathTime') as Uint16Array; this.pathLength = i32('pathLength'); this.pathBase = file.get('pathBase') as Uint16Array; this.pathBefore = i32('pathBefore'); this.pathAfter = i32('pathAfter')
    this.px = Float64Array.from(i32('pathLon'), (v) => lonToX(v / 1e6)); this.py = Float64Array.from(i32('pathLat'), (v) => latToY(v / 1e6))
    this.blockStart = i32('blockStart'); this.blockKey = i32('blockKey'); this.blockEnd = file.get('blockEnd') as Uint16Array
    this.timeStart = i32('timeStart'); this.timeValue = file.get('timeValue') as Uint16Array
    this.timeEnd = new Int32Array(this.timeStart.length - 1)
    for (let i = 0; i < this.timeEnd.length; i++) { let t = 0; for (let k = this.timeStart[i]!; k < this.timeStart[i + 1]!; k++) t += this.timeValue[k]!; this.timeEnd[i] = t }
    this.label = i32('label'); this.labels = this.label.length / 4
    this.service = file.get('service') as Uint8Array; this.serviceBytes = Math.ceil(this.meta.days / 8)
    this.tripPattern = i32('tripPattern'); this.tripTime = i32('tripTime'); this.tripT0 = i32('tripT0'); this.tripService = i32('tripService')
    this.tripLabel = i32('tripLabel'); this.tripNumber = i32('tripNumber'); this.tripFlag = i32('tripFlag'); this.tripFormation = i32('tripFormation')
    this.labelGroup = new Uint8Array(this.labels)
    this.patternTrip = new Int32Array(this.patternMode.length + 1)
    for (const p of this.tripPattern) this.patternTrip[p + 1]!++
    for (let i = 0; i < this.patternMode.length; i++) this.patternTrip[i + 1]! += this.patternTrip[i]!
    for (let i = 0; i < this.tripLabel.length; i++) { const l = this.tripLabel[i]!; this.labelGroup[l] = groupOf(this.patternMode[this.tripPattern[i]!]!, this.text(l, 1)) }
    const number = i32('secNumber'), station = i32('secStation'), time = i32('secTime'), departure = file.get('secDeparture')
    for (let i = 0; i < number.length; i++) this.seconds.set((number[i]! * 8192 + station[i]!) * 2 + departure[i]!, time[i]!)
  }

  /** Planned departure times that are published to the second. */
  *planned() { for (const [key, s] of this.seconds) if (key % 2) yield s }
  text(label: number, part: 0 | 1 | 2 | 3) { return this.strings[this.label[part * this.labels + label]!]! }
  station(i: number) { return this.strings[this.stationName[i]!]! }
  platform(stop: number) { return this.strings[this.stopPlatform[stop]!]! }
  runs(trip: number, day: number) { return day >= 0 && day < this.meta.days && ((this.service[this.tripService[trip]! * this.serviceBytes + (day >> 3)]! >> (day & 7)) & 1) === 1 }

  day(day: number): Day {
    const known = this.days.get(day)
    if (known) return known
    const trips: number[] = []
    for (let i = 0; i < this.tripPattern.length; i++) if (this.runs(i, day)) trips.push(i)
    const trip = Int32Array.from(trips), start = trip.map((t) => this.tripT0[t]!), end = trip.map((t) => this.tripT0[t]! + this.timeEnd[this.tripTime[t]!]!)
    const from = new Float64Array(trip.length), until = new Float64Array(trip.length)
    for (let i = 0; i < trip.length; i++) { const wait = LAYOVER[this.patternMode[this.tripPattern[trip[i]!]!]!]!; from[i] = start[i]! * 60 - wait; until[i] = end[i]! * 60 + wait }
    const made: Day = { trip, start, end, from, until, next: new Map(), prev: new Map(), second: new Set() }
    this.queue(made)
    this.turnarounds(made)
    if (this.days.size > 3) this.days.delete(this.days.keys().next().value!)
    this.days.set(day, made)
    return made
  }

  /**
   * Trams of several lines often have the same minute at the same stop, where they queue in reality. Trips are taken in
   * order of departure, and each one uses the half of its minutes in which it meets fewer of those before it.
   */
  private queue(d: Day) {
    const taken = new Set<number>()
    const order = Array.from(d.trip.keys()).filter((i) => this.patternMode[this.tripPattern[d.trip[i]!]!] === Mode.Tram).sort((a, b) => d.start[a]! - d.start[b]! || d.trip[a]! - d.trip[b]!)
    for (const i of order) {
      const trip = d.trip[i]!, p = this.tripPattern[trip]!, s = this.patternStart[p]!, n = this.patternStart[p + 1]! - s, k = this.timeStart[this.tripTime[trip]!]!, keys: number[] = []
      for (let j = 0, t = this.tripT0[trip]!; j < n; j++) { t += this.timeValue[k + 2 * j]! + this.timeValue[k + 2 * j + 1]!; keys.push((this.patternStop[s + j]! * 4096 + t) * 2) }
      const meets = (half: 0 | 1) => keys.reduce((sum, key) => sum + +taken.has(key + half), 0), first = meets(0), half = first && meets(1) < first ? 1 : 0
      if (half) d.second.add(trip)
      for (const key of keys) taken.add(key + half)
    }
  }

  /**
   * A train that ends its journey usually leaves again from the same track as the next service. The timetable does not
   * say so, but if nothing else uses the track in between and the operator is the same, it is shown as one waiting vehicle.
   */
  private turnarounds(d: Day) {
    const calls = new Map<number, { time: number; i: number; what: 0 | 1 | 2 }[]>(), add = (stop: number, time: number, i: number, what: 0 | 1 | 2) => { const l = calls.get(stop); if (l) l.push({ time, i, what }); else calls.set(stop, [{ time, i, what }]) }
    const ends = new Set<number>()
    for (const t of d.trip) ends.add(this.patternStop[this.patternStart[this.tripPattern[t]! + 1]! - 1]!)
    for (let i = 0; i < d.trip.length; i++) {
      const trip = d.trip[i]!, p = this.tripPattern[trip]!, s = this.patternStart[p]!, e = this.patternStart[p + 1]! - 1
      if (ends.has(this.patternStop[s]!)) add(this.patternStop[s]!, d.start[i]!, i, 0)
      add(this.patternStop[e]!, d.end[i]!, i, 1)
      if (this.patternMode[p] !== Mode.Train) continue
      const k = this.timeStart[this.tripTime[trip]!]!
      for (let j = 0, t = this.tripT0[trip]!; j < e - s; j++) { t += this.timeValue[k + 2 * j]! + this.timeValue[k + 2 * j + 1]!; if (j && ends.has(this.patternStop[s + j]!)) add(this.patternStop[s + j]!, t, i, 2) }
    }
    const operator = (i: number) => this.label[3 * this.labels + this.tripLabel[d.trip[i]!]!]
    for (const list of calls.values()) {
      list.sort((a, b) => a.time - b.time || b.what - a.what)
      let waiting = -1
      for (const c of list) {
        if (c.what === 1) waiting = c.i
        else if (c.what === 0 && waiting >= 0 && c.time - d.end[waiting]! <= STAY[this.patternMode[this.tripPattern[d.trip[c.i]!]!]!]! && operator(waiting) === operator(c.i) && (c.time > d.end[waiting]! || d.second.has(d.trip[c.i]!) || !d.second.has(d.trip[waiting]!))) {
          const arrived = d.end[waiting]! * 60 + (d.second.has(d.trip[waiting]!) ? 30 : 0), swap = Math.max(arrived + (c.time * 60 - arrived) / 2, arrived, c.time * 60 - LAYOVER[0]!)
          d.until[waiting] = swap; d.from[c.i] = swap
          d.next.set(d.trip[waiting]!, d.trip[c.i]!); d.prev.set(d.trip[c.i]!, d.trip[waiting]!)
          waiting = -1
        } else waiting = -1
      }
    }
  }

  /** Timetable minutes for every stop: [arrival, departure, ...]. */
  minutes(trip: number) {
    const k = this.tripTime[trip]!, a = this.timeStart[k]!, n = this.timeStart[k + 1]! - a, out = new Int32Array(n)
    for (let i = 0, t = this.tripT0[trip]!; i < n; i++) out[i] = t += this.timeValue[a + i]!
    return out
  }

  /** One service of a day with its times in seconds. Trains are settled with each other, so that they pass where there are two tracks. */
  vehicle(trip: number, day: number): Vehicle {
    if (!this.meets(trip) || !this.runs(trip, day)) return this.plan(trip, day)
    return { ...this.trains(day).get(trip)! }
  }
  private meets(trip: number) { return this.patternMode[this.tripPattern[trip]!] === Mode.Train && this.tripT0[trip]! + this.timeEnd[this.tripTime[trip]!]! < OVERNIGHT }
  /** All trains of a day. */
  private trains(day: number) {
    const known = this.settled.get(day)
    if (known) { this.settled.delete(day); this.settled.set(day, known); return known }
    const work = this.ahead?.day === day ? this.ahead.work : this.gather(day)
    if (this.ahead?.day === day) this.ahead = undefined
    return finish(work)
  }
  private ahead?: { day: number; work: Generator<void, Map<number, Vehicle>> }
  /** Works on the trains of a day before they are needed, for some milliseconds at a time. Returns whether they are ready. */
  prepare(day: number, budget: number): boolean {
    if (day >= this.meta.days || this.settled.has(day)) return true
    if (this.ahead?.day !== day) this.ahead = { day, work: this.gather(day) }
    for (const end = performance.now() + budget; performance.now() < end;) if (this.ahead.work.next().done) { this.ahead = undefined; return true }
    return false
  }
  private *gather(day: number): Generator<void, Map<number, Vehicle>> {
    const d = this.day(day), list: Vehicle[] = [], until: number[] = []
    for (let i = 0; i < d.trip.length; i++) {
      if (i % 256 === 0) yield
      const t = d.trip[i]!
      if (this.meets(t)) { list.push(this.plan(t, day)); until.push(d.until[i]!) }
    }
    yield* settle(this, list, until)
    const made = new Map(list.map((v) => [v.trip, v]))
    if (this.settled.size > 3) this.settled.delete(this.settled.keys().next().value!)
    this.settled.set(day, made)
    return made
  }

  /** Turns whole-minute times into a movement in seconds: planned seconds where published, short stops, no two events at once. */
  plan(trip: number, day: number): Vehicle {
    const pattern = this.tripPattern[trip]!, first = this.patternStart[pattern]!, count = this.patternStart[pattern + 1]! - first, mode = this.patternMode[pattern]!
    const m = this.minutes(trip), arr = new Float64Array(count), dep = new Float64Array(count), due = new Float64Array(count), number = this.tripNumber[trip]!, form = this.tripFormation[trip]!
    const exact = (stop: number, departure: 0 | 1, planned: number) => {
      if (!form) return -1
      const s = this.seconds.get((number * 8192 + this.stopStation[this.patternStop[first + stop]!]!) * 2 + departure)
      if (s === undefined) return -1
      const near = s + Math.round((planned - s) / 86400) * 86400
      return Math.abs(near - planned) <= 150 ? near : -1
    }
    const metres = (i: number) => { const p = this.patternPath[first + i]!; return p < 0 ? 0 : this.pathLength[p]! }
    // seconds the ride takes at least: the technical running time on rails, a brisk average elsewhere
    const run = (i: number) => { const p = this.patternPath[first + i]!; return p >= 0 && (mode === Mode.Train || mode === Mode.Tram) ? this.pathBase[p]! : metres(i) / BRISK[mode]! }
    // The timetable prints whole minutes, so a departure lies somewhere within its minute, unless its seconds are known.
    const half = mode === Mode.Tram && this.day(day).second.has(trip) ? 30 : 0, dwell = DWELL[mode]!, low = new Float64Array(count), high = new Float64Array(count), least = new Float64Array(count)
    for (let i = 0; i < count; i++) {
      const e = exact(i, 1, m[2 * i + 1]! * 60)
      low[i] = e >= 0 ? e : m[2 * i + 1]! * 60 + half
      high[i] = e >= 0 ? e : m[2 * i + 1]! * 60 + 59
      if (i) least[i] = run(i - 1) + dwell * 0.5
    }
    // Each stop is left as early as the ride allows. Where that is later than its minute, the stretch since the last
    // stop with time to spare is ridden faster, all of it by the same share, instead of one short hop being rushed.
    const ride = (from: number, to: number, share: number) => {
      let fits = true
      for (let i = from + 1; i <= to; i++) { dep[i] = Math.max(low[i]!, dep[i - 1]! + least[i]! * share); if (dep[i]! > high[i]! + 1e-6) fits = false }
      return fits
    }
    dep[0] = low[0]!
    for (let i = 1, free = 0; i < count; i++) {
      dep[i] = Math.max(low[i]!, dep[i - 1]! + least[i]!)
      if (dep[i]! > high[i]!) {
        // some request stops have the same minute although kilometres apart: then it is rather a little late than too fast
        let good = 0.8, bad = 1
        for (let r = 0; r < 12; r++) { const share = (good + bad) / 2; if (ride(free, i, share)) good = share; else bad = share }
        ride(free, i, good)
        if (dep[i]! < dep[i - 1]! + 8) dep[i] = dep[i - 1]! + 8
        free = i
      } else if (dep[i] === low[i]) free = i
    }
    arr[0] = dep[0]!
    for (let i = 1; i < count; i++) {
      const prev = dep[i - 1]!, gap = dep[i]! - prev, a = m[2 * i]! * 60, waits = m[2 * i + 1]! * 60 > a, e = waits ? exact(i, 0, a) : -1, latest = dep[i]! - Math.min(dwell * 0.5, gap * 0.2)
      // with time to spare the doors stay open for the usual time, otherwise at least half of it
      due[i] = e >= 0 ? Infinity : a
      const t = e >= 0 ? e : waits ? Math.max(a, prev + run(i - 1)) : i === count - 1 ? dep[i]! : Math.max(dep[i]! - dwell, prev + run(i - 1))
      arr[i] = Math.min(Math.max(t, prev + Math.min(20, gap * 0.6)), i === count - 1 ? dep[i]! : latest)
    }
    const group = this.labelGroup[this.tripLabel[trip]!]!, f = this.meta.formations[form]
    return { key: makeKey(this.pack, trip, day), trip, mode, group, first, count, arr, dep, length: f ? f.length : TYPICAL[group]!, cursor: 0, soonest: low, latest: high, due }
  }

  /** Brings the set of running vehicles up to date. `sec` counts from midnight of `day`. */
  update(day: number, sec: number) {
    const seen = new Set<number>()
    for (const back of [0, 1]) {
      if (day - back < 0 || day - back >= this.meta.days) continue
      const d = this.day(day - back), t = sec + back * 86400
      for (let i = 0; i < d.trip.length; i++) {
        if (d.from[i]! > t || d.until[i]! <= t) continue
        const trip = d.trip[i]!, key = makeKey(this.pack, trip, day - back)
        seen.add(key)
        if (!this.active.has(key)) this.active.set(key, this.vehicle(trip, day - back))
      }
    }
    for (const key of this.active.keys()) if (!seen.has(key)) this.active.delete(key)
    if (sec > EVENING) this.prepare(day + 1, 10)
  }

  private profiles = new Map<number, { along: Float64Array; way: Float64Array; took: Float64Array }>()
  /** The line of a path: metres from its start at every vertex, and for the piece before it its length and its shortest time. */
  profile(path: number) {
    const known = this.profiles.get(path)
    if (known) return known
    const a = this.pathStart[path]!, n = this.pathStart[path + 1]! - a, base = this.pathBase[path]!, along = new Float64Array(n), way = new Float64Array(n), took = new Float64Array(n)
    // the scale changes so little along a path that a straight line describes it
    const y0 = this.py[a]!, scale = metresAt(y0), bend = 2 * Math.PI * Math.tanh(Math.PI * (1 - 2 * y0))
    for (let k = 1; k < n; k++) {
      const x = this.px[a + k]! - this.px[a + k - 1]!, y = this.py[a + k]! - this.py[a + k - 1]!
      way[k] = Math.sqrt(x * x + y * y) * scale * (1 + bend * (this.py[a + k]! - y0))
      took[k] = ((this.pathTime[a + k]! - this.pathTime[a + k - 1]!) / 65535) * base
      along[k] = along[k - 1]! + way[k]!
    }
    const made = { along, way, took }
    this.profiles.set(path, made)
    return made
  }

  /**
   * Seconds at which a ride of `time` seconds from vertex `from` to vertex `to` of a path passes each of them, counted from
   * `start`. The stored profile is the fastest one the track allows. With time to spare a train keeps to a lower top speed;
   * if the timetable is tighter than the profile, which whole minutes can cause on short rides, everything is a little faster.
   */
  ride(path: number, from: number, to: number, time: number, out: Float64Array, start: number, took = this.profile(path).took) {
    const { way } = this.profile(path), slow = this.slowness(path, from, to, time, took)
    let sum = 0
    for (let k = from + 1; k <= to; k++) sum += Math.max(took[k]!, way[k]! * slow)
    const fit = sum > 0 ? time / sum : 0
    out[from] = start
    for (let k = from + 1, t = start; k <= to; k++) out[k] = t += Math.max(took[k]!, way[k]! * slow) * fit
  }
  /** Seconds per metre at the top speed that such a ride keeps to, 0 if there is no time to spare. */
  slowness(path: number, from: number, to: number, time: number, took: Float64Array): number {
    const { way } = this.profile(path)
    let base = 0, total = 0
    for (let k = from + 1; k <= to; k++) { base += took[k]!; total += way[k]! }
    if (time <= base || !total) return 0
    let slow = time / total
    for (let r = 0; r < 20; r++) {
      let free = 0, held = 0
      for (let k = from + 1; k <= to; k++) if (way[k]! * slow > took[k]!) held += way[k]!; else free += took[k]!
      const next = held > 0 ? (time - free) / held : slow
      if (slow - next < 1e-9 * slow) break
      slow = next
    }
    return slow
  }
  /**
   * A ride with appointments: some vertices may be passed only after a given second, because another train comes out of the
   * single track there, and others have to be passed by one (`by`), because another train waits for it. In between it keeps to
   * the most even speed that fits them all. `marks` are in order, in seconds after departure. Takes longer than `time` if need be.
   */
  gated(path: number, marks: readonly { k: number; t: number; by: boolean }[], time: number): Float64Array {
    const { along, way, took } = this.profile(path), end = along.length - 1, out = new Float64Array(end + 1), after = took.slice()
    for (let from = 0, t = 0; from < end;) {
      // like a string pulled tight between the marks: the next one to touch is where the lowest and the highest speed cross
      let low = -1, high = Infinity, lowAt = { k: end, t: time }, highAt = lowAt, next: typeof lowAt | undefined
      for (const m of marks) {
        if (m.k <= from || m.k >= end) continue
        const q = this.slowness(path, from, m.k, m.t - t, after)
        if (m.by) { if (q < high) { high = q; highAt = m; if (high < low) { next = lowAt; break } } } else if (q > low) { low = q; lowAt = m; if (low > high) { next = highAt; break } }
      }
      if (!next) { const q = this.slowness(path, from, end, time - t, after); next = q > high ? highAt : q < low ? lowAt : { k: end, t: time } }
      const to = next.k
      let least = 0
      for (let k = from + 1; k <= to; k++) least += after[k]!
      this.ride(path, from, to, Math.max(least, next.t - t), out, t, after)
      t = out[to]!
      const speed = way[to]! / Math.max(1e-3, t - out[to - 1]!)
      for (let k = to + 1; k <= end; k++) after[k] = Math.max(took[k]!, way[k]! / Math.sqrt(speed * speed + 2 * GAIN * (along[k]! - along[to]!)))
      from = to
    }
    return out
  }
  /** Seconds after departure at which a ride of `time` seconds passes each vertex of a path. */
  pace(path: number, time: number): Float64Array {
    const n = this.pathStart[path + 1]! - this.pathStart[path]!, out = new Float64Array(n)
    this.ride(path, 0, n - 1, time, out, 0)
    return out
  }

  /** Position at `t` seconds after midnight of the vehicle's own day. Null while it is outside the mapped area. */
  locate(v: Vehicle, t: number): Spot | null {
    const last = v.count - 1
    let i = v.cursor
    if (i > last || t < v.arr[i]!) i = 0
    while (i < last && t >= v.arr[i + 1]!) i++
    v.cursor = i
    const standing = t <= v.dep[i]! || i === last
    let hop = Math.min(i, last - 1), path = this.patternPath[v.first + hop]!, atEnd = i === last
    if (path < 0 && standing && i > 0 && i <= last) { hop = i - 1; path = this.patternPath[v.first + hop]!; atEnd = true }
    if (path < 0) return null
    const a = this.pathStart[path]!, b = this.pathStart[path + 1]! - 1
    if (standing) {
      const k = atEnd ? b - 1 : a
      return this.spot(k, atEnd ? 1 : 0, hop, true)
    }
    if (v.pace?.hop !== hop) v.pace = { hop, at: v.holds?.get(hop) ?? this.pace(path, v.arr[i + 1]! - v.dep[i]!) }
    const f = t - v.dep[i]!, { at } = v.pace
    let lo = 0, hi = b - a
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (at[mid]! <= f) lo = mid; else hi = mid }
    const t0 = at[lo]!, t1 = at[lo + 1]!
    return this.spot(a + lo, t1 > t0 ? Math.min(1, (f - t0) / (t1 - t0)) : 0, hop, false)
  }

  private spot(k: number, along: number, hop: number, standing: boolean): Spot {
    const x0 = this.px[k]!, y0 = this.py[k]!, dx = this.px[k + 1]! - x0, dy = this.py[k + 1]! - y0
    return { x: x0 + dx * along, y: y0 + dy * along, angle: Math.atan2(dy, dx), hop, vertex: k, along, standing }
  }

  /** The line continues from one hop to the next, i.e. the vehicle does not reverse at the stop between them. */
  joins(v: Vehicle, hop: number) {
    if (hop < 0 || hop + 1 >= v.count - 1) return false
    const p = this.patternPath[v.first + hop]!, q = this.patternPath[v.first + hop + 1]!
    if (p < 0 || q < 0) return false
    const e = this.pathStart[p + 1]! - 1, s = this.pathStart[q]!, { px, py } = this
    if (Math.hypot(px[e]! - px[s]!, py[e]! - py[s]!) * metresAt(py[s]!) > 25) return false
    return (px[e]! - px[e - 1]!) * (px[s + 1]! - px[s]!) + (py[e]! - py[e - 1]!) * (py[s + 1]! - py[s]!) > 0
  }

  /**
   * Centre and heading of every car, following the track. Trains that start, end or reverse stand on their own track.
   * `made` gives the real cars: their lengths, and where they rest on the track ahead of and behind their middle.
   */
  body(v: Vehicle, at: Spot, made?: { length: number; pivots: [number, number] }[]): Car[] {
    const length = made ? made.reduce((s, c) => s + c.length, 0) : v.length, { front, point } = this.course(v, at, length, length + 5, length + 5)
    if (made) {
      let mid = front
      return made.map((c, i) => {
        mid -= (c.length + (i ? made[i - 1]!.length : 0)) / 2
        const a = point(mid + c.pivots[0]), b = point(mid + c.pivots[1])
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: Math.atan2(a.y - b.y, a.x - b.x), front: a, rear: b }
      })
    }
    const f = this.meta.formations[this.tripFormation[v.trip]!], n = Math.max(1, f ? f.cars.replace(/'/g, '').length : Math.round(v.length / CAR[v.group]!)), step = v.length / n, cars: Car[] = []
    for (let i = 0; i < n; i++) {
      const mid = front - (i + 0.5) * step, a = point(mid + step * 0.36), b = point(mid - step * 0.36)
      cars.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: Math.atan2(a.y - b.y, a.x - b.x), front: a, rear: b })
    }
    return cars
  }

  /**
   * The line that a vehicle stands on: where its front is, in metres from the middle, how far the line goes on ahead and
   * behind, and the point at any distance.
   */
  private course(v: Vehicle, at: Spot, length: number, onward: number, backward: number) {
    const scale = metresAt(at.y), { px, py } = this, half = length / 2
    // the line ahead of and behind the vehicle, in pieces between two points
    const walk = (dir: 1 | -1, need: number) => {
      const pieces: Piece[] = []
      let hop = at.hop, d = 0, x = at.x, y = at.y, path = this.patternPath[v.first + hop]!, k = dir > 0 ? at.vertex + 1 : at.vertex, before = at.vertex + at.along
      const add = (j: number, on: number) => {
        const l = Math.hypot(px[j]! - x, py[j]! - y) * scale
        if (l >= 0.01) { pieces.push({ x0: x, y0: y, x1: px[j]!, y1: py[j]!, d0: d, d1: d + l, path: on, k0: before, k1: j }); d += l; x = px[j]!; y = py[j]! }
        before = j
      }
      for (;;) {
        const a = this.pathStart[path]!, b = this.pathStart[path + 1]! - 1
        for (; dir > 0 ? k <= b : k >= a; k += dir) { add(k, path); if (d >= need) return pieces }
        if (!this.joins(v, dir > 0 ? hop : hop - 1)) {
          const tail = (dir > 0 ? this.pathAfter : this.pathBefore)[path]!
          if (tail >= 0) { before = this.pathStart[tail]!; for (let j = before; j < this.pathStart[tail + 1]! && d < need; j++) add(j, tail) }
          return pieces
        }
        hop += dir
        path = this.patternPath[v.first + hop]!
        k = before = dir > 0 ? this.pathStart[path]! : this.pathStart[path + 1]! - 1
      }
    }
    const ahead = walk(1, onward), behind = walk(-1, backward), free = ahead.length ? ahead[ahead.length - 1]!.d1 : 0, back = behind.length ? behind[behind.length - 1]!.d1 : 0
    let front = half
    if (free < half) front = free
    if (back < length - front) front = Math.min(length - back, Math.max(free, half))
    const point = (s: number): Axle => {
      const line = s >= 0 ? ahead : behind, d = Math.abs(s)
      if (!line.length) return { x: at.x + (Math.cos(at.angle) * s) / scale, y: at.y + (Math.sin(at.angle) * s) / scale, path: this.patternPath[v.first + at.hop]!, vertex: at.vertex + at.along }
      let i = 0
      while (i < line.length - 1 && line[i]!.d1 < d) i++
      const p = line[i]!, f = (d - p.d0) / (p.d1 - p.d0)
      return { x: p.x0 + (p.x1 - p.x0) * f, y: p.y0 + (p.y1 - p.y0) * f, path: p.path, vertex: Math.min(Math.max(p.k0, p.k1), Math.max(Math.min(p.k0, p.k1), p.k0 + (p.k1 - p.k0) * f)) }
    }
    return { front, free, back, point }
  }

  /**
   * Points every `step` metres along the line, from `behind` metres behind the front of a vehicle to `ahead` metres before it.
   * Distances count from the start of the hop on which the vehicle is, so the points keep their places while it moves over
   * them. `s0` and `s1` tell where its front is at two moments, and `stop` how far each point is from the middle of a stop.
   */
  line(v: Vehicle, a: Spot, b: Spot, length: number, behind: number, ahead: number, step: number) {
    const { px, py } = this, unit = metresAt(py[this.pathStart[this.patternPath[v.first + a.hop]!]!]!), done = this.passed(v, a) * unit
    // a metre is a little longer on the map the further north, so everything is told in metres at the start of the hop
    const scale = metresAt(a.y) / unit, way = this.course(v, a, length, ahead + length, behind + length), front = way.front / scale, free = way.free / scale, back = way.back / scale
    let s1 = this.passed(v, b) * unit + (b.hop === a.hop ? front : this.course(v, b, length, length, length).front / scale), joined = true
    const stops = [0]
    for (let hop = a.hop, s = 0; hop < v.count - 1 && s < done + ahead + length; hop++) {
      const path = this.patternPath[v.first + hop]!, x = this.pathStart[path]!, z = this.pathStart[path + 1]! - 1
      let l = 0
      for (let k = x; k < z; k++) l += Math.hypot(px[k + 1]! - px[k]!, py[k + 1]! - py[k]!)
      stops.push((s += l * unit))
      if (hop < b.hop) { s1 += l * unit; joined &&= this.joins(v, hop) }
      if (!this.joins(v, hop)) break
    }
    // where the line breaks off, as after a change of direction, the vehicle stays until the next stretch
    if (!joined) s1 = done + front
    const first = Math.ceil((done + Math.max(-back, front - behind)) / step), last = Math.floor((done + Math.min(free, front + ahead)) / step)
    const on = (s: number) => way.point((s - done) * scale)
    return { s0: done + front, s1, first, on, points: Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => { const s = (first + i) * step; return { ...on(s), stop: stops.reduce((m, x) => Math.min(m, Math.abs(x - s)), Infinity) } }) }
  }

  private relief?: { first: Int32Array; share: Uint16Array; height: Int32Array; kind: Uint8Array; along: Float32Array }
  /** Adds the height profiles of data/relief.sns. */
  raise(get: (name: string) => ArrayLike<number>) {
    this.relief = { first: get('first') as Int32Array, share: get('share') as Uint16Array, height: get('height') as Int32Array, kind: get('kind') as Uint8Array, along: new Float32Array(this.px.length).fill(-1) }
  }
  /** Whether the track under an axle runs in a tunnel. */
  under(a: Axle) { const p = this.survey(a); return !!p && this.relief!.kind[p[0]] === 2 }
  /** Height of the track under an axle in metres above sea level, NaN where it is not known. */
  height(a: Axle): number {
    const p = this.survey(a), r = this.relief!
    if (!p) return NaN
    const [lo, s] = p, z0 = r.height[lo]!, z1 = r.height[lo + 1]!, s0 = r.share[lo]!, s1 = r.share[lo + 1]!
    return z0 < 0 || z1 < 0 ? NaN : (z0 + (z1 - z0) * (s1 > s0 ? Math.min(1, Math.max(0, (s - s0) / (s1 - s0))) : 0)) / 100
  }
  /** The surveyed point before an axle, and how far along its hop the axle is. */
  private survey(a: Axle): [number, number] | null {
    const r = this.relief
    if (!r || a.path < 0) return null
    const from = this.pathStart[a.path]!, to = this.pathStart[a.path + 1]! - 1
    if (r.along[from]! < 0) {
      let d = 0
      r.along[from] = 0
      for (let k = from + 1; k <= to; k++) { d += Math.hypot(this.px[k]! - this.px[k - 1]!, this.py[k]! - this.py[k - 1]!) * metresAt(this.py[k]!); r.along[k] = d }
      for (let k = from; k <= to; k++) r.along[k] = (r.along[k]! / (d || 1)) * 65535
    }
    const k = Math.min(to - 1, Math.floor(a.vertex)), s = r.along[k]! + (r.along[k + 1]! - r.along[k]!) * (a.vertex - k)
    let lo = r.first[a.path]!, hi = r.first[a.path + 1]! - 1
    if (hi <= lo) return null
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (r.share[mid]! <= s) lo = mid; else hi = mid }
    return [lo, s]
  }

  /** Metres travelled since the start of the hop, used for speed and distance. */
  private travelled(v: Vehicle, at: Spot) { return this.passed(v, at) * metresAt(at.y) }
  /** The same in units of the map. */
  private passed(v: Vehicle, at: Spot) {
    let d = 0
    for (let k = this.pathStart[this.patternPath[v.first + at.hop]!]!; k < at.vertex; k++) d += Math.hypot(this.px[k + 1]! - this.px[k]!, this.py[k + 1]! - this.py[k]!)
    return d + Math.hypot(at.x - this.px[at.vertex]!, at.y - this.py[at.vertex]!)
  }

  /** The service with a train number that is under way at a moment, or the next one that day, or 0. */
  numbered(number: number, day: number, sec: number) {
    let best = 0, least = Infinity
    for (const trip of this.day(day).trip) {
      if (this.tripNumber[trip] !== number) continue
      const m = this.minutes(trip), from = m[1]! * 60, until = m[m.length - 2]! * 60, wait = sec > until ? Infinity : Math.max(0, from - sec)
      if (wait < least) { least = wait; best = makeKey(this.pack, trip, day) }
    }
    return best
  }

  info(key: number, day: number, sec: number): VehicleInfo {
    const trip = keyTrip(key), own = keyDay(key), v = this.active.get(key) ?? this.vehicle(trip, own), t = sec + (day - own) * 86400
    const l = this.tripLabel[trip]!, m = this.minutes(trip), at = this.locate(v, t)
    const stops: StopInfo[] = []
    for (let i = 0; i < v.count; i++) {
      const stop = this.patternStop[v.first + i]!
      stops.push({ name: this.station(this.stopStation[stop]!), station: this.stopStation[stop]!, arr: m[2 * i]!, dep: m[2 * i + 1]!, platform: this.platform(stop), passed: t > v.dep[i]! })
    }
    let here = 0
    while (here < v.count - 1 && t >= v.arr[here + 1]!) here++
    const standing = t <= v.dep[here]! || here === v.count - 1, next = standing ? here : here + 1
    let speed = 0, toNext = 0
    if (at && !standing) {
      const a = Math.max(v.dep[here]! + 0.01, t - 3), b = Math.min(v.arr[here + 1]! - 0.01, t + 3), p = this.locate(v, a), q = this.locate(v, b)
      if (p && q && b > a) speed = Math.max(0, ((this.travelled(v, q) - this.travelled(v, p)) / (b - a)) * 3.6)
      toNext = Math.max(0, this.pathLength[this.patternPath[v.first + at.hop]!]! - this.travelled(v, at))
    }
    if (standing && here < v.count - 1) { const p = this.patternPath[v.first + here]!; toNext = p < 0 ? 0 : this.pathLength[p]! }
    const progress = standing ? here : here + (t - v.dep[here]!) / (v.arr[here + 1]! - v.dep[here]!)
    return {
      key, line: this.text(l, 0), cat: this.text(l, 1), group: v.group, mode: v.mode, number: this.tripNumber[trip]!, operator: this.text(l, 3), to: stops[v.count - 1]!.name, from: stops[0]!.name,
      stops, next, standing, speed, toNext, progress, formation: this.meta.formations[this.tripFormation[trip]!] ?? null, length: v.length, day: own, x: at?.x ?? 0, y: at?.y ?? 0, visible: !!at, out: !!at && this.active.has(key),
    }
  }

  /** The whole route as lines, split where part of it lies outside the map, and the stops on it. */
  route(key: number) {
    const trip = keyTrip(key), p = this.tripPattern[trip]!, lines: [number, number][][] = [], stops: Call[] = [], first = this.patternStart[p]!, end = this.patternStart[p + 1]!
    for (let i = first; i < end; i++) {
      const station = this.stopStation[this.patternStop[i]!]!, out = this.patternPath[i]!, into = i > first ? this.patternPath[i - 1]! : -1, path = i < end - 1 && out >= 0 ? out : into
      if (path < 0) continue
      const a = this.pathStart[path]!, b = this.pathStart[path + 1]! - 1, k = path === out && i < end - 1 ? a : b, near = k === a ? Math.min(b, a + 2) : Math.max(a, b - 2)
      stops.push({ ...this.hit(station), index: i - first, x: this.px[k]!, y: this.py[k]!, slope: Math.atan2(this.py[near]! - this.py[k]!, this.px[near]! - this.px[k]!) })
    }
    let line: [number, number][] = []
    for (let i = this.patternStart[p]!; i < this.patternStart[p + 1]! - 1; i++) {
      const path = this.patternPath[i]!
      if (path < 0) { if (line.length) lines.push(line); line = []; continue }
      for (let k = this.pathStart[path]!; k < this.pathStart[path + 1]!; k++) line.push([xToLon(this.px[k]!), yToLat(this.py[k]!)])
    }
    if (line.length) lines.push(line)
    return { lines, stops }
  }

  private calls() {
    if (this.stationCalls) return this.stationCalls
    const n = this.stationName.length, start = new Int32Array(n + 1), size = this.patternStop.length, pattern = new Int32Array(size), index = new Int32Array(size)
    for (const s of this.patternStop) start[this.stopStation[s]! + 1]!++
    for (let i = 0; i < n; i++) start[i + 1]! += start[i]!
    const at = start.slice()
    for (let p = 0; p < this.patternMode.length; p++) for (let i = this.patternStart[p]!; i < this.patternStart[p + 1]!; i++) {
      const c = at[this.stopStation[this.patternStop[i]!]!]!++
      pattern[c] = p; index[c] = i - this.patternStart[p]!
    }
    return (this.stationCalls = { start, pattern, index })
  }

  /** Departures or arrivals at a station from a moment on, in timetable order. */
  board(station: number, day: number, sec: number, arrivals: boolean, limit: number, accept: (mode: number) => boolean): BoardRow[] {
    const calls = this.calls(), from = Math.floor(sec / 60), found: { time: number; trip: number; index: number; day: number }[] = []
    for (let c = calls.start[station]!; c < calls.start[station + 1]!; c++) {
      const p = calls.pattern[c]!, i = calls.index[c]!, last = this.patternStart[p + 1]! - this.patternStart[p]! - 1
      if (!accept(this.patternMode[p]!) || (arrivals ? i === 0 : i === last)) continue
      for (let trip = this.patternTrip[p]!; trip < this.patternTrip[p + 1]!; trip++) {
        const k = this.timeStart[this.tripTime[trip]!]!
        let t = this.tripT0[trip]!
        for (let j = 0, stop = 2 * i + (arrivals ? 0 : 1); j <= stop; j++) t += this.timeValue[k + j]!
        for (const off of [1, 0, -1]) {
          const time = t - off * 1440
          if (time < from || time > from + 720 || !this.runs(trip, day - off)) continue
          const flag = this.meta.flags[this.tripFlag[trip]!]!
          if (flag && (flag[i] === '3' || flag[i] === (arrivals ? '2' : '1'))) continue
          found.push({ time, trip, index: i, day: day - off })
        }
      }
    }
    found.sort((a, b) => a.time - b.time || a.trip - b.trip)
    return found.slice(0, limit).map(({ time, trip, index, day: own }) => {
      const p = this.tripPattern[trip]!, s = this.patternStart[p]!, last = this.patternStart[p + 1]! - s - 1, l = this.tripLabel[trip]!
      const name = (i: number) => this.station(this.stopStation[this.patternStop[s + i]!]!), rank = (i: number) => this.stationVisits[this.stopStation[this.patternStop[s + i]!]!]!
      const between: number[] = []
      for (let i = arrivals ? 1 : index + 1; i < (arrivals ? index : last); i++) between.push(i)
      const via = between.sort((a, b) => rank(b) - rank(a)).slice(0, 3).sort((a, b) => a - b).map(name)
      const stop = this.patternStop[s + index]!
      return { key: makeKey(this.pack, trip, own), time, line: this.text(l, 0), cat: this.text(l, 1), group: this.labelGroup[l]!, mode: this.patternMode[p]!, place: arrivals ? name(0) : name(last), via, platform: this.platform(stop), number: this.tripNumber[trip]!, stop: this.station(station), day: own }
    })
  }

  search(query: string, limit: number): Hit[] {
    this.names ??= Array.from({ length: this.stationName.length }, (_, i) => fold(this.station(i)))
    const q = fold(query), hits: { i: number; score: number }[] = []
    if (!q) return []
    for (let i = 0; i < this.names.length; i++) {
      const n = this.names[i]!, at = n === q ? 0 : n.startsWith(q) ? 1 : n.includes(' ' + q) ? 2 : n.includes(q) ? 3 : -1
      if (at >= 0) hits.push({ i, score: at * 1e7 - this.stationVisits[i]! * (at < 2 ? 1 : 0.5) })
    }
    return hits.sort((a, b) => a.score - b.score).slice(0, limit).map(({ i }) => this.hit(i))
  }

  hit(i: number): Hit { return { pack: this.pack, station: i, uic: this.stationUic[i]!, name: this.station(i), x: this.stationX[i]!, y: this.stationY[i]!, visits: this.stationVisits[i]! } }

  near(x: number, y: number, metres: number) {
    const r = metres / metresAt(y), out: number[] = []
    for (let i = 0; i < this.stationX.length; i++) if (Math.hypot(this.stationX[i]! - x, this.stationY[i]! - y) < r) out.push(i)
    return out
  }

  /** Vehicles under way for every five minutes of a day, for the timeline. */
  curve(day: number, accept: (group: number) => boolean) {
    const out = new Int32Array(288)
    for (const back of [1, 0]) {
      if (day - back < 0) continue
      const d = this.day(day - back)
      for (let i = 0; i < d.trip.length; i++) {
        if (!accept(this.labelGroup[this.tripLabel[d.trip[i]!]!]!)) continue
        const a = Math.max(0, Math.ceil((d.start[i]! - back * 1440) / 5)), b = Math.min(287, Math.floor((d.end[i]! - back * 1440) / 5))
        for (let k = a; k <= b; k++) out[k]!++
      }
    }
    return out
  }
}
