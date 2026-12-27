// Places on the globe and in a flat local frame: x east, y north, z up, in metres.
// Everything is computed with doubles and handed to the graphics card relative to a nearby origin.
const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), RAD = Math.PI / 180

export interface Place { lon: number; lat: number }
export type Vec = [number, number, number]
export interface Local { lon: number; lat: number; origin: Vec; east: Vec; north: Vec; up: Vec }

export function globe(lon: number, lat: number, height: number): Vec {
  const s = Math.sin(lat * RAD), c = Math.cos(lat * RAD), n = A / Math.sqrt(1 - E2 * s * s)
  return [(n + height) * c * Math.cos(lon * RAD), (n + height) * c * Math.sin(lon * RAD), (n * (1 - E2) + height) * s]
}

export function local(lon: number, lat: number): Local {
  const sl = Math.sin(lon * RAD), cl = Math.cos(lon * RAD), s = Math.sin(lat * RAD), c = Math.cos(lat * RAD)
  return { lon, lat, origin: globe(lon, lat, 0), east: [-sl, cl, 0], north: [-s * cl, -s * sl, c], up: [c * cl, c * sl, s] }
}

const dot = (a: Vec, x: number, y: number, z: number) => a[0] * x + a[1] * y + a[2] * z
export function toLocal(f: Local, lon: number, lat: number, height: number): Vec {
  const p = globe(lon, lat, height), x = p[0] - f.origin[0], y = p[1] - f.origin[1], z = p[2] - f.origin[2]
  return [dot(f.east, x, y, z), dot(f.north, x, y, z), dot(f.up, x, y, z)]
}

/** Back from the local frame. Good to a millimetre near the surface after three rounds. */
export function toPlace(f: Local, x: number, y: number, z: number): Place & { height: number } {
  const gx = f.origin[0] + f.east[0] * x + f.north[0] * y + f.up[0] * z, gy = f.origin[1] + f.east[1] * x + f.north[1] * y + f.up[1] * z, gz = f.origin[2] + f.north[2] * y + f.up[2] * z
  const p = Math.hypot(gx, gy)
  let lat = Math.atan2(gz, p * (1 - E2)), height = 0
  for (let i = 0; i < 4; i++) { const s = Math.sin(lat), n = A / Math.sqrt(1 - E2 * s * s); height = p / Math.cos(lat) - n; lat = Math.atan2(gz, p * (1 - (E2 * n) / (n + height))) }
  return { lon: Math.atan2(gy, gx) / RAD, lat: lat / RAD, height }
}

/** Column-major matrix that moves things from one local frame into another. */
export function between(from: Local, to: Local): number[] {
  const d: Vec = [from.origin[0] - to.origin[0], from.origin[1] - to.origin[1], from.origin[2] - to.origin[2]], m: number[] = []
  for (const axis of [from.east, from.north, from.up]) m.push(dot(to.east, ...axis), dot(to.north, ...axis), dot(to.up, ...axis), 0)
  return [...m, dot(to.east, ...d), dot(to.north, ...d), dot(to.up, ...d), 1]
}

/** A flat grid of metres for quick searches: only right in scale near 46.8 degrees north. */
export const KX = Math.cos(46.8 * RAD) * 111320, KY = 111320
