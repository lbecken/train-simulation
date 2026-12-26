// Reads the packed timetable files written by pipeline/pack.py.

type Kind = 'i4' | 'u4' | 'u2' | 'u1'
type Column = Int32Array | Uint32Array | Uint16Array | Uint8Array
interface ArrayInfo { type: Kind; offset: number; count: number; enc: string }

export interface Formation { name: string; length: number; cars: string }
export interface Meta { version: string; start: string; days: number; modes: number[]; strings: string[]; flags: string[]; formations: (Formation | null)[] }

const BYTES: Record<Kind, number> = { i4: 4, u4: 4, u2: 2, u1: 1 }

function column(info: ArrayInfo, body: Uint8Array): Column {
  const size = BYTES[info.type]
  let raw = body.slice(info.offset, info.offset + info.count * size)
  if (info.enc.includes('shuffle') && size > 1) {
    const mixed = raw
    raw = new Uint8Array(mixed.length)
    for (let b = 0; b < size; b++) for (let i = 0, p = b * info.count; i < info.count; i++) raw[i * size + b] = mixed[p + i]!
  }
  const out = info.type === 'i4' ? new Int32Array(raw.buffer) : info.type === 'u4' ? new Uint32Array(raw.buffer) : info.type === 'u2' ? new Uint16Array(raw.buffer) : raw
  if (info.enc.includes('delta')) for (let i = 1; i < out.length; i++) out[i] = out[i]! + out[i - 1]!
  return out
}

export function parse(buffer: ArrayBuffer): { meta: Meta; get: (name: string) => Column } {
  if (new TextDecoder().decode(new Uint8Array(buffer, 0, 4)) !== 'SNS1') throw new Error('Not a timetable file')
  const length = new DataView(buffer).getUint32(4, true)
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, length))) as { meta: Meta; arrays: Record<string, ArrayInfo> }
  const body = new Uint8Array(buffer, 8 + length)
  return {
    meta: header.meta,
    get(name) {
      const info = header.arrays[name]
      if (!info) throw new Error(`Missing column ${name}`)
      return column(info, body)
    },
  }
}

export async function fetchPacked(url: string, progress?: (share: number) => void) {
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`)
  const total = Number(response.headers.get('content-length')) || 0
  let seen = 0
  const counted = response.body.pipeThrough(new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, out) { seen += chunk.length; if (total) progress?.(Math.min(1, seen / total)); out.enqueue(chunk) },
  }))
  return parse(await new Response(counted.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
