// Checks the 3D scene against the real packed tracks and timetable, without a browser.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { sunPosition } from '../src/clock'
import { parse } from '../src/data'
import { Fleet } from '../src/sim'
import { between, KX, KY, local, toLocal, toPlace } from '../src/world/geo'
import type { Land } from '../src/world/land'
import { Rails } from '../src/world/rails'
import { DESIGNS, pivots } from '../src/world/town'
import { ropes, scene, Shape, STRIDE3 } from '../src/world/scene'

const file = (name: string) => readFileSync(new URL(`../public/data/${name}`, import.meta.url))
const unpack = (name: string) => { const raw = gunzipSync(file(name)); return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer }
const land = { at: () => 500, settle: async () => 500 } as unknown as Land
const TIME = 30 * 86400 + 10.5 * 3600 // 12 January 2027, half past ten
let main: Fleet, bus: Fleet, rails: Rails

beforeAll(() => {
  const tracks = file('tracks.bin'), index = file('tracks.json').toString()
  vi.stubGlobal('fetch', async (url: string, options?: { headers?: Record<string, string> }) => {
    if (url.endsWith('tracks.json')) return new Response(index)
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(new Headers(options?.headers).get('range') ?? '')!
    return new Response(new Uint8Array(tracks.subarray(Number(a), Number(b) + 1)), { status: 206 })
  })
  main = new Fleet(unpack('main.sns'), 0)
  bus = new Fleet(unpack('bus.sns'), 1)
  main.raise(parse(unpack('relief.sns')).get)
  rails = new Rails('/', land)
}, 60000)
afterAll(() => vi.unstubAllGlobals())

describe('places', () => {
  test('there and back again, also between two origins', () => {
    const a = local(7.44, 46.95), b = local(7.6, 47.05), p = toLocal(a, 7.5, 47, 812), m = between(a, b), q = toLocal(b, 7.5, 47, 812), back = toPlace(a, ...p)
    expect(back.lon).toBeCloseTo(7.5, 8); expect(back.lat).toBeCloseTo(47, 8); expect(back.height).toBeCloseTo(812, 3)
    for (let i = 0; i < 3; i++) expect(m[i]! * p[0] + m[4 + i]! * p[1] + m[8 + i]! * p[2] + m[12 + i]!).toBeCloseTo(q[i]!, 4)
  })
  test('the sun stands in the south at noon and is lower in winter', () => {
    const noon = (d: string) => sunPosition(Date.parse(`${d}T12:30:00Z`)) // Swiss local time, see clock.ts
    const june = noon('2027-06-21'), december = noon('2027-12-21')
    expect(june.height).toBeGreaterThan(60); expect(december.height).toBeGreaterThan(15); expect(december.height).toBeLessThan(22)
    expect(Math.abs(december.direction - 180)).toBeLessThan(12)
  })
})

describe.each([['Bern', 7.4391, 46.9488, 600, 640], ['Zürich HB', 8.5392, 47.3779, 1200, 520], ['Landquart', 9.554, 46.967, 40, 640], ['Göschenen', 8.5886, 46.6656, 20, 1700]] as const)('%s', (_, lon, lat, least, top) => {
  const reach = 2500
  test('tracks are complete meshes at a sensible height', async () => {
    for (const key of await rails.around(lon, lat, reach)) {
      const t = await rails.tile(key), at = local(t.lon, t.lat)
      for (const m of [t.bed, t.rails, t.concrete, t.platforms]) {
        const n = m.position.length / 3
        expect(m.index.every((i) => i < n)).toBe(true)
        expect(m.position.every(Number.isFinite)).toBe(true)
      }
      const z = Array.from({ length: t.rails.position.length / 3 }, (_, i) => t.rails.position[3 * i + 2]!)
      expect(Math.min(...z.filter((_, i) => i % 50 === 0))).toBeGreaterThan(180)
      expect(at.lon).toBeCloseTo(t.lon)
    }
  })
  test('trains stand on them, coupled, and move no faster than trains do', () => {
    const span = 2, here = local(lon, lat)
    let trains = 0, on = 0, widest = 0, all = 0, joints = 0, last = [0, 0]
    for (let from = TIME; from < TIME + 1800; from += 180) {
      const f = scene({ from, to: from + span, origin: { lon, lat }, centre: { lon, lat }, reach, groups: Array(9).fill(true), selected: -1 }, [main, bus], rails, land)
      for (let i = 0; i < f.count; i++) {
        const d = Array.from(f.data.subarray(i * STRIDE3, (i + 1) * STRIDE3))
        expect(d.every(Number.isFinite)).toBe(true)
        if (d[13]! > Shape.Loco) continue
        trains++
        expect(Math.hypot(d[6]! - d[0]!, d[7]! - d[1]!, d[8]! - d[2]!) / span).toBeLessThan(70)
        expect(d[2]!).toBeLessThan(top)
        const p = toPlace(here, d[0]!, d[1]!, d[2]!), s = rails.snap(p.lon * KX, p.lat * KY, 0, 0, p.height)
        if (s && Math.abs(s.z - p.height) < 0.1) on++
        // where the front and the rear of this car are, from the axles and the measurements of its design
        const design = d[18]!, [fore, aft] = pivots({ design, turned: d[19] === 1 }), long = Math.hypot(d[0]! - d[3]!, d[1]! - d[4]!), end = (s: number) => [0, 1].map((k) => d[k]! + ((d[k]! - d[k + 3]!) / long) * s)
        expect(Math.abs(long - (fore - aft))).toBeLessThan(0.5)
        const front = end(DESIGNS[design]!.plan.length / 2 - fore)
        if (i && f.keys[i - 1] === f.keys[i]) { const gap = Math.hypot(front[0]! - last[0]!, front[1]! - last[1]!); widest = Math.max(widest, gap); all += gap; joints++ }
        last = end(-DESIGNS[design]!.plan.length / 2 - fore)
      }
    }
    expect(trains).toBeGreaterThanOrEqual(least)
    expect(on / trains).toBeGreaterThan(0.9)
    expect(widest).toBeLessThan(2.5); expect(all / joints).toBeLessThan(0.25)
  })
})

test('buses and funiculars do not stand inside each other', () => {
  const lon = 8.5405, lat = 47.372, count = [0, 0]
  for (let from = TIME; from < TIME + 1800; from += 120) {
    const f = scene({ from, to: from + 0.1, origin: { lon, lat }, centre: { lon, lat }, reach: 5000, groups: Array(9).fill(true), selected: -1 }, [main, bus], rails, land), list: number[][] = []
    for (let i = 0; i < f.count; i++) { const o = i * STRIDE3, d = f.data, kind = d[o + 13]!; if (kind === Shape.Bus || kind === Shape.Slope) list.push([f.keys[i]!, kind, (d[o]! + d[o + 3]!) / 2, (d[o + 1]! + d[o + 4]!) / 2]) }
    for (const a of list) { count[0]!++; if (list.some((b) => b[0] !== a[0] && b[1] === a[1] && Math.hypot(a[2]! - b[2]!, a[3]! - b[3]!) < 2)) count[1]!++ }
  }
  expect(count[0]).toBeGreaterThan(1000)
  expect(count[1]! / count[0]!).toBeLessThan(0.01)
})

test('cable cars have ropes', () => {
  expect(ropes({ origin: { lon: 8.017, lat: 46.624 }, centre: { lon: 8.017, lat: 46.624 }, reach: 4000 }, [main, bus], land).length).toBeGreaterThan(100)
})
