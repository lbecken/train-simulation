// Vehicle bodies. One shape per kind of car, drawn in large numbers at once. Windows, doors, lamps and
// colours are painted by the shader from the position on the body, so they stay sharp at any distance.
import * as THREE from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { COATS } from './livery'
import type { Daylight } from './look'
import { Shape, STRIDE3, type SceneFrame } from './scene'
import { DESIGNS, pivots } from './town'
import { Lit, Units } from './units'

type Outline = [number, number][]
const enum Part { Shell, Dark, Metal }
interface Plan { length: number; outline: Outline; nose: number; drop: number; pinch: number; cars: 'rail' | 'road' | 'none' }

/** Half cross-sections, from the floor up to the middle of the roof: half width, height above the rail. */
const COACH: Outline = [[1.22, 0.42], [1.4, 0.62], [1.45, 1.2], [1.45, 2.65], [1.38, 3.2], [1.12, 3.62], [0.7, 3.86], [0, 3.95]]
const DOUBLE: Outline = [[1.2, 0.36], [1.38, 0.5], [1.42, 1.1], [1.42, 3.2], [1.3, 3.95], [1.02, 4.34], [0.6, 4.52], [0, 4.58]]
const LOCO: Outline = [[1.3, 0.7], [1.48, 0.95], [1.5, 2.9], [1.4, 3.35], [1.1, 3.72], [0.6, 3.86], [0, 3.9]]
const TRAM: Outline = [[1.06, 0.3], [1.18, 0.45], [1.2, 2.5], [1.12, 3.0], [0.8, 3.3], [0, 3.4]]
const BUS: Outline = [[1.14, 0.32], [1.26, 0.45], [1.275, 2.6], [1.2, 2.95], [0.9, 3.08], [0, 3.1]]
const PLANS: Record<Exclude<Shape, Shape.Boat | Shape.Cabin>, Plan> = {
  [Shape.Coach]: { length: 25, outline: COACH, nose: 3.4, drop: 0.42, pinch: 0.34, cars: 'rail' },
  [Shape.Double]: { length: 25, outline: DOUBLE, nose: 3.2, drop: 0.38, pinch: 0.3, cars: 'rail' },
  [Shape.Loco]: { length: 18.5, outline: LOCO, nose: 1.5, drop: 0.16, pinch: 0.2, cars: 'rail' },
  [Shape.Tram]: { length: 7.5, outline: TRAM, nose: 1.2, drop: 0.2, pinch: 0.22, cars: 'none' },
  [Shape.Bus]: { length: 13, outline: BUS, nose: 0.35, drop: 0.04, pinch: 0.06, cars: 'road' },
  [Shape.Slope]: { length: 12, outline: TRAM, nose: 0.4, drop: 0.05, pinch: 0.08, cars: 'none' },
}

function tagged(g: THREE.BufferGeometry, part: Part) {
  const flat = g.index ? g.toNonIndexed() : g
  flat.deleteAttribute('uv')
  flat.setAttribute('part', new THREE.BufferAttribute(new Float32Array(flat.attributes.position!.count).fill(part), 1))
  return flat
}
const box = (l: number, w: number, h: number, x: number, y: number, z: number, part: Part) => tagged(new THREE.BoxGeometry(l, w, h).translate(x, y, z), part)

/** Skins a row of cross-sections and closes both ends. */
function loft(rings: { x: (z: number) => number; points: Outline }[]) {
  const p: number[] = [], index: number[] = [], w = rings[0]!.points.length * 2
  for (const r of rings) { for (const [y, z] of r.points) p.push(r.x(z), y, z); for (const [y, z] of [...r.points].reverse()) p.push(r.x(z), -y, z) }
  for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < w; k++) { const a = r * w + k, b = r * w + ((k + 1) % w); index.push(a, b, a + w, b, b + w, a + w) }
  for (const [r, flip] of [[0, false], [rings.length - 1, true]] as const) for (let k = 1; k < w - 1; k++) { const o = r * w; index.push(o, ...(flip ? [o + k, o + k + 1] : [o + k + 1, o + k]) as [number, number]) }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setIndex(index)
  return toCreasedNormals(g, 0.65)
}

