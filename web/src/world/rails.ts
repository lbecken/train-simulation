// Tracks, bridges, platforms and overhead line of one map tile, built in the worker from data/tracks.bin.
// The smoothed centre lines are kept, so that vehicles can be set exactly onto the rails that are drawn.
import { Earcut } from 'three/src/extras/Earcut.js'
import { KX, KY, local, toLocal, type Local } from './geo'
import type { Land } from './land'

export const enum Structure { Ground, Bridge, Tunnel, Gallery }
const enum Kind { Rail, Tram, Metro, Funicular }
interface Index { wide: number; high: number; tiles: Record<string, [number, number]> }
export interface Mesh { position: Float32Array; normal: Float32Array; uv?: Float32Array; index: Uint32Array; /** Pieces of a big mesh: first index, number, middle x, y, z and radius of each. */ parts?: Float64Array }
export interface TrackTile { key: string; lon: number; lat: number; bed: Mesh; rails: Mesh; concrete: Mesh; platforms: Mesh; masts: Float32Array; wires: Float32Array; /** Tracks in tunnels, seen only from the cab. */ deepBed: Mesh; deepRails: Mesh }

/** A smoothed centre line: x, y in the flat grid of geo.ts, z in metres. */
interface Line { kind: Kind; service: boolean; wire: boolean; used: boolean; gauge: number; x: Float64Array; y: Float64Array; z: Float32Array; structure: Uint8Array }
export interface OnTrack { x: number; y: number; z: number; structure: Structure }

const CELL = 24
const EMPTY = NaN

class Builder {
  p: number[] = []; n: number[] = []; t: number[] = []; i: number[] = []
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, v = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.t.push(u, v); return this.p.length / 3 - 1 }
  quad(a: number, b: number, c: number, d: number) { this.i.push(a, b, c, a, c, d) }
  /** Sorts the triangles into squares of 500 m, so that only pieces in view are drawn. */
  pieces(uv: boolean): Mesh {
    const { p, i } = this, cells = new Map<string, number[]>(), parts: number[] = [], index = new Uint32Array(i.length)
    for (let k = 0; k < i.length; k += 3) { const v = i[k]! * 3, c = `${Math.floor(p[v]! / 500)},${Math.floor(p[v + 1]! / 500)}`; let list = cells.get(c); if (!list) cells.set(c, (list = [])); list.push(i[k]!, i[k + 1]!, i[k + 2]!) }
    let at = 0
    for (const list of cells.values()) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
      for (const v of list) for (let a = 0; a < 3; a++) { const x = p[3 * v + a]!; if (x < lo[a]!) lo[a] = x; if (x > hi[a]!) hi[a] = x }
      index.set(list, at)
      parts.push(at, list.length, (lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2, Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2)
      at += list.length
    }
    return { ...this.mesh(uv), index, parts: Float64Array.from(parts) }
  }
  mesh(uv: boolean): Mesh { return { position: Float32Array.from(this.p), normal: Float32Array.from(this.n), uv: uv ? Float32Array.from(this.t) : undefined, index: Uint32Array.from(this.i) } }
}

/** Profile points across the track: sideways, height, and the normal there. */
type Profile = [number, number, number, number][]
const BED: Profile = [[-2.35, -0.95, -0.75, 0.66], [-1.6, -0.2, -0.4, 0.92], [-1.5, -0.18, 0, 1], [1.5, -0.18, 0, 1], [1.6, -0.2, 0.4, 0.92], [2.35, -0.95, 0.75, 0.66]]
const DECK: [number, number][] = [[-2.45, 0.1], [-2.45, -1.5], [-1.4, -1.9], [1.4, -1.9], [2.45, -1.5], [2.45, 0.1], [2.2, 0.1], [2.2, -0.22], [-2.2, -0.22], [-2.2, 0.1]]

export class Rails {
  private index?: Promise<Index>
  private grid = new Map<number, [Line, number][]>()
  private loaded = new Map<string, Line[]>()
  constructor(private base: string, private land: Land) {}

  private where() { return (this.index ??= fetch(`${this.base}data/tracks.json`).then((r) => r.json() as Promise<Index>)) }

