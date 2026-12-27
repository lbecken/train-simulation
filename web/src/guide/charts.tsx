// The guide's diagrams. Each one can be read by pointer, finger or arrow keys: the line below it says what is under the mark.
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { clockText } from '../clock'
import { colourOf } from '../palette'
import { dark } from '../store'

export const WIDTH = 372
export const range = (n: number) => Array.from({ length: n }, (_, i) => i)
export const Key = ({ items }: { items: [string, string][] }) => <ul class="key">{items.map(([name, look]) => <li key={name}><i class={look} style={look.startsWith('#') ? { background: look } : undefined} />{name}</li>)}</ul>

interface PlotProps {
  title: string; height: number; /** How many marks there are, and the one a pointer is next to. */ count: number; near: (x: number, y: number) => number
  read: (i: number) => string; rest?: string; keys?: [string, string][]; lanes?: [string, string]; children: (i: number) => ComponentChildren
}
export function Plot({ title, height, count, near, read, rest, keys, lanes, children }: PlotProps) {
  const [i, set] = useState(-1), svg = useRef<SVGSVGElement>(null)
  const move = (e: PointerEvent) => { const b = svg.current!.getBoundingClientRect(), s = WIDTH / b.width; set(near((e.clientX - b.left) * s, (e.clientY - b.top) * s)) }
  const key = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (step && count) { e.preventDefault(); set((i + step + (i < 0 && step < 0 ? 1 : 0) + count) % count) }
  }
  return (
    <figure class="plot">
      <figcaption>{title}</figcaption>
      {keys && <Key items={keys} />}
      {lanes && <p class="lane">{lanes[0]}</p>}
      <svg ref={svg} viewBox={`0 0 ${WIDTH} ${height}`} tabIndex={0} role="group" aria-label={title} onPointerMove={move} onPointerDown={move} onPointerLeave={(e) => { if (e.pointerType === 'mouse') set(-1) }} onKeyDown={key} onBlur={() => set(-1)}>{children(i < count ? i : -1)}</svg>
      {lanes && <p class="lane">{lanes[1]}</p>}
      <p class="readout" aria-live="polite">{i >= 0 && i < count ? read(i) : rest ?? '\u00a0'}</p>
    </figure>
  )
}

/** Index of the closest of some points, if one is within reach. */
export const closest = (points: [number, number][], x: number, y: number, reach = 40) => { let best = -1, d = reach; points.forEach((p, i) => { const e = Math.hypot(p[0] - x, p[1] - y); if (e < d) { d = e; best = i } }); return best }

/** One row per hour, one dot per departure: what repeats becomes a column. */
export function Grid({ trains, from, to, now, title, keys, read, rest }: { trains: { time: number; group: number }[]; from: number; to: number; now: number; title: string; keys: [string, string][]; read: (minute: number) => string; rest: number }) {
  const step = (WIDTH - 44) / 60, row = 13, top = 22, x = (m: number) => 40 + m * step, y = (h: number) => top + (h - from + 0.5) * row, minutes = [...new Set(trains.map((t) => t.time % 60))].sort((a, b) => a - b), bottom = top + (to - from) * row
  return (
    <Plot title={title} height={bottom + 4} count={minutes.length} keys={keys} read={(i) => read(minutes[i]!)} rest={read(rest)} near={(px) => { let best = -1, d = 14; minutes.forEach((m, i) => { const e = Math.abs(x(m) - px); if (e < d) { d = e; best = i } }); return best }}>
      {(i) => <>
        {range(to - from).map((k) => <g key={k}><path d={`M${x(0) - 4},${y(from + k)}H${x(59) + 4}`} class="grid" />{k % 3 === 0 && <text x="0" y={y(from + k) + 4} class="axis">{clockText((from + k) * 60)}</text>}</g>)}
        {[0, 15, 30, 45].map((m) => <text key={m} x={x(m)} y="11" text-anchor="middle" class="axis">:{String(m).padStart(2, '0')}</text>)}
        {trains.map((t, k) => <circle key={k} cx={x(t.time % 60)} cy={y(Math.floor(t.time / 60))} r="2.6" class={`${t.group <= 1 ? 'loud' : 'calm'}${i >= 0 && minutes[i] !== t.time % 60 ? ' dim' : ''}`} />)}
        {now >= from * 60 && now < to * 60 && <path d={`M${x(now % 60)},${y(Math.floor(now / 60)) - 6}V${y(Math.floor(now / 60)) + 6}`} class="now" />}
      </>}
    </Plot>
  )
}

