// Light, sky and surfaces of the 3D view.
import * as THREE from 'three'

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0]

/**
 * Draws the terrain as if it lay slightly lower, in depth only. Its mesh gets coarser with distance while the
 * tracks are surveyed to the centimetre, so without this the ground would swallow ballast and platforms.
 */
const LOWER = `#include <project_vertex>
  { float away = max(length(mvPosition.xyz), 1.), above = dot(mat3(viewMatrix) * vec3(0., 0., 1.), -mvPosition.xyz), most = .03 + 15. / away;
    vec4 moved = projectionMatrix * vec4(mvPosition.xyz * (1. + (above > .01 ? min((.6 + away * .004) / above, most) : most)), 1.);
    gl_Position.z = moved.z / moved.w * gl_Position.w; }`

const mix3 = (t: number, stops: [number, string][]) => {
  let i = 0
  while (i < stops.length - 2 && t > stops[i + 1]![0]) i++
  const [a, ca] = stops[i]!, [b, cb] = stops[i + 1]!
  return new THREE.Color(ca).lerp(new THREE.Color(cb), Math.min(1, Math.max(0, (t - a) / (b - a))))
}

/** 0 by day, 1 at night; shared by all surfaces. */
export const NIGHT = { value: 0 }
/** Headlight of the vehicle in whose cab the camera sits: its direction as seen by the camera, and how bright it is. */
export const BEAM = { value: new THREE.Vector4(0, 0, -1, 0) }
const LIT = 'uBeam.w * smoothstep(.93, .995, dot(normalize(-vViewPosition), uBeam.xyz)) * exp(-length(vViewPosition) / 75.)'
/** Lamps at stations and along yards: the surface shows faintly at night, as if lit from above. `cave` keeps out the sun. */
function lamplit<T extends THREE.MeshStandardMaterial>(m: T, share: number, more?: (s: Shader) => void, cave = false): T {
  m.onBeforeCompile = (s) => {
    more?.(s)
    s.uniforms.uNight = NIGHT; s.uniforms.uBeam = BEAM
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; uniform vec4 uBeam;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1., .82, .6) * uNight * ${share.toFixed(3)} + diffuseColor.rgb * vec3(1., .95, .86) * ${LIT} * 1.1;`)
    if (cave) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = diffuseColor.rgb * vec3(.07, .066, .06) + totalEmissiveRadiance;\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => `lamplit ${share} ${cave} ${more ?? ''}`
  return m
}

/** Sun, sky, haze and reflections for the height and direction of the sun. */
export class Daylight {
  readonly night = NIGHT
  /** Share of windows with light behind them. */
  readonly awake = { value: 0.4 }
  readonly sun = new THREE.DirectionalLight(0xffffff, 3)
  private fill = new THREE.HemisphereLight(0xffffff, 0x80796a, 1)
  private uniforms = { zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, sunAt: { value: new THREE.Vector3(0, 0, 1) }, night: this.night }
  private dome: THREE.Mesh
  private mirror: THREE.PMREMGenerator
  private reflected?: THREE.WebGLRenderTarget
  private last = NaN
  readonly fog = new THREE.FogExp2(0xffffff, 0.00006)
  private toSun = new THREE.Vector3(0, 0, 1)

  constructor(private scene: THREE.Scene, renderer: THREE.WebGLRenderer, shadows: boolean) {
    const paint = new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 at; void main() { at = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.); gl_Position = p; }',
      fragmentShader: `varying vec3 at; uniform vec3 zenith, horizon, glow, sunAt; uniform float night;
        float grain(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        void main() {
          vec3 d = normalize(at); float h = max(d.z, 0.), toward = max(dot(d, sunAt), 0.);
          vec3 c = mix(horizon, zenith, pow(h, .5));
          c += glow * (pow(toward, 5.) * .45 * exp(-h * 3.5) + pow(toward, 60.) * .35);
          c += vec3(1., .96, .88) * smoothstep(.99985, .99995, toward) * 12. * step(0., d.z) * (1. - night);
          vec3 cell = floor(d * 210.); float star = grain(cell); c += vec3(.8, .87, 1.) * step(.9985, star) * smoothstep(.45, .1, length(fract(d * 210.) - .5)) * night * smoothstep(.02, .3, d.z);
          // where the ground has not arrived yet
          c = mix(c, horizon * vec3(.40, .45, .34), smoothstep(0., .1, -d.z));
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24).rotateX(Math.PI / 2), paint)
    this.dome.frustumCulled = false; this.dome.renderOrder = -100
    this.mirror = new THREE.PMREMGenerator(renderer)
    this.sun.castShadow = shadows
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.12
    scene.fog = this.fog
    scene.add(this.dome, this.sun, this.sun.target, this.fill)
  }

  /** @param height of the sun in degrees  @param direction clockwise from north  @param hour of the day */
  set(height: number, direction: number, hour: number) {
    this.awake.value = hour < 5 ? 0.05 : hour < 7 ? 0.05 + (hour - 5) * 0.16 : hour < 21.5 ? 0.42 : Math.max(0.06, 0.42 - (hour - 21.5) * 0.15)
    const a = (Math.max(height, -20) * Math.PI) / 180, b = (direction * Math.PI) / 180
    this.toSun.set(Math.cos(a) * Math.sin(b), Math.cos(a) * Math.cos(b), Math.sin(a))
    if (Math.abs(height - this.last) < 0.4) return
    this.last = height
    const u = this.uniforms
    this.night.value = THREE.MathUtils.smoothstep(-height, -1, 8)
    u.zenith.value.copy(mix3(height, [[-14, '#0a1322'], [-6, '#182a49'], [0, '#3a5f8f'], [10, '#3f79b8'], [40, '#2f6fb6']]))
    u.horizon.value.copy(mix3(height, [[-14, '#1c2636'], [-6, '#46506b'], [-1, '#c99a7c'], [4, '#dcc9b4'], [14, '#cbdbe6'], [40, '#bfd6e8']]))
    u.glow.value.copy(mix3(height, [[-12, '#000000'], [-5, '#7a3418'], [1, '#ff8a3c'], [12, '#ffd9a0'], [40, '#fff1d6']]))
    u.sunAt.value.copy(this.toSun)
    this.fog.color.copy(u.horizon.value).lerp(u.zenith.value, 0.12)
    // below the horizon the "sun" is a weak moon from the south
    const up = height > -2
    this.sun.color.copy(up ? mix3(height, [[-2, '#ff7a3a'], [3, '#ffb27a'], [12, '#ffe6c8'], [35, '#fff6ea']]) : new THREE.Color('#9fb4dc'))
    this.full.sun = up ? THREE.MathUtils.smoothstep(height, -2, 14) * 3.5 + 0.05 : 0.75
    if (!up) this.toSun.set(-0.35, -0.6, 0.72)
    this.full.fill = THREE.MathUtils.lerp(0.6, 1.0, THREE.MathUtils.smoothstep(height, -9, 12))
    this.fill.color.copy(u.zenith.value).lerp(new THREE.Color('#fff6ea'), 0.86 - 0.5 * this.night.value)
    const stage = new THREE.Scene(), dome = this.dome
    this.scene.remove(dome); stage.add(dome)
    const fresh = this.mirror.fromScene(stage, 0, 1, 1000)
    this.reflected?.dispose(); this.reflected = fresh
    this.scene.environment = fresh.texture
    this.full.mirror = THREE.MathUtils.lerp(0.25, 0.55, 1 - this.night.value)
    this.dim(this.shade)
    this.scene.add(dome)
  }

  /** In a tunnel, or on the way out, what the sky lights is dim. */
  dim(share: number) {
    this.shade = share
    this.sun.intensity = this.full.sun * (1 - share); this.fill.intensity = this.full.fill * (1 - 0.85 * share); this.scene.environmentIntensity = this.full.mirror * (1 - 0.8 * share)
  }
  private shade = 0
  private full = { sun: 3, fill: 1, mirror: 0.55 }

  /** Shadows cover the surroundings of the point looked at. */
  aim(target: THREE.Vector3, distance: number) {
    const reach = Math.min(900, Math.max(90, distance * 0.9)), s = this.sun.shadow, c = s.camera
    this.sun.target.position.copy(target)
    this.sun.position.copy(target).addScaledVector(this.toSun, 2500)
    if (Math.abs(c.right - reach) > reach * 0.1) { c.left = c.bottom = -reach; c.right = c.top = reach; c.near = 800; c.far = 4200; c.updateProjectionMatrix() }
    this.fog.density = 0.000035 + 0.00004 * Math.exp(-distance / 9000)
  }

  dispose() { this.reflected?.dispose(); this.mirror.dispose(); this.dome.geometry.dispose(); (this.dome.material as THREE.Material).dispose(); this.sun.dispose(); this.fill.dispose() }
}

