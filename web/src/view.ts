// Switches between the map and the 3D view, and sends "go there" to whichever is open.
import { ask } from './engine'
import * as flat from './map'
import { xToLon, yToLat, type Hit } from './sim'
import * as s from './store'
import type { World } from './world/world'

const BASE = new URL(import.meta.env.BASE_URL, location.href).href
const BERN = { lon: 7.4391, lat: 46.9488 }
let world: World | null = null, stations: Hit[] = [], box: HTMLElement | null = null
export const useStations = (all: Hit[], trains: Uint8Array) => { stations = all.filter((h) => trains[h.station]) }
export const place3d = (e: HTMLElement | null) => { box = e }

/** Camera distance that shows about as much as a map zoom, and back. */
const distanceAt = (zoom: number, lat: number) => ((40075016 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom)) * innerHeight / 0.77
const zoomAt = (distance: number, lat: number) => Math.log2((40075016 * Math.cos((lat * Math.PI) / 180) * innerHeight) / (512 * 0.77 * distance))

/** @param wish camera from a link: longitude, latitude, distance, bearing, tilt  @param vehicle start at the selected vehicle */
export async function enter3d(wish?: number[], vehicle = false) {
  const quality = new URLSearchParams(location.search).get('quality')
  if (s.three.value === 'loading' || s.three.value === 'on' || !box) return
  s.three.value = 'loading'
  const c = flat.map.getCenter(), zoom = flat.map.getZoom(), v = s.vehicle.value, h = s.station.value
  // from far out there is nothing to see in 3D: start at what is selected, or in Bern
  const near = h && !vehicle && Math.hypot((xToLon(h.x) - c.lng) * 76000, (yToLat(h.y) - c.lat) * 111000) < 2500
  const at = wish ? { lon: wish[0]!, lat: wish[1]! } : near ? { lon: xToLon(h.x), lat: yToLat(h.y) } : zoom >= 10.5 && !vehicle ? { lon: c.lng, lat: c.lat } : v?.visible ? { lon: xToLon(v.x), lat: yToLat(v.y) } : h ? { lon: xToLon(h.x), lat: yToLat(h.y) } : BERN
  try {
    const [{ World }, height] = await Promise.all([import('./world/world'), ask('enter', BASE, at.lon, at.lat)])
    world = new World(box, BASE, stations, { ...at, ...(wish ? { bearing: wish[3], tilt: wish[4] } : {}), distance: wish ? wish[2]! : vehicle ? 160 : !near && zoom >= 10.5 ? Math.min(6000, Math.max(300, distanceAt(zoom, at.lat))) : 800 }, height, quality)
    ;(window as unknown as { world: World }).world = world
    flat.asleep.value = true
    s.three.value = 'on'
  } catch (error) { console.error(error); world = null; s.three.value = 'failed'; setTimeout(() => { if (s.three.value === 'failed') s.three.value = 'off' }, 6000) }
}

export function leave3d() {
  if (!world) return
  const p = world.where()
  s.cab.value = false
  world.dispose(); world = null
  ;(window as unknown as { world?: World }).world = undefined
  s.three.value = 'off'
  flat.asleep.value = false
  flat.clockMoved()
  flat.map.jumpTo({ center: [p.lon, p.lat], zoom: Math.min(17, zoomAt(p.distance, p.lat)), bearing: 0, pitch: 0 })
}

export function goTo(p: { x: number; y: number }, zoom: number) {
  if (world) void world.goTo({ lon: xToLon(p.x), lat: yToLat(p.y) }, Math.min(900, distanceAt(zoom, yToLat(p.y))))
  else flat.goTo(p, zoom)
}
/** An example of the guide on the map, whatever was open before. */
export function showOnMap(p: { x: number; y: number } | null, zoom = 0) { leave3d(); if (p) flat.show(p, zoom); else flat.showCountry() }
/** The same in 3D: longitude, latitude, distance, bearing, tilt. */
export async function showIn3d(look: number[]) { leave3d(); await enter3d(look) }
/** Turns the camera in the cab back to the line ahead. */
export const lookAhead = () => world?.lookAhead()
export const zoomBy = (d: number) => { if (world) world.zoomBy(d); else flat.zoomBy(d) }
export const showCountry = () => { leave3d(); flat.showCountry() }
export const clockMoved = () => { world?.clockMoved(); flat.clockMoved() }