const turn = (minute: number, r: number, cx: number, cy: number) => { const a = (minute / 60) * 2 * Math.PI; return `${(cx + r * Math.sin(a)).toFixed(1)},${(cy - r * Math.cos(a)).toFixed(1)}` }
/** Sixty minutes as a dial: arrivals grow inwards, departures outwards. */
export function Dial({ arrive, leave, minute, title, keys, read, rest }: { arrive: number[]; leave: number[]; minute: number; title: string; keys: [string, string][]; read: (m: number) => string; rest: string }) {
  const cx = WIDTH / 2, cy = 146, R = 86, most = Math.max(1, ...arrive, ...leave), size = (n: number) => (n / most) * 44
  const wedge = (m: number, a: number, b: number) => { const w = 0.38; return `M${turn(m - w, a, cx, cy)}A${a},${a} 0 0 1 ${turn(m + w, a, cx, cy)}L${turn(m + w, b, cx, cy)}A${b},${b} 0 0 0 ${turn(m - w, b, cx, cy)}Z` }
  return (
    <Plot title={title} height={292} count={60} keys={keys} read={read} rest={rest} near={(x, y) => { const d = Math.hypot(x - cx, y - cy); return d < 24 || d > 146 ? -1 : (Math.round((Math.atan2(x - cx, cy - y) / (2 * Math.PI)) * 60) + 60) % 60 }}>
      {(i) => <>
        <circle cx={cx} cy={cy} r={R} class="rule" />
        {range(12).map((k) => <path key={k} d={`M${turn(k * 5, R - 2.5, cx, cy)}L${turn(k * 5, R + 2.5, cx, cy)}`} class="tick" />)}
        {range(60).map((m) => <g key={m} class={i >= 0 && i !== m ? 'dim' : ''}>{arrive[m]! > 0 && <path d={wedge(m, R - 3, R - 3 - size(arrive[m]!))} class="calm" />}{leave[m]! > 0 && <path d={wedge(m, R + 3, R + 3 + size(leave[m]!))} class="loud" />}</g>)}
        {[0, 15, 30, 45].map((m) => <text key={m} x={cx + (m === 15 ? 138 : m === 45 ? -138 : 0)} y={cy + (m === 0 ? -136 : m === 30 ? 145 : 4)} text-anchor="middle" class="axis">:{String(m).padStart(2, '0')}</text>)}
        <path d={`M${turn(minute, 27, cx, cy)}L${turn(minute, R + 52, cx, cy)}`} class="now" />
        <text x={cx} y={cy + 7} text-anchor="middle" class="figure">:{String(i >= 0 ? i : Math.floor(minute)).padStart(2, '0')}</text>
      </>}
    </Plot>
  )
}

