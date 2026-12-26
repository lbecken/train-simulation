// The map: base style, network, stations, moving vehicles, picking and following.
import { Map as MapLibre, setWorkerUrl, type GeoJSONSource, type LayerSpecification, type MapGeoJSONFeature } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import mapWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { effect } from '@preact/signals'
import { ask } from './engine'
import { VehicleLayer } from './layer'
import { colourOf } from './palette'
import { latToY, lonToX, metresAt, xToLon, yToLat, type Hit } from './sim'
import { baseStyle, ownLayers } from './style'
import * as s from './store'
import { STRIDE, type Frame } from './worker'

setWorkerUrl(new URL(mapWorker, location.href).href)
const SWISS: [[number, number], [number, number]] = [[5.92, 45.8], [10.52, 47.82]]
const DETAIL = 13.4
const empty = { type: 'FeatureCollection' as const, features: [] }
type Points = { type: 'FeatureCollection'; features: { type: 'Feature'; properties: { pack: number; station: number; uic: number; name: string; visits: number }; geometry: { type: 'Point'; coordinates: [number, number] } }[] }

export let map: MapLibre
const layer = new VehicleLayer(() => { layer.share = shareNow() })
/** A flight to a new place is under way. */
let gliding = false
let next: Frame | null = null, asking = false, stale = true, routeFor = 0, seat = 0
export const tag = { element: null as HTMLElement | null }
export const hover = { element: null as HTMLElement | null }

const compact = () => innerWidth < 900
/** Space covered by panels, so that the country and followed trains sit in the free part. */
const padding = () => (compact() ? { top: 90, left: 8, right: 8, bottom: Math.round(innerHeight * 0.38) + 116 } : { top: 40, left: innerWidth > 1500 ? 130 : 40, right: 440, bottom: 120 })
export const showCountry = (animate = true) => map.fitBounds(SWISS, { animate, bearing: 0, pitch: 0 })
export const zoomBy = (d: number) => map.easeTo({ zoom: map.getZoom() + d, duration: 250 })
export const goTo = (p: { x: number; y: number }, zoom: number) => { gliding = true; map.flyTo({ center: [xToLon(p.x), yToLat(p.y)], zoom: Math.max(zoom, map.getZoom()), duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1400 }) }

const points = (hits: Hit[]): Points => ({ type: 'FeatureCollection', features: hits.map((h) => ({ type: 'Feature', properties: { pack: h.pack, station: h.station, uic: h.uic, name: h.name, visits: h.visits }, geometry: { type: 'Point', coordinates: [xToLon(h.x), yToLat(h.y)] } })) })

/** Halts belong to the bus file. Stations that also have trains are already on the map. */
export function addHalts(hits: Hit[], stations: Hit[]) {
  const taken = new Set(stations.map((h) => h.name))
  ;(map.getSource('halts') as GeoJSONSource).setData(points(hits.filter((h) => !taken.has(h.name))))
}

export async function startMap(container: HTMLElement, base: string, stations: Hit[], trains: Uint8Array) {
  const [style, network, border] = await Promise.all([baseStyle(s.dark.value), ask('network', base), fetch(`${base}data/border.json`).then((r) => r.json() as Promise<[number, number][]>)])
  const own = ownLayers(s.dark.value)
  const railway = stations.filter((h) => trains[h.station]), others = stations.filter((h) => !trains[h.station])
  map = new MapLibre({
    container, attributionControl: false, maxPitch: 65, minZoom: 5.5, maxZoom: 18.5, maxBounds: [[2.5, 43.8], [14, 49.6]], fadeDuration: 150, center: [8.22, 46.8], zoom: 7,
    style: {
      ...style,
      sources: { ...style.sources, abroad: { type: 'geojson', tolerance: 0.2, data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-10, 35], [30, 35], [30, 60], [-10, 60], [-10, 35]], border] } } }, network: { type: 'geojson', data: network, tolerance: 0.3 }, route: { type: 'geojson', data: empty, tolerance: 0.2 }, stations: { type: 'geojson', data: points(railway) }, halts: { type: 'geojson', data: points(others) } },
      layers: [...style.layers, ...own.below, ...own.above],
    },
  })
  await new Promise<void>((done) => map.once('style.load', () => done()))
  map.setPadding(padding())
  showCountry(false)
  map.addLayer(layer, own.above[0]!.id)
  layer.dark = s.dark.value
  map.on('move', moved)
  map.on('resize', () => { map.setPadding(padding()); stale = true })
  map.on('dragstart', () => { gliding = false })
  map.on('moveend', () => { gliding = false })
  map.on('dragstart', () => { s.follow.value = false })
  map.on('click', (e) => void pick(e.point.x, e.point.y))
  map.on('mousemove', (e) => void point(e.point.x, e.point.y))
  map.getCanvas().addEventListener('mouseleave', () => hide())

  let first = true
  effect(() => { const dark = s.dark.value; if (!first) void repaint(dark) })
  first = false
  effect(() => { s.shown.value; s.clockState.value; s.busState.value; stale = true })
  effect(() => {
    const v = s.vehicle.value, key = v?.key ?? 0
    if (key === routeFor) return
    routeFor = key; stale = true
    const source = map.getSource('route') as GeoJSONSource
    if (!v) return void source.setData(empty)
    void ask('route', key).then((lines) => {
      if (routeFor !== key) return
      source.setData({ type: 'FeatureCollection', features: lines.map((coordinates) => ({ type: 'Feature', properties: { colour: colourOf(v.group, s.dark.value) }, geometry: { type: 'LineString', coordinates } })) })
    })
  })
  requestAnimationFrame(tick)
}

