import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { Fleet, Group, Mode } from '../src/sim'
import { build } from '../src/world/build'
import { COUNT, DESIGNS, trainOf } from '../src/world/stock'

const raw = gunzipSync(readFileSync('public/data/main.sns')), fleet = new Fleet(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, 0)

describe('trains of the 3D view', () => {
  test('every service has one, about as long as the timetable says', () => {
    const seen = new Set<string>()
    let services = 0
    for (let trip = 0; trip < fleet.tripLabel.length; trip++) {
      const label = fleet.tripLabel[trip]!, formation = fleet.meta.formations[fleet.tripFormation[trip]!] ?? undefined, v = fleet.vehicle(trip, 30)
      if (v.mode !== Mode.Train) continue
      const line = fleet.text(label, 0) || fleet.text(label, 1), key = `${fleet.text(label, 3)}|${line}|${formation?.name}|${formation?.cars}`
      services++
      if (seen.has(key)) continue
      seen.add(key)
      const t = trainOf(v.mode, fleet.text(label, 3), line, v.group <= Group.RegioExpress, formation)!
      expect(t.cars.length).toBeGreaterThan(0)
      // the Seetal trains and the short units are known better here than in the source
      if (formation && !/RABe 52[06]$/.test(formation.name)) expect(Math.abs(t.length - formation.length), key).toBeLessThan(6)
      // a cab leads, except where the source lists coaches without their engine
      const first = t.cars[0]!, plan = DESIGNS[first.design]!.plan
      if (!formation || /^[ML]/.test(formation.cars) || formation.name.includes('ICN')) expect(!!(first.turned ? plan.tail : plan.nose), key).toBe(true)
    }
    expect(services).toBeGreaterThan(10000)
    // worker and page count the cars separately and must agree
    expect(DESIGNS.length).toBe(COUNT)
  })
  test.each([['near', true], ['far', false]] as const)('their models are sound %s', (_, fine) => {
    let all = 0
    for (const d of DESIGNS) {
      const g = build(d.plan, d.livery, fine), p = g.attributes.position!, n = g.attributes.normal!, top = Math.max(...d.plan.outline.map((x) => x[1]))
      g.computeBoundingBox()
      const { min, max } = g.boundingBox!, name = `${d.livery.colours.body} ${d.plan.length} m`
      expect(p.array.every(Number.isFinite), name).toBe(true)
      expect(max.x, name).toBeLessThan(d.plan.length / 2 + 0.6); expect(min.x, name).toBeGreaterThan(-d.plan.length / 2 - 2) // half of a shared bogie
      if (d.plan.bogies.some((b) => !b.other)) expect(Math.abs(min.z), name).toBeLessThan(0.02)
      expect(max.y, name).toBeLessThan(1.78); expect(max.y + min.y, name).toBeCloseTo(0, 1)
      expect(max.z, name).toBeLessThan(d.plan.pantographs?.length ? 5.5 : top + 0.5)
      let bent = 0
      for (let i = 0; i < n.count; i++) bent = Math.max(bent, Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1))
      expect(bent, name).toBeLessThan(0.05)
      expect(p.count / 3, name).toBeLessThan(fine ? 14000 : 4000)
      all += p.count / 3
      g.dispose()
    }
    console.log(fine ? 'near' : 'far', DESIGNS.length, 'designs,', Math.round(all / DESIGNS.length), 'triangles on average')
  }, 30000) // builds every train there is: seconds of real work on a slow machine
})
