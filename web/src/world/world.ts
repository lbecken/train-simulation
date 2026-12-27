// The 3D view: terrain and buildings from swisstopo, our own tracks, and every vehicle to scale.
// It works anywhere in Switzerland; the origin of the scene moves along, so nothing loses precision.
import * as THREE from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { TilesRenderer } from '3d-tiles-renderer'
import { GLTFExtensionsPlugin, ImageOverlayPlugin, QuantizedMeshPlugin, XYZTilesOverlay } from '3d-tiles-renderer/plugins'
import { sunPosition } from '../clock'
import { ask } from '../engine'
import { actions, label, tag, visibleGroups } from '../map'
import { colourOf } from '../palette'
import { xToLon, yToLat, type Hit } from '../sim'
import * as s from '../store'
import { Stream } from '../stream'
import { Cab } from './cab'
import { Cars } from './cars'
import { between, KX, KY, local, toLocal, toPlace, type Local, type Place } from './geo'
import { ballast, BEAM, cuts, Daylight, describe, houses, photo, plain, platformSurface } from './look'
import type { Mesh, TrackTile } from './rails'
import { STRIDE3, type SceneFrame } from './scene'

const TOPO = 'https://3d.geo.admin.ch'
const PHOTO = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg'
/** The aerial photo covers Switzerland only. Elsewhere a plain tile stands in, instead of a request that fails. */
class Photo extends (XYZTilesOverlay as unknown as new (options: object) => XYZTilesOverlay & { fetch(url: string, options?: RequestInit): Promise<Response> }) {
  private blank = new Promise<Blob>((done) => { const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), g = c.getContext('2d')!; g.fillStyle = '#5d6b57'; g.fillRect(0, 0, 256, 256); c.toBlob((b) => done(b!)) })
  private async empty() { return new Response(await this.blank) }
  fetch(url: string, options?: RequestInit): Promise<Response> {
    const [z, x, y] = url.match(/(\d+)\/(\d+)\/(\d+)\.jpeg/)!.slice(1).map(Number) as [number, number, number], n = 2 ** z, lon = (k: number) => (k / n) * 360 - 180, lat = (k: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * k) / n))) * 180) / Math.PI
    if (z < 7 || lon(x + 1) < 5.9 || lon(x) > 10.55 || lat(y) < 45.75 || lat(y + 1) > 47.85) return this.empty()
    const once = () => super.fetch(url, options).then((r) => { if (r.status >= 500 || r.status === 429) throw new Error(String(r.status)); return r.ok ? r : this.empty() })
    // one more try after a hiccup of the network, then the plain tile
    return once().catch(async (e) => {
      if (options?.signal?.aborted) throw e
      await new Promise((r) => setTimeout(r, 1500))
      return once().catch((e) => { if (options?.signal?.aborted) throw e; return this.empty() })
    })
  }
}
/** Where the origin must move, in metres from it. */
const ROAM = 12000

export interface Start extends Place { distance: number; bearing?: number; tilt?: number }

export class World {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(42, 1, 0.5, 250000)
  private controls: MapControls
  private light: Daylight
  private frame: Local
  private terrain!: TilesRenderer
  private houses!: TilesRenderer
  private globe = new THREE.Group()
  private cars: Cars
  private dots: THREE.Points
  private ropes: THREE.LineSegments
  private stream: Stream<SceneFrame>
  private tracks = new Map<string, { group: THREE.Group; at: Local; near: THREE.Mesh[]; deep: THREE.Mesh[] } | 'loading'>()
  private paints = { bed: ballast(), rail: plain('#8b8078', 0.35, 0.75), concrete: plain('#9d9a93'), platform: platformSurface(), mast: plain('#6f7672', 0.6, 0.4), wire: new THREE.LineBasicMaterial({ color: 0x23282c, transparent: true, opacity: 0.32 }), deepBed: ballast(true), deepRail: plain('#a39a92', 0.35, 0.75, 0.06, true) }
  private cab = new Cab(this.paints.concrete)
  private wall = null as unknown as THREE.Material
  /** Set while the camera sits in a cab. `from` is where it came from, for the way in. */
  private riding: { key: number; begin: number; from: THREE.Vector3; turn: THREE.Quaternion; far: boolean } | null = null
  private mast = mastShape()
  private names: { element: HTMLButtonElement; hit: Hit | null; at: THREE.Vector3 }[] = []
  private flight: { from: THREE.Vector3; to: THREE.Vector3; offset0: THREE.Vector3; offset1: THREE.Vector3; begin: number; time: number } | null = null
  private running = true
  private followed: { key: number; at: THREE.Vector3 } | null = null
  private called: Hit | null | undefined = null
  private jump = false
  private lift = 0
  private touch = matchMedia('(pointer: coarse)').matches
  private watch: ResizeObserver
  private undo: (() => void)[] = []
  private slow = 0
  private ratio: number
  /** Number of pictures drawn and what is loaded; read by the browser tests. */
  readonly state = { pictures: 0, tracks: 0, cars: 0, terrain: 0, houses: 0, failed: 0 }

