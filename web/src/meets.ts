// Lets opposing trains pass each other where there are two tracks.
//
// The timetable prints whole minutes, so every departure has up to 59 seconds of freedom. Taken as early as possible,
// two trains can end up on the same single track. For each such meeting this decides who goes first; the other one leaves a
// little later within its printed minute, or slows down on the way so that it reaches the second track at the right time.
import type { Fleet, Vehicle } from './sim'

const PAD = 28 // metres that a train keeps to a switch
const GAP = 1 // seconds between one train leaving a track and the next one entering it
const EARLY = [45, 45, 90, 180, 180, 180] // seconds that a train may arrive before the printed minute, from the first try to the last
const LATE = [0, 0, 0, 0, 25, 60] // seconds after its printed minute that a train may leave, where nothing else helps
const SHORT = 400 // meetings that are further off, in seconds, are errors in the data and stay
const PASSES = 10
const HASTE = [1, 1, 0.95, 0.95, 0.93, 0.93] // share of the shortest usual time in which a train may do a ride to be out of the way
const NEAR = 300 // metres from a station within which a train does not wait on the line, but leaves later

const REACH = 4 // so many blocks further on the same two trains may share a track again
const none: readonly never[] = []

/** Does all steps of a piece of work at once. */
export function finish<R>(work: Generator<void, R>): R { for (;;) { const step = work.next(); if (step.done) return step.value } }

/**
 * Changes the times of the trains of one day. `until` tells when each of them has to be at its last stop.
 * The work is done in short steps. At the end it returns the number of meetings, and a way to count those not settled.
 */