  /** Tiles that have something to show around a place, nearest first. */
  async around(lon: number, lat: number, reach: number) {
    const { wide, high, tiles } = await this.where(), out: { key: string; away: number }[] = []
    const dx = reach / KX, dy = reach / KY
    for (let x = Math.floor((lon - dx) / wide); x <= Math.floor((lon + dx) / wide); x++) for (let y = Math.floor((lat - dy) / high); y <= Math.floor((lat + dy) / high); y++) {
      if (!tiles[`${x},${y}`]) continue
      const ex = Math.max(x * wide - lon, 0, lon - (x + 1) * wide) * KX, ey = Math.max(y * high - lat, 0, lat - (y + 1) * high) * KY
      if (Math.hypot(ex, ey) <= reach) out.push({ key: `${x},${y}`, away: Math.hypot(ex, ey) })
    }
    return out.sort((a, b) => a.away - b.away).map((t) => t.key)
  }

  forget(key: string) {
    const lines = this.loaded.get(key)
    if (!lines) return
    this.loaded.delete(key)
    const gone = new Set(lines)
    for (const [cell, list] of this.grid) { const rest = list.filter(([l]) => !gone.has(l)); if (rest.length === list.length) continue; if (rest.length) this.grid.set(cell, rest); else this.grid.delete(cell) }
  }

