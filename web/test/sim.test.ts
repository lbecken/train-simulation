// Checks the engine against the real packed timetable (public/data).
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { beforeAll, describe, expect, test } from 'vitest'
import { sharing } from '../tools/sharing'
import { anchorOf, thin } from '../src/calls'
import { finish, settle } from '../src/meets'
import { Fleet, Group, keyDay, keyTrip, metresAt, Mode } from '../src/sim'

const load = (name: string, pack: number) => {
  const raw = gunzipSync(readFileSync(new URL(`../public/data/${name}.sns`, import.meta.url)))
  return new Fleet(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, pack)
}
const HOUR = 3600
let main: Fleet, bus: Fleet, tuesday: number

beforeAll(() => {
  main = load('main', 0)
  bus = load('bus', 1)
  // the second Tuesday in January is an ordinary working day in every timetable year
  const start = new Date(main.meta.start + 'T00:00:00Z'), year = start.getUTCFullYear() + 1
  const jan = new Date(Date.UTC(year, 0, 8))
  while (jan.getUTCDay() !== 2) jan.setUTCDate(jan.getUTCDate() + 1)
  tuesday = Math.round((jan.getTime() - start.getTime()) / 864e5)
}, 60000)

describe('stops of the selected line', () => {
  test('every kind of vehicle stands exactly at the dot of its stop', () => {
    const seen = new Set<number>()
    let worst = 0
    for (const f of [main, bus]) {
      f.update(tuesday, 15 * HOUR)
      let n = 0
      for (const v of f.active.values()) {
        if (n++ % 7 || keyDay(v.key) !== tuesday) continue
        const { stops } = f.route(v.key)
        for (const c of stops) { const at = f.locate(v, v.dep[c.index]! - 0.01); if (at) { seen.add(v.mode); worst = Math.max(worst, Math.hypot(at.x - c.x, at.y - c.y) * metresAt(c.y)) } }
      }
    }
    expect([...seen].sort()).toEqual([Mode.Train, Mode.Tram, Mode.Bus, Mode.Boat, Mode.Funicular, Mode.Cable].sort())
    expect(worst).toBeLessThan(1)
  }, 30000)
  test('dots keep their distance and names stay off the line', () => {
    const from = thin([0, 1, 2, 3, 4].map((i) => ({ x: 0.5 + i * 1e-5, y: 0.5 })))
    expect(from[0]).toBe(0); expect(from[4]).toBe(0)
    expect(from[1]).toBeGreaterThan(from[2]! - 1)
    expect(from[1]).toBe(12) // the first zoom at which 1e-5 of the world is at least 11 pixels
    expect([0, Math.PI / 4, Math.PI / 2, -Math.PI / 4, Math.PI].map(anchorOf)).toEqual(['top', 'top-right', 'left', 'top-left', 'top'])
  })
})

describe('national picture', () => {
  test('no train is faster than trains in Switzerland are, and none leaves before it arrives', () => {
    let fastest = 0, wrong = 0
    for (let t = 7 * HOUR; t < 8 * HOUR; t += 60) {
      main.update(tuesday, t)
      for (const v of main.active.values()) {
        if (v.mode !== Mode.Train) continue
        for (let i = 1; i < v.count; i++) if (v.dep[i]! < v.arr[i]! || v.arr[i]! <= v.dep[i - 1]!) wrong++
        const own = t - (keyDay(v.key) - tuesday) * 24 * HOUR, p = main.locate(v, own), a = p && { x: p.x, y: p.y }, b = main.locate(v, own + 5)
        if (a && b) fastest = Math.max(fastest, (Math.hypot(b.x - a.x, b.y - a.y) * metresAt(a.y) * 3.6) / 5)
      }
    }
    expect(wrong).toBe(0)
    expect(fastest).toBeGreaterThan(140); expect(fastest).toBeLessThan(210)
  }, 30000)
  test('a working morning has the expected number of vehicles', () => {
    main.update(tuesday, 8 * HOUR)
    bus.update(tuesday, 8 * HOUR)
    const trains = [...main.active.values()].filter((v) => v.mode === Mode.Train).length
    expect(trains).toBeGreaterThan(500)
    expect(trains).toBeLessThan(1100)
    expect(bus.active.size).toBeGreaterThan(2500)
  })

  test('nearly every running train has a position on the map', () => {
    main.update(tuesday, 8 * HOUR)
    const trains = [...main.active.values()].filter((v) => v.mode === Mode.Train)
    const placed = trains.filter((v) => main.locate(v, 8 * HOUR)).length
    expect(placed / trains.length).toBeGreaterThan(0.93)
  })

  test('services after midnight still belong to the day before', () => {
    main.update(tuesday + 1, 600)
    expect([...main.active.values()].some((v) => v.mode === Mode.Train)).toBe(true)
  })
})