async function repaint(dark: boolean) {
  const style = await baseStyle(dark), own = ownLayers(dark)
  if (dark !== s.dark.value) return
  layer.dark = dark
  for (const l of [...style.layers, ...own.below, ...own.above] as LayerSpecification[]) for (const [k, v] of Object.entries(l.paint ?? {})) if (map.getLayer(l.id)) map.setPaintProperty(l.id, k as never, v as never)
  routeFor = -1
  s.vehicle.value = s.vehicle.value && { ...s.vehicle.value }
}

function shareNow() {
  const f = layer.frame
  if (!f || f.to <= f.from) return 0
  return Math.min(1.5, Math.max(0, (s.run.clock.now() - f.from) / (f.to - f.from)))
}

let view = { x: 0, y: 0, wide: 1, zoom: 0 }
/** The worker sends vehicles a little beyond the screen. Ask again once the view leaves that margin. */
function moved() {
  const b = map.getBounds().getCenter(), z = map.getZoom()
  if (Math.hypot(lonToX(b.lng) - view.x, latToY(b.lat) - view.y) > view.wide * 0.1 || z < view.zoom - 0.25 || z > view.zoom + 1 || z >= DETAIL !== view.zoom >= DETAIL) stale = true
}

function request(from: number, span: number) {
  const b = map.getBounds(), shown = s.shown.value, groups: boolean[] = []
  for (const l of s.LAYERS) for (const g of l.groups) groups[g] = shown[l.id]
  asking = true
  stale = false
  view = { x: lonToX(b.getCenter().lng), y: latToY(b.getCenter().lat), wide: lonToX(b.getEast()) - lonToX(b.getWest()), zoom: map.getZoom() }
  const asked = seat
  void ask('frame', { from, to: from + span, view: { west: lonToX(b.getWest()), east: lonToX(b.getEast()), north: latToY(b.getNorth()), south: latToY(b.getSouth()) }, detail: map.getZoom() >= DETAIL, groups, selected: s.vehicle.value?.key ?? -1 }).then((f) => {
    asking = false
    if (asked !== seat) return
    s.tally.value = Array.from(f.tally)
    if (layer.frame && f.from > s.run.clock.now()) next = f
    else { layer.setFrame(f); next = null }
    map.triggerRepaint()
  }, () => { asking = false })
}
/** Call after the clock was moved, so that no picture of the old time is shown. */
export function clockMoved() { seat++; next = null; asking = false; stale = true }