const HASH = 'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }'

/**
 * Where the ground and buildings are left out so that the line ahead stays free, up to eight pieces of it: start and
 * direction; height, slope, bend and length; width to the left and right, lowest and highest point above the rail.
 */
export const CUT = Array.from({ length: 24 }, () => new THREE.Vector4()), CUTS = { value: 0 }
const cutting = (s: Shader) => {
  s.uniforms.uCut = { value: CUT }; s.uniforms.uCuts = CUTS
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n#ifdef CUTTING\nvarying highp vec3 vSpot;\n#endif').replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef CUTTING\nvSpot = (modelMatrix * vec4(transformed, 1.)).xyz;\n#endif')
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#ifdef CUTTING\nvarying highp vec3 vSpot; uniform highp vec4 uCut[24]; uniform int uCuts;\n#endif').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
    #ifdef CUTTING
    for (int i = 0; i < uCuts; i++) {
      highp vec4 a = uCut[3 * i], b = uCut[3 * i + 1], c = uCut[3 * i + 2]; highp vec2 from = vSpot.xy - a.xy; highp float u = dot(from, a.zw);
      if (u < 0. || u > b.w) continue;
      highp float side = dot(from, vec2(a.w, -a.z)) - b.z * u * (b.w - u), high = vSpot.z - b.x - b.y * u;
      if (side > -c.x && side < c.y && high > c.z && high < c.w) discard;
    }
    #endif`)
}
/** Switches the cutting on or off for a material: only the cab needs it. */
export function cuts(m: THREE.Material, on: boolean) {
  if (!!m.defines?.CUTTING === on) return
  m.defines ??= {}
  if (on) m.defines.CUTTING = 1; else delete m.defines.CUTTING
  m.needsUpdate = true
}

