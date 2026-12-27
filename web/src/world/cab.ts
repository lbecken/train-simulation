// The view from the front of a vehicle: where the eye is, where it looks, and the tunnels it passes through.
import * as THREE from 'three'
import { Mode } from '../sim'
import { between, local, type Local } from './geo'
import { CUT, CUTS, NIGHT } from './look'
import { RIDE, type Line3, type Ride } from './scene'

/** For each mode of transport: height of the eye above the rail, road or water, and the part of the way ahead it looks at. */
const EYE = [2.75, 2.15, 2.25, 4.6, 2.2, 1.6], AIM: [number, number][] = [[22, 85], [9, 34], [9, 30], [50, 160], [10, 40], [25, 120]]
/** Widest and narrowest picture, and the usual one, in degrees. */
const FIELD = { min: 24, max: 72, usual: 50 }
/** Height of the walls of a tunnel, and points across its shape. */
const WALL = 3.1, ROUND = 14

export class Cab {
  /** Tunnel walls ahead, and what they look like. */
  readonly group = new THREE.Group()
  readonly eye = new THREE.Vector3()
  readonly look = new THREE.Quaternion()
  /** Point on the line ahead, for light and for loading what comes next. */
  readonly target = new THREE.Vector3()
  /** 0 in the open, 1 deep in a tunnel. */
  inside = 0
  field = FIELD.usual
  /** How far the head is turned to the right and up, in radians. */
  yaw = 0; pitch = 0
  /** Metres above sea level, and the slope of the line. */
  height = 0; slope = 0
  private line: Line3 | null = null
  private asked = 0
  private key = 0
  private mode: Mode = Mode.Train
  private aside = 0
  private walls = new THREE.Mesh(new THREE.BufferGeometry(), tube())
  private frames: THREE.Mesh

  constructor(concrete: THREE.Material) {
    this.frames = new THREE.Mesh(new THREE.BufferGeometry(), concrete)
    this.walls.frustumCulled = this.frames.frustumCulled = false
    this.walls.castShadow = true; this.frames.castShadow = this.frames.receiveShadow = true
    this.group.add(this.walls, this.frames)
    this.group.visible = false
  }

  /** Which stretch of line the worker need not send again. It is renewed three times a second, because tracks and heights arrive late. */
  known(real: number, key: number) {
    if (key === this.key && this.line && real - this.asked < 300) return this.line.hop
    this.asked = real
    return -1
  }
  /** Turns the head by a distance dragged on the screen. */
  turn(dx: number, dy: number, high: number) {
    const k = (this.field * Math.PI) / 180 / high
    this.yaw = Math.min(1.75, Math.max(-1.75, this.yaw - dx * k)); this.pitch = Math.min(0.7, Math.max(-0.7, this.pitch + dy * k))
  }
  get turned() { return Math.abs(this.yaw) > 0.06 || Math.abs(this.pitch) > 0.06 || Math.abs(this.field - FIELD.usual) > 2 }
  zoom(by: number) { this.field = Math.min(FIELD.max, Math.max(FIELD.min, this.field * by)) }
  ahead() { this.yaw = this.pitch = 0; this.field = FIELD.usual }

  /** Sets eye and direction for a moment between the two of the ride. Returns false while the line is not known. */
  set(ride: Ride, share: number, frame: Local, axle: THREE.Vector3, gap: number) {
    if (ride.key !== this.key) { this.key = ride.key; this.line = null; this.aside = 0 }
    if (ride.line && ride.line !== this.line) { this.line = ride.line; this.mode = ride.mode; this.carry(frame); this.bore(); this.cut(ride.s0) }
    const line = this.line
    if (!line || line.hop !== ride.hop) return false
    if (line.at.lon !== frame.lon || line.at.lat !== frame.lat) { this.carry(frame); this.bore(); this.cut(ride.s0) }
    const s = ride.s0 + (ride.s1 - ride.s0) * share, here = this.at(s + 0.4), [near, far] = AIM[this.mode]!, to = new THREE.Vector3(), p = new THREE.Vector3()
    for (let i = 0; i < 9; i++) to.add(this.at(s + near + ((far - near) * i) / 8, p))
    to.multiplyScalar(1 / 9)
    const way = to.clone().sub(here), flat = Math.hypot(way.x, way.y) || 1, right = p.set(way.y / flat, -way.x / flat, 0)
    // buses and funiculars make room for each other: stay in front of the vehicle that is drawn
    if (this.mode === Mode.Bus || this.mode === Mode.Funicular) {
      const nearest = this.nearest(axle, s), off = Math.min(6, Math.max(-9, axle.clone().sub(nearest).dot(right)))
      this.aside += (off - this.aside) * Math.min(1, gap / 350)
    }
    this.eye.copy(here).addScaledVector(right, this.aside); this.eye.z += EYE[this.mode]!
    this.target.copy(this.at(s + 60))
    this.look.setFromEuler(new THREE.Euler(Math.PI / 2 + Math.atan2(way.z, flat) + this.pitch, 0, -Math.atan2(way.x, way.y) - this.yaw, 'ZXY'))
    this.height = this.value(s, 3)
    this.slope = (this.value(s + 60, 3) - this.value(s - 40, 3)) / 100
    // the eye gets used to the dark, and stations below ground are lit
    let depth = this.value(s, 4) > 0.5 ? Infinity : 0
    for (const g of line.gates) depth = depth ? Math.min(depth, Math.abs(g.s - s)) : 0
    this.inside = Math.min(1, depth / 45) * (this.value(s, 7) < 12 ? 0.6 : 1)
    return true
  }