function shell(plan: Plan, front: boolean, rear: boolean) {
  const half = plan.length / 2, floor = plan.outline[0]![1], top = plan.outline[plan.outline.length - 1]![1]
  const nose = (hand: 1 | -1) => Array.from({ length: 8 }, (_, i) => {
    const t = i / 7, shrink = 1 - plan.pinch * t ** 2.2, low = 1 - plan.drop * t ** 1.8
    // the lower half of the front reaches further out than the windscreen
    return { x: (z: number) => hand * (half - plan.nose + plan.nose * Math.sin((t * Math.PI) / 2) * (1 - 0.42 * Math.max(0, (z - floor) / (top - floor) - 0.3) * t)), points: plan.outline.map(([y, z]) => [y * shrink, floor + (z - floor) * low] as [number, number]) }
  })
  const flat = (hand: 1 | -1) => [{ x: () => hand * half, points: plan.outline }]
  const parts = [tagged(loft([...(rear ? nose(-1).reverse() : flat(-1)), ...(front ? nose(1) : flat(1))]), Part.Shell)]
  if (plan.cars === 'rail' && plan.length > 20) for (const [cab, hand] of [[front, 1], [rear, -1]] as const) if (!cab) parts.push(box(0.6, 1.9, 2.5, hand * (half + 0.1), 0, 2, Part.Dark))
  if (plan.cars === 'rail') {
    for (const c of [-0.36, 0.36]) {
      parts.push(box(3.4, 2.1, 0.42, c * plan.length, 0, 0.5, Part.Dark))
      for (const a of [-1.25, 1.25]) for (const s of [-0.74, 0.74]) parts.push(tagged(new THREE.CylinderGeometry(0.44, 0.44, 0.13, 18).translate(c * plan.length + a, s, 0.44), Part.Metal))
    }
    parts.push(box(plan.length * 0.42, 2.3, 0.45, 0, 0, 0.42, Part.Dark))
    for (const x of plan.length > 20 ? [-7, 0, 7] : [-3.5, 3.5]) parts.push(box(3.2, 1.7, 0.28, x, 0, top + 0.06, Part.Metal))
  }
  if (plan.cars === 'road') for (const x of [-3.4, 3.7]) for (const s of [-1.06, 1.06]) parts.push(tagged(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 18).translate(x, s, 0.48), Part.Dark))
  if (plan.cars === 'none') parts.push(box(plan.length * 0.7, 2, 0.3, 0, 0, 0.24, Part.Dark))
  if (front && plan.cars === 'rail') parts.push(...pantograph(plan.length === 18.5 ? -5.6 : -8.6, top))
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!
}

function pantograph(x: number, roof: number) {
  const arm = (x0: number, z0: number, x1: number, z1: number, w: number) => tagged(new THREE.BoxGeometry(Math.hypot(x1 - x0, z1 - z0), w, 0.07).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), Part.Metal)
  return [box(1.8, 1.2, 0.12, x, 0, roof + 0.16, Part.Metal), arm(x + 0.7, roof + 0.2, x - 0.9, roof + 0.85, 0.12), arm(x - 0.9, roof + 0.85, x + 0.3, 5.42, 0.1), box(0.3, 1.5, 0.06, x + 0.3, 0, 5.45, Part.Metal)]
}

function boat() {
  const hull = (z: number, w: number): Outline => [[w * 0.72, -0.4], [w, 0.7], [w, z], [0, z]]
  const rings = [-20, -18.5, -10, 6, 13, 17.5, 20].map((x, i) => ({ x: () => x, points: hull(1.9, [2.9, 3.7, 4.2, 4.2, 3.3, 1.7, 0.12][i]!) }))
  const deck = (l: number, w: number, h: number, x: number, z: number) => tagged(new THREE.BoxGeometry(l, w, h).translate(x, 0, z), Part.Shell)
  return mergeGeometries([tagged(loft(rings), Part.Shell), deck(26, 6.6, 2.5, -4, 3.1), deck(17, 5.4, 2.3, -5, 5.5), deck(4, 4, 2.1, 3.4, 5.4), box(1.6, 1.6, 2.2, -8, 0, 7.6, Part.Metal), box(0.12, 0.12, 5, -1, 0, 8.6, Part.Metal)])!
}
function cabin() {
  const outline: Outline = [[0.7, -0.2], [0.95, 0.1], [1.05, 1.2], [0.95, 2], [0.6, 2.25], [0, 2.3]]
  const rings = [-1.5, -1.2, 1.2, 1.5].map((x, i) => ({ x: () => x, points: outline.map(([y, z]) => (i % 3 ? [y, z] : [y * 0.8, 0.1 + (z - 0.1) * 0.86]) as [number, number]) }))
  return mergeGeometries([tagged(loft(rings), Part.Shell), box(0.12, 0.12, 2.1, 0, 0, 3.3, Part.Metal), box(0.9, 0.16, 0.2, 0, 0, 4.35, Part.Metal)])!
}