describe('movement', () => {
  for (const [name, get, limit] of [['trains', () => main, 255], ['buses', () => bus, 130]] as const) {
    test(`${name} never jump and stay within a plausible speed`, () => {
      const fleet = get(), t0 = 8 * HOUR
      fleet.update(tuesday, t0)
      let checked = 0, fast = 0
      const worst: [number, string][] = []
      for (const v of fleet.active.values()) {
        let last = fleet.locate(v, t0)
        for (let t = t0 + 5; t <= t0 + 300; t += 5) {
          const at = fleet.locate(v, t)
          if (at && last) {
            const kmh = (Math.hypot(at.x - last.x, at.y - last.y) * metresAt(at.y) * 3.6) / 5
            checked++
            if (kmh > limit) { fast++; worst.push([Math.round(kmh), fleet.info(v.key, tuesday, t).line + ' ' + fleet.info(v.key, tuesday, t).stops.map((s) => s.name).slice(0, 2).join('–')]) }
          }
          last = at
        }
      }
      worst.sort((a, b) => b[0] - a[0])
      if (fast) console.log(name, 'too fast', fast, 'of', checked, worst.slice(0, 4))
      expect(fast / checked).toBeLessThan(0.002)
    })
  }

  test('times always move forward', () => {
    for (const fleet of [main, bus]) {
      fleet.update(tuesday, 17 * HOUR)
      for (const v of fleet.active.values()) for (let i = 1; i < v.count; i++) {
        expect(v.arr[i]!).toBeGreaterThan(v.dep[i - 1]!)
        expect(v.dep[i]!).toBeGreaterThanOrEqual(v.arr[i]!)
      }
    }
  })

  test('the cars of a train form one connected line of the right length', () => {
    main.update(tuesday, 8 * HOUR)
    let bad = 0, all = 0
    for (const v of main.active.values()) {
      if (v.mode !== Mode.Train) continue
      const at = main.locate(v, 8 * HOUR)
      if (!at) continue
      const cars = main.body(v, at), step = v.length / cars.length
      for (let i = 1; i < cars.length; i++) {
        const d = Math.hypot(cars[i]!.x - cars[i - 1]!.x, cars[i]!.y - cars[i - 1]!.y) * metresAt(at.y)
        all++
        if (d < step * 0.8 || d > step * 1.05) bad++
      }
    }
    expect(bad / all).toBeLessThan(0.01)
  })
})

describe('boards', () => {
  test('Bern shows ordered departures with platforms and no train ending there', () => {
    const bern = main.search('Bern', 1)[0]!
    expect(bern.name).toBe('Bern')
    const rows = main.board(bern.station, tuesday, 10 * HOUR + 1700, false, 20, (m) => m === Mode.Train)
    expect(rows).toHaveLength(20)
    expect(rows.every((r, i) => !i || r.time >= rows[i - 1]!.time)).toBe(true)
    expect(rows.every((r) => r.platform && r.place !== 'Bern')).toBe(true)
    expect(rows[0]!.time).toBeLessThan(10 * 60 + 45)
  })

  test('a train on the board leaves the station at the printed time', () => {
    const bern = main.search('Bern', 1)[0]!
    for (const row of main.board(bern.station, tuesday, 9 * HOUR, false, 40, (m) => m === Mode.Train)) {
      const v = main.vehicle(keyTrip(row.key), row.day), info = main.info(row.key, tuesday, row.time * 60)
      const i = info.stops.findIndex((s) => s.station === bern.station && s.dep === row.time)
      expect(v.dep[i]! - row.time * 60).toBeGreaterThanOrEqual(0)
      expect(v.dep[i]! - row.time * 60).toBeLessThanOrEqual(150)
    }
  })

  test('long-distance trains carry a published formation', () => {
    const rows = main.board(main.search('Zürich HB', 1)[0]!.station, tuesday, 9 * HOUR, false, 200, (m) => m === Mode.Train).filter((r) => r.cat === 'IC')
    const known = rows.filter((r) => main.info(r.key, tuesday, r.time * 60).formation)
    expect(rows.length).toBeGreaterThan(5)
    expect(known.length / rows.length).toBeGreaterThan(0.85)
    expect(rows[0]!.group).toBe(Group.Long)
  })
})