  private spot(i: number, out: THREE.Vector3) { return out.fromArray(this.line!.data, i * RIDE) }
  /** Point of the line at a distance, straight on beyond its ends. */
  private at(s: number, out = new THREE.Vector3()) {
    const l = this.line!, x = s / l.step - l.first, i = Math.min(l.count - 2, Math.max(0, Math.floor(x))), b = new THREE.Vector3()
    this.spot(i, out); this.spot(i + 1, b)
    return out.lerp(b, x - i)
  }
  private value(s: number, k: number) {
    const l = this.line!, x = Math.min(l.count - 1, Math.max(0, s / l.step - l.first)), i = Math.min(l.count - 2, Math.floor(x)), a = l.data[i * RIDE + k]!
    return a + (l.data[(i + 1) * RIDE + k]! - a) * (x - i)
  }
  private nearest(to: THREE.Vector3, s: number) {
    let best = new THREE.Vector3(), least = Infinity
    for (let d = -14; d < 2; d += 0.5) { const p = this.at(s + d), l = Math.hypot(p.x - to.x, p.y - to.y); if (l < least) { least = l; best = p } }
    return best
  }
  /** Moves the line over when the origin of the scene has moved. */
  private carry(frame: Local) {
    const l = this.line!
    if (l.at.lon === frame.lon && l.at.lat === frame.lat) return
    const m = new THREE.Matrix4().fromArray(between(local(l.at.lon, l.at.lat), frame)), p = new THREE.Vector3()
    for (let i = 0; i < l.count; i++) this.spot(i, p).applyMatrix4(m).toArray(l.data, i * RIDE)
    l.at = { lon: frame.lon, lat: frame.lat }
  }

  /** Builds the tunnel walls along the line, and a concrete frame around every portal. */
  private bore() {
    const l = this.line!, end = (l.first + l.count - 1) * l.step, start = l.first * l.step, runs: { from: number; to: number; open: boolean; shut: boolean }[] = []
    let from = l.data[4]! > 0.5 ? start : NaN, open = false
    for (const g of l.gates) { if (g.into) { from = g.s; open = true } else { if (!Number.isNaN(from)) runs.push({ from, to: g.s, open, shut: false }); from = NaN } }
    if (!Number.isNaN(from) && from < end - 0.5) runs.push({ from, to: end, open, shut: true })
    const position: number[] = [], normal: number[] = [], facts: number[] = [], index: number[] = [], shell = { p: [] as number[], n: [] as number[], i: [] as number[] }
    const a = new THREE.Vector3(), b = new THREE.Vector3()
    /** Place, direction to the right and shape of the tunnel at a distance. */
    const ring = (s: number) => {
      const c = this.at(s); this.at(s - 2, a); this.at(s + 2, b)
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, left = this.value(s, 5), right = this.value(s, 6), middle = (right - left) / 2, half = (left + right) / 2, top = 5.9 + Math.min(1.6, Math.max(0, half - 2.8) * 0.3)
      const shape = [[-left, -0.55], ...Array.from({ length: ROUND + 1 }, (_, k) => { const w = Math.PI * (1 - k / ROUND); return [middle + Math.cos(w) * half, WALL + Math.sin(w) * (top - WALL)] }), [right, -0.55]] as [number, number][]
      return { c, x: dy / d, y: -dx / d, ax: dx / d, ay: dy / d, shape, left, right }
    }
    for (const r of runs) {
      const at = [r.from], n = Math.floor(r.to / l.step)
      for (let k = Math.ceil((r.from + 0.5) / l.step); k <= n; k++) if (k * l.step < r.to - 0.5) at.push(k * l.step)
      at.push(r.to)
      const across = ROUND + 3 + 2, base = position.length / 3
      for (const s of at) {
        const { c, x, y, shape } = ring(s), day = Math.exp(-Math.min(r.open ? s - r.from : Infinity, r.shut ? Infinity : r.to - s) / 22), hall = Math.max(0, 1 - this.value(s, 7) / 45)
        const put = (o: number, z: number, nx: number, nz: number) => { position.push(c.x + x * o, c.y + y * o, c.z + z); normal.push(x * nx, y * nx, nz); facts.push(s, z, day, hall) }
        shape.forEach(([o, z], k) => { const p = shape[Math.max(0, k - 1)]!, q = shape[Math.min(shape.length - 1, k + 1)]!, e = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; put(o, z, (q[1] - p[1]) / e, -(q[0] - p[0]) / e) })
        put(shape[shape.length - 1]![0], -0.55, 0, 1); put(shape[0]![0], -0.55, 0, 1)
      }
      for (let i = 0; i + 1 < at.length; i++) for (let k = 0; k + 1 < across; k++) { if (k === ROUND + 2) continue; const q = base + i * across + k; index.push(q, q + 1, q + across + 1, q, q + across + 1, q + across) }
      // where the tunnel goes on beyond what is known, a dark end closes it
      for (const [s, shut] of [[r.from, !r.open], [r.to, r.shut]] as const) {
        if (!shut) continue
        const { c, x, y, shape } = ring(s), q = position.length / 3
        for (const [o, z] of shape) { position.push(c.x + x * o, c.y + y * o, c.z + z); normal.push(0, 0, 0); facts.push(s, z, 0, 0) }
        for (let k = 1; k + 1 < shape.length; k++) index.push(q, q + k, q + k + 1, q, q + k + 1, q + k)
      }
      for (const [s, out] of [[r.from, r.open ? -1 : 0], [r.to, r.shut ? 0 : 1]] as const) if (out) portal(shell, ring(s), out)
    }
    fill(this.walls.geometry, { position: [position, 3], normal: [normal, 3], facts: [facts, 4] }, index)
    fill(this.frames.geometry, { position: [shell.p, 3], normal: [shell.n, 3] }, shell.i)
  }

