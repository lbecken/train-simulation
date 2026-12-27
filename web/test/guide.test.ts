// The guide counts in the real timetable, so its claims are checked against it.
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import * as facts from '../src/guide/facts'
import { city, HUBS, LINKS, NODES, summerday, TOWNS, UIC, VALLEYS, workday } from '../src/guide/plan'
import { GROUPED, GUIDE, PAGES, SOURCES } from '../src/guide/texts'
import { LANGUAGES } from '../src/i18n'
import { Fleet } from '../src/sim'

const file = (n: string) => new URL(`../public/data/${n}.sns`, import.meta.url)
const load = (n: string, pack: number) => { const r = gunzipSync(readFileSync(file(n))); return new Fleet(r.buffer.slice(r.byteOffset, r.byteOffset + r.byteLength) as ArrayBuffer, pack) }
const rail = load('main', 0), bus = existsSync(file('bus')) ? load('bus', 1) : undefined
const origin = Date.parse(rail.meta.start + 'T00:00:00Z'), days = rail.meta.days, day = workday(origin, days, 0), date = (d: number) => new Date(origin + d * 864e5)

describe('example days', () => {
  test('are ordinary working days inside the timetable', () => {
    for (let from = 0; from < days; from += 7) { const d = workday(origin, days, from); expect([2, 3]).toContain(date(d).getUTCDay()); expect(d).toBeLessThan(days) }
    expect(date(summerday(origin, days)).getUTCMonth()).toBe(5)
  })
})