describe('trains at platforms', () => {
  test('trains that start, end or reverse stand centred at their platform', () => {
    let standing = 0, centred = 0
    for (let t = 8 * HOUR; t < 9 * HOUR; t += 600) {
      main.update(tuesday, t)
      for (const v of main.active.values()) {
        const at = v.mode === Mode.Train ? main.locate(v, t - (keyDay(v.key) - tuesday) * 86400) : null
        if (!at?.standing) continue
        const cars = main.body(v, at), a = cars[0]!, b = cars[cars.length - 1]!, off = Math.hypot((a.x + b.x) / 2 - at.x, (a.y + b.y) / 2 - at.y) * metresAt(at.y)
        standing++
        if (off < 15) centred++
      }
    }
    expect(standing).toBeGreaterThan(500)
    expect(centred / standing).toBeGreaterThan(0.9)
  })

  test('trams with the same minute at the same stop queue, and all still leave within their minute', () => {
    const d = main.day(tuesday)
    expect(d.second.size).toBeGreaterThan(500)
    let stops = 0, inside = 0
    for (const trip of [...d.second].slice(0, 600)) {
      const v = main.vehicle(trip, tuesday), m = main.minutes(trip)
      expect(v.dep[0]).toBe(m[1]! * 60 + 30)
      for (let i = 0; i < v.count; i++) { stops++; if (v.dep[i]! >= m[2 * i + 1]! * 60 && v.dep[i]! < m[2 * i + 1]! * 60 + 60) inside++ }
    }
    expect(inside / stops).toBeGreaterThan(0.99)
  })

  test('a train that turns around is one vehicle, not two', () => {
    const d = main.day(tuesday), at = new Map([...d.trip].map((trip, i) => [trip, i]))
    expect(d.next.size).toBeGreaterThan(5000)
    for (const [trip, next] of d.next) expect(d.until[at.get(trip)!]).toBe(d.from[at.get(next)!])
  })
})

describe('trains that meet', () => {
  test('hardly any drive through each other on a single track', () => {
    const met = new Set<string>()
    let most = 0
    for (let t = 10 * HOUR; t < 10.25 * HOUR; t += 10) {
      const { pairs, trains } = sharing(main, tuesday, t)
      most = Math.max(most, trains)
      for (const p of pairs) if (p.facing && !p.standing) met.add(`${p.a.key} ${p.b.key}`)
    }
    expect(most).toBeGreaterThan(700)
    expect(met.size).toBeLessThan(6) // it was 38 before the meetings were settled
  })
  test('settling keeps the order of all times and the exact seconds of the railways, and nearly always the printed minute', () => {
    const d = main.day(tuesday), trips = [...d.trip].filter((t) => main.patternMode[main.tripPattern[t]!] === Mode.Train)
    let later = 0, slowed = 0, over = 0, stops = 0
    for (const t of trips) {
      const plan = main.plan(t, tuesday), v = main.vehicle(t, tuesday)
      slowed += v.holds?.size ?? 0
      for (let i = 0; i < v.count; i++) {
        if (i) expect(v.arr[i]!).toBeGreaterThan(v.dep[i - 1]!)
        expect(v.dep[i]!).toBeGreaterThanOrEqual(v.arr[i]! - 1e-6)
        stops++
        if (i === v.count - 1 || v.dep[i] === plan.dep[i]) continue
        later++
        // never before the train may leave, and where nothing else helps up to a minute after the printed one
        expect(v.dep[i]!, `${main.tripNumber[t]} stop ${i}`).toBeGreaterThan(plan.soonest[i]! - 1e-3)
        expect(v.dep[i]!, `${main.tripNumber[t]} stop ${i}`).toBeLessThan(plan.latest[i]! + 60.001)
        if (Math.floor(v.dep[i]! / 60 + 1e-6) !== Math.floor(plan.dep[i]! / 60)) over++
      }
    }
    expect(later).toBeGreaterThan(500); expect(slowed).toBeGreaterThan(200); expect(over / stops).toBeLessThan(0.002)
  })
  test('most meetings can be settled', () => {
    const d = main.day(tuesday), trips = [...d.trip].filter((t) => main.patternMode[main.tripPattern[t]!] === Mode.Train), until = trips.map((t) => d.until[d.trip.indexOf(t)]!)
    const r = finish(settle(main, trips.map((t) => main.plan(t, tuesday)), until))
    expect(r.met).toBeGreaterThan(1000); expect(r.left() / r.met).toBeLessThan(0.05)
  })
  test('the evening prepares the next day without changing it', () => {
    const a = load('main', 0), b = load('main', 0), at = (f: Fleet) => { const l: number[] = []; for (const v of f.active.values()) { const p = f.locate(v, 6 * HOUR); if (p) l.push(v.key, p.x, p.y) } return l }
    for (let t = 20.5 * HOUR; t < 24 * HOUR; t += 60) a.update(tuesday, t)
    a.update(tuesday + 1, 6 * HOUR); b.update(tuesday + 1, 6 * HOUR)
    expect(at(a)).toEqual(at(b))
  }, 20000)
})