let drawn = 0, ticked = 0, pace = 16
function tick(real: number) {
  requestAnimationFrame(tick)
  // slow devices get movement computed further ahead, so that it never runs out between two pictures
  const gap = real - ticked
  ticked = real
  if (gap < 1000) pace = Math.max(gap, pace + (gap - pace) * 0.1) // longer gaps mean the page was hidden
  const clock = s.run.clock, now = clock.now(), f = layer.frame
  if (next && now >= next.from) { layer.setFrame(next); next = null }
  const still = clock.paused && !clock.live, span = still ? 0 : clock.speed * Math.max(0.25, (pace * 3) / 1000, 1 / clock.speed)
  if (!asking) {
    if (stale || !f || now < f.from - 0.5 || (!still && now > f.to + span)) { next = null; request(now, span) }
    else if (!still && !next && now > f.from + (f.to - f.from) * 0.2) request(f.to, span)
  }
  const chosen = s.vehicle.value ? spot(s.vehicle.value.key) : null
  if (chosen && s.follow.value && !gliding && !map.isZooming()) map.jumpTo({ center: [xToLon(chosen.x), yToLat(chosen.y)] })
  if (tag.element) {
    tag.element.hidden = !chosen
    if (chosen) { const p = map.project([xToLon(chosen.x), yToLat(chosen.y)]); tag.element.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)` }
  }
  // Seen from far away vehicles move slowly, so a lower frame rate looks the same and saves power.
  const speed = still ? 0 : (40 * clock.speed * 512 * 2 ** map.getZoom()) / 27.3e6
  if (speed && real - drawn > 1000 / Math.min(60, Math.max(8, speed * 6)) - 4) { drawn = real; map.triggerRepaint() }
}

/** Where a vehicle is drawn at this moment, in mercator units. */
function spot(key: number) {
  const f = layer.frame
  if (!f) return null
  const i = f.keys.indexOf(key)
  if (i < 0) return null
  let j = i
  while (j + 1 < f.count && f.keys[j + 1] === key) j++
  return at(f, (i + j) >> 1, shareNow())
}
const at = (f: Frame, i: number, share: number) => { const o = i * STRIDE, d = f.data; return { x: f.x + d[o]! + (d[o + 2]! - d[o]!) * share, y: f.y + d[o + 1]! + (d[o + 3]! - d[o + 1]!) * share } }

function nearest(px: number, py: number, reach: number) {
  const f = layer.frame
  if (!f) return null
  const p = map.unproject([px, py]), x = lonToX(p.lng), y = latToY(p.lat), size = 1 / (512 * 2 ** map.getZoom()), share = shareNow()
  let best = -1, least = reach
  for (let i = 0; i < f.count; i++) {
    const q = at(f, i, share), half = (f.data[i * STRIDE + 6]! / metresAt(y) / size) * 0.4, d = Math.max(0, Math.hypot(q.x - x, q.y - y) / size - Math.min(half, 60) * (map.getZoom() >= DETAIL ? 1 : 0))
    if (d <= least) { least = d; best = i }
  }
  return best < 0 ? null : { key: f.keys[best]!, distance: least }
}

const stationAt = (px: number, py: number): MapGeoJSONFeature | undefined => map.queryRenderedFeatures([[px - 5, py - 5], [px + 5, py + 5]], { layers: ['station-name', 'station-dot', 'halt-name', 'halt-dot'] })[0]

export const actions = { station: (_h: Hit) => {}, vehicle: (_key: number) => {}, none: () => {} }
async function pick(px: number, py: number) {
  const v = nearest(px, py, 12), f = stationAt(px, py)
  if (v && (!f || v.distance < 5)) return actions.vehicle(v.key)
  if (!f) return
  const [lon, lat] = (f.geometry as unknown as { coordinates: [number, number] }).coordinates, p = f.properties as { pack: number; station: number; uic: number; name: string; visits: number }
  actions.station({ ...p, x: lonToX(lon), y: latToY(lat) })
}

let pointed = 0, busy = false
function hide() { pointed = 0; if (hover.element) hover.element.hidden = true; map.getCanvas().style.cursor = '' }
async function point(px: number, py: number) {
  if (busy || map.isMoving()) return
  const v = nearest(px, py, 10)
  map.getCanvas().style.cursor = v || stationAt(px, py) ? 'pointer' : ''
  if (!v || !hover.element || v.key === s.vehicle.value?.key) { pointed = 0; if (hover.element) hover.element.hidden = true; return }
  hover.element.style.transform = `translate(${px + 14}px,${py + 14}px)`
  if (v.key === pointed) return
  pointed = v.key; busy = true
  const info = await ask('vehicle', v.key, s.run.clock.now()).finally(() => { busy = false })
  if (pointed !== v.key) return
  hover.element.hidden = false
  hover.element.replaceChildren(Object.assign(document.createElement('b'), { textContent: info.line || info.cat }), ` ${info.to}`)
}
