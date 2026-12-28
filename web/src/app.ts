// Starts everything and keeps the panels in step with the simulated time.
import { effect } from '@preact/signals'
import { Clock, DAY, dayOf, sunHeight } from './clock'
import { ask, onProgress } from './engine'
import { actions, addHalts, startMap } from './map'
import type { Hit } from './sim'
import * as s from './store'
import { clockMoved, enter3d, goTo, showCountry, showIn3d, showOnMap, useStations } from './view'

const BASE = import.meta.env.BASE_URL
let stations: Hit[] = []

export async function start(container: HTMLElement) {
  onProgress.call = (pack, share) => { if (pack === 0) s.progress.value = share }
  try {
    const main = await ask('load', 0, new URL(BASE, location.href).href)
    if (!main) return
    stations = main.stations
    useStations(stations, main.trains)
    s.run.clock = new Clock(main.meta.start, main.meta.days)
    s.busiest.value = [...stations].sort((a, b) => b.visits - a.visits).slice(0, 12)
    const wish = readLink()
    second()
    void ask('prepare', clock())
    await startMap(container, new URL(BASE, location.href).href, stations, main.trains)
    s.ready.value = true
    if (wish.station) openStation(wish.station)
    if (wish.guide !== null) openGuide(wish.guide || null)
    setInterval(second, 250)
    actions.station = (h) => openStation(h, false)
    actions.vehicle = (key) => void openVehicle(key, false)
    connect()
    void loadBuses()
    ;(window as unknown as { app: object }).app = { ask, openVehicle, ride } // for the browser tests
    if (wish.train) {
      const key = await ask('numbered', wish.train, clock())
      if (key) { await openVehicle(key); if (wish.cab) return void ride(true) }
    }
    if (wish.three) void enter3d(wish.look?.length === 5 && wish.look.every(Number.isFinite) ? wish.look : undefined)
  } catch (error) {
    console.error(error)
    s.failed.value = true
  }
}

/** Links may carry a moment, a station and the view, e.g. ?at=2027-01-12T10:28&station=8507000&view=3d, a train by its number, also from its front: ?train=865&view=cab, a camera: &look=lon,lat,distance,bearing,tilt, and a page of the guide: &guide=pulse */
function readLink() {
  const q = new URLSearchParams(location.search), at = q.get('at'), uic = Number(q.get('station')), clock = s.run.clock
  if (at) { const t = Date.parse(at + (at.length === 16 ? ':00Z' : 'Z')); if (Number.isFinite(t)) clock.jump((t - clock.origin) / 1000) }
  return { station: uic ? stations.find((h) => h.uic === uic) : undefined, three: q.get('view') === '3d', cab: q.get('view') === 'cab', train: Number(q.get('train')), guide: q.get('guide'), look: q.get('look')?.split(',').map(Number) }
}

export async function loadBuses() {
  if (s.busState.value !== 'none') return
  s.busState.value = 'loading'
  try {
    const bus = await ask('load', 1, new URL(BASE, location.href).href)
    if (bus) addHalts(bus.stations)
    s.busState.value = 'ready'
  } catch (error) { console.error(error); s.busState.value = 'none' }
}

let sunAt = NaN
function second() {
  const now = s.run.clock.now(), t = Math.floor(now)
  if (t === s.second.value) return
  s.second.value = t
  if (!(Math.abs(t - sunAt) < 60)) { sunAt = t; light() }
}
function light() {
  const chosen = s.theme.value
  s.dark.value = chosen === 'dark' || (chosen === 'auto' && sunHeight(s.run.clock.origin + s.run.clock.now() * 1000) < -4)
  document.documentElement.dataset.theme = s.dark.value ? 'dark' : 'light'
}
export function setTheme(t: s.Theme) { s.theme.value = t; localStorage.setItem('theme', t); light() }

/** Changes the clock and tells everything that shows a moment. */
export function setClock(change: (c: Clock) => void) { change(s.run.clock); clockMoved(); second(); s.clockState.value++ }

export const stationOf = (uic: number) => stations.find((h) => h.uic === uic)
export const openGuide = (page: string | null = null) => { s.guide.value = { page, open: true } }
export const closeGuide = () => { s.guide.value = null }

