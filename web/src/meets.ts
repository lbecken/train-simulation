// Lets opposing trains pass each other where there are two tracks.
//
// The timetable prints whole minutes, so every departure has up to 59 seconds of freedom. Taken as early as possible,
// two trains can end up on the same single track. For each such meeting this decides who goes first; the other one leaves a
// little later within its printed minute, or slows down on the way so that it reaches the second track at the right time.
import type { Fleet, Vehicle } from './sim'

const PAD = 20 // metres that a train keeps to a switch
const GAP = 1 // seconds between one train leaving a track and the next one entering it
const EARLY = 45 // seconds that a train may arrive before the printed minute
const GAIN = 0.4 // metres per second, every second, that a train gets faster after it was held back
const SHORT = 400 // meetings that are further off, in seconds, are errors in the data and stay
const PASSES = 6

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

  // Later: train i passes metre s of hop h not before `time`. Tried first by leaving later, then by slowing down on the way.
  const later = (i: number, h: number, s: number, time: number, loose: boolean): boolean => {
    const v = trains[i]!, arr = v.arr.slice(), dep = v.dep.slice(), last = v.count - 1
    if (s < 0 && h > 0 && f.joins(v, h - 1)) { h--; s = Math.max(0, length(path(v, h)) + s) }
    s = Math.max(0, s)
    if (v.holds?.has(h)) return false
    const limit = (k: number) => loose ? Math.floor(dep[k]! / 60 + 1e-9) * 60 + 59.5 : Math.max(v.latest[k]!, dep[k]!)
    const least = (k: number) => { const p = path(v, k); return Math.min(p < 0 ? 0 : f.pathBase[p]!, arr[k + 1]! - dep[k]!) }
    // what follows from a later arrival at stop k
    const pass = (k: number) => {
      for (; ; k++) {
        if (k === last) { v.dep[k] = Math.max(dep[k]!, v.arr[k]!); return v.dep[k]! <= Math.min(until[i]!, limit(k)) }
        const stay = Math.min(dep[k]! - arr[k]!, 10)
        if (dep[k]! >= v.arr[k]! + stay - 1e-9) return true
        v.dep[k] = v.arr[k]! + stay
        if (v.dep[k]! > limit(k) || v.holds?.has(k)) return false
        const need = v.dep[k]! + least(k)
        if (arr[k + 1]! >= need - 1e-9) return true
        v.arr[k + 1] = need
      }
    }
    const back = () => { v.arr.set(arr); v.dep.set(dep) }
    const leave = (y: number) => { back(); v.dep[h] = dep[h]! + y; const need = v.dep[h]! + least(h); if (arr[h + 1]! >= need - 1e-9) return true; v.arr[h + 1] = need; return pass(h + 1) }
    const room = limit(h) - dep[h]!
    if (room > 0 && leave(room) && when(v, h, s) >= time) {
      // the moment moves almost evenly with the departure
      let lo = 0, hi = room, a = when({ ...v, arr, dep }, h, s), b = when(v, h, s)
      for (let r = 0; r < 4 && b - time > 0.3; r++) { const y = Math.min(hi, Math.max(lo, lo + ((hi - lo) * (time + 0.1 - a)) / (b - a))), fits = leave(y), t = when(v, h, s); if (fits && t >= time) { hi = y; b = t } else { lo = y; a = t } }
      if (leave(hi)) return true
    }
    back()
    // the place where the train is held back is the last point of the line before the second track
    const p = path(v, h), { along, way, took } = f.profile(p), end = along.length - 1
    let k = end - 1
    while (k > 0 && along[k]! > s) k--
    if (k < 1 || along[k]! < 300 || h === last) return false
    let start = 0
    for (let j = 1; j <= k; j++) start += took[j]!
    const at = new Float64Array(end + 1), after = took.slice(), hold = (t: number) => {
      f.ride(p, 0, k, t, at, 0)
      // beyond that place the train gets faster step by step
      const speed = at[k]! > at[k - 1]! ? way[k]! / (at[k]! - at[k - 1]!) : 1
      let rest = 0
      for (let j = k + 1; j <= end; j++) rest += after[j] = Math.max(took[j]!, way[j]! / Math.sqrt(speed * speed + 2 * GAIN * (along[j]! - along[k]!)))
      const whole = Math.max(arr[h + 1]! - dep[h]!, t + rest)
      f.ride(p, k, end, whole - t, at, t, after)
      let j = k
      while (j < end - 1 && along[j + 1]! <= s) j++
      const l = along[j + 1]! - along[j]!
      v.arr[h + 1] = dep[h]! + whole
      return dep[h]! + at[j]! + (l > 0 ? ((at[j + 1]! - at[j]!) * (s - along[j]!)) / l : 0)
    }
    let lo = start, hi = time - dep[h]!
    if (hi < lo) return false
    for (let r = 0; r < 9; r++) { const mid = (lo + hi) / 2; if (hold(mid) >= time) hi = mid; else lo = mid }
    hold(hi)
    if (!pass(h + 1)) { back(); return false }
    v.holds = new Map(v.holds).set(h, at)
    return true
  }
  /** Sooner: train i passes metre s of hop h by `time`, or as early as it can, with the time it has to spare on that hop. */
  const sooner = (i: number, h: number, s: number, time: number) => {
    const v = trains[i]!, keep = v.arr[h + 1]!, p = path(v, h)
    if (v.holds?.has(h) || s > length(p)) return
    const floor = Math.max(v.dep[h]! + f.pathBase[p]!, v.due[h + 1]! - EARLY)
    if (floor >= keep) return
    v.arr[h + 1] = floor
    if (when(v, h, s) > time) return
    let lo = floor, hi = keep
    for (let r = 0; r < 6; r++) { const mid = (lo + hi) / 2; v.arr[h + 1] = mid; if (when(v, h, s) <= time) lo = mid; else hi = mid }
    v.arr[h + 1] = lo
  }

  // all of the track that the trains of two blocks share without a second one: first and last block of each
  const shared = (x: number, y: number) => {
    const a = owner[x]!, b = owner[y]!
    let x0 = x, x1 = x, y0 = y, y1 = y
    while (x0 > first[a]! && y1 + 1 < first[b + 1]! && keys[x0 - 1] && keys[x0 - 1] === (keys[y1 + 1]! ^ 1)) { x0--; y1++ }
    while (x1 + 1 < first[a + 1]! && y0 > first[b]! && keys[x1 + 1] && keys[x1 + 1] === (keys[y0 - 1]! ^ 1)) { x1++; y0-- }
    return { x0, x1, y0, y1, id: (a * 32768 + b) * 4096 + x0 - first[a]! }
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
      const go = (one: number, out: number, two: number, into: number, loose: boolean) => {
        const v = trains[one]!, w = trains[two]!, arrA = v.arr.slice(), arrB = w.arr.slice(), depB = w.dep.slice()
        sooner(one, h1[out]!, outAt(out), (leaves(out) + enters(into)) / 2)
        const free = when(v, h1[out]!, outAt(out)) + GAP
        if (enters(into) >= free || later(two, h0[into]!, inAt(into), free, loose)) { version[one]!++; version[two]!++; changed[one] = changed[two] = 1; return true }
        v.arr.set(arrA); w.arr.set(arrB); w.dep.set(depB)
        return false
      }
      const need = leaves(x1) - enters(y0), other = leaves(y1) - enters(x0), known = order.get(id), prefer = known ?? need <= other
      const attempt = (forward: boolean, loose: boolean) => (forward ? need : other) < SHORT && (forward ? go(a, x1, b, y0, loose) : go(b, y1, a, x0, loose)) && (order.set(id, forward), true)
      if (attempt(prefer, false) || attempt(!prefer, false) || attempt(prefer, true) || attempt(!prefer, true)) settled++
    }
    if (!pass) met = seen.size
    if (!settled) break
    dirty = changed
  }
  return { met, left: () => new Set(finish(meetings()).map(({ x, y }) => shared(x, y).id)).size }
}