/** Which model a car uses: its shape and at which ends it has a cab. */
const modelOf = (shape: number, ends: number) => shape * 4 + (shape === Shape.Loco || shape === Shape.Bus || shape === Shape.Slope ? 3 : shape === Shape.Boat || shape === Shape.Cabin ? 0 : ends === 2 ? 1 : ends)
const nominal = (shape: number) => (shape === Shape.Boat ? 40 : shape === Shape.Cabin ? 3 : PLANS[shape as Shape.Coach].length)

const PAINT = /* glsl */ `
  float w = fwidth(vAt.x) + fwidth(vAt.y) + fwidth(vAt.z);
  float sides = smoothstep(.55, .75, abs(vFace.y)), ends = smoothstep(.45, .7, abs(vFace.x)) , up = smoothstep(.45, .75, vFace.z);
  int kind = int(vLook.x + .5); int coat = int(vLook.y + .5); float cabs = vLook.z, len = vLook.w, seed = fract(vSeed * 7.31);
  vec3 body = texelFetch(uCoats, ivec2(0, coat), 0).rgb, accent = texelFetch(uCoats, ivec2(1, coat), 0).rgb, band = texelFetch(uCoats, ivec2(2, coat), 0).rgb, roof = texelFetch(uCoats, ivec2(3, coat), 0).rgb;
  float x = vAt.x, z = vAt.z, tail = abs(x) - len * .5, glass = 0., lamp = 0.;
  vec3 paint = body;
  bool front = x > 0. && (cabs == 1. || cabs == 3.), back = x < 0. && (cabs == 2. || cabs == 3.);
  // the shell of a turned rear car has its cab in front, see fill()
  bool cab = front || back;
  if (vPart < .5) {
    float pitch = kind == 4 ? 1.5 : kind == 3 ? 1.6 : 2.0, frames = stripe(x, pitch, .12);
    float doorAt = kind == 3 ? 0. : kind == 4 ? .33 : .3, door = span(abs(x), len * doorAt - .72, len * doorAt + .72);
    if (kind == 4) door = max(door, span(x, -.8, .7)) * step(0., -vFace.y);
    if (kind == 1) {
      float decks = max(span(z, .95, 1.72), span(z, 2.72, 3.42));
      float open = 1. - smoothstep(len * .5 - 3.1, len * .5 - 3., abs(x)) * (1. - float(!cab));
      glass = sides * decks * open * frames * (1. - door * step(z, 2.3));
      paint = mix(paint, accent, sides * span(z, 1.98, 2.36) * .9);
      paint = mix(paint, accent, sides * door * span(z, .5, 2.4));
      glass = max(glass, sides * door * span(z, 1.35, 2.15) * (1. - span(abs(abs(x) - len * doorAt), -.05, .05)));
    } else if (kind == 2) {
      glass = sides * span(z, 2.0, 2.75) * span(tail, -2.5, -1.7);
      paint = mix(paint, vec3(.16), sides * span(z, 1.2, 2.9) * span(tail, -len, -4.6) * stripe(x, .32, .5) * .35);
      paint = mix(paint, vec3(.88), sides * span(z, 1.0, 1.14));
    } else if (kind == 5) {
      float decks = max(span(z, 2.4, 3.6), span(z, 5., 6.1));
      glass = sides * decks * stripe(x, 1.7, .22) + ends * decks * stripe(vAt.y, 1.3, .22);
      paint = mix(paint, accent, step(z, 1.1) * (1. - up));
      paint = mix(paint, vec3(.62, .47, .31), up * step(z, 2.2));
    } else if (kind == 6) {
      glass = (1. - up) * span(z, .75, 1.85) * max(sides * span(abs(x), -1., 1.05), ends);
    } else {
      float low = kind == 3 || kind == 4 || kind == 7 ? 1.05 : 1.45, high = kind == 3 || kind == 4 || kind == 7 ? 2.45 : 2.62, end = kind == 4 ? .3 : 3.1;
      float open = cab ? 1. - smoothstep(len * .5 - end, len * .5 - end + .1, abs(x)) : 1.;
      paint = mix(paint, band, sides * span(z, low - .12, high + .12) * open);
      glass = sides * span(z, low, high) * open * frames;
      paint = mix(paint, accent, sides * door * span(z, .45, high + .3));
      glass = mix(glass, sides * door * span(z, 1.25, high - .1) * (1. - span(abs(abs(x) - len * doorAt), -.04, .04)), sides * door);
    }
    if (cab && kind != 5 && kind != 6) {
      float top = kind == 1 ? 3.5 : kind == 2 ? 2.95 : kind == 0 ? 2.92 : 2.75, sill = kind == 1 ? 2.05 : kind == 2 ? 2.0 : kind == 0 ? 1.62 : 1.15;
      float reach = kind == 4 ? .3 : kind == 2 ? 1.3 : 2.5, nose = smoothstep(-reach, -reach + .12, tail) * smoothstep(.2, .32, abs(vFace.x));
      glass = max(glass, nose * span(z, sill, top) * (1. - up * .6));
      paint = mix(paint, accent, nose * span(z, .4, sill - .25) * float(kind == 0 || kind == 3) * .9);
      vec2 l = vec2(abs(vAt.y) - (kind == 4 ? .9 : .78), z - (kind == 4 ? .85 : kind == 2 ? 1.35 : 1.12));
      lamp = ends * (1. - smoothstep(.09, .13 + w, length(l * vec2(.7, 1.))));
    }
    if (kind < 5 || kind == 7) paint = mix(paint, roof, up * smoothstep(kind == 1 ? 3.7 : 2.95, kind == 1 ? 3.9 : 3.15, z));
    paint = mix(paint, paint * .45, (1. - up) * (1. - smoothstep(.42, .62, z)) * float(kind < 5));
  } else paint = vPart < 1.5 ? vec3(.09, .095, .1) : vec3(.34, .35, .36);
  diffuseColor.rgb = mix(paint, vec3(.025, .032, .04), glass);
  bool leading = front && !vTurned || back && vTurned;
  vec3 light = vec3(1., .84, .6) * glass * uNight * (kind == 2 ? .25 : 1.15) * (.75 + .25 * seed);
  light += lamp * (leading ? vec3(1., .97, .88) * 3.2 : vec3(1., .04, .02) * 1.8) * (.35 + .65 * uNight);
`