  constructor(private box: HTMLElement, private base: string, private stations: Hit[], start: Start, height: number, quality: string | null) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, reversedDepthBuffer: true, powerPreference: 'high-performance' })
    this.ratio = Math.min(devicePixelRatio, this.touch ? 1.5 : 2)
    if (quality) this.slow = -Infinity
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.toneMappingExposure = 0.95
    const shadows = !this.touch && quality !== 'low'
    this.renderer.shadowMap.enabled = shadows
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    box.append(this.renderer.domElement)
    this.camera.up.set(0, 0, 1)
    this.frame = local(start.lon, start.lat)
    this.light = new Daylight(this.scene, this.renderer, shadows)
    this.cars = new Cars(this.light, this.touch || quality === 'low' ? 0.45 : 1)
    this.dots = dots()
    this.ropes = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x1b2024 }))
    this.ropes.frustumCulled = false
    this.scene.add(this.globe, this.cars.group, this.dots, this.ropes, this.cab.group)
    this.globe.matrixAutoUpdate = false
    this.openTiles()

    this.controls = new MapControls(this.camera, this.renderer.domElement)
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.12, screenSpacePanning: false, maxPolarAngle: 1.53, minDistance: 14, maxDistance: 40000, zoomToCursor: !this.touch, zoomSpeed: 1.4 })
    const tilt = ((start.tilt ?? 62) * Math.PI) / 180, bearing = ((start.bearing ?? 20) * Math.PI) / 180, offset = new THREE.Vector3(-Math.sin(bearing) * Math.sin(tilt), -Math.cos(bearing) * Math.sin(tilt), Math.cos(tilt)).multiplyScalar(start.distance)
    this.controls.target.set(0, 0, height)
    this.camera.position.copy(this.controls.target).addScaledVector(offset, this.calm() ? 1 : 2.4)
    if (!this.calm()) this.fly(this.controls.target.clone(), offset, 1800)
    this.controls.addEventListener('start', () => { this.flight = null })

    this.stream = new Stream(() => s.run.clock, (from, span) => {
      const at = toPlace(this.frame, this.controls.target.x, this.controls.target.y, this.controls.target.z)
      return ask('scene', { from, to: from + span, origin: { lon: this.frame.lon, lat: this.frame.lat }, centre: { lon: at.lon, lat: at.lat }, reach: this.reach() * 1.3, groups: visibleGroups(), selected: s.vehicle.value?.key ?? -1, ride: s.cab.value && s.vehicle.value ? { key: s.vehicle.value.key, hop: this.cab.known(performance.now(), s.vehicle.value.key) } : undefined })
    }, (f) => { s.tally.value = Array.from(f.tally); this.state.cars = f.count }, 0.04, 2.2, 0.25)

    for (let i = 0; i < (this.touch ? 7 : 14); i++) {
      const element = document.createElement('button'), name = { element, hit: null as Hit | null, at: new THREE.Vector3() }
      element.type = 'button'; element.className = 'place'; element.hidden = true
      element.addEventListener('click', () => { if (name.hit) actions.station(name.hit) })
      this.names.push(name); box.append(element)
    }
    this.listen()
    this.watch = new ResizeObserver(() => this.resize())
    this.watch.observe(box)
    this.resize()
    const slowly = setInterval(() => void this.surroundings(), 400)
    this.undo.push(() => clearInterval(slowly), s.shown.subscribe(() => { this.stream.stale = true }), s.vehicle.subscribe(() => { this.stream.stale = true }), s.cab.subscribe(() => { this.stream.stale = true }))
    void this.surroundings()
    requestAnimationFrame(this.draw)
  }

  private calm() { return matchMedia('(prefers-reduced-motion: reduce)').matches }
  private distance() { return this.camera.position.distanceTo(this.controls.target) }
  /** How far around the point looked at tracks and vehicles are shown. */
  private reach() { return Math.min(this.touch ? 6000 : 10000, Math.max(2600, this.distance() * 2)) }

  private openTiles() {
    const f = this.frame, e = f.east, n = f.north, u = f.up, o = f.origin, d = (a: readonly number[]) => -(a[0]! * o[0] + a[1]! * o[1] + a[2]! * o[2])
    this.globe.matrix.set(e[0], e[1], e[2], d(e), n[0], n[1], n[2], d(n), u[0], u[1], u[2], d(u), 0, 0, 0, 1)
    this.globe.updateMatrixWorld(true)
    if (this.terrain) return
    this.terrain = new TilesRenderer(`${TOPO}/ch.swisstopo.terrain.3d/v1/layer.json`)
    this.terrain.registerPlugin(new QuantizedMeshPlugin({ useRecommendedSettings: true }))
    this.terrain.registerPlugin(new ImageOverlayPlugin({ renderer: this.renderer, overlays: [new Photo({ url: PHOTO, levels: 20, tileDimension: 256, projection: 'EPSG:3857' })] }))
    this.houses = new TilesRenderer(`${TOPO}/ch.swisstopo.swissbuildings3d.3d/v1/tileset.json`)
    const draco = new DRACOLoader()
    this.houses.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }))
    // only buildings near the middle throw shadows: the graphics library must sort out the others
    this.houses.autoDisableRendererCulling = false
    this.houses.errorTarget = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ? 120 : this.touch ? 80 : 40
    const wall = (this.wall = houses(this.light))
    this.terrain.addEventListener('load-model', ({ scene }: { scene: THREE.Object3D }) => {
      this.state.terrain++
      scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.receiveShadow = true; const m = o.material as THREE.MeshStandardMaterial; m.roughness = 1; m.metalness = 0; m.envMapIntensity = 0; photo(m, this.light); cuts(m, !!this.riding) } })
    })
    this.houses.addEventListener('load-model', ({ scene }: { scene: THREE.Object3D }) => {
      this.state.houses++
      scene.traverse((o) => { if (o instanceof THREE.Mesh) { (o.material as THREE.Material).dispose(); o.material = wall; describe(o.geometry as THREE.BufferGeometry, (scene as THREE.Object3D & { batchTable?: Parameters<typeof describe>[1] }).batchTable ?? null); o.castShadow = o.receiveShadow = true } })
    })
    for (const t of [this.terrain, this.houses]) { t.addEventListener('load-error', () => { this.state.failed++; clearTimeout(this.again); this.again = setTimeout(() => { if (this.running) { this.terrain.resetFailedTiles(); this.houses.resetFailedTiles() } }, 6000) }); t.setCamera(this.camera); this.globe.add(t.group) }
    this.undo.push(() => { this.terrain.dispose(); this.houses.dispose(); draco.dispose(); wall.dispose() })
  }

  private resize() {
    const w = this.box.clientWidth || 1, h = this.box.clientHeight || 1
    this.renderer.setPixelRatio(this.ratio)
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    // the panel on the right covers part of the picture: look at the middle of the free part
    const free = innerWidth < 900 ? { x: 0, y: h * 0.2 } : { x: 200, y: 0 }
    this.camera.setViewOffset(w, h, free.x, free.y, w, h)
    this.camera.updateProjectionMatrix()
    for (const t of [this.terrain, this.houses]) t.setResolutionFromRenderer(this.camera, this.renderer)
    ;(this.dots.material as THREE.ShaderMaterial).uniforms.size!.value = 9 * this.ratio
  }

  /** Loads tracks that came near, drops those left behind, and names the stations around. */
  private again: ReturnType<typeof setTimeout> | undefined
  private busy = false
  private round = 0
  private async surroundings() {
    if (this.busy || !this.running) return
    this.busy = true
    try {
      const t = this.controls.target, here = toPlace(this.frame, t.x, t.y, t.z), reach = this.reach(), frame = this.frame
      this.label(here)
      const near = await ask('around', here.lon, here.lat, reach), keep = new Set(await ask('around', here.lon, here.lat, reach * 1.7))
      for (const [key, tile] of this.tracks) if (tile !== 'loading' && !keep.has(key)) { this.drop(key, tile.group) }
      const loading = [...this.tracks.values()].filter((x) => x === 'loading').length
      for (const key of near.filter((k) => !this.tracks.has(k)).slice(0, Math.max(0, 3 - loading))) {
        this.tracks.set(key, 'loading')
        ask('tracks', key).then((tile) => { if (this.running) this.lay(tile) }, () => { this.state.failed++; setTimeout(() => this.tracks.delete(key), 8000) })
      }
      // elevation tiles and the second half of the timetable arrive late, so the ropes are hung anew now and then,
      // and with the clock stopped the vehicles are placed anew
      if (this.round++ % 8 === 0) {
        if (s.run.clock.paused) this.stream.stale = true
        const line = await ask('ropes', { origin: { lon: frame.lon, lat: frame.lat }, centre: { lon: here.lon, lat: here.lat }, reach: Math.min(9000, reach * 1.5) })
        if (frame === this.frame && this.running) { this.ropes.geometry.dispose(); this.ropes.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(line, 3)); this.ropes.visible = line.length > 0 && s.shown.value.cables }
      }
      if (frame === this.frame && Math.hypot(t.x, t.y) > ROAM && !this.flight) this.rebase(here)
    } finally { this.busy = false }
  }

  private lay(tile: TrackTile) {
    const group = new THREE.Group(), at = local(tile.lon, tile.lat)
    const add = (m: Mesh, material: THREE.Material, cast = false) => {
      if (!m.index.length) return
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(m.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3))
      if (m.uv) g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2))
      g.setIndex(new THREE.BufferAttribute(m.index, 1))
      const mesh = new THREE.Mesh(g, material)
      mesh.receiveShadow = true; mesh.castShadow = cast
      group.add(mesh)
      return mesh
    }
    // big meshes are drawn in pieces of 500 m that share their points
    const pieces = (m: Mesh, material: THREE.Material) => {
      const whole = add(m, material), out: THREE.Mesh[] = [], parts = m.parts ?? []
      if (!whole) return out
      group.remove(whole)
      for (let i = 0; i < parts.length; i += 6) {
        const g = new THREE.BufferGeometry()
        for (const [name, a] of Object.entries(whole.geometry.attributes)) g.setAttribute(name, a)
        g.setIndex(whole.geometry.index); g.setDrawRange(parts[i]!, parts[i + 1]!)
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(parts[i + 2], parts[i + 3], parts[i + 4]), parts[i + 5])
        const mesh = new THREE.Mesh(g, material)
        mesh.receiveShadow = true
        out.push(mesh); group.add(mesh)
      }
      return out
    }
    pieces(tile.bed, this.paints.bed)
    const deep = [...pieces(tile.deepBed, this.paints.deepBed), ...pieces(tile.deepRails, this.paints.deepRail)]
    for (const m of deep) { m.receiveShadow = false; m.visible = !!this.riding }
    const fine = new THREE.Group(), near = pieces(tile.rails, this.paints.rail)
    fine.name = 'fine'
    add(tile.concrete, this.paints.concrete, true)
    add(tile.platforms, this.paints.platform, true)
    const n = tile.masts.length / 4
    if (n) {
      const masts = new THREE.InstancedMesh(this.mast, this.paints.mast, n), m = new THREE.Matrix4()
      for (let i = 0; i < n; i++) masts.setMatrixAt(i, m.makeRotationZ(tile.masts[4 * i + 3]!).setPosition(tile.masts[4 * i]!, tile.masts[4 * i + 1]!, tile.masts[4 * i + 2]!))
      masts.castShadow = true; masts.computeBoundingSphere()
      fine.add(masts)
    }
    if (tile.wires.length) fine.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(tile.wires, 3)), this.paints.wire))
    group.add(fine)
    group.matrixAutoUpdate = false
    group.matrix.fromArray(between(at, this.frame))
    this.scene.add(group)
    this.tracks.set(tile.key, { group, at, near, deep })
    this.state.tracks++
    this.stream.stale = true
  }
  private drop(key: string, group: THREE.Group) {
    group.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); else if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) (o.geometry as THREE.BufferGeometry).dispose() })
    this.scene.remove(group); this.tracks.delete(key); void ask('forget', key)
  }

  /** Moves the origin of the scene to where the camera looks. Nothing visible changes. */
  private rebase(to: Place) {
    const next = local(to.lon, to.lat), m = new THREE.Matrix4().fromArray(between(this.frame, next)), turn = new THREE.Quaternion().setFromRotationMatrix(m)
    this.frame = next
    this.openTiles()
    this.controls.target.applyMatrix4(m); this.camera.position.applyMatrix4(m); this.camera.quaternion.premultiply(turn)
    if (this.followed) this.followed.at.applyMatrix4(m)
    for (const tile of this.tracks.values()) if (tile !== 'loading') tile.group.matrix.fromArray(between(tile.at, next))
    if (this.ropes.geometry.attributes.position) this.ropes.geometry.applyMatrix4(m)
    for (const n of this.names) n.at.applyMatrix4(m)
    this.floor = this.level = null; this.round = 0
    this.stream.stale = true
  }

  /** Vehicles computed for an earlier origin are moved over, so that none disappears when the origin moves. */
  private carry(f: SceneFrame) {
    if (f.at.lon === this.frame.lon && f.at.lat === this.frame.lat) return
    const m = new THREE.Matrix4().fromArray(between(local(f.at.lon, f.at.lat), this.frame)), p = new THREE.Vector3()
    for (let i = 0; i < f.count; i++) for (let k = i * STRIDE3; k < i * STRIDE3 + 12; k += 3) p.fromArray(f.data, k).applyMatrix4(m).toArray(f.data, k)
    f.at = { lon: this.frame.lon, lat: this.frame.lat }
  }

  private label(here: Place) {
    // the stop that the selected vehicle comes to next is always named, also if no train calls there
    const next = s.nextCall.value, known = next && this.stations.find((h) => h.name === next.name)
    const near = this.distance() > 16000 ? [] : this.stations.map((hit) => ({ hit, away: Math.hypot((xToLon(hit.x) - here.lon) * KX, (yToLat(hit.y) - here.lat) * KY) })).filter((x) => x.away < Math.max(2500, this.distance() * 2.5) && x.hit.visits > 0)
      .sort((a, b) => b.hit.visits / (300 + b.away) - a.hit.visits / (300 + a.away)).slice(0, this.names.length)
    if (next && !near.some((x) => x.hit === known)) { near.unshift({ hit: known ?? next, away: 0 }); near.length = Math.min(near.length, this.names.length) }
    this.called = known ?? next
    const fresh = near.filter((x) => !this.names.some((n) => n.hit === x.hit)), free = this.names.filter((n) => !near.some((x) => x.hit === n.hit))
    for (const n of free) { n.hit = null; n.element.hidden = true }
    if (!fresh.length) return
    const frame = this.frame
    void ask('heights', Float64Array.from(fresh.flatMap(({ hit }) => [xToLon(hit.x), yToLat(hit.y)]))).then((z) => {
      if (frame !== this.frame) return
      fresh.forEach(({ hit }, i) => { const n = free[i]; if (!n || n.hit || Number.isNaN(z[i])) return; n.hit = hit; n.element.textContent = hit.name; n.at.set(...toLocal(frame, xToLon(hit.x), yToLat(hit.y), z[i]! + 14)) })
    })
  }

  /** Asks for the height of the ground under a point of the scene. */
  private async ground(x: number, y: number) {
    const frame = this.frame, p = toPlace(frame, x, y, 500), h = await ask('ground', p.lon, p.lat)
    return frame !== this.frame || Number.isNaN(h) ? null : toLocal(frame, p.lon, p.lat, h)[2]
  }

  private tmp = new THREE.Vector3()
  private back = new THREE.Matrix4()
  private last = 0
  private checked = 0
  private floor: number | null = null
  private draw = (real: number) => {
    if (!this.running) return
    requestAnimationFrame(this.draw)
    const gap = Math.min(250, real - this.last), { target } = this.controls, clock = s.run.clock
    this.last = real
    this.pace(gap)
    this.stream.tick(real)
    const moment = clock.origin + clock.now() * 1000, sun = sunPosition(moment)
    this.light.set(sun.height, sun.direction, (((moment / 3600000) % 24) + 24) % 24)

    if (this.flight) {
      const f = this.flight, t = Math.min(1, (real - f.begin) / f.time), k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
      target.lerpVectors(f.from, f.to, k)
      this.camera.position.copy(target).add(new THREE.Vector3().lerpVectors(f.offset0, f.offset1, k))
      if (t === 1) this.flight = null
    }
    const frame = this.stream.frame
    if (frame) this.carry(frame)
    const share = this.stream.share(), chosen = s.vehicle.value && frame ? this.spot(frame, s.vehicle.value.key, share) : null
    if (this.ride(frame, chosen, share, real, gap)) { /* the cab says where the camera is */ }
    else if (chosen && s.follow.value) {
      const key = s.vehicle.value!.key
      if (this.followed?.key !== key) {
        this.followed = { key, at: chosen.clone() }
        if (chosen.distanceTo(target) > 6000) { this.jump = true; void this.goTo(toPlace(this.frame, chosen.x, chosen.y, chosen.z), 120).finally(() => { this.jump = false }) }
        else if (this.distance() > 500 || chosen.distanceTo(target) > 200) this.fly(chosen.clone(), this.camera.position.clone().sub(target).setLength(Math.min(120, this.distance())), this.calm() ? 1 : 1500)
      }
      const by = chosen.clone().sub(this.followed.at)
      this.followed.at.copy(chosen)
      if (this.jump) { /* on the way there */ }
      else if (this.flight) { this.flight.from.add(by); this.flight.to.copy(chosen) }
      else { by.addScaledVector(chosen.clone().sub(target).sub(by), Math.min(1, gap / 300)); target.add(by); this.camera.position.add(by) }
    } else this.followed = null

    if (real - this.checked > 120) { this.checked = real; void this.ground(this.camera.position.x, this.camera.position.y).then((z) => { this.floor = z }); void this.ground(target.x, target.y).then((z) => { this.level = z }) }
    if (this.riding) this.lift = 0
    else this.above(gap)

    const distance = this.distance(), close = distance < 2600
    this.camera.near = this.riding ? 0.25 : Math.min(20, distance * 0.02, Math.max(0.4, this.floor === null ? 0 : (this.camera.position.z - this.floor) * 0.15)); this.camera.updateProjectionMatrix()
    this.light.aim(target, this.riding ? 220 : distance)
    for (const tile of this.tracks.values()) if (tile !== 'loading') {
      tile.group.children[tile.group.children.length - 1]!.visible = close
      const eye = this.tmp.copy(this.camera.position).applyMatrix4(this.back.copy(tile.group.matrix).invert())
      for (const m of tile.near) { const b = m.geometry.boundingSphere!; m.visible = b.center.distanceTo(eye) < b.radius + 1100 }
    }
    this.houses.group.visible = distance < 9000
    this.camera.updateMatrixWorld()
    this.terrain.update()
    if (this.houses.group.visible) this.houses.update()
    if (frame) { this.cars.fill(frame, share, this.camera.position, (g) => colourOf(g, s.dark.value), this.riding?.key); if (!this.riding) this.mark(frame, share) }
    this.dots.visible = !this.riding
    this.pin(this.riding ? null : chosen)
    this.renderer.shadowMap.needsUpdate = this.state.pictures % 2 === 0
    this.renderer.render(this.scene, this.camera)
    this.state.pictures++
  }
  private level: number | null = null

  /** Keeps the free camera above the ground. */
  private above(gap: number) {
    const { target } = this.controls
    if (this.level !== null && !this.followed && !this.flight) { const by = (this.level + 2 - target.z) * Math.min(1, gap / 250); target.z += by; this.camera.position.z += by }
    // over a hill the camera is lifted, and it comes down again behind it
    const low = this.camera.position.z - this.lift, want = this.floor === null ? this.lift : Math.max(0, this.floor + 3 - low)
    this.lift += (want - this.lift) * Math.min(1, gap / 200)
    if (this.lift < 0.01) this.lift = 0
    this.camera.position.z = low + this.lift
    this.controls.update()
  }

  /** Puts the camera into the cab of the selected vehicle, if that is wanted and possible. */
  private ride(frame: SceneFrame | null, chosen: THREE.Vector3 | null, share: number, real: number, gap: number) {
    const v = s.vehicle.value, ride = frame?.ride, { target } = this.controls
    const at = s.cab.value && v && ride?.key === v.key ? frame!.keys.indexOf(v.key) : -1, axle = new THREE.Vector3()
    if (at >= 0) ends(frame!, at, share, axle, new THREE.Vector3())
    if (at < 0 || !this.cab.set(ride!, share, this.frame, axle, gap)) {
      // a vehicle that is not out any more ends the ride. Between two stretches of the line the picture stands still for a moment
      if (s.cab.value && v && frame?.gone === v.key) s.cab.value = false
      if (!this.riding) return false
      if (s.cab.value && v?.key === this.riding.key) return true
      this.alight(chosen)
      return false
    }
    const { eye, look, inside } = this.cab
    if (this.riding?.key !== v!.key) {
      this.riding = { key: v!.key, begin: real, from: this.camera.position.clone().sub(eye), turn: this.camera.quaternion.clone(), far: this.calm() || this.camera.position.distanceTo(eye) > 1500 }
      this.flight = null; this.jump = false; this.controls.enabled = false; this.cab.ahead()
      this.show(true)
    }
    const r = this.riding, t = r.far ? 1 : Math.min(1, (real - r.begin) / 1300), k = t * t * (3 - 2 * t)
    this.camera.position.copy(eye).addScaledVector(r.from, 1 - k)
    this.camera.quaternion.slerpQuaternions(r.turn, look, k)
    this.camera.fov = 42 + (this.cab.field - 42) * k
    this.cab.group.visible = k > 0.5
    target.copy(this.cab.target)
    this.light.dim(inside * k)
    // the headlight points ahead, also when the head is turned
    const beam = this.tmp.copy(target).sub(eye).normalize().transformDirection(this.camera.matrixWorldInverse)
    BEAM.value.set(beam.x, beam.y, beam.z, Math.max(this.light.night.value, inside) * k)
    if (real - this.told > 250) { this.told = real; s.cabView.value = { height: this.cab.height, slope: this.cab.slope, turned: this.cab.turned } }
    return true
  }
  private told = 0

  /** Back to the free camera, which draws back from the cab. */
  private alight(chosen: THREE.Vector3 | null) {
    const ahead = this.camera.getWorldDirection(new THREE.Vector3()).setZ(0).normalize(), { target } = this.controls
    this.riding = null; this.controls.enabled = true
    this.show(false); this.light.dim(0); BEAM.value.w = 0; s.cabView.value = null
    this.camera.fov = 42
    target.copy(this.camera.position).addScaledVector(ahead, 30)
    const wanted = new THREE.Vector3(-ahead.x * 90 + ahead.y * 45, -ahead.y * 90 - ahead.x * 45, 55)
    this.followed = chosen && s.follow.value ? { key: s.vehicle.value!.key, at: chosen.clone() } : null
    this.fly((this.followed?.at ?? target).clone(), wanted, this.calm() ? 1 : 1500)
  }
  /** Tunnels, the cut through the ground and the headlight belong to the cab. */
  private show(cab: boolean) {
    this.cab.group.visible = cab
    for (const tile of this.tracks.values()) if (tile !== 'loading') for (const m of tile.deep) m.visible = cab
    this.terrain.forEachLoadedModel((scene) => scene.traverse((o) => { if (o instanceof THREE.Mesh) cuts(o.material as THREE.Material, cab) }))
    cuts(this.wall, cab)
  }

  /** On slow devices the picture gets simpler rather than jerky: first without shadows, then with fewer far buildings, then coarser. */
  private pace(gap: number) {
    this.slow = this.slow * 0.97 + gap * 0.03
    if (this.slow < 40 || this.state.pictures % 60 !== 59) return
    this.slow = 20
    if (this.light.sun.castShadow) this.light.sun.castShadow = false
    else if (this.houses.errorTarget < 80) this.houses.errorTarget = 80
    else if (this.ratio > 0.75) { this.ratio = Math.max(0.75, this.ratio * 0.8); this.resize() }
  }

  private spot(f: SceneFrame, key: number, share: number) {
    const i = f.keys.indexOf(key)
    if (i < 0) return null
    let j = i
    while (j + 1 < f.count && f.keys[j + 1] === key) j++
    return centre(f, (i + j) >> 1, share, new THREE.Vector3())
  }

  /** From far away a train is too thin to see, so a dot in its colour marks it. */
  private mark(f: SceneFrame, share: number) {
    const g = this.dots.geometry, at = g.attributes.position as THREE.BufferAttribute, colour = g.attributes.color as THREE.BufferAttribute, p = new THREE.Vector3(), c = new THREE.Color()
    let n = 0
    for (let i = 0; i < f.count && n < at.count;) {
      let j = i
      while (j + 1 < f.count && f.keys[j + 1] === f.keys[i]) j++
      centre(f, (i + j) >> 1, share, p)
      c.set(colourOf(f.data[i * STRIDE3 + 17]!, s.dark.value))
      at.setXYZ(n, p.x, p.y, p.z + 4); colour.setXYZ(n++, c.r, c.g, c.b)
      i = j + 1
    }
    g.setDrawRange(0, n); at.needsUpdate = colour.needsUpdate = true
  }

  /** Places the labels that are ordinary page elements. */
  private pin(chosen: THREE.Vector3 | null) {
    const w = this.box.clientWidth, h = this.box.clientHeight, p = new THREE.Vector3()
    const taken: [number, number, number][] = []
    const put = (e: HTMLElement, at: THREE.Vector3, wide = 0) => {
      p.copy(at).project(this.camera)
      const x = ((p.x + 1) / 2) * w, y = ((1 - p.y) / 2) * h
      e.hidden = !(Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1 && this.ahead(at)) || (wide > 0 && taken.some(([l, r, t]) => x < r && x + wide > l && Math.abs(y - t) < 27))
      if (e.hidden) return
      e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
      if (wide) taken.push([x, x + wide, y])
    }
    // the next stop and busy stations first: a label that would cover one of theirs is left out
    const rank = (h: Hit) => (h === this.called ? Infinity : h.visits)
    for (const n of this.names) n.element.classList.toggle('next', !!n.hit && n.hit === this.called)
    // from a cab only what comes soon is named, and nothing through the rock
    const shown = (n: { at: THREE.Vector3 }) => !this.riding || (this.cab.inside < 0.5 ? n.at.distanceTo(this.camera.position) < 2500 : n.at.distanceTo(this.camera.position) < 150)
    for (const n of this.names) if (!shown(n)) n.element.hidden = true
    for (const n of this.names.filter((x) => x.hit && shown(x)).sort((a, b) => (rank(b.hit!) > rank(a.hit!) ? 1 : -1))) put(n.element, n.at, n.element.textContent!.length * 7.2 + 18)
    if (tag.element) { if (chosen) put(tag.element, chosen.clone().add(new THREE.Vector3(0, 0, 5))); else tag.element.hidden = true }
  }
  private ahead(at: THREE.Vector3) { return at.clone().sub(this.camera.position).dot(this.camera.getWorldDirection(new THREE.Vector3())) > 1 }

  private nearest(px: number, py: number, reach: number) {
    const f = this.stream.frame
    if (!f) return 0
    this.carry(f)
    const w = this.box.clientWidth, h = this.box.clientHeight, share = this.stream.share(), a = new THREE.Vector3(), b = new THREE.Vector3()
    let best = 0, least = reach
    for (let i = 0; i < f.count; i++) {
      ends(f, i, share, a, b); a.z += 1.8; b.z += 1.8
      if (!this.ahead(a) || !this.ahead(b)) continue
      const thick = (2.2 * h) / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * a.distanceTo(this.camera.position))
      a.project(this.camera); b.project(this.camera)
      const ax = ((a.x + 1) / 2) * w, ay = ((1 - a.y) / 2) * h, dx = ((b.x + 1) / 2) * w - ax, dy = ((1 - b.y) / 2) * h - ay, t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
      const d = Math.max(0, Math.hypot(ax + t * dx - px, ay + t * dy - py) - thick)
      if (d < least) { least = d; best = f.keys[i]! }
    }
    return best
  }

  private listen() {
    const e = this.renderer.domElement
    let down = { x: 0, y: 0, time: 0 }, seen = { x: 0, y: 0 }
    const at = (ev: PointerEvent) => { const r = e.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top } }
    e.addEventListener('pointerdown', (ev) => { down = { ...at(ev), time: performance.now() }; seen = at(ev); if (ev.button === 0 && !ev.ctrlKey && !ev.shiftKey) this.dragging = true })
    e.addEventListener('pointerup', (ev) => {
      this.dragging = false
      const p = at(ev)
      if (ev.button || Math.hypot(p.x - down.x, p.y - down.y) > 6 || performance.now() - down.time > 600) return
      const key = this.nearest(p.x, p.y, this.touch ? 22 : 12)
      if (key && key !== this.riding?.key) actions.vehicle(key)
    })
    e.addEventListener('wheel', (ev) => { if (this.riding) { ev.preventDefault(); this.cab.zoom(1.0012 ** ev.deltaY) } }, { passive: false })
    e.addEventListener('pointermove', (ev) => {
      const p = at(ev)
      if (this.dragging && this.riding) { this.cab.turn(p.x - seen.x, p.y - seen.y, e.clientHeight); seen = p; return }
      if (this.dragging && s.follow.value && Math.hypot(p.x - down.x, p.y - down.y) > 8) s.follow.value = false
      if (ev.pointerType !== 'mouse' || ev.buttons) return
      const key = this.nearest(p.x, p.y, 8)
      e.style.cursor = key ? 'pointer' : ''
      void label(key, p.x, p.y)
    })
    e.addEventListener('pointerleave', () => void label(0, 0, 0))
  }
  private dragging = false

  private fly(to: THREE.Vector3, offset: THREE.Vector3, time: number) { this.flight = { from: this.controls.target.clone(), to, offset0: this.camera.position.clone().sub(this.controls.target), offset1: offset, begin: performance.now(), time } }

  /** Moves to another place, unless the camera rides along: a glide if it is near, else a fresh start above it. */
  async goTo(place: Place, distance = 900) {
    const height = (await ask('enter', this.base, place.lon, place.lat)) + 2, offset = this.camera.position.clone().sub(this.controls.target), wanted = offset.clone().setLength(Math.min(distance, offset.length()))
    const to = new THREE.Vector3(...toLocal(this.frame, place.lon, place.lat, height)), far = to.distanceTo(this.controls.target)
    if (this.riding) { if (s.cab.value) return; this.alight(null) }
    if (far < 6000) return this.fly(to, wanted, this.calm() ? 1 : 1400)
    this.rebase(place)
    this.controls.target.set(0, 0, height); this.level = null
    this.camera.position.copy(this.controls.target).addScaledVector(wanted, 3)
    this.fly(this.controls.target.clone(), wanted, this.calm() ? 1 : 1600)
  }
  /** Looks along the line again. */
  lookAhead() { this.cab.ahead() }
  zoomBy(d: number) { if (this.riding) return this.cab.zoom(2 ** (-d / 3)); const { target } = this.controls; this.fly(target.clone(), this.camera.position.clone().sub(target).multiplyScalar(2 ** -d), 250) }
  /** Where the view is, for going back to the map. */
  where() { const t = this.controls.target, p = toPlace(this.frame, t.x, t.y, t.z), o = this.camera.position.clone().sub(t); return { lon: p.lon, lat: p.lat, distance: o.length(), bearing: (Math.atan2(-o.x, -o.y) * 180) / Math.PI } }
  clockMoved() { this.stream.reset() }

  dispose() {
    this.running = false
    this.watch.disconnect()
    for (const f of this.undo) f()
    for (const [key, tile] of this.tracks) if (tile !== 'loading') this.drop(key, tile.group)
    this.controls.dispose(); this.cars.dispose(); this.cab.dispose(); BEAM.value.w = 0; s.cabView.value = null; this.light.dispose(); this.mast.dispose(); this.dots.geometry.dispose(); this.ropes.geometry.dispose(); (this.ropes.material as THREE.Material).dispose()
    for (const m of [...Object.values(this.paints), this.dots.material as THREE.Material]) m.dispose()
    this.renderer.dispose(); this.renderer.forceContextLoss()
    this.box.replaceChildren()
  }
}