/** The aerial photo already contains light and shade, so by day it is lit only partly by our own sun. */
export function photo(m: THREE.Material, light: Daylight) {
  const before = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r)
    cutting(s)
    s.uniforms.uNight = light.night; s.uniforms.uBeam = BEAM
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', LOWER)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; uniform vec4 uBeam;').replace('#include <opaque_fragment>', `
      { vec3 seen = pow(diffuseColor.rgb, vec3(.88)) * 1.18; float hue = max(max(seen.r, seen.g), seen.b), grey = 1. - smoothstep(.05, .22, (hue - min(min(seen.r, seen.g), seen.b)) / max(hue, .02));
        outgoingLight = mix(outgoingLight * mix(1.35, 1., uNight), seen, .5 * (1. - uNight)) + seen * vec3(1., .68, .38) * grey * uNight * .13 + seen * vec3(1., .95, .86) * ${LIT} * .8; }
      #include <opaque_fragment>`)
  }
}

const KINDS: [RegExp, number][] = [[/Offenes|Flugdach|Verbindung|Im Bau/, 1], [/Hochhaus/, 2], [/Sakral|Kapelle|Kirche/, 3], [/kamin|turm|Turm|tank|Mauer/, 4], [/Treibhaus/, 5]]
interface Records { count: number; getDataFromId(id: number): Record<string, unknown> | null }