/** Beyond this many metres a car is smaller than a point, and dots stand for the vehicles. */
const SIGHT = 5000
/** Up to here vehicles show every detail, and up to there their real shape with fewer. Boats have open water around them. */
const FINE = 190, REAL = 1500

export class Cars {
  readonly group = new THREE.Group()
  private models = new Map<number, THREE.InstancedMesh>()
  private paint: THREE.MeshStandardMaterial
  private ghost: THREE.MeshBasicMaterial
  private hidden: THREE.InstancedMesh
  private units: Units
  /** `reach`: share of the usual distances for detail, less on phones. */
  constructor(light: Daylight, private reach = 1) {
    this.units = new Units(light.night)
    this.group.add(this.units.group)
    const coats = new THREE.DataTexture(new Float32Array(COATS.flatMap((l) => [l.body, l.accent, l.band, l.roof].flatMap((c) => [...new THREE.Color(c).toArray(), 1]))), 4, COATS.length, THREE.RGBAFormat, THREE.FloatType)
    coats.needsUpdate = true
    this.paint = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.08, envMapIntensity: 0.9 })
    this.paint.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uCoats: { value: coats }, uNight: light.night })
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float part; attribute vec4 look; attribute vec2 extra; varying vec3 vAt, vFace; flat varying vec4 vLook; varying float vPart, vSeed; flat varying int vTurnedFlag;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position * vec3(extra.x, 1., 1.); vFace = normal; vLook = look; vPart = part; vSeed = extra.y; vTurnedFlag = look.z < 0. ? 1 : 0; vLook.z = abs(look.z);')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform highp sampler2D uCoats; uniform float uNight;
        varying vec3 vAt, vFace; flat varying vec4 vLook; varying float vPart, vSeed; flat varying int vTurnedFlag;
        float span(float v, float a, float b) { float e = fwidth(v) * .7 + .008; return smoothstep(a - e, a + e, v) * (1. - smoothstep(b - e, b + e, v)); }
        // 1 between posts that stand every "pitch" metres and take up "share" of it; the average where they are too fine to see
        float stripe(float v, float pitch, float share) { float e = fwidth(v) / pitch, f = abs(fract(v / pitch) - .5) * 2.; return mix(1. - smoothstep(1. - share - e * 2., 1. - share + e * 2., f), 1. - share, smoothstep(.25, .6, e)); }`)
        .replace('#include <color_fragment>', `bool vTurned = vTurnedFlag == 1;\n${PAINT}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .12, glass); if (vPart > .5) roughnessFactor = .8;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += light;')
    }
    // trains in tunnels shine faintly through the ground
    this.ghost = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.34, depthTest: false, depthWrite: false, toneMapped: false, fog: false })
    this.hidden = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 2.4, 2.6).translate(0, 0, 2), this.ghost, 256)
    this.hidden.frustumCulled = false; this.hidden.renderOrder = 20; this.hidden.count = 0
    this.group.add(this.hidden)
  }

  private model(id: number, need: number) {
    let m = this.models.get(id)
    if (m && m.instanceMatrix.count >= need) return m
    const room = Math.max(32, need * 2, (m?.instanceMatrix.count ?? 0) * 2), shape = id >> 2, ends = id & 3
    const base = m?.geometry ?? (shape === Shape.Boat ? boat() : shape === Shape.Cabin ? cabin() : shell(PLANS[shape as Shape.Coach], (ends & 1) === 1, (ends & 2) === 2))
    const geometry = m ? base.clone() : base
    geometry.setAttribute('look', new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage))
    geometry.setAttribute('extra', new THREE.InstancedBufferAttribute(new Float32Array(room * 2), 2).setUsage(THREE.DynamicDrawUsage))
    if (m) { this.group.remove(m); m.geometry.dispose(); m.dispose() }
    m = new THREE.InstancedMesh(geometry, this.paint, room)
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.count = 0
    this.models.set(id, m); this.group.add(m)
    return m
  }

  private tally = new Map<number, number>()
  private m = new THREE.Matrix4()
  private p = new THREE.Vector3(); private x = new THREE.Vector3(); private y = new THREE.Vector3(); private z = new THREE.Vector3()

  /**
   * Sets every car to its place at a moment between the two of the frame. Seen from the cab of a vehicle, that vehicle is left
   * out, and others in tunnels look as they do outside.
   */
  fill(f: SceneFrame, share: number, eye: THREE.Vector3, ghostColour: (group: number) => string, cab = 0) {
    const d = f.data, need = new Map<number, number>()
    const cabs = (o: number) => { const { nose, tail } = DESIGNS[d[o + 18]!]!.plan, back = d[o + 19] === 1; return (back ? tail : nose) ? ((back ? nose : tail) ? 3 : 1) : (back ? nose : tail) ? 2 : 0 }
    for (let i = 0; i < f.count; i++) { const id = modelOf(d[i * STRIDE3 + 13]!, cabs(i * STRIDE3)); need.set(id, (need.get(id) ?? 0) + 1) }
    for (const [id, n] of need) this.model(id, n)
    this.tally.clear(); this.units.begin()
    let under = 0
    const { m, p, x, y, z } = this, up = new THREE.Vector3(0, 0, 1), colour = new THREE.Color()
    for (let i = 0; i < f.count; i++) {
      const o = i * STRIDE3, at = (k: number) => d[o + k]! + (d[o + k + 6]! - d[o + k]!) * share, hidden = d[o + 16]! > 0 && !cab, shape = d[o + 13]!, ends = cabs(o), length = d[o + 12]!, design = d[o + 18]!, back = d[o + 19] === 1, coat = d[o + 14]!, plan = DESIGNS[design]!.plan
      p.set((at(0) + at(3)) / 2, (at(1) + at(4)) / 2, (at(2) + at(5)) / 2)
      const away = p.distanceTo(eye)
      if (away > SIGHT || f.keys[i] === cab) continue
      x.set(at(0) - at(3), at(1) - at(4), at(2) - at(5))
      if (x.lengthSq() < 1e-6) x.set(1, 0, 0)
      x.normalize()
      const incline = shape === Shape.Slope && !plan.rigid
      if (shape === Shape.Cabin || shape === Shape.Boat) { x.z = 0; x.normalize() }
      {
        // the middle of the car lies where its measurements say, not half way between its bogies
        const [a, b] = pivots({ design, turned: back })
        p.addScaledVector(x, -(a + b) / 2)
        if (!hidden && away < (shape === Shape.Boat ? 2.5 : 1) * REAL * this.reach) {
          const ahead = d[o + 15]! & 1 ? Lit.White : Lit.Off, behind = d[o + 15]! & 2 ? Lit.Red : Lit.Off
          this.axis.copy(x); if (back) this.axis.negate()
          y.crossVectors(up, this.axis).normalize(); z.crossVectors(this.axis, y); if (incline) z.copy(up); m.makeBasis(this.axis, y, z); m.setPosition(p)
          if (this.units.add(design, away < FINE * this.reach + plan.length / 2, m, back ? behind + 3 * ahead : ahead + 3 * behind, (f.keys[i]! % 97) / 97)) continue
        }
      }
      // a car with its cab at the rear is the same model turned around
      const turned = ends === 2 && shape !== Shape.Loco && shape !== Shape.Bus && shape !== Shape.Slope && shape !== Shape.Boat && shape !== Shape.Cabin
      if (turned) x.negate()
      if (shape === Shape.Slope) { x.z = 0; x.normalize() }
      y.crossVectors(up, x).normalize(); z.crossVectors(x, y)
      const s = length / nominal(shape), wide = plan.gauge && shape < Shape.Tram && shape !== Shape.Double ? 0.93 : 1
      m.makeBasis(x, y, z); m.scale(this.tmp.set(s, wide, wide)); m.setPosition(p)
      if (hidden) {
        if (under < this.hidden.instanceMatrix.count) { m.scale(this.tmp.set(nominal(shape), 1, 1)); this.hidden.setMatrixAt(under, m); this.hidden.setColorAt(under++, colour.set(ghostColour(d[o + 17]!))) }
        continue
      }
      const id = modelOf(shape, ends), mesh = this.models.get(id)!, k = this.tally.get(id) ?? 0
      this.tally.set(id, k + 1)
      mesh.setMatrixAt(k, m)
      mesh.geometry.attributes.look!.setXYZW(k, shape, coat, shape === Shape.Loco || shape === Shape.Bus || shape === Shape.Slope ? 3 : turned ? -1 : ends, length)
      mesh.geometry.attributes.extra!.setXY(k, s, (f.keys[i]! % 97) / 97)
    }
    for (const [id, mesh] of this.models) {
      mesh.count = this.tally.get(id) ?? 0
      if (!mesh.count) continue
      mesh.instanceMatrix.needsUpdate = true; mesh.geometry.attributes.look!.needsUpdate = true; mesh.geometry.attributes.extra!.needsUpdate = true
    }
    this.units.end()
    this.hidden.count = under
    if (under) { this.hidden.instanceMatrix.needsUpdate = true; this.hidden.instanceColor!.needsUpdate = true }
  }
  private tmp = new THREE.Vector3(); private axis = new THREE.Vector3()

  dispose() { this.units.dispose(); for (const m of this.models.values()) { m.geometry.dispose(); m.dispose() } this.paint.dispose(); this.ghost.dispose(); this.hidden.geometry.dispose(); this.hidden.dispose() }
}