  /** Ground and buildings are left out of the picture where the line runs through them: a slope drawn too coarsely, a portal, a station hall. */
  private cut(s0: number) {
    CUTS.value = 0
    if (this.mode === Mode.Bus || this.mode === Mode.Boat || this.mode === Mode.Cable) return
    const l = this.line!, end = Math.min((l.first + l.count - 1) * l.step, s0 + 640), rail = this.mode === Mode.Train || this.mode === Mode.Funicular
    const marks = [Math.max(l.first * l.step, s0 - 30)]
    // pieces of up to 80 m, each either all in the open or all in a tunnel
    const gates = l.gates.map((g) => (g.into ? g.s - 3.5 : g.s + 3.5)).filter((s) => s > marks[0]! + 1 && s < end)
    for (const g of [...gates, end]) { const from = marks[marks.length - 1]!, n = Math.max(1, Math.ceil((g - from) / 80)); for (let k = 1; k <= n; k++) marks.push(from + ((g - from) * k) / n) }
    for (let i = 0; i + 1 < marks.length && CUTS.value < CUT.length / 3; i++) {
      const from = marks[i]!, to = marks[i + 1]!, mid = (from + to) / 2, a = this.at(from), b = this.at(to), m = this.at(mid), under = l.gates.some((g) => mid > g.s - 3.5 && mid < g.s + 3.5) || this.value(mid, 4) > 0.5
      if (!under && !rail) continue
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy)
      if (d < 0.5) continue
      const bow = ((m.x - a.x) * dy - (m.y - a.y) * dx) / d, k = CUTS.value++ * 3
      let left = 2.3, right = 2.3
      if (under) for (const s of [from, mid, to]) { left = Math.max(left, this.value(s, 5) + 0.4); right = Math.max(right, this.value(s, 6) + 0.4) }
      CUT[k]!.set(a.x, a.y, dx / d, dy / d); CUT[k + 1]!.set(a.z, (b.z - a.z) / d, (4 * bow) / (d * d), d); CUT[k + 2]!.set(left, right, under ? -0.9 : -0.12, under ? 8 : 6.4)
    }
  }

  dispose() { CUTS.value = 0; this.walls.geometry.dispose(); (this.walls.material as THREE.Material).dispose(); this.frames.geometry.dispose() }
}