/** Tells the material about each building: a number of its own, where its ground is, what it is and how high. */
export function describe(g: THREE.BufferGeometry, records: Records | null) {
  const at = g.attributes.position!, of = g.attributes._batchid, n = at.count, out = new Float32Array(n * 4), tops = new Map<number, number>(), facts = new Map<number, number[]>()
  for (let i = 0; i < n; i++) { const id = of ? of.getX(i) : 0; tops.set(id, Math.max(tops.get(id) ?? -Infinity, at.getZ(i))) }
  for (const [id, top] of tops) {
    const r = records && id < records.count ? records.getDataFromId(id) : null, high = Number(r?.DACH_MAX) - Number(r?.GELAENDEPUNKT) || 9, name = String(r?.OBJEKTART ?? '')
    facts.set(id, [((Number(r?.EGID) || id * 7919 + n) * 0.6180339887) % 1, top - high, KINDS.find(([k]) => k.test(name))?.[1] ?? 0, high])
  }
  for (let i = 0; i < n; i++) out.set(facts.get(of ? of.getX(i) : 0)!, i * 4)
  g.setAttribute('house', new THREE.BufferAttribute(out, 4))
}

/** Walls with windows and roofs with tiles, painted from position, direction and record: the source has no pictures. */
export function houses(light: Daylight) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: 0.6 })
  m.onBeforeCompile = (s) => {
    cutting(s)
    s.uniforms.uNight = light.night; s.uniforms.uAwake = light.awake
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 house; varying vec3 vPlace, vFace; flat varying vec4 vHouse;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position; vFace = normal; vHouse = house;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vPlace, vFace; flat varying vec4 vHouse; uniform float uNight, uAwake;
        ${HASH}
        float box(vec2 f, vec2 a, vec2 b, vec2 e) { vec2 s = smoothstep(a - e, a + e, f) * (1. - smoothstep(b - e, b + e, f)); return s.x * s.y; }`)
      .replace('#include <color_fragment>', `
        vec3 face = normalize(vFace); int kind = int(vHouse.z + .5);
        float seed = vHouse.x, r1 = fract(seed * 17.3), r2 = fract(seed * 53.7), r3 = fract(seed * 131.1), glass = 0., lit = 0.;
        vec3 warmth = vec3(1., .74, .44);
        if (abs(face.z) < .35) {
          vec3 plaster = r1 < .3 ? vec3(.60, .57, .50) : r1 < .5 ? vec3(.50, .50, .48) : r1 < .68 ? vec3(.58, .49, .35) : r1 < .8 ? vec3(.44, .43, .37) : r1 < .9 ? vec3(.55, .43, .36) : vec3(.66, .65, .62);
          plaster *= .92 + .16 * r2;
          if (kind == 2) plaster = mix(vec3(.42, .43, .44), vec3(.55, .55, .53), r2);
          if (kind == 3) plaster = mix(vec3(.60, .57, .48), vec3(.48, .47, .39), r2);
          if (kind == 1 || kind == 4) plaster = vec3(.42, .43, .43);
          float high = vPlace.z - vHouse.y;
          plaster *= mix(.8, 1., smoothstep(-.4, .7, high)) * (.95 + .1 * noise(vec2(dot(vPlace.xy, vec2(.7, .7)), high * .4)));
          if ((kind == 0 && vHouse.w > 4.2) || kind == 2 || kind == 3) {
            vec2 along = normalize(vec2(-face.y, face.x));
            float storey = kind == 3 ? 7.5 : 2.85 + .45 * r2, pitch = kind == 2 ? 1.9 : kind == 3 ? 4.6 : 2.3 + 1.3 * r3, u = dot(vPlace.xy, along);
            vec2 cell = vec2(u / pitch, high / storey), f = fract(cell), e = fwidth(cell) * .6 + .003;
            float half_ = kind == 2 ? .40 : kind == 3 ? .13 : .17 + .1 * r1;
            float shop = float(kind == 0 && vHouse.w > 13. && r3 > .35) * step(cell.y, 1.);
            vec2 lo = vec2(.5 - half_, .30), hi = vec2(.5 + half_, .80);
            if (shop > .5) { lo = vec2(.07, .06); hi = vec2(.93, .82); }
            float room = step(0., cell.y) * step(high, vHouse.w - .7), pane = box(f, lo, hi, e) * room, frame_ = box(f, lo - vec2(.12 / pitch, .12 / storey), hi + vec2(.12 / pitch, .12 / storey), e) * room;
            float fine = 1. - smoothstep(.3, .8, max(e.x, e.y)), share = (hi.x - lo.x) * (hi.y - lo.y);
            glass = mix(share * room, pane, fine);
            plaster = mix(plaster, kind == 2 ? plaster * .8 : mix(vec3(.72, .71, .68), plaster * .7, step(.6, r2)), (frame_ - pane) * fine * .75);
            float dice = hash(floor(cell) + floor(vec2(seed * 977., dot(face.xy, vec2(3.1, 7.7)))));
            lit = mix(share * uAwake * .8, pane * step(1. - uAwake, dice), fine) * room * (.45 + .55 * fract(dice * 71.)) * (kind == 3 ? .12 : 1.);
            warmth = mix(vec3(1., .66, .34), vec3(1., .88, .70), fract(dice * 37.));
          }
          diffuseColor.rgb = mix(plaster, vec3(.085, .105, .125), glass * .85);
          if (kind == 5) { diffuseColor.rgb = vec3(.34, .42, .42); glass = .5; }
        } else {
          vec3 tiles = r2 < .4 ? vec3(.33, .175, .125) : r2 < .65 ? vec3(.235, .15, .115) : r2 < .85 ? vec3(.17, .155, .15) : vec3(.36, .21, .14);
          vec3 flat_ = mix(vec3(.36, .36, .34), vec3(.26, .27, .27), r3);
          float level_ = smoothstep(.965, .99, abs(face.z));
          vec2 down = normalize(face.xy + 1e-4); float course = dot(vPlace.xy, down) / .36, soft = 1. - smoothstep(.2, .6, fwidth(course));
          diffuseColor.rgb = mix(tiles * (1. - .16 * soft * smoothstep(.55, 1., fract(course))), flat_, level_) * (.86 + .28 * noise(vPlace.xy * .55 + seed * 90.));
          if (kind == 1 || kind == 4) diffuseColor.rgb = vec3(.33, .345, .35) * (.94 + .12 * noise(vPlace.xy * .4));
          if (kind == 2) diffuseColor.rgb = flat_;
          if (kind == 5) { diffuseColor.rgb = vec3(.34, .42, .42); glass = .5; }
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .2, glass);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += warmth * lit * uNight * 1.1 + diffuseColor.rgb * vec3(1., .66, .36) * uNight * .16 * exp(-max(vPlace.z - vHouse.y, 0.) / 7.);')
  }
  return m
}