describe('texts', () => {
  test('every page has all its texts in every language', () => {
    expect([...GROUPED.flat()].sort()).toEqual([...PAGES].sort())
    const shape = (x: unknown): unknown => (typeof x === 'string' ? (expect(x.trim()).not.toBe(''), 'text') : typeof x === 'function' ? 'function' : Array.isArray(x) ? x.map(shape) : Object.fromEntries(Object.entries(x as object).map(([k, v]) => [k, shape(v)])))
    for (const l of LANGUAGES) expect(shape(GUIDE[l]), l).toEqual(shape(GUIDE.en))
    for (const l of LANGUAGES) for (const p of [...HUBS, ...NODES, ...VALLEYS, ...TOWNS]) expect(city(p, l)).not.toBe(p)
    for (const l of Object.values(SOURCES).flat()) expect(l![1]).toMatch(/^https:\/\//)
  })
})

describe('claims', () => {
  test('stations of the examples exist', () => { for (const [name, uic] of Object.entries(UIC)) expect(facts.byUic(rail, uic), name).toBeGreaterThanOrEqual(0) })
  test('trains arrive before the hour and leave after it at every node shown', () => {
    for (const n of NODES) { const p = facts.pulse(rail, UIC[n], day); expect(p.arrivals, n).toBeGreaterThan(50); expect(p.before / p.arrivals, n).toBeGreaterThan(0.4); expect(p.after / p.departures, n).toBeGreaterThan(0.4) }
    const bern = facts.pulse(rail, UIC.bern, day)
    expect(bern.before / bern.arrivals).toBeGreaterThan(0.65)
  })
  test('the large hubs are just under an hour apart', () => {
    const l = facts.links(rail, HUBS.map((h) => UIC[h]), LINKS.map(([a, b]) => [HUBS.indexOf(a), HUBS.indexOf(b)]), day)
    expect(l.every((x) => x.minutes > 0)).toBe(true)
    expect(l[0]!.minutes).toBe(56) // the subtitle of the page says so
    for (const x of l.slice(0, 3)) { expect(x.minutes).toBeGreaterThan(50); expect(x.minutes).toBeLessThan(60) }
  })
  test('most departures are repeated an hour later, and most stations have a train in every hour', () => {
    const r = facts.rhythm(rail, day)
    expect(r.again).toBeGreaterThan(0.85); expect(r.again).toBeLessThan(1)
    expect(r.stations).toBeGreaterThan(1500); expect(r.steady / r.stations).toBeGreaterThan(0.85)
    // the picture shows columns: nearly all trains leave at a minute that is used at least ten times
    for (const t of TOWNS) { const l = facts.leaving(rail, UIC[t], day), n = new Map<number, number>(); for (const x of l) n.set(x.time % 60, (n.get(x.time % 60) ?? 0) + 1); expect(l.length, t).toBeGreaterThan(100); expect(l.filter((x) => n.get(x.time % 60)! >= 10).length / l.length, t).toBeGreaterThan(0.85) }
  })
  test('on the way from Lucerne to Interlaken a train waits for another one in a station', () => {
    const g = facts.graph(rail, UIC.lucerne, UIC.interlaken, day, 10 * 3600, 12 * 3600)
    expect(g.meets.some(([sec, , key]) => rail.info(key, day, sec).standing)).toBe(true)
  })
  test('trains between Lucerne and Interlaken meet at the same places every hour', () => {
    const g = facts.graph(rail, UIC.lucerne, UIC.interlaken, day, 9 * 3600, 13 * 3600), key = (m: [number, number, number]) => `${Math.round((m[0] % 3600) / 60)} ${Math.round(m[1])}`
    const count = new Map<string, number>()
    for (const m of g.meets) count.set(key(m), (count.get(key(m)) ?? 0) + 1)
    expect(g.meets.length).toBeGreaterThan(8)
    expect(Math.min(...count.values())).toBeGreaterThanOrEqual(3)
  })
  test('most departures are planned a little after the full minute', () => {
    const bins = facts.departureSeconds(rail), all = bins.reduce((a, b) => a + b, 0)
    expect(all).toBeGreaterThan(3000)
    expect(bins[0]! / all).toBeLessThan(0.1)
  })
  test('trains leave Zürich one after another', () => {
    const l = facts.stands(rail, UIC.zurich, day, 7.8 * 3600, 8.25 * 3600).filter((s) => s.group <= 1 && s.dep >= 8 * 3600 && s.dep < 8.25 * 3600)
    expect(l.length).toBeGreaterThan(8)
    expect(new Set(l.map((s) => Math.floor(s.dep / 60))).size).toBeGreaterThan(l.length / 2)
    // two trains never share a track at the same time
    for (const a of l) for (const b of l) if (a !== b && a.track === b.track) expect(a.dep <= b.arr || b.dep <= a.arr, `${a.line} and ${b.line}`).toBe(true)
  })
  test.skipIf(!bus)('buses leave shortly after the trains arrive', () => {
    const d = summerday(origin, days)
    for (const v of VALLEYS) {
      const m = facts.meeting([rail, bus], UIC[v], d, 7 * 3600, 19 * 3600 - 60), all = m.departures.filter((e) => e.mode === 2), good = all.filter((e) => m.arrivals.some((a) => e.time - a.time >= 3 && e.time - a.time <= 10))
      expect(all.length, v).toBeGreaterThan(20); expect(good.length / all.length, v).toBeGreaterThan(0.7)
    }
  }, 30000)
  test('trains use the base tunnel, and the mountain line while it is maintained', () => {
    const usual = facts.gotthard(rail, day), closed = facts.gotthard(rail, Math.round((Date.UTC(2027, 0, 12) - origin) / 864e5))
    expect(usual.base).toBeGreaterThan(usual.mountain)
    if (rail.meta.start === '2026-12-13') { expect(closed.base).toBeLessThan(10); expect(closed.mountain).toBeGreaterThan(70) }
    // the train to follow really is fast
    const v = rail.info(usual.key, day, usual.time)
    expect(v.visible).toBe(true); expect(v.speed).toBeGreaterThan(120)
  })
  test('a day has a longest ride and services of every kind', () => {
    const n = facts.numbers([rail, bus], day)
    for (const [mode, trips] of n.trips.entries()) if (bus || (mode !== 2)) expect(trips, `mode ${mode}`).toBeGreaterThan(100)
    expect(n.longest.minutes).toBeGreaterThan(240)
    expect(n.groups.slice(0, 5).reduce((a, b) => a + b, 0)).toBe(n.trips[0])
  }, 30000)
})
