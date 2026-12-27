import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { Fleet, Group, Mode } from '../src/sim'
import { build } from '../src/world/build'
import { COUNT, DESIGNS, vehicleOf } from '../src/world/town'

const pack = (name: string, i: number) => { const raw = gunzipSync(readFileSync(`public/data/${name}.sns`)); return new Fleet(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, i) }
const KIND = { [Mode.Tram]: 'tram', [Mode.Bus]: 'bus', [Mode.Boat]: 'boat', [Mode.Funicular]: 'slope', [Mode.Cable]: 'cabin' } as Record<number, string>

describe('vehicles of the 3D view', () => {
  test.each([['main', 0], ['bus', 1]] as const)('every service in %s has one of its kind', (name, i) => {
    const fleet = pack(name, i), seen = new Set<string>(), services = new Map<number, number>(), looks = new Map<number, Set<number>>()
    for (let trip = 0; trip < fleet.tripLabel.length; trip++) {
      const label = fleet.tripLabel[trip]!, formation = fleet.meta.formations[fleet.tripFormation[trip]!] ?? undefined, mode = fleet.patternMode[fleet.tripPattern[trip]!]!, share = mode === Mode.Boat ? trip % 8 : 0
      services.set(mode, (services.get(mode) ?? 0) + 1)
      const long = mode === Mode.Train && fleet.vehicle(trip, 30).group <= Group.RegioExpress, key = `${mode}|${fleet.text(label, 3)}|${fleet.text(label, 1)}|${fleet.text(label, 0)}|${long}|${formation?.name}|${formation?.cars}|${share}`
      if (seen.has(key)) continue
      seen.add(key)
      const t = vehicleOf(mode, fleet.text(label, 3), fleet.text(label, 1), fleet.text(label, 0), long, formation, share)
      expect(t.cars.length).toBeGreaterThan(0)
      const first = t.cars[0]!, { plan, kind } = DESIGNS[first.design]!
      if (!looks.has(mode)) looks.set(mode, new Set())
      looks.get(mode)!.add(first.design)
      if (mode !== Mode.Train) { expect(kind, key).toBe(KIND[mode]); expect(t.cars.every((c) => DESIGNS[c.design]!.kind === kind)).toBe(true); continue }
      // the Seetal trains and the short units are known better here than in the source
      if (formation && !/RABe 52[06]$/.test(formation.name)) expect(Math.abs(t.length - formation.length), key).toBeLessThan(6)
      // a cab leads, except where the source lists coaches without their engine
      if (!formation || /^[ML]/.test(formation.cars) || formation.name.includes('ICN')) expect(!!(first.turned ? plan.tail : plan.nose), key).toBe(true)
    }
    if (name === 'main') { for (const [mode, least] of [[Mode.Train, 10000], [Mode.Tram, 10000], [Mode.Boat, 1000], [Mode.Funicular, 1000], [Mode.Cable, 10000]] as const) expect(services.get(mode)).toBeGreaterThan(least); expect(looks.get(Mode.Tram)!.size).toBeGreaterThan(9); expect(looks.get(Mode.Boat)!.size).toBeGreaterThan(6) }
    else { expect(services.get(Mode.Bus)).toBeGreaterThan(100000); expect(looks.get(Mode.Bus)!.size).toBeGreaterThan(20) }
    // worker and page count the cars separately and must agree
    expect(DESIGNS.length).toBe(COUNT)
  }, 30000)
  test.each([['near', true], ['far', false]] as const)('their models are sound %s', (_, fine) => {
    let all = 0
    for (const d of DESIGNS) {
      const g = build(d.plan, d.livery, fine), p = g.attributes.position!, n = g.attributes.normal!, top = Math.max(...d.plan.outline.map((x) => x[1]))
      g.computeBoundingBox()
      const { min, max } = g.boundingBox!, name = `${d.livery.colours.body} ${d.plan.length} m`
      expect(p.array.every(Number.isFinite), name).toBe(true)
      expect(max.x, name).toBeLessThan(d.plan.length / 2 + 0.6); expect(min.x, name).toBeGreaterThan(-d.plan.length / 2 - 2) // half of a shared bogie
      if (d.plan.bogies.some((b) => !b.other)) expect(Math.abs(min.z), name).toBeLessThan(0.02)
      expect(max.y, name).toBeLessThan(d.kind === 'boat' ? top : 1.8); expect(max.y + min.y, name).toBeCloseTo(0, 1)
      expect(max.z, name).toBeLessThan(d.plan.pantographs?.length || d.plan.poles ? 5.6 : d.kind === 'cabin' ? 4.6 : top + 0.5)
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
