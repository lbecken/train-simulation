// Turns the measurements of a car into a mesh. Everything on the body (windows, doors, stripes, lamps) is a thin
// plate that follows the body's own surface, so edges stay sharp however close the camera comes.
import * as THREE from 'three'
import type { Area, CarPlan, Livery, Nose, Outline, Tone } from './stock'

export type P3 = [number, number, number]
/** What a surface is made of, read by the shader in cars.ts. */
export const enum Stuff { Paint, Glass, Lamp, Metal, Dull, Screen, Display }
const FIXED: Partial<Record<Tone, string>> = { glass: '#0b0f13', screen: '#0a0d10', frame: '#3b3f42', lamp: '#f4f3ea', dark: '#191b1d', rubber: '#0f1011', metal: '#5d6163', steel: '#77797a', first: '#f2c200', grille: '#2b2e31', seam: '#202326', display: '#2a1a08', gear: '#767b7f', insulator: '#6a4236' }
const STUFF: Partial<Record<Tone, Stuff>> = { glass: Stuff.Glass, screen: Stuff.Screen, display: Stuff.Display, frame: Stuff.Dull, lamp: Stuff.Lamp, dark: Stuff.Dull, rubber: Stuff.Dull, metal: Stuff.Metal, steel: Stuff.Metal, grille: Stuff.Dull, seam: Stuff.Dull }
/** Height of one layer of paint. Enough for the depth buffer, too little to see. */
const LAYER = 0.005

/** Half width of a cross-section at a height, and the direction its surface faces there. */
export function sideAt(o: Outline, z: number): { y: number; ny: number; nz: number } {
  let i = 0
  while (i < o.length - 2 && o[i + 1]![1] < z) i++
  const [y0, z0] = o[i]!, [y1, z1] = o[i + 1]!, t = z1 > z0 ? Math.min(1, Math.max(0, (z - z0) / (z1 - z0))) : 0, l = Math.hypot(y1 - y0, z1 - z0)
  return { y: y0 + (y1 - y0) * t, ny: (z1 - z0) / l, nz: (y0 - y1) / l }
}

const curve = (points: [number, number][], z: number) => {
  let i = 0
  while (i < points.length - 2 && points[i + 1]![0] < z) i++
  const [z0, d0] = points[i]!, [z1, d1] = points[i + 1]!, t = Math.min(1, Math.max(0, (z - z0) / (z1 - z0)))
  // smooth between the given points, so that a few numbers describe a round nose
  const before = points[i - 1] ?? points[i]!, after = points[i + 2] ?? points[i + 1]!, m0 = (d1 - before[1]) / (z1 - before[0] || 1), m1 = (after[1] - d0) / (after[0] - z0 || 1), h = z1 - z0, t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * d0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * d1 + (t3 - t2) * h * m1
}

/** The front of a cab as a relief over the cross-section: how far each point lies behind the tip. */
export class Front {
  readonly floor: number; readonly top: number; private middle: number
  constructor(private o: Outline, private n: Nose) { this.floor = o[0]![1]; this.top = o[o.length - 1]![1]; this.middle = (this.floor + this.top) / 2 }
  /** 0 in the middle of the front, 1 at the edge of the cross-section. */
  reach(y: number, z: number) {
    const a = Math.abs(y), c = this.middle, o = this.o
    let s = (z - c) / (this.floor - c)
    for (let i = 0; i + 1 < o.length; i++) {
      const [y0, z0] = o[i]!, [y1, z1] = o[i + 1]!, ny = z1 - z0, nz = y0 - y1, d = ny * y0 + nz * (z0 - c)
      s = Math.max(s, (ny * a + nz * (z - c)) / d)
    }
    return Math.min(1, Math.max(0, s))
  }
  back(y: number, z: number) {
    const n = this.n, s = this.reach(y, z), wide = Math.max(0.2, sideAt(this.o, Math.min(z, this.top - 0.05)).y), t = Math.max(0, (s - 1 + n.soft) / n.soft)
    return Math.max(0, curve(n.profile, z)) + n.sweep * Math.min(1, Math.abs(y) / wide) ** n.power + n.round * (1 - Math.sqrt(Math.max(0, 1 - t * t)))
  }
  normal(y: number, z: number): P3 {
    const e = 0.01, dy = (this.back(y + e, z) - this.back(y - e, z)) / (2 * e), dz = (this.back(y, Math.min(this.top, z + e)) - this.back(y, z - e)) / (Math.min(this.top, z + e) - z + e), l = Math.hypot(1, dy, dz)
    return [1 / l, dy / l, dz / l]
  }
}