  /** The track nearest to a point of the flat grid that runs in about the same direction and at the same level. */
  snap(x: number, y: number, dx: number, dy: number, z: number, reach = 2.2): OnTrack | null {
    const l = Math.hypot(dx, dy) || 1
    let best: OnTrack | null = null, least = reach
    for (const [line, i] of this.grid.get(cellOf(x, y)) ?? []) {
      const ax = line.x[i]!, ay = line.y[i]!, ex = line.x[i + 1]! - ax, ey = line.y[i + 1]! - ay, l2 = ex * ex + ey * ey
      if (l2 < 1e-6) continue
      const t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / l2)), px = ax + t * ex, py = ay + t * ey, d = Math.hypot(px - x, py - y)
      if (d >= least || (l > 0.5 && Math.abs(ex * dy - ey * dx) > 0.3 * l * Math.sqrt(l2))) continue
      const height = line.z[i]! + t * (line.z[i + 1]! - line.z[i]!)
      if (!Number.isNaN(z) && Math.abs(height - z) > 4) continue
      least = d; best = { x: px, y: py, z: height, structure: line.structure[i]! }
    }
    return best
  }

  async tile(key: string): Promise<TrackTile> {
    const { wide, high, tiles } = await this.where(), [offset, size] = tiles[key]!, [tx, ty] = key.split(',').map(Number) as [number, number], lon = tx * wide, lat = ty * high
    const response = await fetch(`${this.base}data/tracks.bin`, { headers: { Range: `bytes=${offset}-${offset + size - 1}` } })
    if (!response.ok) throw new Error(`tracks: ${response.status}`)
    let block = await response.arrayBuffer()
    if (response.status === 200) block = block.slice(offset, offset + size) // the server ignored the range
    const raw = await new Response(new Blob([block]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    const { lines, areas } = unpack(raw, lon, lat)
    // abroad there is no survey: lay the track on the ground
    for (const line of lines) if (line.z.some(Number.isNaN)) {
      await this.land.settle(line.x[0]! / KX, line.y[0]! / KY)
      for (let i = 0; i < line.z.length; i++) if (Number.isNaN(line.z[i]!)) line.z[i] = (this.land.at(line.x[i]! / KX, line.y[i]! / KY) || 0) + 0.3
    }
    const smooth = lines.map(round)
    this.forget(key)
    this.loaded.set(key, smooth)
    for (const line of smooth) for (let i = 0; i + 1 < line.x.length; i++) this.enter(line, i)
    return this.build(key, lon, lat, smooth, areas)
  }

  private enter(line: Line, i: number) {
    const reach = 2.5, x0 = Math.min(line.x[i]!, line.x[i + 1]!) - reach, x1 = Math.max(line.x[i]!, line.x[i + 1]!) + reach, y0 = Math.min(line.y[i]!, line.y[i + 1]!) - reach, y1 = Math.max(line.y[i]!, line.y[i + 1]!) + reach
    for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let y = Math.floor(y0 / CELL); y <= Math.floor(y1 / CELL); y++) { const k = x * 2 ** 21 + y, l = this.grid.get(k); if (l) l.push([line, i]); else this.grid.set(k, [[line, i]]) }
  }

  private async build(key: string, lon: number, lat: number, lines: Line[], areas: Float64Array[]): Promise<TrackTile> {
    const frame = local(lon, lat), open = [new Builder(), new Builder()] as const, deep = [new Builder(), new Builder()] as const, concrete = new Builder(), platforms = new Builder(), masts: number[] = [], wires: number[] = []
    for (const line of lines) {
      const n = line.x.length, at = Array.from({ length: n }, (_, i) => toLocal(frame, line.x[i]! / KX, line.y[i]! / KY, line.z[i]!)), along = new Float64Array(n), side: [number, number][] = []
      for (let i = 1; i < n; i++) along[i] = along[i - 1]! + Math.hypot(at[i]![0] - at[i - 1]![0], at[i]![1] - at[i - 1]![1])
      for (let i = 0; i < n; i++) { const a = at[Math.max(0, i - 1)]!, b = at[Math.min(n - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; side.push([-(b[1] - a[1]) / l, (b[0] - a[0]) / l]) }
      const narrow = line.gauge < 1300 ? 0.82 : 1, half = line.gauge / 2000 + 0.036
      for (let from = 0; from < n - 1;) {
        const structure = line.structure[from]!
        let to = from + 1
        while (to < n - 1 && line.structure[to] === structure) to++
        const [bed, rails] = structure === Structure.Tunnel ? deep : open
        if (line.kind !== Kind.Tram || structure === Structure.Tunnel) {
          const base = bed.p.length / 3, w = BED.length
          for (let i = from; i <= to; i++) for (const [s, h, ns, nz] of BED) bed.vertex(at[i]![0] - side[i]![0] * s * narrow, at[i]![1] - side[i]![1] * s * narrow, at[i]![2] + h, -side[i]![0] * ns, -side[i]![1] * ns, nz, s * narrow, along[i]! % 6000)
          for (let i = 0; i < to - from; i++) for (let k = 0; k < w - 1; k++) { const a = base + i * w + k; bed.quad(a, a + 1, a + w + 1, a + w) }
        }
        for (const s of [-half, half]) {
          const base = rails.p.length / 3, r = 0.036, low = line.kind === Kind.Tram ? -0.02 : -0.17
          for (let i = from; i <= to; i++) {
            const [px, py, pz] = at[i]!, [lx, ly] = side[i]!, x = (o: number) => px - lx * (s + o), y = (o: number) => py - ly * (s + o)
            rails.vertex(x(-r), y(-r), pz + low, lx, ly, 0); rails.vertex(x(-r), y(-r), pz, lx, ly, 0.3); rails.vertex(x(-r), y(-r), pz, 0, 0, 1); rails.vertex(x(r), y(r), pz, 0, 0, 1); rails.vertex(x(r), y(r), pz, -lx, -ly, 0.3); rails.vertex(x(r), y(r), pz + low, -lx, -ly, 0)
          }
          for (let i = 0; i < to - from; i++) { const a = base + i * 6; rails.quad(a, a + 1, a + 7, a + 6); rails.quad(a + 2, a + 3, a + 9, a + 8); rails.quad(a + 4, a + 5, a + 11, a + 10) }
        }
        if (structure === Structure.Bridge) await this.bridge(concrete, line, at, side, along, from, to)
        if (line.wire && line.kind === Kind.Rail && structure !== Structure.Tunnel) this.overhead(masts, wires, line, at, side, along, from, to)
        from = to
      }
    }
    for (const area of areas) platform(platforms, frame, area)
    return { key, lon, lat, bed: open[0].pieces(true), rails: open[1].pieces(false), deepBed: deep[0].pieces(true), deepRails: deep[1].pieces(false), concrete: concrete.mesh(false), platforms: platforms.mesh(true), masts: Float32Array.from(masts), wires: Float32Array.from(wires) }
  }

  /** A plain concrete deck under the track, and piers where it runs high above the ground. */
  private async bridge(out: Builder, line: Line, at: [number, number, number][], side: [number, number][], along: Float64Array, from: number, to: number) {
    const w = DECK.length
    for (let k = 0; k < w; k++) {
      const [s0, h0] = DECK[k]!, [s1, h1] = DECK[(k + 1) % w]!, l = Math.hypot(s1 - s0, h1 - h0), ns = (h1 - h0) / l, nz = -(s1 - s0) / l, base = out.p.length / 3
      for (let i = from; i <= to; i++) for (const [s, h] of [[s0, h0], [s1, h1]] as const) out.vertex(at[i]![0] - side[i]![0] * s, at[i]![1] - side[i]![1] * s, at[i]![2] + h, -side[i]![0] * ns, -side[i]![1] * ns, nz)
      for (let i = 0; i < to - from; i++) { const a = base + i * 2; out.quad(a, a + 2, a + 3, a + 1) }
    }
    const length = along[to]! - along[from]!, spans = Math.round(length / 28)
    await this.land.settle(line.x[from]! / KX, line.y[from]! / KY)
    for (let k = 1, i = from; k < spans; k++) {
      const s = along[from]! + (length * k) / spans
      while (i < to - 1 && along[i + 1]! < s) i++
      const f = (s - along[i]!) / (along[i + 1]! - along[i]! || 1), mix = (a: number, b: number) => a + (b - a) * f, top = mix(at[i]![2], at[i + 1]![2]) - 1.7
      const height = mix(line.z[i]!, line.z[i + 1]!), ground = this.land.at(mix(line.x[i]!, line.x[i + 1]!) / KX, mix(line.y[i]!, line.y[i + 1]!) / KY)
      if (!(height - ground > 5)) continue
      pillar(out, mix(at[i]![0], at[i + 1]![0]), mix(at[i]![1], at[i + 1]![1]), top - (height - 1.7 - ground) - 2, top, side[i]!, 0.6, 1.3)
    }
  }

  /** Masts beside the track, on whichever side is free, and the contact wire above it. */
  private overhead(masts: number[], wires: number[], line: Line, at: [number, number, number][], side: [number, number][], along: Float64Array, from: number, to: number) {
    for (let i = from; i < to; i++) wires.push(at[i]![0], at[i]![1], at[i]![2] + 5.5, at[i + 1]![0], at[i + 1]![1], at[i + 1]![2] + 5.5)
    if (line.service) return
    for (let s = Math.ceil(along[from]! / 52) * 52, i = from; s < along[to]!; s += 52) {
      while (i < to - 1 && along[i + 1]! < s) i++
      const f = (s - along[i]!) / (along[i + 1]! - along[i]! || 1), x = line.x[i]! + (line.x[i + 1]! - line.x[i]!) * f, y = line.y[i]! + (line.y[i + 1]! - line.y[i]!) * f, z = line.z[i]! + (line.z[i + 1]! - line.z[i]!) * f
      const ex = line.x[i + 1]! - line.x[i]!, ey = line.y[i + 1]! - line.y[i]!, l = Math.hypot(ex, ey) || 1
      for (const hand of [1, -1]) {
        const free = [2.2, 3.3, 4.4].every((d) => !this.snap(x - (ey / l) * d * hand, y + (ex / l) * d * hand, 0, 0, z, 1.05))
        if (!free) continue
        const p = at[i]!, q = at[i + 1]!
        masts.push(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f, Math.atan2(side[i]![1] * hand, side[i]![0] * hand))
        break
      }
    }
  }
}

const cellOf = (x: number, y: number) => Math.floor(x / CELL) * 2 ** 21 + Math.floor(y / CELL)

function unpack(raw: ArrayBuffer, lon: number, lat: number) {
  const [lines, points, areas, corners] = new Int32Array(raw.slice(0, 16)) as unknown as [number, number, number, number]
  let at = 16
  const bytes = new Uint8Array(raw)
  const ints = (n: number, sum = false) => {
    const out = new Int32Array(n), b = new Uint8Array(out.buffer)
    for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) b[i * 4 + k] = bytes[at + k * n + i]!
    at += 4 * n
    if (sum) for (let i = 1; i < n; i++) out[i] = out[i]! + out[i - 1]!
    return out
  }
  const size = ints(lines), what = ints(lines), gauge = ints(lines), x = ints(points, true), y = ints(points, true), z = ints(points, true), structure = bytes.slice(at, at + points)
  at += points
  const count = ints(areas), ax = ints(corners, true), ay = ints(corners, true), az = ints(corners, true)
  const out: Line[] = [], shapes: Float64Array[] = []
  for (let i = 0, p = 0; i < lines; p += size[i++]!) {
    const n = size[i]!, w = what[i]!
    out.push({ kind: w & 7, service: (w & 8) > 0, wire: (w & 16) > 0, used: (w & 32) > 0, gauge: gauge[i]!, x: Float64Array.from({ length: n }, (_, k) => (lon + x[p + k]! / 1e7) * KX), y: Float64Array.from({ length: n }, (_, k) => (lat + y[p + k]! / 1e7) * KY), z: Float32Array.from({ length: n }, (_, k) => (z[p + k]! < 0 ? EMPTY : z[p + k]! / 100)), structure: structure.slice(p, p + n) })
  }
  for (let i = 0, p = 0; i < areas; p += count[i++]!) shapes.push(Float64Array.from({ length: count[i]! * 3 }, (_, k) => { const c = p + Math.floor(k / 3); return k % 3 === 0 ? lon + ax[c]! / 1e7 : k % 3 === 1 ? lat + ay[c]! / 1e7 : az[c]! / 100 }))
  return { lines: out, areas: shapes }
}

/** Mapped tracks are chains of straight pieces. Every corner is replaced by a short curve. */
function round(line: Line): Line {
  const x: number[] = [], y: number[] = [], z: number[] = [], structure: number[] = [], n = line.x.length
  const add = (px: number, py: number, pz: number, s: number) => { const k = x.length - 1; if (k >= 0 && Math.hypot(px - x[k]!, py - y[k]!) < 0.05) return; x.push(px); y.push(py); z.push(pz); structure.push(s) }
  add(line.x[0]!, line.y[0]!, line.z[0]!, line.structure[0]!)
  for (let i = 1; i < n - 1; i++) {
    const px = line.x[i]!, py = line.y[i]!, pz = line.z[i]!, ax = line.x[i - 1]! - px, ay = line.y[i - 1]! - py, bx = line.x[i + 1]! - px, by = line.y[i + 1]! - py, la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), turn = Math.abs(Math.PI - Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)))
    if (la < 0.1 || lb < 0.1) continue
    const reach = Math.min(la, lb, 80) / 2, steps = Math.min(8, Math.ceil(turn / 0.02))
    if (steps < 1) { add(px, py, pz, line.structure[i]!); continue }
    const az = pz + ((line.z[i - 1]! - pz) * reach) / la, bz = pz + ((line.z[i + 1]! - pz) * reach) / lb, qx = px + (ax * reach) / la, qy = py + (ay * reach) / la, rx = px + (bx * reach) / lb, ry = py + (by * reach) / lb
    for (let k = 0; k <= steps; k++) { const t = k / steps, u = 1 - t; add(u * u * qx + 2 * u * t * px + t * t * rx, u * u * qy + 2 * u * t * py + t * t * ry, u * u * az + 2 * u * t * pz + t * t * bz, line.structure[t < 0.5 ? i - 1 : i]!) }
  }
  add(line.x[n - 1]!, line.y[n - 1]!, line.z[n - 1]!, line.structure[n - 1]!)
  return { ...line, x: Float64Array.from(x), y: Float64Array.from(y), z: Float32Array.from(z), structure: Uint8Array.from(structure) }
}

