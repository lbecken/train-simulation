// Counts trains that occupy the same stretch of track, using the app's own engine.
// usage: npx rolldown tools/conflicts.ts --platform node -o /tmp/conflicts.mjs && node /tmp/conflicts.mjs [data folder] [from hour] [to hour] [json]
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Fleet, metresAt, Mode, xToLon, yToLat, type Vehicle } from '../src/sim'

const [folder = 'public/data', from = '7', to = '8', json] = process.argv.slice(2)
const raw = gunzipSync(readFileSync(`${folder}/main.sns`))
const f = new Fleet(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, 0)
const day = Math.round((Date.UTC(2027, 0, 12) - Date.parse(f.meta.start + 'T00:00:00Z')) / 864e5)
interface Pair { a: string; b: string; kind: string; seconds: number; place: string; lon: number; lat: number; ka: number; kb: number; t: number }
const pairs = new Map<string, Pair>()
const STEP = 10
let trains = 0
for (let t = +from * 3600; t < +to * 3600; t += STEP) {
  f.update(day, t)
  const at: { v: Vehicle; cars: { x: number; y: number; angle: number }[]; standing: boolean; hop: number }[] = []
  for (const v of f.active.values()) {
    if (v.mode !== Mode.Train) continue
    const spot = f.locate(v, t - (Math.floor(v.key / 2 / 2 ** 21) - 1 - day) * 86400)
    if (spot) at.push({ v, cars: f.body(v, spot), standing: spot.standing, hop: spot.hop })
  }
  trains = Math.max(trains, at.length)
  const cells = new Map<number, [number, number][]>(), size = 40 / metresAt(0.352)
  at.forEach((o, i) => o.cars.forEach((c, k) => { const key = Math.floor(c.x / size) * 1e7 + Math.floor(c.y / size); const l = cells.get(key); if (l) l.push([i, k]); else cells.set(key, [[i, k]]) }))
  const met = new Set<string>()
  at.forEach((o, i) => o.cars.forEach((c) => {
    const cx = Math.floor(c.x / size), cy = Math.floor(c.y / size), m = metresAt(c.y)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const [j, k] of cells.get((cx + dx) * 1e7 + cy + dy) ?? []) {
      if (j <= i) continue
      const p = at[j]!, d = p.cars[k]!, ex = (d.x - c.x) * m, ey = (d.y - c.y) * m, along = ex * Math.cos(c.angle) + ey * Math.sin(c.angle), side = -ex * Math.sin(c.angle) + ey * Math.cos(c.angle)
      if (Math.abs(along) > 14 || Math.abs(side) > 1.3) continue
      const turn = Math.abs(Math.atan2(Math.sin(d.angle - c.angle), Math.cos(d.angle - c.angle)))
      if (turn > 0.35 && turn < Math.PI - 0.35) continue // crossing on another level or on a diamond
      const id = `${o.v.key}|${p.v.key}`
      if (met.has(id)) continue
      met.add(id)
      const old = pairs.get(id)
      if (old) { old.seconds += STEP; continue }
      const facing = turn > 1.5, still = (o.standing ? 1 : 0) + (p.standing ? 1 : 0), a = f.info(o.v.key, day, t), b = f.info(p.v.key, day, t)
      const kind = `${facing ? 'opposing' : 'same way'}, ${still === 2 ? 'both standing' : still === 1 ? 'one standing' : 'both moving'}`
      pairs.set(id, { a: `${a.line} ${a.number} ${a.from}-${a.to}`, b: `${b.line} ${b.number} ${b.from}-${b.to}`, kind, seconds: STEP, place: a.stops[a.next]!.name + (a.stops[a.next]!.platform ? ` [${a.stops[a.next]!.platform}]` : '') + ' / ' + b.stops[b.next]!.name + (b.stops[b.next]!.platform ? ` [${b.stops[b.next]!.platform}]` : ''), lon: +xToLon(c.x).toFixed(5), lat: +yToLat(c.y).toFixed(5), ka: o.v.key, kb: p.v.key, t })
    }
  }))
}
const all = [...pairs.values()], kinds = new Map<string, { pairs: number; seconds: number }>()
for (const p of all) { const k = kinds.get(p.kind) ?? { pairs: 0, seconds: 0 }; k.pairs++; k.seconds += p.seconds; kinds.set(p.kind, k) }
console.log(`${from} to ${to}, up to ${trains} trains at once, ${all.length} pairs share a track`)
for (const [k, v] of [...kinds].sort((a, b) => b[1].pairs - a[1].pairs)) console.log(String(v.pairs).padStart(5), k, `${Math.round(v.seconds / v.pairs)} s on average`)
if (json) writeFileSync(json, JSON.stringify(all))