export class Sheet {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private s: number[] = []
  private paints = new Map<Tone, [THREE.Color, Stuff]>()
  constructor(private livery: Livery) {}
  private paint(tone: Tone) {
    let k = this.paints.get(tone)
    if (!k) this.paints.set(tone, (k = [new THREE.Color(this.livery.colours[tone] ?? FIXED[tone] ?? this.livery.colours.body), STUFF[tone] ?? Stuff.Paint]))
    return k
  }
  tri(a: P3, b: P3, c: P3, na: P3, nb: P3, nc: P3, tone: Tone) {
    const [k, stuff] = this.paint(tone), nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (nx * nx + ny * ny + nz * nz < 1e-14) return
    // the front of a triangle is where its normals point
    const flip = nx * (na[0] + nb[0] + nc[0]) + ny * (na[1] + nb[1] + nc[1]) + nz * (na[2] + nb[2] + nc[2]) < 0
    this.p.push(...a, ...(flip ? c : b), ...(flip ? b : c)); this.n.push(...na, ...(flip ? nc : nb), ...(flip ? nb : nc))
    for (let i = 0; i < 3; i++) { this.c.push(k.r, k.g, k.b); this.s.push(stuff) }
  }
  quad(a: P3, b: P3, c: P3, d: P3, na: P3, nb: P3, nc: P3, nd: P3, tone: Tone) { this.tri(a, b, c, na, nb, nc, tone); this.tri(a, c, d, na, nc, nd, tone) }
  /** A flat piece with one normal. */
  flat(a: P3, b: P3, c: P3, d: P3, n: P3, tone: Tone) { this.quad(a, b, c, d, n, n, n, n, tone) }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, tone: Tone, slim = 0) {
    // `slim` takes something off the upper edges, as on roof equipment
    const a = x0 + slim, b = x1 - slim, c = y0 + slim, d = y1 - slim, n = slim ? Math.SQRT1_2 : 1, up = slim ? Math.SQRT1_2 : 0
    this.flat([x0, y0, z0], [x1, y0, z0], [b, c, z1], [a, c, z1], [0, -n, up], tone); this.flat([x0, y1, z0], [x1, y1, z0], [b, d, z1], [a, d, z1], [0, n, up], tone)
    this.flat([x0, y0, z0], [x0, y1, z0], [a, d, z1], [a, c, z1], [-n, 0, up], tone); this.flat([x1, y0, z0], [x1, y1, z0], [b, d, z1], [b, c, z1], [n, 0, up], tone)
    this.flat([a, c, z1], [b, c, z1], [b, d, z1], [a, d, z1], [0, 0, 1], tone); if (z0 > 0.3) this.flat([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], tone)
  }
  /** A disc or a pipe lying across the track. */
  wheel(x: number, z: number, r: number, y0: number, y1: number, tone: Tone, parts = 20) {
    for (let i = 0; i < parts; i++) {
      const a = (i / parts) * 2 * Math.PI, b = ((i + 1) / parts) * 2 * Math.PI, na: P3 = [Math.cos(a), 0, Math.sin(a)], nb: P3 = [Math.cos(b), 0, Math.sin(b)], p = (n: P3, y: number): P3 => [x + n[0] * r, y, z + n[2] * r]
      this.quad(p(na, y0), p(na, y1), p(nb, y1), p(nb, y0), na, na, nb, nb, tone)
      for (const y of [y0, y1]) { const n: P3 = [0, y === Math.max(y0, y1) ? 1 : -1, 0]; this.tri([x, y, z], p(na, y), p(nb, y), n, n, n, tone) }
    }
  }
  bar(a: P3, b: P3, w: number, tone: Tone) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(0, 0, 1).cross(d); if (u.lengthSq() < 0.01) u.set(1, 0, 0); u.normalize()
    const v = d.clone().cross(u), at = (o: P3, i: number, j: number): P3 => [o[0] + (u.x * i + v.x * j) * w / 2, o[1] + (u.y * i + v.y * j) * w / 2, o[2] + (u.z * i + v.z * j) * w / 2]
    for (const [i, j, k, l] of [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]] as const) { const m = u.clone().multiplyScalar((i + k) / 2).addScaledVector(v, (j + l) / 2), n: P3 = [m.x, m.y, m.z]; this.flat(at(a, i, j), at(b, i, j), at(b, k, l), at(a, k, l), n, tone) }
  }
  /** An upright pipe or post, narrower or wider at the top. */
  post(x: number, y: number, z0: number, z1: number, r0: number, r1: number, tone: Tone, parts = 12, lid: Tone | null = tone) {
    const l = Math.hypot(z1 - z0, r0 - r1)
    for (let i = 0; i < parts; i++) {
      const a = (i / parts) * 2 * Math.PI, b = ((i + 1) / parts) * 2 * Math.PI, n = (t: number): P3 => [(Math.cos(t) * (z1 - z0)) / l, (Math.sin(t) * (z1 - z0)) / l, (r0 - r1) / l], at = (t: number, r: number, z: number): P3 => [x + Math.cos(t) * r, y + Math.sin(t) * r, z]
      this.quad(at(a, r0, z0), at(b, r0, z0), at(b, r1, z1), at(a, r1, z1), n(a), n(b), n(b), n(a), tone)
      if (lid) this.tri([x, y, z1], at(a, r1, z1), at(b, r1, z1), [0, 0, 1], [0, 0, 1], [0, 0, 1], lid)
    }
  }
  /** A round bar or a drum between two points, closed at both ends. */
  pipe(a: P3, b: P3, r: number, tone: Tone, parts = 12, end: Tone = tone) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(0, 0, 1).cross(d); if (u.lengthSq() < 0.01) u.set(1, 0, 0); u.normalize()
    const v = d.clone().cross(u), f: P3 = [d.x, d.y, d.z], g: P3 = [-d.x, -d.y, -d.z]
    for (let i = 0; i < parts; i++) {
      const n = (k: number): P3 => { const c = Math.cos((k / parts) * 2 * Math.PI), s = Math.sin((k / parts) * 2 * Math.PI); return [u.x * c + v.x * s, u.y * c + v.y * s, u.z * c + v.z * s] }, p = n(i), q = n(i + 1), at = (o: P3, n: P3): P3 => [o[0] + n[0] * r, o[1] + n[1] * r, o[2] + n[2] * r]
      this.quad(at(a, p), at(b, p), at(b, q), at(a, q), p, p, q, q, tone); this.tri(b, at(b, p), at(b, q), f, f, f, end); this.tri(a, at(a, p), at(a, q), g, g, g, end)
    }
  }
  /** A bent surface through rows of points. `inner` lies on the side its back is turned to. */
  grid(rows: P3[][], inner: (p: P3) => P3, tone: Tone | ((row: number, column: number) => Tone)) {
    const v = (a: P3, b: P3) => [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, last = rows[0]!.length - 1
    const normals = rows.map((r, i) => r.map((p, k): P3 => {
      const [a, b, c] = v(rows[Math.max(0, i - 1)]![k]!, rows[Math.min(rows.length - 1, i + 1)]![k]!), [d, e, f] = v(r[Math.max(0, k - 1)]!, r[Math.min(last, k + 1)]!)
      let n: P3 = [b * f - c * e, c * d - a * f, a * e - b * d]
      const l = Math.hypot(...n) || 1, q = inner(p), out = n[0] * (p[0] - q[0]) + n[1] * (p[1] - q[1]) + n[2] * (p[2] - q[2]) < 0 ? -l : l
      n = [n[0] / out, n[1] / out, n[2] / out]
      return n
    }))
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < last; k++) this.quad(rows[i]![k]!, rows[i]![k + 1]!, rows[i + 1]![k + 1]!, rows[i + 1]![k]!, normals[i]![k]!, normals[i]![k + 1]!, normals[i + 1]![k + 1]!, normals[i + 1]![k]!, typeof tone === 'function' ? tone(i, k) : tone)
  }
  /** A flat floor or roof between two edges that run along the vehicle. */
  deck(left: P3[], right: P3[], up: 1 | -1, tone: Tone) { for (let i = 0; i + 1 < left.length; i++) this.flat(left[i]!, left[i + 1]!, right[i + 1]!, right[i]!, [0, 0, up], tone) }
  done() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('stuff', new THREE.Float32BufferAttribute(this.s, 1))
    return g
  }
}

