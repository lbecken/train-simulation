// The detailed vehicles near the camera: one mesh per kind of car and level of detail, drawn many times.
import * as THREE from 'three'
import { build } from './build'
import { DESIGNS } from './town'

/** Lamps at an end of a car. */
export const enum Lit { Off, White, Red }

const GLOW = /* glsl */ `
  int stuff = int(vStuff + .5);
  bool pane = stuff == 1, screen = stuff == 5;
  vec3 light = vec3(0.);
  if (pane) {
    // a lit compartment: bright ceiling, darker rows of seats along the lower edge
    float t = clamp((vAt.z - (vAt.z > 2.9 ? 3. : 1.25)) / .9, 0., 1.), seat = smoothstep(.12, .3, abs(fract(vAt.x / .92) - .5)), fade = 1. - smoothstep(.15, .5, fwidth(vAt.x));
    light = vec3(1., .8, .54) * uNight * mix(.62, mix(mix(.2, .5, seat), mix(.62, .9, t), smoothstep(.3, .46, t)), fade) * (.85 + .15 * fract(sin(floor(vAt.x / 3.7) * 12.9 + vState.y * 78.2) * 437.5));
  }
  if (screen) light = vec3(.5, .62, .8) * uNight * .03;
  if (stuff == 6) { vec2 d = abs(fract(vAt.yz * 26.) - .5); float dots = 1. - smoothstep(.3, .42, length(d)), near = 1. - smoothstep(.2, .6, fwidth(vAt.y) * 26.); light = vec3(1., .5, .08) * mix(.35, dots, near) * step(.32, fract(sin(floor(vAt.y * 26. / 4.) * 41.3 + vState.y * 17.) * 91.7)) * (vState.x > .5 ? .9 : 0.); }
  if (stuff == 2) { float lit = vAt.x > 0. ? mod(vState.x, 3.) : floor(vState.x / 3.); bool upper = abs(vAt.y) < .3; if (lit > 1.5) { light = upper ? vec3(0.) : vec3(1., .04, .02) * 1.9; diffuseColor.rgb *= vec3(.5, .08, .06); } else if (lit > .5) light = vec3(1., .97, .88) * (1.4 + 2.4 * uNight); else diffuseColor.rgb *= .75; }
`

export function paint(night: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.04, envMapIntensity: 0.9 })
  m.onBeforeCompile = (s) => {
    s.uniforms.uNight = night
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float stuff; attribute vec2 state; varying float vStuff; flat varying vec2 vState; varying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvStuff = stuff; vState = state; vAt = position;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; varying float vStuff; flat varying vec2 vState; varying vec3 vAt;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${GLOW}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (pane || screen) roughnessFactor = .07; else if (stuff == 4) roughnessFactor = .85; else if (stuff == 3) roughnessFactor = .55;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (stuff == 3) metalnessFactor = .45;')
      // two panes of coated glass send back far more light than one plain surface
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif (pane || screen) material.specularColor = vec3(.13, .145, .16);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += light;')
  }
  return m
}

interface Set { mesh: THREE.InstancedMesh; n: number }

export class Units {
  readonly group = new THREE.Group()
  private shapes = new Map<number, THREE.BufferGeometry>()
  private sets = new Map<number, Set>()
  private material: THREE.MeshStandardMaterial
  private budget = 0
  constructor(night: { value: number }) { this.material = paint(night) }

  /** Building a car takes some milliseconds, so only a few are built for one picture. */
  begin(budget = 12) { this.budget = performance.now() + budget; for (const s of this.sets.values()) s.n = 0 }

  private shape(id: number) {
    let g = this.shapes.get(id)
    if (g || performance.now() > this.budget) return g
    const d = DESIGNS[id >> 1]!
    this.shapes.set(id, (g = build(d.plan, d.livery, (id & 1) === 1)))
    return g
  }

  /** Adds a car to the picture; false when its model is not ready yet. */
  add(design: number, fine: boolean, at: THREE.Matrix4, lit: number, seed: number): boolean {
    let id = design * 2 + (fine ? 1 : 0), shape = this.shape(id)
    if (!shape) shape = this.shapes.get((id ^= 1))
    if (!shape) return false
    let s = this.sets.get(id)
    if (!s || s.n >= s.mesh.instanceMatrix.count) {
      const room = s ? s.mesh.instanceMatrix.count * 2 : 8, mesh = new THREE.InstancedMesh(shape.clone(), this.material, room), state = new THREE.InstancedBufferAttribute(new Float32Array(room * 2), 2).setUsage(THREE.DynamicDrawUsage)
      mesh.geometry.setAttribute('state', state)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true
      if (s) { (mesh.instanceMatrix.array as Float32Array).set(s.mesh.instanceMatrix.array); (state.array as Float32Array).set(s.mesh.geometry.attributes.state!.array); this.drop(s) }
      this.group.add(mesh)
      this.sets.set(id, (s = { mesh, n: s?.n ?? 0 }))
    }
    s.mesh.setMatrixAt(s.n, at); s.mesh.geometry.attributes.state!.setXY(s.n++, lit, seed)
    return true
  }

  end() {
    for (const { mesh, n } of this.sets.values()) {
      mesh.count = n; mesh.visible = n > 0
      if (n) { mesh.instanceMatrix.needsUpdate = true; mesh.geometry.attributes.state!.needsUpdate = true }
    }
  }
  private drop(s: Set) { this.group.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.dispose() }
  dispose() { for (const s of this.sets.values()) this.drop(s); for (const g of this.shapes.values()) g.dispose(); this.material.dispose() }
}
