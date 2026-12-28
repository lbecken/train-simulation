// Finds trains that occupy the same stretch of track, from the positions of their cars alone.
import { keyDay, metresAt, Mode, type Fleet, type Vehicle } from '../src/sim'

export interface Pair { a: Vehicle; b: Vehicle; facing: boolean; standing: number; x: number; y: number }

/** Every pair of trains whose cars lie on top of each other at a moment, and the number of trains under way. */
export function sharing(f: Fleet, day: number, t: number): { pairs: Pair[]; trains: number } {
  f.update(day, t)
  const at: { v: Vehicle; cars: { x: number; y: number; angle: number }[]; standing: boolean }[] = []
  for (const v of f.active.values()) {
    if (v.mode !== Mode.Train) continue
    const spot = f.locate(v, t + (day - keyDay(v.key)) * 86400)
    if (spot) at.push({ v, cars: f.body(v, spot), standing: spot.standing })
  }
  const cells = new Map<number, [number, number][]>(), size = 40 / metresAt(0.352), pairs = new Map<string, Pair>()
  at.forEach((o, i) => o.cars.forEach((c, k) => { const key = Math.floor(c.x / size) * 1e7 + Math.floor(c.y / size), l = cells.get(key); if (l) l.push([i, k]); else cells.set(key, [[i, k]]) }))
  at.forEach((o, i) => o.cars.forEach((c) => {
    const cx = Math.floor(c.x / size), cy = Math.floor(c.y / size), m = metresAt(c.y)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const [j, k] of cells.get((cx + dx) * 1e7 + cy + dy) ?? []) {
      if (j <= i) continue
      const p = at[j]!, d = p.cars[k]!, ex = (d.x - c.x) * m, ey = (d.y - c.y) * m, along = ex * Math.cos(c.angle) + ey * Math.sin(c.angle), side = -ex * Math.sin(c.angle) + ey * Math.cos(c.angle)
      if (Math.abs(along) > 14 || Math.abs(side) > 1.3) continue
      const turn = Math.abs(Math.atan2(Math.sin(d.angle - c.angle), Math.cos(d.angle - c.angle)))
      if (turn > 0.35 && turn < Math.PI - 0.35) continue // crossing on another level or on a diamond
      const id = `${o.v.key}|${p.v.key}`
      if (!pairs.has(id)) pairs.set(id, { a: o.v, b: p.v, facing: turn > 1.5, standing: +o.standing + +p.standing, x: c.x, y: c.y })
    }
  }))
  return { pairs: [...pairs.values()], trains: at.length }
}
