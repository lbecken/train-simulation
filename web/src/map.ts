// The map: base style, network, stations, moving vehicles, picking and following.
import { Map as MapLibre, setWorkerUrl, type GeoJSONSource, type LayerSpecification, type MapGeoJSONFeature } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import mapWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { effect } from '@preact/signals'
import { anchorOf, thin } from './calls'
import { ask } from './engine'
import { VehicleLayer } from './layer'
import { colourOf } from './palette'
import { latToY, lonToX, metresAt, xToLon, yToLat, type Call, type Hit } from './sim'
import { baseStyle, ownLayers } from './style'
import { Stream } from './stream'
import * as s from './store'
import { STRIDE, type Frame } from './worker'

setWorkerUrl(new URL(mapWorker, location.href).href)
const SWISS: [[number, number], [number, number]] = [[5.92, 45.8], [10.52, 47.82]]
const DETAIL = 13.4
const empty = { type: 'FeatureCollection' as const, features: [] }
type Points = { type: 'FeatureCollection'; features: { type: 'Feature'; id: number; properties: { pack: number; station: number; uic: number; name: string; visits: number }; geometry: { type: 'Point'; coordinates: [number, number] } }[] }

export let map: MapLibre
const layer: VehicleLayer = new VehicleLayer(() => { layer.share = stream.share() })
const stream: Stream<Frame> = new Stream(() => s.run.clock, request, (f) => { layer.setFrame(f); map.triggerRepaint() }, 0.25, 3, 1)
/** A flight to a new place is under way. Starting one ends the one before, so this is set after the start. */
let gliding = false, bound = 0 // and the zoom it ends at
let routeFor = 0
/** The 3D view is open: the map keeps its place but does nothing. */
export const asleep = { value: false }
export const tag = { element: null as HTMLElement | null }
export const hover = { element: null as HTMLElement | null }

const compact = () => innerWidth < 900
/** Space covered by panels, so that the country and followed trains sit in the free part. */
const padding = () => (compact() ? { top: 90, left: 8, right: 8, bottom: Math.round(innerHeight * (s.guideShown.value ? 0.52 : 0.38)) + 116 } : { top: 40, left: innerWidth > 1500 ? 130 : 40, right: 440, bottom: 120 })
export const showCountry = (animate = true) => map.fitBounds(SWISS, { animate, bearing: 0, pitch: 0 })
export const zoomBy = (d: number) => map.easeTo({ zoom: map.getZoom() + d, duration: 250 })
/** Exactly this view, for the examples of the guide. */
export const show = (p: { x: number; y: number }, zoom: number) => { bound = zoom; map.flyTo({ center: [xToLon(p.x), yToLat(p.y)], zoom, bearing: 0, pitch: 0, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1800 }); gliding = map.isMoving() }
/** Near enough to see a place, or as near as the map is already, or will be once it has landed. */
export const goTo = (p: { x: number; y: number }, zoom: number) => { bound = Math.max(zoom, gliding ? bound : map.getZoom()); map.flyTo({ center: [xToLon(p.x), yToLat(p.y)], zoom: bound, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1400 }); gliding = map.isMoving() }

const points = (hits: Hit[]): Points => ({ type: 'FeatureCollection', features: hits.map((h) => ({ type: 'Feature', id: h.pack * 1e6 + h.station, properties: { pack: h.pack, station: h.station, uic: h.uic, name: h.name, visits: h.visits }, geometry: { type: 'Point', coordinates: [xToLon(h.x), yToLat(h.y)] } })) })

/** Stops without trains. Those of trams, boats and cable cars come first, the ones of the bus file follow later. */
let halts: Hit[] = []
/** Where each name is on the map: source and feature. */
const marks = new Map<string, { source: string; id: number }>()
const mark = (source: string, hits: Hit[]) => { for (const h of hits) if (!marks.has(h.name)) marks.set(h.name, { source, id: h.pack * 1e6 + h.station }) }
export function addHalts(hits: Hit[]) {
  halts = [...halts, ...hits.filter((h) => !marks.has(h.name))]
  mark('halts', halts)
  ;(map.getSource('halts') as GeoJSONSource).setData(points(halts))
  showCalls()
}

let called: string[] = [], named = ''
const state = (name: string, key: string, on: boolean) => { const m = marks.get(name); if (m) map.setFeatureState(m, { [key]: on }) }
const place = (c: Call) => ({ type: 'Point' as const, coordinates: [xToLon(c.x), yToLat(c.y)] })
const facts = ({ pack, station, uic, name, visits }: Hit) => ({ pack, station, uic, name, visits })
/** Dots on the line of the selected vehicle. */
function showCalls() {
  const stops = s.calls.value, from = thin(stops), colour = s.vehicle.value ? colourOf(s.vehicle.value.group, s.dark.value) : ''
  ;(map.getSource('calls') as GeoJSONSource).setData({ type: 'FeatureCollection', features: stops.map((c, i) => ({ type: 'Feature', properties: { ...facts(c), colour, from: from[i] }, geometry: place(c) })) })
  for (const n of called) state(n, 'called', false)
  called = [...new Set(stops.map((c) => c.name))]
  for (const n of called) state(n, 'called', true)
}
/** The stop it stands at or comes to next, the only one with a name. */
function showNext(c: Call | null) {
  ;(map.getSource('next') as GeoJSONSource).setData(c ? { type: 'Feature', properties: { ...facts(c), anchor: anchorOf(c.slope) }, geometry: place(c) } : empty)
  if (named) state(named, 'named', false)
  named = c?.name ?? ''
  if (named) state(named, 'named', true)
}

