// Counts trains that occupy the same stretch of track, using the app's own engine.
// usage: npx rolldown tools/conflicts.ts --platform node -o /tmp/conflicts.mjs && node /tmp/conflicts.mjs [data folder] [from hour] [to hour] [json]
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Fleet, xToLon, yToLat } from '../src/sim'
import { sharing } from './sharing'

const [folder = 'public/data', from = '7', to = '8', json] = process.argv.slice(2)
const raw = gunzipSync(readFileSync(`${folder}/main.sns`))
const f = new Fleet(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, 0)
const day = Math.round((Date.UTC(2027, 0, 12) - Date.parse(f.meta.start + 'T00:00:00Z')) / 864e5)
interface Pair { a: string; b: string; kind: string; seconds: number; place: string; lon: number; lat: number; ka: number; kb: number; t: number }
const pairs = new Map<string, Pair>()
const STEP = 10
let trains = 0
for (let t = +from * 3600; t < +to * 3600; t += STEP) {
  const now = sharing(f, day, t)
  trains = Math.max(trains, now.trains)
  for (const p of now.pairs) {
    const id = `${p.a.key}|${p.b.key}`, old = pairs.get(id)
    if (old) { old.seconds += STEP; continue }
    const a = f.info(p.a.key, day, t), b = f.info(p.b.key, day, t), stop = (i: typeof a) => { const s = i.stops[i.next]!; return s.name + (s.platform ? ` [${s.platform}]` : '') }
    const kind = `${p.facing ? 'opposing' : 'same way'}, ${['both moving', 'one standing', 'both standing'][p.standing]}`
    pairs.set(id, { a: `${a.line} ${a.number} ${a.from}-${a.to}`, b: `${b.line} ${b.number} ${b.from}-${b.to}`, kind, seconds: STEP, place: `${stop(a)} / ${stop(b)}`, lon: +xToLon(p.x).toFixed(5), lat: +yToLat(p.y).toFixed(5), ka: p.a.key, kb: p.b.key, t })
  }
}
const all = [...pairs.values()], kinds = new Map<string, { pairs: number; seconds: number }>()
for (const p of all) { const k = kinds.get(p.kind) ?? { pairs: 0, seconds: 0 }; k.pairs++; k.seconds += p.seconds; kinds.set(p.kind, k) }
console.log(`${from} to ${to}, up to ${trains} trains at once, ${all.length} pairs share a track`)
for (const [k, v] of [...kinds].sort((a, b) => b[1].pairs - a[1].pairs)) console.log(String(v.pairs).padStart(5), k, `${Math.round(v.seconds / v.pairs)} s on average`)
if (json) writeFileSync(json, JSON.stringify(all))