/** Ballast with sleepers: u runs across the track, v along it, both in metres. In tunnels it lies in the dark. */
export function ballast(cave = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.4 })
  m.defines = { USE_UV: '' }
  return lamplit(m, 0.1, (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HASH}`).replace('#include <color_fragment>', `
      float e = fwidth(vUv.y) / .6, f = abs(fract(vUv.y / .6) - .5) * 2.;
      float sleeper = mix(1. - smoothstep(.42 - e, .42 + e, f), .42, smoothstep(.3, .9, e)) * (1. - smoothstep(1.22, 1.3, abs(vUv.x)));
      float fine = 1. - smoothstep(.02, .12, fwidth(vUv.x));
      vec3 stones = mix(vec3(.37, .345, .32), vec3(.30, .275, .25), noise(vUv * vec2(1.3, .35))) * mix(1., .72 + .56 * hash(floor(vUv * 17.)), fine);
      stones = mix(stones, vec3(.27, .20, .155), (1. - smoothstep(.1, .5, abs(abs(vUv.x) - .75))) * .45);
      diffuseColor.rgb = mix(stones, vec3(.46, .45, .43), sleeper * .8);`)
  }, cave)
}
export const plain = (colour: string, roughness = 0.9, metalness = 0, lamps = 0.06, cave = false) => lamplit(new THREE.MeshStandardMaterial({ color: colour, roughness, metalness, envMapIntensity: 0.6 }), lamps, undefined, cave)
export function platformSurface() {
  const m = new THREE.MeshStandardMaterial({ color: '#8d8c89', roughness: 0.9, envMapIntensity: 0.6 })
  m.defines = { USE_UV: '' }
  return lamplit(m, 0.38, (s) => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93), step(.5, vUv.x));') })
}