interface Shell { p: number[]; n: number[]; i: number[] }
/** A collar of concrete around the end of a tunnel, reaching a little out of the slope. */
function portal(out: Shell, r: { c: THREE.Vector3; x: number; y: number; ax: number; ay: number; shape: [number, number][] }, way: number) {
  const { c, x, y, ax, ay, shape } = r, at = (o: number, z: number, along: number): number[] => [c.x + x * o + ax * along, c.y + y * o + ay * along, c.z + z], wide = shape[shape.length - 1]![0] - shape[0]![0], middle = (shape[shape.length - 1]![0] + shape[0]![0]) / 2
  const outer = shape.map(([o, z], k) => (k === 0 || k === shape.length - 1 ? [middle + (o - middle) * (1 + 1.8 / wide), z] : [middle + (o - middle) * (1 + 1.8 / wide), z + (0.9 * Math.max(0, z - WALL)) / 2.8]) as [number, number])
  const strip = (one: number[][], two: number[][], n: (k: number) => number[]) => { const base = out.p.length / 3; one.forEach((p, k) => { out.p.push(...p, ...two[k]!); out.n.push(...n(k), ...n(k)) }); for (let k = 0; k + 1 < one.length; k++) { const a = base + 2 * k; out.i.push(a, a + 1, a + 3, a, a + 3, a + 2) } }
  const front = way * 3, back = -way * 1.5
  strip(shape.map(([o, z]) => at(o, z, front)), outer.map(([o, z]) => at(o, z, front)), () => [ax * way, ay * way, 0])
  const round = (list: [number, number][], hand: number) => (k: number) => { const p = list[Math.max(0, k - 1)]!, q = list[Math.min(list.length - 1, k + 1)]!, e = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = ((q[1] - p[1]) / e) * hand, nz = (-(q[0] - p[0]) / e) * hand; return [x * nx, y * nx, nz] }
  strip(shape.map(([o, z]) => at(o, z, front)), shape.map(([o, z]) => at(o, z, 0)), round(shape, 1))
  strip(outer.map(([o, z]) => at(o, z, front)), outer.map(([o, z]) => at(o, z, back)), round(outer, -1))
}

/** Puts numbers into a shape that is drawn again and again, and makes room when there are more than ever before. */
function fill(g: THREE.BufferGeometry, attributes: Record<string, [number[], number]>, index: number[]) {
  const put = (old: THREE.BufferAttribute | null | undefined, list: number[], size: number, make: (n: number) => Float32Array | Uint32Array) => {
    const a = old && old.array.length >= list.length ? old : new THREE.BufferAttribute(make(size * Math.ceil((list.length * 1.4) / size + 1)), size).setUsage(THREE.DynamicDrawUsage)
    a.array.set(list); a.needsUpdate = true
    return a
  }
  for (const [name, [list, size]] of Object.entries(attributes)) g.setAttribute(name, put(g.attributes[name] as THREE.BufferAttribute | undefined, list, size, (n) => new Float32Array(n)))
  g.setIndex(put(g.index, index, 1, (n) => new Uint32Array(n)))
  g.setDrawRange(0, index.length)
}

/** Bare tunnel walls: lamps every 25 metres, the light of the vehicle, and daylight at the ends. */
function tube() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uNight: NIGHT },
    vertexShader: 'attribute vec4 facts; varying vec4 vFacts; varying vec3 vEye, vFace; void main() { vFacts = facts; vFace = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); vEye = p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec4 vFacts; varying vec3 vEye, vFace; uniform float uNight;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float away = length(vEye), s = vFacts.x, z = vFacts.y, solid = min(1., dot(vFace, vFace)), wall = step(.2, z);
        float fine = 1. - smoothstep(.5, 3., fwidth(s)), joint = (1. - smoothstep(.04, .1 + fwidth(s), abs(mod(s, 10.) - 5.))) * fine;
        vec3 stone = vec3(.40, .385, .36) * (.8 + .22 * noise(vec2(s * .35, z * 1.4)) + .1 * noise(vec2(s * 2.1, z * .5))) * (1. - .3 * joint) * mix(.55, 1., wall);
        stone *= 1. - .3 * smoothstep(1.4, .2, z) * wall;
        float along = abs(mod(s, 25.) - 12.5), lamp = (1. - smoothstep(.45, .55 + fwidth(s), along)) * (1. - smoothstep(.06, .09 + fwidth(z), abs(z - 2.7)));
        float light = .045 + .62 * exp(-away / 38.) * max(.25, abs(dot(normalize(vFace + 1e-5), normalize(vEye)))) + .2 * exp(-along * along / 16. - (z - 2.7) * (z - 2.7) / 5.) * exp(-away / 420.) + vFacts.w * .5;
        vec3 c = stone * (light * vec3(1., .93, .82) + vFacts.z * (1. - uNight) * vec3(.95, 1., 1.06)) + vec3(1., .86, .62) * lamp * 1.5 * exp(-away / 600.) * (1. - vFacts.w);
        c += vec3(.95, .97, 1.) * vFacts.w * smoothstep(4.6, 4.8, z) * (1. - smoothstep(5., 5.2, z)) * step(.2, fract(s / 3.)) * 1.3;
        gl_FragColor = vec4(mix(vec3(.006, .006, .007), c, solid), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}