export function* settle(f: Fleet, trains: Vehicle[], until: ArrayLike<number>): Generator<void, { met: number; left: () => number }> {
  const { blockStart, blockKey, blockEnd, patternPath } = f, T = trains.length, half = trains.map((v) => v.length / 2)
  const path = (v: Vehicle, h: number) => patternPath[v.first + h]!, length = (p: number) => { const d = f.profile(p).along; return d[d.length - 1]! }
  const paces = new Map<number, Float64Array>()
  const pace = (v: Vehicle, h: number) => {
    const held = v.holds?.get(h)
    if (held) return held
    const p = path(v, h), time = v.arr[h + 1]! - v.dep[h]!, key = p * 2 ** 20 + Math.round(time * 20), known = paces.get(key)
    if (known) return known
    const made = f.pace(p, time)
    paces.set(key, made)
    return made
  }

  // every train as a chain of blocks: from metre s0 of hop h0 to metre s1 of hop h1
  let n = 0
  for (const v of trains) for (let h = 0; h < v.count - 1; h++) { const p = path(v, h); if (p >= 0) n += blockStart[p + 1]! - blockStart[p]! }
  const first = new Int32Array(T + 1), keys = new Int32Array(n), h0 = new Int32Array(n), h1 = new Int32Array(n), s0 = new Float64Array(n), s1 = new Float64Array(n), owner = new Int32Array(n)
  n = 0
  for (let i = 0; i < T; i++) {
    if (i % 256 === 0) yield
    const v = trains[i]!
    let last = -1
    for (let h = 0; h < v.count - 1; h++) {
      const p = path(v, h)
      if (p < 0) { last = -1; continue }
      const l = length(p) / 65535
      for (let k = blockStart[p]!, s = 0; k < blockStart[p + 1]!; k++) {
        const e = blockEnd[k]! * l, key = blockKey[k]!
        if (last >= 0 && keys[last] === key) { h1[last] = h; s1[last] = e } else { last = n++; keys[last] = key; h0[last] = h1[last] = h; s0[last] = s; s1[last] = e; owner[last] = i }
        s = e
      }
    }
    first[i + 1] = n
  }

  /** When the middle of a train passes metre `s` of a hop, which may lie before its start or after its end. */
  const when = (v: Vehicle, h: number, s: number): number => {
    let p = path(v, h), d = f.profile(p).along, end = d[d.length - 1]!
    if (s < 0) {
      if (h === 0) return v.dep[0]!
      if (!f.joins(v, h - 1)) return v.arr[h]!
      p = path(v, --h); d = f.profile(p).along; end = d[d.length - 1]!; s = Math.max(0, end + s)
    } else if (s > end) {
      if (h === v.count - 2) return v.arr[h + 1]!
      if (!f.joins(v, h)) return v.dep[h + 1]!
      s -= end; p = path(v, ++h); d = f.profile(p).along; end = d[d.length - 1]!; s = Math.min(s, end)
    }
    const at = pace(v, h)
    let lo = 0, hi = d.length - 1
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (d[mid]! <= s) lo = mid; else hi = mid }
    return v.dep[h]! + at[lo]! + (d[hi]! > d[lo]! ? ((at[hi]! - at[lo]!) * (s - d[lo]!)) / (d[hi]! - d[lo]!) : 0)
  }
  // A train that stops with most of its length past the switch has left the block, and one that starts there enters it when it leaves.
  const inAt = (e: number) => { const w = half[owner[e]!]!, s = s0[e]! - w - PAD; return s < 0 && s0[e]! >= w / 2 ? 0 : s }
  const outAt = (e: number) => { const i = owner[e]!, w = half[i]!, s = s1[e]! + w + PAD, l = length(path(trains[i]!, h1[e]!)); return s > l && l - s1[e]! >= w / 2 ? l : s }

  const from = new Float64Array(n), to = new Float64Array(n), stamp = new Int32Array(n).fill(-1), version = new Int32Array(T)
  const fresh = (e: number) => { const i = owner[e]!; if (stamp[e] !== version[i]) { const v = trains[i]!; stamp[e] = version[i]!; from[e] = when(v, h0[e]!, inAt(e)); to[e] = when(v, h1[e]!, outAt(e)) } }
  const enters = (e: number) => { fresh(e); return from[e]! }, leaves = (e: number) => { fresh(e); return to[e]! }

  // Pairs that can meet at all: opposing trains whose hops over a block overlap in time. Only these are looked at closely.
  let blocks = 1, used = 0
  for (let e = 0; e < n; e++) blocks = Math.max(blocks, (keys[e]! >> 1) + 1)
  const ways = new Uint8Array(blocks), most = new Float64Array(n), soonest = new Float64Array(n), pairs: number[] = []
  for (let e = 0; e < n; e++) ways[keys[e]! >> 1]! |= 1 << (keys[e]! & 1)
  ways[0] = 0
  yield
  // in order of time: numbers are sorted much faster than lists, so the number of the block goes into the last digits
  for (let e = 0; e < n; e++) if (ways[keys[e]! >> 1] === 3) {
    const v = trains[owner[e]!]!, w = half[owner[e]!]! + PAD, a = h0[e]!, b = h1[e]!
    soonest[used++] = Math.floor(v.dep[s0[e]! > w || !a ? a : a - 1]! + 86400) * 2 ** 21 + e
    most[e] = v.arr[Math.min(v.count - 1, length(path(v, b)) - s1[e]! > w ? b + 1 : b + 2)]! + 60
  }
  const sorted = soonest.subarray(0, used).sort(), open: (number[] | undefined)[] = []
  let turn = 0
  for (const at of sorted) {
    if (++turn % 4096 === 0) yield
    const e = at % 2 ** 21, now = Math.floor(at / 2 ** 21) - 86400, block = keys[e]! >> 1, l = (open[block] ??= [])
    let kept = 0
    for (const o of l) if (most[o]! > now) { l[kept++] = o; if (keys[o] !== keys[e] && owner[o] !== owner[e]) pairs.push(o, e) }
    l.length = kept
    l.push(e)
  }

  // What was arranged with other trains: a train passes metre s of hop h not before second t, or `by` then. `id` tells the meeting.
  interface Mark { h: number; s: number; t: number; by: boolean; id: number }
  const marks: (readonly Mark[])[] = Array.from({ length: T }, () => none), plan: (Float64Array | undefined)[] = []
  /** The same for the points of the line: the last one before the second track, or the first one after it. */
  const vertex = (v: Vehicle, m: Mark) => {
    const { along, way, took } = f.profile(path(v, m.h)), end = along.length - 1
    let k = m.by ? end : 0
    if (m.by) while (k > 1 && along[k - 1]! >= m.s) k--; else while (k < end && along[k + 1]! <= m.s) k++
    const j = m.by || k === end ? k : k + 1, gap = m.by ? along[k]! - m.s : m.s - along[k]!, t = way[j]! > 0 ? (took[j]! * gap) / way[j]! : 0
    return { k, t: m.by ? m.t + t : m.t - t, by: m.by, near: !m.by && along[k]! < NEAR }
  }
  /** Gives hop h the times that fit everything arranged on it. It arrives later than `arrive` if it has to, but never sooner. */
  const shape = (i: number, h: number, arrive: number) => {
    const v = trains[i]!
    if (v.holds?.has(h)) { const m = new Map(v.holds); m.delete(h); v.holds = m.size ? m : undefined }
    v.arr[h + 1] = arrive
    let missed = false
    for (const m of marks[i]!) if (m.h === h) { const t = when(v, h, m.s); if (m.by ? t > m.t + 0.05 : t < m.t - 0.05) missed = true }
    if (!missed) return
    const at = f.gated(path(v, h), marks[i]!.filter((m) => m.h === h).map((m) => vertex(v, m)).filter((m) => !m.near).sort((a, b) => a.k - b.k).map((m) => ({ k: m.k, t: m.t - v.dep[h]!, by: m.by })), arrive - v.dep[h]!)
    v.holds = new Map(v.holds).set(h, at)
    v.arr[h + 1] = v.dep[h]! + at[at.length - 1]!
  }
  const save = (i: number) => { const v = trains[i]!, arr = v.arr.slice(), dep = v.dep.slice(), { holds } = v, m = marks[i]!; return () => { v.arr.set(arr); v.dep.set(dep); v.holds = holds; marks[i] = m } }
  const missed = (i: number, by: boolean) => marks[i]!.some((m) => m.by === by && (by ? when(trains[i]!, m.h, m.s) > m.t + 0.1 : when(trains[i]!, m.h, m.s) < m.t - 0.1))

  // Later: train i passes metre s of hop h not before `time`, by leaving later or by slowing down on the way.
  const later = (i: number, h: number, s: number, time: number, step: number, id: number): boolean => {
    const v = trains[i]!, last = v.count - 1, planned = (plan[i] ??= v.dep.slice())
    // before the start of the hop it is still on the one before, or arrives there, where it turns round
    if (s < 0 && h > 0) { const turns = !f.joins(v, h - 1); if (path(v, --h) < 0) return false; s = length(path(v, h)) + (turns ? 0 : s) }
    s = Math.max(0, s)
    const arr = v.arr.slice(), dep = v.dep.slice(), back = save(i), mark: Mark = { h, s, t: time, by: false, id }, kept = missed(i, true)
    const limit = (k: number) => Math.max(step > 1 ? Math.floor(v.latest[k]! / 60 + 1e-9) * 60 + 59.5 + LATE[step]! : v.latest[k]!, planned[k]!, dep[k]!)
    const least = (k: number) => { const p = path(v, k); return Math.min(p < 0 ? 0 : f.pathBase[p]!, arr[k + 1]! - dep[k]!) }
    // what follows from leaving stop k later, or from arriving later at the next one
    const pass = (k: number) => {
      for (; ; k++) {
        if (k === last) { v.dep[k] = Math.max(dep[k]!, v.arr[k]!); return v.dep[k]! <= Math.min(until[i]!, limit(k)) }
        const stay = Math.min(dep[k]! - arr[k]!, 10)
        if (dep[k]! >= v.arr[k]! + stay - 1e-9) return true
        v.dep[k] = v.arr[k]! + stay
        if (v.dep[k]! > limit(k)) return false
        shape(i, k, Math.max(arr[k + 1]!, v.dep[k]! + least(k)))
        if (v.arr[k + 1]! <= arr[k + 1]! + 1e-9) return true
      }
    }
    // by leaving just so much later; the moment moves almost evenly with the departure
    const leave = () => {
      const start = when(v, h, s), room = limit(h) - dep[h]!
      for (let r = 0, y = time + 0.1 - start; r < 5 && y > 0 && y <= room; r++) {
        back()
        v.dep[h] = dep[h]! + y
        shape(i, h, Math.max(arr[h + 1]!, v.dep[h]! + least(h)))
        if (v.arr[h + 1]! > arr[h + 1]! + 1e-9 && !pass(h + 1)) break
        const t = when(v, h, s)
        if (t >= time) { marks[i] = [...marks[i]!, mark]; return true }
        if (t <= start) break
        y *= ((time + 0.1 - start) / (t - start)) * 1.02
      }
      back()
      return false
    }
    const hold = () => {
      if (vertex(v, mark).near) return false
      marks[i] = [...marks[i]!, mark]
      shape(i, h, arr[h + 1]!)
      if (when(v, h, s) >= time - 0.05 && pass(h + 1)) return true
      back()
      return false
    }
    // rather not at the cost of what was arranged with others
    for (const way of [leave, hold]) if (way()) { if (kept || !missed(i, true)) return true; back() }
    return step > 1 && (leave() || hold())
  }
  /**
   * Sooner: train i passes metre s of hop h by `time`, or as early as it can. It uses the time it has to spare before the
   * next stop, and if that is not enough, leaves the stops before earlier within their minutes.
   */
  const sooner = (i: number, h: number, s: number, time: number, step: number, id: number) => {
    const v = trains[i]!, arr = v.arr.slice(), dep = v.dep.slice(), back = save(i)
    if (s > length(path(v, h)) && h + 2 < v.count && f.joins(v, h)) { s -= length(path(v, h)); h++ }
    if (when(v, h, s) <= time) return
    // the earliest departure that keeps to what was arranged close to the station
    const ready = (k: number) => { let t = v.soonest[k]!; for (const m of marks[i]!) if (m.h === k && !m.by && vertex(v, m).near) t = Math.max(t, m.t - (when(v, k, m.s) - v.dep[k]!)); return t }
    let found = false
    for (let from = h; !found && from >= 0 && from > h - 6; from--) {
      back()
      for (let k = from; k <= h; k++) {
        const p = path(v, k), ride = arr[k + 1]! - dep[k]!
        v.dep[k] = Math.min(dep[k]!, Math.max(ready(k), v.arr[k]! + Math.min(dep[k]! - arr[k]!, 10)))
        shape(i, k, Math.min(arr[k + 1]!, Math.max(v.dep[k]! + Math.min(p < 0 ? ride : f.pathBase[p]! * HASTE[step]!, ride), v.due[k + 1]! - EARLY[step]!)))
        if (v.arr[k + 1]! > arr[k + 1]! + 1e-6) { back(); return }
      }
      found = when(v, h, s) <= time
    }
    // then it can still hurry as far as the second track only
    const hurry = (): boolean => { marks[i] = [...marks[i]!, { h, s, t: time, by: true, id }]; shape(i, h, v.arr[h + 1]!); return when(v, h, s) <= time + 0.05 }
    if (!found) { if (s >= length(path(v, h)) || !hurry() || missed(i, false)) back(); return }
    // no more than it takes: part of the way between the old times and the earliest ones
    const arr1 = v.arr.slice(), dep1 = v.dep.slice()
    const mix = (share: number) => { for (let k = Math.max(0, h - 6); k <= h; k++) { v.dep[k] = dep[k]! + (dep1[k]! - dep[k]!) * share; shape(i, k, arr[k + 1]! + (arr1[k + 1]! - arr[k + 1]!) * share) } }
    let lo = 0, hi = 1
    for (let r = 0; r < 6; r++) { const mid = (lo + hi) / 2; mix(mid); if (when(v, h, s) <= time) hi = mid; else lo = mid }
    mix(hi)
  }

  // metres from the end of one block of a train to the start of a later one, and the same with the stops in between
  const between = (e: number, d: number) => { let l = s0[d]! - s1[e]!; for (let h = h1[e]!; h < h0[d]!; h++) l += length(path(trains[owner[e]!]!, h)); return l }
  /** Whether the train can wait between two blocks: it fits in as a whole, or stops there with most of its length past the switches. */
  const fits = (e: number, d: number) => {
    const v = trains[owner[e]!]!, w = half[owner[e]!]!, l = between(e, d)
    if (l >= 2 * (w + PAD)) return true
    if (l >= w) for (let h = h1[e]!, at = -s1[e]!; h < h0[d]!; h++) { at += length(path(v, h)); if (at >= w / 2 && l - at >= w / 2) return true }
    return false
  }
  // All of the track that the trains of two blocks share without a place to pass each other: first and last block of each.
  // `a` runs through its blocks forwards and `b` backwards, or the other way round.
  const shared = (x: number, y: number) => {
    const a = owner[x]!, b = owner[y]!, a0 = first[a]!, a1 = first[a + 1]!, b0 = first[b]!, b1 = first[b + 1]!
    let x0 = x, x1 = x, y0 = y, y1 = y
    const same = (e: number, d: number) => e >= a0 && e < a1 && d >= b0 && d < b1 && keys[e]! > 1 && keys[e] === (keys[d]! ^ 1)
    for (let more = true; more;) {
      more = false
      for (let p = 1; p <= REACH && !more; p++) for (let q = 1; q <= REACH; q++) if (same(x0 - p, y1 + q) && (p + q === 2 || (!fits(x0 - p, x0) && !fits(y1, y1 + q)))) { x0 -= p; y1 += q; more = true; break }
    }
    for (let more = true; more;) {
      more = false
      for (let p = 1; p <= REACH && !more; p++) for (let q = 1; q <= REACH; q++) if (same(x1 + p, y0 - q) && (p + q === 2 || (!fits(x1, x1 + p) && !fits(y0 - q, y0)))) { x1 += p; y0 -= q; more = true; break }
    }
    return { x0, x1, y0, y1, id: (a * 32768 + b) * 4096 + x0 - a0 }
  }
  /** Meetings on a single track, in order of time. With `dirty`, only those of trains that have changed. */
  const meetings = function* (dirty?: Uint8Array) {
    const found: { t: number; x: number; y: number }[] = []
    for (let k = 0; k < pairs.length; k += 2) {
      if (k % 8192 === 0) yield
      const x = pairs[k]!, y = pairs[k + 1]!
      if (dirty && !dirty[owner[x]!] && !dirty[owner[y]!]) continue
      const t = Math.max(enters(x), enters(y))
      if (t < leaves(x) && t < leaves(y)) found.push(owner[x]! < owner[y]! ? { t, x, y } : { t, x: y, y: x })
    }
    return found.sort((a, b) => a.t - b.t || a.x - b.x || a.y - b.y)
  }

  const order = new Map<number, boolean>()
  let dirty: Uint8Array | undefined, met = 0
  for (let pass = 0; pass < PASSES; pass++) {
    const changed = new Uint8Array(T), seen = new Set<number>()
    let settled = 0
    for (const { x, y } of yield* meetings(dirty)) {
      if (++turn % 64 === 0) yield
      const a = owner[x]!, b = owner[y]!
      if (enters(x) >= leaves(y) || enters(y) >= leaves(x)) continue
      const { x0, x1, y0, y1, id } = shared(x, y)
      if (seen.has(id)) continue
      seen.add(id)
      // `one` goes first and `two` waits for it
      const go = (one: number, out: number, two: number, into: number, step: number) => {
        const v = trains[one]!, undo = [save(one), save(two)]
        // what was arranged for this meeting before no longer counts
        for (const i of [one, two]) { const old = marks[i]!.filter((m) => m.id === id); if (old.length) { marks[i] = marks[i]!.filter((m) => m.id !== id); for (const m of old) shape(i, m.h, trains[i]!.arr[m.h + 1]!); version[i]!++ } }
        // at first both give way by half, then the first one as much as it can
        sooner(one, h1[out]!, outAt(out), step ? enters(into) - GAP : (leaves(out) + enters(into)) / 2, step, id)
        const free = when(v, h1[out]!, outAt(out)) + GAP
        version[one]!++; version[two]!++
        if (enters(into) >= free - 1e-6 || later(two, h0[into]!, inAt(into), free, step, id)) {
          // from now on the first one has to be out of the way by then
          const s = outAt(out)
          if (s >= 0 && s < length(path(v, h1[out]!)) && !marks[one]!.some((m) => m.id === id)) marks[one] = [...marks[one]!, { h: h1[out]!, s, t: free - GAP + 0.5, by: true, id }]
          version[two]!++; changed[one] = changed[two] = 1; return true
        }
        for (const u of undo) u()
        version[one]!++; version[two]!++
        return false
      }
      const need = leaves(x1) - enters(y0), other = leaves(y1) - enters(x0), known = order.get(id), prefer = known ?? need <= other
      const attempt = (forward: boolean, step: number) => (forward ? need : other) < SHORT && (forward ? go(a, x1, b, y0, step) : go(b, y1, a, x0, step)) && (order.set(id, forward), true)
      for (let step = 0; step < EARLY.length; step++) if (attempt(prefer, step) || attempt(!prefer, step)) { settled++; break }
    }
    if (!pass) met = seen.size
    if (!settled) break
    dirty = changed
  }
  return { met, left: () => new Set(finish(meetings()).map(({ x, y }) => shared(x, y).id)).size }
}