export async function startMap(container: HTMLElement, base: string, stations: Hit[], trains: Uint8Array) {
  const [style, network, border] = await Promise.all([baseStyle(s.dark.value), ask('network', base), fetch(`${base}data/border.json`).then((r) => r.json() as Promise<[number, number][]>)])
  const own = ownLayers(s.dark.value)
  const railway = stations.filter((h) => trains[h.station]), others = stations.filter((h) => !trains[h.station])
  halts = others; mark('stations', railway); mark('halts', others)
  map = new MapLibre({
    container, attributionControl: false, maxPitch: 65, minZoom: 5.5, maxZoom: 18.5, maxBounds: [[2.5, 43.8], [14, 49.6]], fadeDuration: 150, center: [8.22, 46.8], zoom: 7,
    style: {
      ...style,
      sources: { ...style.sources, abroad: { type: 'geojson', tolerance: 0.2, data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-10, 35], [30, 35], [30, 60], [-10, 60], [-10, 35]], border] } } }, network: { type: 'geojson', data: network, tolerance: 0.3 }, route: { type: 'geojson', data: empty, tolerance: 0.2 }, calls: { type: 'geojson', data: empty }, next: { type: 'geojson', data: empty }, stations: { type: 'geojson', data: points(railway) }, halts: { type: 'geojson', data: points(others) } },
      layers: [...style.layers, ...own.below, ...own.above],
    },
  })
  await new Promise<void>((done) => map.once('style.load', () => done()))
  ;(window as unknown as { flat: MapLibre }).flat = map
  map.setPadding(padding())
  showCountry(false)
  map.addLayer(layer, own.above[0]!.id)
  layer.dark = s.dark.value
  map.on('move', moved)
  s.guideShown.subscribe(() => { if (compact()) map.setPadding(padding()) })
  map.on('resize', () => { map.setPadding(padding()); stream.stale = true })
  map.on('dragstart', () => { gliding = false })
  map.on('moveend', () => { gliding = false })
  map.on('dragstart', () => { s.follow.value = false })
  map.on('click', (e) => void pick(e.point.x, e.point.y))
  map.on('mousemove', (e) => void point(e.point.x, e.point.y))
  map.getCanvas().addEventListener('mouseleave', () => hide())

  let first = true
  effect(() => { const dark = s.dark.value; if (!first) void repaint(dark) })
  first = false
  effect(() => { s.shown.value; s.clockState.value; s.busState.value; stream.stale = true })
  effect(() => {
    const v = s.vehicle.value, key = v?.key ?? 0
    if (key === routeFor) return
    const last = routeFor
    routeFor = key; stream.stale = true
    const source = map.getSource('route') as GeoJSONSource
    if (last !== -1) s.calls.value = []
    if (!v) { source.setData(empty); return showCalls() }
    void ask('route', key).then(({ lines, stops }) => {
      if (routeFor !== key) return
      s.calls.value = stops; showCalls()
      source.setData({ type: 'FeatureCollection', features: lines.map((coordinates) => ({ type: 'Feature', properties: { colour: colourOf(v.group, s.dark.value) }, geometry: { type: 'LineString', coordinates } })) })
    })
  })
  effect(() => showNext(s.nextCall.value))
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

let view = { x: 0, y: 0, wide: 1, zoom: 0 }
/** The worker sends vehicles a little beyond the screen. Ask again once the view leaves that margin. */
function moved() {
  const b = map.getBounds().getCenter(), z = map.getZoom()
  if (Math.hypot(lonToX(b.lng) - view.x, latToY(b.lat) - view.y) > view.wide * 0.1 || z < view.zoom - 0.25 || z > view.zoom + 1 || z >= DETAIL !== view.zoom >= DETAIL) stream.stale = true
}

function request(from: number, span: number) {
  const b = map.getBounds()
  view = { x: lonToX(b.getCenter().lng), y: latToY(b.getCenter().lat), wide: lonToX(b.getEast()) - lonToX(b.getWest()), zoom: map.getZoom() }
  return ask('frame', { from, to: from + span, view: { west: lonToX(b.getWest()), east: lonToX(b.getEast()), north: latToY(b.getNorth()), south: latToY(b.getSouth()) }, detail: map.getZoom() >= DETAIL, groups: visibleGroups(), selected: s.vehicle.value?.key ?? -1 }).then((f) => { s.tally.value = Array.from(f.tally); return f })
}
export function visibleGroups() {
  const groups: boolean[] = []
  for (const l of s.LAYERS) for (const g of l.groups) groups[g] = s.shown.value[l.id]
  return groups
}
/** Call after the clock was moved, so that no picture of the old time is shown. */
export const clockMoved = () => stream.reset()