function pillar(out: Builder, x: number, y: number, low: number, high: number, side: [number, number], along: number, across: number) {
  const fx = side[1], fy = -side[0], corners = [[along, across], [-along, across], [-along, -across], [along, -across]] as const
  for (let k = 0; k < 4; k++) {
    const [a0, s0] = corners[k]!, [a1, s1] = corners[(k + 1) % 4]!, ma = (a0 + a1) / 2, ms = (s0 + s1) / 2, l = Math.hypot(ma, ms), nx = (fx * ma + side[0] * ms) / l, ny = (fy * ma + side[1] * ms) / l
    const v = (a: number, s: number, z: number) => out.vertex(x + fx * a + side[0] * s, y + fy * a + side[1] * s, z, nx, ny, 0)
    out.quad(v(a0, s0, low), v(a1, s1, low), v(a1, s1, high), v(a0, s0, high))
  }
}

/** Surface and edge of a platform. The second texture coordinate is the distance to the edge, for the white line. */
function platform(out: Builder, frame: Local, area: Float64Array) {
  const n = area.length / 3, p = Array.from({ length: n }, (_, i) => toLocal(frame, area[3 * i]!, area[3 * i + 1]!, area[3 * i + 2]!))
  let turn = 0
  for (let i = 0; i < n; i++) { const a = p[i]!, b = p[(i + 1) % n]!; turn += a[0] * b[1] - b[0] * a[1] }
  if (turn < 0) p.reverse()
  const base = out.p.length / 3
  for (const q of p) out.vertex(q[0], q[1], q[2], 0, 0, 1, 0, 0)
  for (const k of Earcut.triangulate(p.flatMap((q) => [q[0], q[1]]), [], 2)) out.i.push(base + k)
  for (let i = 0; i < n; i++) {
    const a = p[i]!, b = p[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (l < 0.05) continue
    const nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l
    out.quad(out.vertex(a[0], a[1], a[2] - 1.1, nx, ny, 0), out.vertex(b[0], b[1], b[2] - 1.1, nx, ny, 0), out.vertex(b[0], b[1], b[2], nx, ny, 0), out.vertex(a[0], a[1], a[2], nx, ny, 0))
    // the white safety line, 80 cm from long edges
    if (l < 12) continue
    const line = (d: number, q: [number, number, number]) => out.vertex(q[0] - nx * d, q[1] - ny * d, q[2] + 0.015, 0, 0, 1, 1, 0)
    out.quad(line(0.9, a), line(0.9, b), line(0.78, b), line(0.78, a))
  }
}