export function build(plan: CarPlan, livery: Livery, fine: boolean): THREE.BufferGeometry {
  const sheet = new Sheet(livery)
  plan.draw?.(sheet, fine)
  if (plan.bare) return sheet.done()
  const OPEN = plan.open ?? 1.02 // below this the body is open around the wheels
  const o = plan.outline, L = plan.length, floor = o[0]![1], top = o[o.length - 1]![1], [gapFront, gapRear] = plan.gaps
  const lift = fine ? LAYER : LAYER * 2.5 // the coarse surface wavers more
  const X = (s: number) => L / 2 - s // plans count from the front
  const nose = plan.nose && new Front(o, plan.nose), tail = plan.tail && new Front(o, plan.tail)
  const edge = (z: number, end: 'front' | 'rear') => { // where the straight side ends at this height
    const f = end === 'front' ? nose : tail, back = f ? f.back(sideAt(o, z).y, z) : end === 'front' ? gapFront : gapRear
    return end === 'front' ? X(back) : X(L - back)
  }

  // sides and roof, from outline point to outline point
  const facing = o.map(([, ], i) => {
    const seg = (k: number) => { const [y0, z0] = o[k]!, [y1, z1] = o[k + 1]!, l = Math.hypot(y1 - y0, z1 - z0); return [(z1 - z0) / l, (y0 - y1) / l] as const }
    const a = seg(Math.max(0, i - 1)), b = i === o.length - 1 ? ([-a[0], a[1]] as const) : seg(Math.min(o.length - 2, i)), l = Math.hypot(a[0] + b[0], a[1] + b[1])
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l] as const
  })
  const roofed = plan.roofFrom ?? o[o.length - 4]![1]
  const levels = [...new Set([...o.map((p) => p[1]), ...(floor < OPEN ? [OPEN] : []), roofed])].sort((a, b) => a - b)
  if (nose || tail) for (let i = levels.length - 2; i >= 0; i--) { const a = levels[i]!, b = levels[i + 1]!, n = Math.ceil(Math.hypot(b - a, sideAt(o, b - 1e-6).y - sideAt(o, a + 1e-6).y) / (fine ? 0.2 : 0.7)); levels.splice(i + 1, 0, ...Array.from({ length: n - 1 }, (_, k) => a + ((b - a) * (k + 1)) / n)) }
  // the front bends fastest along its rim
  if (fine && (nose || tail)) { levels.push(...[0.004, 0.015, 0.035, 0.07, 0.12].flatMap((d) => [floor + d, top - d])); levels.sort((a, b) => a - b) }
  const smooth = (z: number): [number, number] => { let i = 0; while (i < o.length - 2 && o[i + 1]![1] < z - 1e-6) i++; const t = (z - o[i]![1]) / (o[i + 1]![1] - o[i]![1]), a = facing[i]!, b = facing[i + 1]!, ny = a[0] + (b[0] - a[0]) * t, nz = a[1] + (b[1] - a[1]) * t, l = Math.hypot(ny, nz); return [ny / l, nz / l] }
  const wells = plan.bogies.filter((b) => !b.hidden).map((b) => { const r = b.base / 2 + b.wheel + (b.road ? 0.13 : 0.32); return [b.at - r, b.at + r] as const })
  const wall = (z0: number, z1: number, from: (z: number) => number, to: (z: number) => number, tone: Tone) => {
    const a = sideAt(o, z0), b = sideAt(o, z1), na = smooth(z0), nb = smooth(z1)
    for (const h of [1, -1]) this_(h)
    function this_(h: number) { sheet.quad([from(z0), h * a.y, z0], [to(z0), h * a.y, z0], [to(z1), h * b.y, z1], [from(z1), h * b.y, z1], [0, h * na[0], na[1]], [0, h * na[0], na[1]], [0, h * nb[0], nb[1]], [0, h * nb[0], nb[1]], tone) }
  }
  for (let i = 0; i + 1 < levels.length; i++) {
    const z0 = levels[i]!, z1 = levels[i + 1]!, tone: Tone = z0 >= roofed - 1e-6 ? 'roof' : 'body'
    if (z1 > OPEN + 1e-6 || !wells.length) { wall(z0, z1, (z) => edge(z, 'rear'), (z) => edge(z, 'front'), tone); continue }
    // the skirt leaves the bogies free
    let from: number | null = null
    for (const [a, b] of [...[...wells].sort((p, q) => p[0] - q[0]), [L + 9, L + 9] as const]) {
      const s0 = from, s1 = a
      if (s0 === null ? s1 > (nose ? nose.back(1.2, z0) : gapFront) : s1 > s0 + 0.2) wall(z0, z1, (z) => Math.max(edge(z, 'rear'), X(s1)), (z) => (s0 === null ? edge(z, 'front') : Math.min(edge(z, 'front'), X(s0))), 'skirt')
      from = b
      if (from > L) break
    }
  }
  /** The body around the round openings of road wheels, between two heights. */
  const arches = (tone: Tone, low: number, high: number, layer: number) => {
    for (const b of plan.bogies) if (b.road && !b.other) {
      const r = b.wheel + 0.13, n = fine ? 14 : 6, end = b.base / 2 + r, xs = [-end, end]
      for (let i = 1; i < n; i++) { const c = Math.cos((i / n) * Math.PI) * r; xs.push(c + (b.base / 2) * Math.sign(c || 1)) }
      if (b.base) xs.push(-b.base / 2, b.base / 2)
      xs.sort((p, q) => p - q)
      const over = (x: number) => { const d = Math.max(0, Math.abs(x) - b.base / 2); return b.wheel + Math.sqrt(Math.max(0, r * r - d * d)) }
      for (let i = 0; i + 1 < xs.length; i++) {
        const x0 = X(b.at + xs[i]!), x1 = X(b.at + xs[i + 1]!), a = Math.max(low, over(xs[i]!)), c = Math.max(low, over(xs[i + 1]!)), top = Math.min(high, OPEN)
        if (Math.min(a, c) >= top) continue
        for (const h of [1, -1]) { const at = (x: number, z: number): P3 => [x, h * (sideAt(o, z).y + layer * lift), z], n: P3 = [0, h, 0]; sheet.flat(at(x0, Math.min(a, top)), at(x1, Math.min(c, top)), at(x1, top), at(x0, top), n, tone) }
      }
    }
  }
  arches('skirt', floor, OPEN, 0)
  // underside
  sheet.box(X(L - gapRear - 0.3 - (tail ? 1.2 : 0)), X(gapFront + 0.3 + (nose ? 1.2 : 0)), -0.9, 0.9, Math.max(0.62, Math.min(floor, 0.95)), 1.1, 'dark')
  for (const b of plan.boxes ?? []) for (const h of [1, -1]) sheet.box(X(b.to), X(b.from), Math.min(h * b.y, h * (b.y - 0.55)), Math.max(h * b.y, h * (b.y - 0.55)), b.low, b.high, b.tone ?? 'grille')

  /** A plate on both sides of the body. Counts from the front of the car; `lean` tilts its front edge backwards. */
  const plate = (from: number, to: number, low: number, high: number, tone: Tone, layer: number, r = 0, lean = 0, hands = [1, -1]) => {
    if (to - from < 0.02 || high - low < 0.01) return
    const slack = livery.around && layer <= 1 ? -0.02 : 0.004 // stripes that run on around the front overlap a little at its rim
    const zs = [low, high, ...o.map((p) => p[1]).filter((z) => z > low + 1e-3 && z < high - 1e-3)], corner = fine && r > 0 ? 4 : 0
    for (let k = 1; k <= corner; k++) { const a = (k / corner) * (Math.PI / 2); zs.push(low + r * (1 - Math.cos(a)), high - r * (1 - Math.cos(a))) }
    zs.sort((a, b) => a - b)
    const inset = (z: number) => { if (!corner) return 0; const d = Math.min(z - low, high - z); return d >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - d) ** 2)) }
    for (const h of hands) for (let i = 0; i + 1 < zs.length; i++) {
      const z0 = zs[i]!, z1 = zs[i + 1]!
      if (z1 - z0 < 1e-4) continue
      const row = (z: number) => {
        const at = o.findIndex((p) => Math.abs(p[1] - z) < 1e-6), side = sideAt(o, z), [ny, nz] = at > 0 ? facing[at]! : [side.ny, side.nz], n = smooth(z), k = inset(z), out = layer * lift
        const f = Math.min(edge(z, 'front') - slack, X(from + k + lean * (z - low))), b = Math.max(edge(z, 'rear') + slack, X(to - k)), y = h * (side.y + ny * out)
        return { a: [b, y, z + nz * out] as P3, b: [Math.max(b, f), y, z + nz * out] as P3, n: [0, h * n[0], n[1]] as P3 }
      }
      const p = row(z0), q = row(z1)
      sheet.quad(p.a, p.b, q.b, q.a, p.n, p.n, q.n, q.n, tone)
    }
  }

  if (fine && floor < OPEN) plate(-9, L + 9, OPEN - 0.02, OPEN + 0.02, 'body', -0.4) // backs the seam above the open parts
  // livery: stripes along the whole car, then what belongs to this car
  for (const a of [...(plan.areas ?? []), ...livery.areas]) {
    if (!livery.colours[a.tone]) continue
    const from = a.from ?? -9, to = a.to ?? L + 9, low = Math.max(a.low, floor)
    if (a.high > OPEN) plate(from, to, Math.max(low, floor < OPEN ? OPEN : low), a.high, a.tone, a.layer ?? 1)
    if (low >= OPEN) continue
    let s = from
    for (const [b, e] of [...[...wells].sort((p, q) => p[0] - q[0]), [to, to] as const]) { if (b > s) plate(s, Math.min(b, to), low, Math.min(a.high, OPEN), a.tone, a.layer ?? 1); s = Math.max(s, e) }
    if (a.from === undefined) arches(a.tone, low, a.high, a.layer ?? 1)
  }
  if (plan.band) for (const b of plan.band) plate(b.from ?? 0, b.to ?? L, b.low, b.high, 'band', 2, 0.06)
  if (plan.first) for (const f of plan.first) plate(f.from!, f.to!, f.low, f.high, 'first', 4)
  for (const w of plan.windows) {
    const hands = w.side ? [w.side] : [1, -1]
    if (fine && !plan.band) plate(w.from - 0.05, w.to + 0.05, w.low - 0.05, w.high + 0.05, 'rubber', 3, 0.14, w.lean, hands)
    plate(w.from, w.to, w.low, w.high, w.tone ?? 'glass', 4, w.round ?? 0.1, w.lean, hands)
  }
  for (const d of plan.doors) {
    const a = d.at - d.wide / 2, b = d.at + d.wide / 2, hands = d.side ? [d.side] : [1, -1]
    if (fine) plate(a - 0.03, b + 0.03, d.low - 0.02, d.high + 0.03, 'seam', 3, 0.05, 0, hands)
    plate(a, b, d.low, d.high, d.tone ?? 'door', 4, 0.04, 0, hands)
    const leaves = d.wide > 1.05 ? 2 : 1, wide = d.wide / leaves
    for (let i = 0; i < leaves; i++) plate(a + wide * i + wide * 0.2, a + wide * (i + 1) - wide * 0.2, d.low + (d.high - d.low) * (d.sill ?? 0.42), d.high - 0.22, 'glass', 5, 0.08, 0, hands)
    if (fine && leaves > 1) plate(d.at - 0.012, d.at + 0.012, d.low, d.high, 'seam', 5, 0, 0, hands)
    if (fine) plate(a - 0.1, b + 0.1, d.low - 0.1, d.low - 0.04, 'metal', 5, 0, 0, hands)
  }

  // both ends
  for (const [cab, sign] of [[nose, 1], [tail, -1]] as const) {
    const at = (y: number, z: number, out: number): [P3, P3] => { const n = cab!.normal(y, z); return [[sign * (L / 2 - cab!.back(y, z) + n[0] * out), y + n[1] * out, z + n[2] * out], [sign * n[0], n[1], n[2]]] }
    if (!cab) {
      const gap = sign > 0 ? gapFront : gapRear, x = sign * (L / 2 - gap), n: P3 = [sign, 0, 0], c: P3 = [x, 0, (floor + top) / 2]
      for (let i = 0; i + 1 < o.length; i++) for (const h of [1, -1]) sheet.tri(c, [x, h * o[i]![0], o[i]![1]], [x, h * o[i + 1]![0], o[i + 1]![1]], n, n, n, plan.gangway === 'coach' ? 'body' : 'dark')
      sheet.tri(c, [x, o[0]![0], floor], [x, -o[0]![0], floor], n, n, n, 'dark')
      // the folding passage to the next car
      const w = plan.gangway === 'coach' ? 0.62 : o[2]![0] - 0.13, high = plan.gangway === 'coach' ? 3.2 : top - 0.24, low = plan.gangway === 'coach' ? 1.05 : Math.max(floor, 0.55), folds = fine ? 4 : 1
      for (let i = 0; i < folds; i++) { const a = x + (sign * gap * i) / folds, b = x + (sign * gap * (i + 1)) / folds, k = fine && i % 2 ? 0.05 : 0; sheet.box(Math.min(a, b), Math.max(a, b), -w + k, w - k, low, high - k, 'rubber', 0) }
      if (plan.gangway === 'coach' && fine) for (const y of plan.gauge ? [0] : [0.875, -0.875]) { const r = plan.gauge ? 0.17 : 0.24, z = plan.gauge ? 0.8 : 1.06, e = x + sign * gap * 0.9; sheet.box(Math.min(x, e), Math.max(x, e), y - 0.09, y + 0.09, z - 0.09, z + 0.09, 'metal'); sheet.box(e - 0.03, e + 0.03, y - r, y + r, z - 0.18, z + 0.18, 'metal') }
      continue
    }
    const spec = (sign > 0 ? plan.nose : plan.tail)!, half = fine ? [0, 0.2, 0.4, 0.55, 0.67, 0.77, 0.85, 0.91, 0.95, 0.975, 0.99, 0.998, 1] : [0, 0.45, 0.75, 0.93, 1], across = [...[...half].reverse().slice(0, -1).map((c) => -c), ...half]
    const width = (z: number) => Math.max(0.002, sideAt(o, z).y), line = (z: number, w: number, out: number) => across.map((c) => at(w * c, z, out))
    const skin = (rows: [P3, P3][][], tone: Tone) => { for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k + 1 < across.length; k++) { const [a, na] = rows[i]![k]!, [b, nb] = rows[i]![k + 1]!, [d, nd] = rows[i + 1]![k]!, [e, ne] = rows[i + 1]![k + 1]!; sheet.quad(a, b, e, d, na, nb, ne, nd, tone) } }
    skin(levels.map((z) => line(z, width(z), 0)), 'body')
    // plates on the front: rows of points between two heights, as wide as given or up to the edge
    const mark = (low: number, high: number, wideLow: number, wideHigh: number, tone: Tone, layer: number, r = 0) => {
      const zs = [low, high, ...levels.filter((z) => z > low + 0.004 && z < high - 0.004)]
      if (fine && r) for (const a of [0.35, 0.7, 1.1]) zs.push(low + r * (1 - Math.cos(a)), high - r * (1 - Math.cos(a)))
      if (fine) for (let z = low + 0.1; z < high - 0.05; z += 0.1) zs.push(z)
      zs.sort((a, b) => a - b)
      skin(zs.map((z) => { const d = Math.min(z - low, high - z), k = r && d < r ? r - Math.sqrt(Math.max(0, r * r - (r - d) ** 2)) : 0; return line(z, Math.max(0.01, Math.min(wideLow + ((wideHigh - wideLow) * (z - low)) / (high - low) - k, width(z))), layer * lift * 1.6) }), tone)
    }
    if (livery.around) for (const a of livery.areas) mark(Math.max(floor, a.low), a.high, 2, 2, a.tone, 1.5)
    for (const m of spec.marks) mark(Math.max(floor, m.low), Math.min(m.high, top), m.wide, m.wideTop ?? m.wide, m.tone, m.layer ?? 1, m.round ?? 0)
    /** A small plate anywhere on the front, following its curve. */
    const patch = (l: (typeof spec.lamps)[number], h: number, grow: number, layer: number, tone: Tone) => {
      const nu = fine ? 6 : 2, nv = fine ? 3 : 1, w = l.wide / 2 + grow, k = l.high / 2 + grow, p = (i: number, j: number) => { const y = -w + (2 * w * i) / nu; return at(h * (l.y + y), l.z - k + (2 * k * j) / nv + y * (l.tilt ?? 0), layer * lift * 1.6) }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)] as const; sheet.quad(q[0][0], q[1][0], q[2][0], q[3][0], q[0][1], q[1][1], q[2][1], q[3][1], tone) }
    }
    for (const l of spec.lamps) for (const h of [1, -1]) { if (fine) patch(l, h, 0.05, 3, 'rubber'); patch(l, h, 0, 4, 'lamp') }
    if (spec.top) { const [p] = at(0, spec.top, 0.03); sheet.box(p[0] - 0.12, p[0] + 0.05 * sign, -0.13, 0.13, spec.top - 0.06, spec.top + 0.06, 'lamp') }
    const tip = sign * (L / 2 - cab.back(0, 1.02))
    if (spec.coupler === 'auto') { sheet.box(Math.min(tip - sign * 0.4, tip + sign * 0.42), Math.max(tip - sign * 0.4, tip + sign * 0.42), -0.13, 0.13, 0.88, 1.1, 'metal'); if (fine) { sheet.box(tip + sign * 0.42 - 0.07, tip + sign * 0.42 + 0.07, -0.2, 0.2, 0.82, 1.18, 'dark'); sheet.box(tip - 0.25, tip + 0.25, -0.34, 0.34, 0.62, 0.72, 'dark') } }
    if (spec.guard) for (const h of [1, -1]) { const f = L / 2 - cab.back(1.02, 0.84); sheet.box(sign > 0 ? f - 0.3 : -f - 0.2, sign > 0 ? f + 0.2 : -f + 0.3, h * 0.84 - 0.2, h * 0.84 + 0.2, 0.66, 1.0, 'dark', 0); if (fine) for (const z of [0.74, 0.83, 0.92]) sheet.box(sign * (f + 0.2) - 0.02, sign * (f + 0.2) + 0.02, h * 0.84 - 0.18, h * 0.84 + 0.18, z - 0.02, z + 0.02, 'grille') }
    if (spec.coupler === 'buffers') { const f = sign * (L / 2 - cab.back(0.88, 1.06)); for (const h of [1, -1]) { sheet.box(Math.min(f, f + sign * 0.5), Math.max(f, f + sign * 0.5), h * 0.875 - 0.1, h * 0.875 + 0.1, 0.96, 1.16, 'metal'); sheet.box(f + sign * 0.5 - 0.04, f + sign * 0.5 + 0.04, h * 0.875 - 0.26, h * 0.875 + 0.26, 0.86, 1.26, 'metal') } sheet.box(Math.min(tip, tip + sign * 0.35), Math.max(tip, tip + sign * 0.35), -0.09, 0.09, 0.93, 1.1, 'metal') }
    // plough
    if (spec.plough !== false) { const f = sign * (L / 2 - cab.back(0.6, floor + 0.02) - 0.25); for (const h of [1, -1]) sheet.flat([f, 0, 0.16], [f - sign * 0.5, h * 1.12, 0.16], [f - sign * 0.62, h * 1.12, floor + 0.05], [f - sign * 0.12, 0, floor + 0.05], [sign * 0.9, h * 0.42, 0], 'dark') }
    if (fine && spec.wiper) { const [a] = at(0, spec.wiper[0], 0.05), [b] = at(0.5, spec.wiper[1], 0.05); sheet.bar(a, b, 0.035, 'rubber') }
    if (fine && spec.mirror) for (const h of [1, -1]) { const z = spec.mirror, y = sideAt(o, z).y, x = edge(z, sign > 0 ? 'front' : 'rear') - sign * 0.35; sheet.box(x - 0.05, x + 0.05, Math.min(h * y, h * (y + 0.16)), Math.max(h * y, h * (y + 0.16)), z - 0.16, z + 0.16, 'dark') }
  }

  // bogies
  for (const b of plan.bogies) {
    if (b.other) continue
    if (b.road) {
      for (const a of b.base ? [-b.base / 2, b.base / 2] : [0]) for (const h of [1, -1]) {
        const y = sideAt(o, 0.9).y - 0.05, at = X(b.at) + a, n = fine ? 28 : 12 // one corner points straight down to the road
        sheet.wheel(at, b.wheel, b.wheel, h * (y - 0.3), h * y, 'rubber', n); sheet.wheel(at, b.wheel, b.wheel * 0.62, h * (y + 0.004), h * (y + 0.012), 'steel', n); sheet.wheel(at, b.wheel, b.wheel * 0.27, h * (y + 0.013), h * (y + 0.05), 'dark', n)
      }
      sheet.box(X(b.at) - b.base / 2 - b.wheel - 0.13, X(b.at) + b.base / 2 + b.wheel + 0.13, -0.78, 0.78, 0.4, OPEN, 'dark')
      continue
    }
    const x = X(b.at), g = plan.gauge === 1 ? 0.52 : 0.76, r = b.wheel, axles = b.axles === 3 ? [-b.base / 2, 0, b.base / 2] : b.axles === 1 ? [0] : [-b.base / 2, b.base / 2], out = g + 0.24, long = b.base / 2 + r * 0.72
    for (const a of axles) for (const h of [1, -1]) {
      sheet.wheel(x + a, r, r, h * (g - 0.065), h * (g + 0.065), 'steel', fine ? 24 : 8)
      if (fine) { sheet.wheel(x + a, r, r * 0.55, h * (g + 0.066), h * (g + 0.075), 'dark', 16); sheet.box(x + a - 0.17, x + a + 0.17, Math.min(h * (out - 0.06), h * (out + 0.12)), Math.max(h * (out - 0.06), h * (out + 0.12)), r - 0.15, r + 0.17, 'metal'); sheet.bar([x + a, -g, r], [x + a, g, r], 0.16, 'metal') }
    }
    if (b.hidden) continue
    for (const h of [1, -1]) {
      const y0 = Math.min(h * (out - 0.07), h * (out + 0.07)), y1 = Math.max(h * (out - 0.07), h * (out + 0.07))
      if (!fine) { sheet.box(x - long, x + long, y0, y1, 0.4, 0.78, 'frame'); continue }
      sheet.box(x - b.base * 0.3, x + b.base * 0.3, y0, y1, r - 0.06, r + 0.2, 'frame')
      for (const e of [1, -1]) { const a = x + e * b.base * 0.3, c = x + e * long; sheet.flat([a, y1, r - 0.06], [c, y1, r + 0.2], [c, y1, r + 0.38], [a, y1, r + 0.2], [0, 1, 0], 'frame'); sheet.flat([a, y0, r - 0.06], [c, y0, r + 0.2], [c, y0, r + 0.38], [a, y0, r + 0.2], [0, -1, 0], 'frame'); sheet.flat([a, y0, r + 0.2], [c, y0, r + 0.38], [c, y1, r + 0.38], [a, y1, r + 0.2], [0, 0, 1], 'frame'); sheet.box(x + e * (b.base / 2 - 0.09), x + e * (b.base / 2 + 0.09), y0 - 0.02, y1 + 0.02, r + 0.16, r + 0.32, 'metal') }
      sheet.box(x - 0.26, x + 0.26, h > 0 ? out - 0.12 : -out - 0.2, h > 0 ? out + 0.2 : -out + 0.12, 0.62, 0.96, 'grille', 0.05) // air spring
      sheet.bar([x - 0.3, h * (out + 0.16), 0.72], [x + 0.62, h * (out + 0.16), 0.92], 0.07, 'steel') // damper
    }
    sheet.box(x - 0.3, x + 0.3, -out, out, 0.45, 0.72, 'frame')
  }

  // roof
  for (const r of plan.roof) if (fine || r.to - r.from > 1.6) {
    sheet.box(X(r.to), X(r.from), -r.wide / 2, r.wide / 2, top - 0.3, r.high, r.tone ?? 'gear', 0.2)
    if (fine && r.to - r.from > 1.2) for (let x = r.from + 0.5; x < r.to - 0.9; x += 0.75) sheet.box(X(x + 0.5), X(x), -r.wide * 0.27, r.wide * 0.27, r.high - 0.01, r.high + 0.02, 'grille')
  }
  for (const p of plan.pantographs ?? []) {
    const x = X(p), z = top + 0.02, k = plan.facing ?? 1, wire = 5.42
    for (const h of [1, -1]) if (fine) for (const a of [-0.75, 0.75]) sheet.box(x + a - 0.06, x + a + 0.06, h * 0.55 - 0.06, h * 0.55 + 0.06, z - 0.1, z + 0.24, 'insulator')
    sheet.box(x - 0.95, x + 0.95, -0.6, -0.5, z + 0.24, z + 0.31, 'metal'); sheet.box(x - 0.95, x + 0.95, 0.5, 0.6, z + 0.24, z + 0.31, 'metal')
    const knee: P3 = [x - k * 1.15, 0, z + 0.3 + (wire - z) * 0.46], foot: P3 = [x + k * 0.6, 0, z + 0.32], head: P3 = [x + k * 0.35, 0, wire - 0.09]
    sheet.bar(foot, knee, 0.09, 'metal')
    if (fine) { sheet.bar([foot[0] - k * 0.35, 0.05, foot[2]], [knee[0] + k * 0.12, 0.05, knee[2] - 0.12], 0.035, 'metal'); for (const h of [1, -1]) sheet.bar(knee, [head[0], h * 0.32, head[2]], 0.045, 'metal') } else sheet.bar(knee, head, 0.07, 'metal')
    for (const a of fine ? [-0.18, 0.18] : [0]) { sheet.box(head[0] + a - 0.03, head[0] + a + 0.03, -0.55, 0.55, wire - 0.07, wire - 0.02, 'dark'); if (fine) for (const h of [1, -1]) sheet.bar([head[0] + a, h * 0.55, wire - 0.045], [head[0] + a, h * 0.76, wire - 0.22], 0.035, 'insulator') }
  }
  if (plan.poles) for (const h of [1, -1]) {
    // trolley poles lean back to the two wires, 0.6 m apart
    const x = X(plan.poles), foot: P3 = [x, h * 0.32, top + 0.18], head: P3 = [x - 5.6, h * 0.3, 5.5]
    sheet.box(x - 0.35, x + 0.25, h * 0.32 - 0.12, h * 0.32 + 0.12, top - 0.02, top + 0.24, 'gear'); sheet.bar(foot, head, 0.06, 'metal'); if (fine) sheet.box(head[0] - 0.12, head[0] + 0.05, h * 0.3 - 0.04, h * 0.3 + 0.04, 5.46, 5.56, 'dark')
  }
  return sheet.done()
}

export type { Area }
