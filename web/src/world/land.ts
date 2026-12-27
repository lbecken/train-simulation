// Height of the ground, from the open Mapterhorn elevation tiles. Runs in the worker.
const SIZE = 512, RANGE = 2 ** 8
interface Tile { data: Uint8ClampedArray | null; used: number }

export class Land {
  private tiles = new Map<string, Tile>()
  private tick = 0
  private running = 0
  private queue: [string, string][] = []
  private silent = false // the service does not answer: do not wait for it again

  private want(z: number, x: number, y: number): Tile {
    const key = `${z}/${x}/${y}`
    let t = this.tiles.get(key)
    if (!t) {
      t = { data: null, used: 0 }
      this.tiles.set(key, t)
      this.queue.push([key, `https://tiles.mapterhorn.com/${key}.webp`])
      this.pump()
      if (this.tiles.size > 90) for (const [k] of [...this.tiles].filter(([, v]) => v.data).sort((a, b) => a[1].used - b[1].used).slice(0, 30)) this.tiles.delete(k)
    }
    t.used = ++this.tick
    return t
  }
  private pump() {
    while (this.running < 4 && this.queue.length) {
      const [key, url] = this.queue.pop()!
      this.running++
      void this.load(url).then((data) => { const t = this.tiles.get(key); this.silent = false; if (t) t.data = data }, () => { setTimeout(() => this.tiles.delete(key), 20000) }).finally(() => { this.running--; this.pump() })
    }
  }
  private async load(url: string) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${url}: ${response.status}`)
    const image = await createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    const context = new OffscreenCanvas(SIZE, SIZE).getContext('2d', { willReadFrequently: true })!
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, SIZE, SIZE).data
  }

  /** Metres above sea level, NaN until the tile has arrived. Fine tiles are asked for only where it matters. */
  at(lon: number, lat: number, fine = false): number {
    const mx = (lon + 180) / 360, my = 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)
    for (const zoom of fine ? [14, 12] : [12]) {
      const n = 2 ** zoom, tx = Math.floor(mx * n), ty = Math.floor(my * n), data = this.want(zoom, tx, ty).data
      if (!data) continue
      const px = Math.min(SIZE - 1.001, Math.max(0, (mx * n - tx) * SIZE - 0.5)), py = Math.min(SIZE - 1.001, Math.max(0, (my * n - ty) * SIZE - 0.5)), x = Math.floor(px), y = Math.floor(py), u = px - x, v = py - y
      const read = (i: number) => data[i]! * RANGE + data[i + 1]! + data[i + 2]! / RANGE - 32768, o = (y * SIZE + x) * 4
      return (read(o) * (1 - u) + read(o + 4) * u) * (1 - v) + (read(o + SIZE * 4) * (1 - u) + read(o + SIZE * 4 + 4) * u) * v
    }
    return NaN
  }

  /** Waits until the coarse height of a place is known. */
  async settle(lon: number, lat: number, patience = 8000) {
    const until = Date.now() + patience
    for (;;) {
      const h = this.at(lon, lat)
      if (!Number.isNaN(h) || this.silent) return h
      if (Date.now() > until) { this.silent = true; return h }
      await new Promise((r) => setTimeout(r, 40))
    }
  }
}