/** Hubs where they are on the map, joined by the minutes between them. */
export function Hubs({ outline, points, links, title, keys, read, rest }: { outline: string; points: { name: string; x: number; y: number; side: 'l' | 'r' | 't' | 'b' }[]; links: { a: number; b: number; minutes: number }[]; title: string; keys: [string, string][]; read: (i: number) => string; rest?: string }) {
  const mid = links.map((l): [number, number] => [(points[l.a]!.x + points[l.b]!.x) / 2, (points[l.a]!.y + points[l.b]!.y) / 2])
  return (
    <Plot title={title} height={244} count={links.length} keys={keys} read={read} rest={rest} near={(x, y) => closest(mid, x, y)}>
      {(i) => <>
        <path d={outline} class="ground" />
        {links.map((l, k) => <path key={k} d={`M${points[l.a]!.x},${points[l.a]!.y}L${points[l.b]!.x},${points[l.b]!.y}`} class={`${l.minutes <= 60 ? 'stroke loud' : 'stroke calm'}${i === k ? ' thick' : i >= 0 ? ' dim' : ''}`} />)}
        {points.map((p) => <g key={p.name}><circle cx={p.x} cy={p.y} r="4.5" class="stop" /><text x={Math.max(p.side === 'b' ? 24 : 0, p.x + (p.side === 'l' ? -9 : p.side === 'r' ? 9 : 0))} y={p.y + (p.side === 't' ? -10 : p.side === 'b' ? 18 : 4)} text-anchor={p.side === 'l' ? 'end' : p.side === 'r' ? 'start' : 'middle'} class="name halo">{p.name}</text></g>)}
        {links.map((l, k) => <text key={k} x={mid[k]![0]} y={mid[k]![1] + 4.5} text-anchor="middle" class="value halo">{l.minutes}</text>)}
      </>}
    </Plot>
  )
}

/** Columns for the ten parts of a minute, the most frequent one stands out. */
export function Seconds({ bins, title, read, rest, unit }: { bins: number[]; title: string; read: (i: number) => string; rest: string; unit: string }) {
  const most = Math.max(...bins), peak = bins.indexOf(most), slot = WIDTH / bins.length, top = (n: number) => 104 - (n / most) * 84
  return (
    <Plot title={title} height={124} count={bins.length} read={read} rest={rest} near={(x) => Math.min(bins.length - 1, Math.max(0, Math.floor(x / slot)))}>
      {(i) => <>
        {bins.map((n, k) => { const x = k * slot + (slot - 22) / 2, y = Math.min(102, top(n)), r = Math.min(4, 104 - y); return <path key={k} d={`M${x},104V${y + r}q0,${-r} ${r},${-r}h${22 - 2 * r}q${r},0 ${r},${r}V104Z`} class={`${k === peak ? 'loud' : 'calm'}${i >= 0 && i !== k ? ' dim' : ''}`} /> })}
        <path d={`M0,104.5H${WIDTH}`} class="rule" />
        {bins.map((_, k) => <text key={k} x={(k + 0.5) * slot} y="119" text-anchor="middle" class="axis">{k * 6}{k === 0 ? ` ${unit}` : ''}</text>)}
        <text x={(peak + 0.5) * slot} y={top(most) - 7} text-anchor="middle" class="value">{most.toLocaleString('de-CH')}</text>
      </>}
    </Plot>
  )
}

/** The graphic timetable: time to the right, distance downwards. */
export function Strokes({ stops, runs, meets, from, to, now, title, keys, read, rest }: { stops: { name: string; km: number }[]; runs: { key: number; up: boolean; points: [number, number][] }[]; meets: [number, number, number][]; from: number; to: number; now: number; title: string; keys: [string, string][]; read: (i: number) => string; rest?: string }) {
  const left = 104, top = 12, bottom = 262, km = stops[stops.length - 1]?.km ?? 1, x = (t: number) => left + ((t - from) / (to - from)) * (WIDTH - left - 8), y = (d: number) => top + (d / km) * (bottom - top)
  // names that would touch are left out, the line itself has every stop
  let last = -99
  const named = stops.filter((s, i) => { const at = y(s.km), ok = i === 0 || i === stops.length - 1 || (at - last > 13 && bottom - at > 13); if (ok) last = at; return ok })
  const quarters = range(Math.floor((to - from) / 1800) + 1).map((k) => from + k * 1800)
  return (
    <Plot title={title} height={286} count={meets.length} keys={keys} read={read} rest={rest} near={(px, py) => closest(meets.map((m): [number, number] => [x(m[0]), y(m[1])]), px, py)}>
      {(i) => <>
        <clipPath id="strokes"><rect x={left} y="0" width={WIDTH - left - 8} height="286" /></clipPath>
        {named.map((s) => <g key={s.name}><path d={`M${left},${y(s.km).toFixed(1)}H${WIDTH - 8}`} class="grid" /><text x={left - 8} y={y(s.km) + 4} text-anchor="end" class="axis">{s.name}</text></g>)}
        {quarters.map((t) => <g key={t}><path d={`M${x(t).toFixed(1)},${top}V${bottom}`} class="grid" /><text x={x(t)} y={bottom + 20} text-anchor={t === to ? 'end' : 'middle'} class="axis">{clockText(t / 60)}</text></g>)}
        <g clip-path="url(#strokes)">
          {runs.map((r) => <path key={r.key} d={`M${r.points.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('L')}`} class={`stroke ${r.up ? 'calm' : 'loud'}`} />)}
          {now >= from && now <= to && <path d={`M${x(now).toFixed(1)},${top}V${bottom}`} class="now" />}
        </g>
        {meets.map((m, k) => <circle key={k} cx={x(m[0])} cy={y(m[1])} r={i === k ? 6.5 : 4.5} class="meet" />)}
      </>}
    </Plot>
  )
}