test('search ignores accents and prefers busy stations', () => {
  expect(main.search('zurich', 1)[0]!.name).toBe('Zürich HB')
  expect(main.search('geneve', 1)[0]!.name).toContain('Genève')
})

test('a frame for the whole country is fast', () => {
  main.update(tuesday, 17 * HOUR + 1200)
  bus.update(tuesday, 17 * HOUR + 1200)
  const start = performance.now()
  for (let k = 0; k < 10; k++) for (const f of [main, bus]) for (const v of f.active.values()) f.locate(v, 17 * HOUR + 1200 + k)
  const each = (performance.now() - start) / 10
  console.log('positions of', main.active.size + bus.active.size, 'vehicles in', each.toFixed(2), 'ms')
  expect(each).toBeLessThan(40)
})

describe('the way ahead, for the view from the front', () => {
  test('its points stay where they are while the train moves over them, also into the next hop', () => {
    const number = main.numbered(865, tuesday, 10.4 * HOUR), v = (main.update(tuesday, 10.4 * HOUR), main.active.get(number)!)
    expect(main.info(number, tuesday, 10.4 * HOUR).number).toBe(865)
    const look = (t: number) => { const a = { ...main.locate(v, t)! }, b = main.locate(v, t + 1)!; return { hop: a.hop, ...main.line(v, a, b, v.length, 60, 900, 10) } }
    const near = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) * metresAt(a.y)
    for (const t of [10.4 * HOUR, v.dep[0]! + 60, v.arr[1]! - 40]) {
      const one = look(t), two = look(t + 5)
      expect(one.s1 - one.s0).toBeGreaterThan(1)
      expect(one.points.length).toBeGreaterThan(80)
      expect(two.hop).toBe(one.hop)
      expect(two.s0).toBeGreaterThan(one.s1)
      const shift = two.first - one.first
      let worst = 0
      for (let i = 0; i + shift < one.points.length && i < two.points.length; i++) worst = Math.max(worst, near(two.points[i]!, one.points[i + shift]!))
      expect(worst).toBeLessThan(0.1)
      for (let i = 1; i < one.points.length; i++) expect(near(one.points[i]!, one.points[i - 1]!)).toBeLessThan(10.6)
    }
  })
  test('where a train changes direction the camera waits instead of running on', () => {
    main.update(tuesday, 12 * HOUR)
    let turns = 0
    for (const v of main.active.values()) {
      if (v.mode !== Mode.Train || keyDay(v.key) !== tuesday) continue
      for (let i = 1; i + 1 < v.count; i++) {
        const a = main.locate(v, v.arr[i]! - 1), before = a && { ...a }, after = main.locate(v, v.dep[i]! + 20)
        if (!before || !after || before.hop === after.hop) continue
        const l = main.line(v, before, after, v.length, 60, 400, 10)
        expect(l.s1 - l.s0).toBeGreaterThan(-1); expect(l.s1 - l.s0).toBeLessThan(900)
        if (l.s1 === l.s0) turns++
      }
    }
    expect(turns).toBeGreaterThan(3)
  }, 20000)
})
