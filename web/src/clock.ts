// Simulation time: seconds of Swiss wall-clock time since the first day of the timetable.
const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })

export const DAY = 86400

/** Swiss local time of a moment, read as if it were UTC, in milliseconds. */
export function swissLocal(ms: number) {
  const p = Object.fromEntries(parts.formatToParts(ms).map((x) => [x.type, x.value]))
  return Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!) + (((ms % 1000) + 1000) % 1000)
}

export class Clock {
  live = true
  paused = false
  speed = 1
  private base = 0
  private since = 0
  readonly origin: number
  readonly end: number

  constructor(start: string, days: number, private readonly real: () => number = Date.now) {
    this.origin = Date.parse(start + 'T00:00:00Z')
    this.end = days * DAY - 1
  }

  /** Swiss time now, limited to the days the timetable covers. */
  present() { return this.limit((swissLocal(this.real()) - this.origin) / 1000) }
  inTimetable() { const s = (swissLocal(this.real()) - this.origin) / 1000; return s >= 0 && s <= this.end }
  private limit(s: number) { return Math.min(this.end, Math.max(0, s)) }

  now() {
    if (this.live) return this.present()
    return this.limit(this.base + (this.paused ? 0 : ((this.real() - this.since) / 1000) * this.speed))
  }

  private hold(at = this.now()) { this.base = this.limit(at); this.since = this.real(); this.live = false }
  goLive() { this.live = true; this.paused = false; this.speed = 1 }
  setSpeed(speed: number) { this.hold(); this.speed = speed; this.paused = false }
  pause(paused: boolean) { this.hold(); this.paused = paused }
  jump(to: number) { this.hold(to) }
}

export const dayOf = (s: number) => Math.floor(s / DAY)
export const clockText = (minutes: number) => { const m = ((Math.floor(minutes) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }

/** Where the sun stands over Switzerland, in degrees: height above the horizon, and direction clockwise from north.
 *  Good to about half a degree, enough for light and shadows. */
export function sunPosition(localMs: number, lat = 46.8, lon = 8.2) {
  const d = new Date(localMs), day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5
  const summer = isSummerTime(d) ? 2 : 1, hour = d.getUTCHours() + d.getUTCMinutes() / 60 - summer
  const b = (2 * Math.PI * (day - 81)) / 364, eq = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)
  const decl = (23.45 * Math.PI) / 180 * Math.sin(b), angle = ((hour + lon / 15 + eq / 60 - 12) * 15 * Math.PI) / 180, f = (lat * Math.PI) / 180
  const height = Math.asin(Math.sin(f) * Math.sin(decl) + Math.cos(f) * Math.cos(decl) * Math.cos(angle))
  const direction = Math.atan2(-Math.sin(angle) * Math.cos(decl), Math.sin(decl) * Math.cos(f) - Math.cos(decl) * Math.sin(f) * Math.cos(angle))
  return { height: (height * 180) / Math.PI, direction: ((direction * 180) / Math.PI + 360) % 360 }
}
export const sunHeight = (localMs: number) => sunPosition(localMs).height

function isSummerTime(d: Date) {
  const last = (month: number) => { const x = new Date(Date.UTC(d.getUTCFullYear(), month + 1, 0)); return Date.UTC(d.getUTCFullYear(), month, x.getUTCDate() - x.getUTCDay(), 2) }
  return d.getTime() >= last(2) && d.getTime() < last(9)
}