/** Trains above the line, everything else below it, one dot each. */
export function Dots({ above, below, from, to, now, title, lanes, read, rest }: { above: { time: number; group: number }[]; below: { time: number; group: number }[]; from: number; to: number; now: number; title: string; lanes: [string, string]; read: (minute: number) => string; rest?: string }) {
  const n = to - from, step = (WIDTH - 16) / n, x = (m: number) => 8 + (m - from + 0.5) * step, stack = (l: typeof above) => { const seen = new Map<number, number>(); return l.map((e) => { const k = seen.get(e.time) ?? 0; seen.set(e.time, k + 1); return { ...e, k } }) }
  const a = stack(above), b = stack(below), up = Math.max(0, ...a.map((e) => e.k)), down = Math.max(0, ...b.map((e) => e.k)), pitch = 9, line = 16 + (up + 1) * pitch, height = line + 34 + (down + 1) * pitch
  return (
    <Plot title={title} height={height} count={n} lanes={lanes} read={(i) => read(from + i)} rest={rest} near={(px) => { const m = Math.floor((px - 8) / step), used = [...above, ...below].map((e) => e.time - from); return used.reduce((best, u) => (Math.abs(u - m) < Math.abs(best - m) ? u : best), used[0] ?? -1) }}>
      {(i) => <>
        {i >= 0 && <rect x={x(from + i) - step / 2 - 1} y="0" width={step + 2} height={height} class="band" />}
        <path d={`M0,${line}H${WIDTH}M0,${line + 20}H${WIDTH}`} class="rule" />
        {range(Math.floor(n / 15) + 1).map((k) => <text key={k} x={Math.min(WIDTH - 1, Math.max(1, x(from + k * 15)))} y={line + 14} text-anchor={k === 0 ? 'start' : k * 15 >= n ? 'end' : 'middle'} class="axis">{clockText(from + k * 15)}</text>)}
        {a.map((e, k) => <circle key={k} cx={x(e.time)} cy={line - 7 - e.k * pitch} r="4" fill={colourOf(e.group, dark.value)} />)}
        {b.map((e, k) => <circle key={k} cx={x(e.time)} cy={line + 27 + e.k * pitch} r="4" fill={colourOf(e.group, dark.value)} />)}
        {now >= from && now <= to && <path d={`M${x(now - 0.5).toFixed(1)},2V${height}`} class="now" />}
      </>}
    </Plot>
  )
}

/** A hundred trains, the late ones stand out. */
export function Hundred({ on, share, label }: { on: number; share: string; label: string }) {
  return (
    <div class="hundred">
      <strong>{share}</strong>
      <svg viewBox="0 0 160 160" role="img" aria-label={`${share}: ${label}`}>{range(100).map((k) => <circle key={k} cx={(k % 10) * 16 + 8} cy={Math.floor(k / 10) * 16 + 8} r="6" class={k < Math.round(on) ? 'calm' : 'loud'} />)}</svg>
      <p>{label}</p>
    </div>
  )
}