let drawn = 0
function tick(real: number) {
  requestAnimationFrame(tick)
  if (asleep.value) return
  const clock = s.run.clock, still = stream.tick(real)
  const chosen = s.vehicle.value ? spot(s.vehicle.value.key) : null
  if (chosen && s.follow.value && !gliding && !map.isZooming()) map.jumpTo({ center: [xToLon(chosen.x), yToLat(chosen.y)] })
  if (tag.element) {
    tag.element.hidden = !chosen
    if (chosen) { const p = map.project([xToLon(chosen.x), yToLat(chosen.y)]); tag.element.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`; tag.element.dataset.clock = clock.now().toFixed(3) }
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
  return at(f, (i + j) >> 1, stream.share())
}
const at = (f: Frame, i: number, share: number) => { const o = i * STRIDE, d = f.data; return { x: f.x + d[o]! + (d[o + 2]! - d[o]!) * share, y: f.y + d[o + 1]! + (d[o + 3]! - d[o + 1]!) * share } }

function nearest(px: number, py: number, reach: number) {
  const f = layer.frame
  if (!f) return null
  const p = map.unproject([px, py]), x = lonToX(p.lng), y = latToY(p.lat), size = 1 / (512 * 2 ** map.getZoom()), share = stream.share()
  let best = -1, least = reach
  for (let i = 0; i < f.count; i++) {
    const q = at(f, i, share), half = (f.data[i * STRIDE + 6]! / metresAt(y) / size) * 0.4, d = Math.max(0, Math.hypot(q.x - x, q.y - y) / size - Math.min(half, 60) * (map.getZoom() >= DETAIL ? 1 : 0))
    if (d <= least) { least = d; best = i }
  }
  return best < 0 ? null : { key: f.keys[best]!, distance: least }
}

const STOPS = ['next-dot', 'call-dot', 'next-name', 'station-name', 'station-dot', 'halt-name', 'halt-dot']
/** The stop under the pointer. Those of the selected line win, also where the name of another station covers them. */
const stationAt = (px: number, py: number): MapGeoJSONFeature | undefined => {
  const found = map.queryRenderedFeatures([[px - 5, py - 5], [px + 5, py + 5]], { layers: STOPS }), first = found.find((f) => f.layer.id === 'next-dot' || f.layer.id === 'call-dot')
  return first ?? found[0]
}

export const actions = { station: (_h: Hit) => {}, vehicle: (_key: number) => {}, none: () => {} }
async function pick(px: number, py: number) {
  const v = nearest(px, py, 12), f = stationAt(px, py)
  if (v && (!f || v.distance < 5)) return actions.vehicle(v.key)
  if (!f) return
  const [lon, lat] = (f.geometry as unknown as { coordinates: [number, number] }).coordinates, p = f.properties as { pack: number; station: number; uic: number; name: string; visits: number }
  actions.station({ ...p, x: lonToX(lon), y: latToY(lat) })
}

let pointed = 0, busy = false
export function hide() { pointed = 0; if (hover.element) hover.element.hidden = true; map.getCanvas().style.cursor = '' }
function point(px: number, py: number) {
  if (map.isMoving()) return
  const v = nearest(px, py, 10), f = stationAt(px, py)
  map.getCanvas().style.cursor = v || f ? 'pointer' : ''
  // a dot tells its name where none is written
  if (f?.layer.id.endsWith('-dot') && f.layer.id !== 'next-dot' && (!v || v.distance >= 5 || v.key === s.vehicle.value?.key) && hover.element) {
    pointed = 0
    hover.element.style.transform = `translate(${px + 14}px,${py + 14}px)`
    hover.element.hidden = false
    return hover.element.replaceChildren(String(f.properties.name))
  }
  void label(v?.key ?? 0, px, py)
}
/** Names the vehicle under the pointer. */
export async function label(key: number, px: number, py: number) {
  if (!key || !hover.element || key === s.vehicle.value?.key) { pointed = 0; if (hover.element) hover.element.hidden = true; return }
  if (busy) return
  hover.element.style.transform = `translate(${px + 14}px,${py + 14}px)`
  if (key === pointed) return
  pointed = key; busy = true
  const info = await ask('vehicle', key, s.run.clock.now()).finally(() => { busy = false })
  if (pointed !== key) return
  hover.element.hidden = false
  hover.element.replaceChildren(Object.assign(document.createElement('b'), { textContent: info.line || info.cat }), ` ${info.to}`)
}
