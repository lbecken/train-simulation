// Which stops of the selected line get a dot, and where the name of the next one goes.
/** Lowest zoom at which each stop has room for a dot of its own. Both ends of the line always have one. */
export function thin(stops: { x: number; y: number }[], gap = 11) {
  const from: number[] = stops.map((_, i) => (i === 0 || i === stops.length - 1 ? 0 : 99)), order = stops.map((_, i) => i)
  for (let z = 6; z < 18; z++) for (const i of order) {
    if (from[i] !== 99) continue
    if (order.every((j) => from[j] === 99 || Math.hypot(stops[i]!.x - stops[j]!.x, stops[i]!.y - stops[j]!.y) * 512 * 2 ** z >= gap)) from[i] = z
  }
  return from.map((z) => Math.min(z, 18))
}

/** Side of the stop where its name does not lie on the line. */
export function anchorOf(slope: number) {
  const a = ((slope % Math.PI) + Math.PI) % Math.PI, eighth = Math.PI / 8 // y points down, so a falling line has a positive slope
  return a < eighth || a > 7 * eighth ? 'top' : a < 3 * eighth ? 'top-right' : a < 5 * eighth ? 'left' : 'top-left'
}