/** Our own picture of the principle, not of the clock: a ring that closes in 58.5 seconds and then waits for the signal. */
export function Ring({ title, going, waits, minute }: { title: string; going: string; waits: string; minute: number }) {
  const [sec, set] = useState(47), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // starts shortly before the pause, so nobody has to wait for a whole minute to see it
    const began = performance.now() - 47000, calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    let id = 0, shown = 0
    const step = () => { const at = (performance.now() - began) / 1000; if (!calm || Math.floor(at) !== Math.floor(shown)) { shown = at; set(at) } id = requestAnimationFrame(step) }
    step()
    return () => cancelAnimationFrame(id)
  }, [])
  const s = sec % 60, waiting = s >= 58.5, share = Math.min(1, s / 58.5), R = 84, round = 2 * Math.PI * R, a = share * 2 * Math.PI
  return (
    <figure class="plot"><figcaption>{title}</figcaption>
      <div class="ring" ref={box}><svg viewBox="0 0 220 200" role="img" aria-label={title}>
        <circle cx="110" cy="100" r={R} class="track-ring" />
        <circle cx="110" cy="100" r={R} class="run-ring" stroke-dasharray={`${share * round} ${round}`} transform="rotate(-90 110 100)" />
        <circle cx={110 + R * Math.sin(a)} cy={100 - R * Math.cos(a)} r={waiting ? 9 : 6.5} class="runner" />
        <text x="110" y="102" text-anchor="middle" class="huge">:{String((minute + Math.floor(sec / 60)) % 60).padStart(2, '0')}</text>
        <text x="110" y="124" text-anchor="middle" class="axis">{waiting ? waits : going}</text>
      </svg></div>
    </figure>
  )
}

/** Height of two lines over their length. */
export function Climb({ line, base, marks, title, names, read, rest }: { line: [number, number][]; base: [number, number][]; marks: [string, number][]; title: string; names: [string, string]; read: (i: number) => string; rest?: string }) {
  const left = 36, top = 26, bottom = 168, km = line[line.length - 1]?.[0] ?? 90, x = (d: number) => left + (d / km) * (WIDTH - left - 8), y = (m: number) => bottom - ((m - 200) / 1000) * (bottom - top)
  const path = (l: [number, number][]) => `M${l.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('L')}`, peak = line.reduce((a, b) => (b[1] > a[1] ? b : a), line[0] ?? [0, 0])
  return (
    <Plot title={title} height={206} count={line.length} read={read} rest={rest} near={(px) => (px < left ? -1 : line.reduce((best, p, k) => (Math.abs(x(p[0]) - px) < Math.abs(x(line[best]![0]) - px) ? k : best), 0))}>
      {(i) => <>
        {[200, 600, 1000].map((m) => <g key={m}><path d={`M${left},${y(m)}H${WIDTH - 8}`} class="grid" /><text x={left - 6} y={y(m) + 4} text-anchor="end" class="axis">{m === 1000 ? '1000 m' : m}</text></g>)}
        <path d={path(line)} class="stroke calm" /><path d={path(base)} class="stroke loud" />
        {marks.map(([name, d]) => <g key={name}><path d={`M${x(d)},${bottom}v5`} class="tick" /><text x={Math.min(WIDTH - 2, x(d))} y={bottom + 18} text-anchor={d > km - 4 ? 'end' : d < 4 ? 'start' : 'middle'} class="axis">{name}</text></g>)}
        <circle cx={x(peak[0])} cy={y(peak[1])} r="4.5" class="dot-calm" /><text x={x(peak[0])} y={y(peak[1]) - 10} text-anchor="middle" class="name halo">{names[0]}</text>
        <text x={x(38)} y={y(300) + 6} text-anchor="middle" class="name">{names[1]}</text>
        {i >= 0 && <><path d={`M${x(line[i]![0])},${top}V${bottom}`} class="now" /><circle cx={x(line[i]![0])} cy={y(line[i]![1])} r="4.5" class="dot-calm" /></>}
      </>}
    </Plot>
  )
}