export interface Demo { /** Seconds since the first day, or the present if missing. */ time?: number; speed?: number; /** A place and how close, or the whole country if missing. */ at?: { x: number; y: number }; zoom?: number; look?: number[]; key?: number; follow?: boolean; /** Ride at the front of the vehicle. */ cab?: boolean }
/** Plays an example of the guide: sets the clock, clears the map and goes there. The guide stays in front. */
export async function play(d: Demo) {
  if (s.guide.value) s.guide.value = { ...s.guide.value, open: true }
  s.shown.value = { trains: true, buses: true, trams: true, boats: true, cables: true }
  setClock((c) => { if (d.time === undefined) c.goLive(); else { c.jump(d.time); c.setSpeed(d.speed ?? 1) } })
  s.cab.value = false; s.follow.value = false; s.station.value = null; s.board.value = null
  s.vehicle.value = d.key === undefined ? null : await ask('vehicle', d.key, s.run.clock.now())
  if (d.cab) return ride(true)
  if (d.look) return showIn3d(d.look)
  const at = d.at ?? (s.vehicle.value?.visible ? s.vehicle.value : null)
  if (at) showOnMap(at, d.zoom ?? 14); else showCountry()
  s.follow.value = !!d.follow
}
const setGuideAside = () => { if (s.guide.value?.open) s.guide.value = { ...s.guide.value, open: false } }

export function openStation(h: Hit, fly = true) {
  setGuideAside()
  s.cab.value = false; s.vehicle.value = null; s.follow.value = false
  if (s.station.value?.pack !== h.pack || s.station.value.station !== h.station) { s.board.value = null; s.tab.value = h.pack ? 'local' : 'departures' }
  s.station.value = h
  if (fly) goTo(h, h.visits > 300 ? 12.6 : 13.6)
}
export async function openVehicle(key: number, fly = true) {
  const v = await ask('vehicle', key, s.run.clock.now())
  setGuideAside()
  // in 3D a train is out of sight in seconds, so the camera goes along at once
  s.cab.value = false
  s.follow.value = s.three.value === 'on' && v.visible
  s.vehicle.value = v
  if (fly && v.visible && !s.follow.value) goTo(v, 11)
}
export const closeVehicle = () => { s.cab.value = false; s.vehicle.value = null; s.follow.value = false }
/** Takes the camera to the front of the selected vehicle, also from the map, or out again. */
export async function ride(on: boolean) {
  const v = s.vehicle.value
  if (!on || !v?.visible) { s.cab.value = false; return }
  // faster than ten times the landscape cannot follow
  if (!s.run.clock.live && s.run.clock.speed > 10) setClock((c) => { const still = c.paused; c.setSpeed(1); if (still) c.pause(true) })
  if (s.three.value !== 'on') await enter3d(undefined, true)
  if (s.three.value !== 'on' || s.vehicle.value?.key !== v.key) return
  s.follow.value = true; s.cab.value = true
}
export const closeStation = () => { s.station.value = null; s.board.value = null }

function connect() {
  // the timetable moves on every minute, vehicles twice a second
  let asked = 0
  effect(() => {
    const h = s.station.value, tab = s.tab.value, minute = Math.floor(s.second.value / 60) * 60
    s.busState.value
    if (!h) return
    const id = ++asked
    const rows = tab === 'local' ? ask('nearby', h.x, h.y, minute, 40) : ask('board', h.pack, h.station, minute, tab === 'arrivals', 40)
    void rows.then((r) => { if (id === asked) s.board.value = r })
  })
  setInterval(() => {
    const v = s.vehicle.value
    if (v) void ask('vehicle', v.key, s.run.clock.now()).then((fresh) => { if (s.vehicle.value?.key !== fresh.key) return; s.vehicle.value = fresh; if (!fresh.visible) s.cab.value = false })
  }, 500)
  let day = -1
  effect(() => {
    const d = dayOf(s.second.value)
    if (d !== day) { day = d; void ask('curve', d).then((c) => { if (d === day) s.curve.value = c }) }
  })
}
const clock = () => s.run.clock.now()
export const secondsOfDay = () => s.second.value - dayOf(s.second.value) * DAY