function ends(f: SceneFrame, i: number, share: number, a: THREE.Vector3, b: THREE.Vector3) {
  const d = f.data, o = i * STRIDE3, at = (k: number) => d[o + k]! + (d[o + k + 6]! - d[o + k]!) * share
  a.set(at(0), at(1), at(2)); b.set(at(3), at(4), at(5))
}
function centre(f: SceneFrame, i: number, share: number, out: THREE.Vector3) { const b = new THREE.Vector3(); ends(f, i, share, out, b); return out.add(b).multiplyScalar(0.5) }

/** A steel mast with its bracket. It stands at x = 3.1 beside the track and reaches over it. */
function mastShape() {
  const parts = [new THREE.BoxGeometry(0.22, 0.22, 8.4).translate(3.1, 0, 3.4), new THREE.BoxGeometry(3.3, 0.07, 0.07).translate(1.5, 0, 6.6), new THREE.BoxGeometry(3.2, 0.06, 0.06).rotateY(-0.32).translate(1.6, 0, 6.05)].map((g) => g.toNonIndexed())
  const g = new THREE.BufferGeometry()
  for (const name of ['position', 'normal']) g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap((p) => Array.from(p.attributes[name]!.array)), 3))
  return g
}

function dots() {
  const g = new THREE.BufferGeometry(), n = 3000
  for (const name of ['position', 'color']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage))
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { size: { value: 9 } },
    vertexShader: 'attribute vec3 color; uniform float size; varying vec3 vColor; varying float vShow; void main() { vec3 transformed = position;\n#include <project_vertex>\nvColor = color; vShow = smoothstep(900., 2000., -mvPosition.z); gl_PointSize = size; }',
    fragmentShader: 'varying vec3 vColor; varying float vShow; void main() { float d = length(gl_PointCoord - .5) * 2.; if (d > 1. || vShow < .02) discard; vec3 c = mix(vColor, vec3(1.), smoothstep(.72, .8, d)); gl_FragColor = vec4(c, vShow * (1. - smoothstep(.9, 1., d)));\n#include <colorspace_fragment>\n}',
  })
  const p = new THREE.Points(g, m)
  p.frustumCulled = false; p.renderOrder = 10
  return p
}
