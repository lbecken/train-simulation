// The guide beside the map: a list of topics, and one page each with a diagram, a short text and an example to watch.
import './guide.css'
import { computed } from '@preact/signals'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { closeGuide, openGuide, openStation, play, setClock, stationOf, type Demo } from '../app'
import { clockText, DAY, dayOf } from '../clock'
import { ask } from '../engine'
import { language, locale, t } from '../i18n'
import { colourOf } from '../palette'
import { latToY, lonToX } from '../sim'
import * as s from '../store'
import { Button, Icon, Line } from '../ui/parts'
import { Climb, Dial, Dots, Grid, Hubs, Hundred, Ring, Seconds, Strokes, WIDTH } from './charts'
import type { Event } from './facts'
import { city, HUBS, LINKS, NODES, summerday, TOWNS, UIC, VALLEYS, workday, type Place } from './plan'
import { GROUPED, GUIDE, PAGES, SOURCES, type PageId } from './texts'

const g = () => GUIDE[language.value]
const number = (n: number) => Math.round(n).toLocaleString(locale(), { useGrouping: 'always' } as Intl.NumberFormatOptions)
/** Decimals as they are written in prose, which differs from the style of tables in Switzerland. */
const decimal = (n: number) => n.toFixed(1).replace('.', language.value === 'en' ? '.' : ',')
const percent = (n: number) => decimal(n) + (language.value === 'en' ? '%' : '\u00a0%')
/** Hours and minutes of a moment in seconds, to the nearest second. */
const clockAt = (sec: number) => clockText(Math.round(sec) / 60)
const today = computed(() => dayOf(s.second.value))
const days = () => Math.floor(s.run.clock.end / DAY) + 1
const usual = computed(() => workday(s.run.clock.origin, days(), today.value))
const dateOf = (day: number) => new Date(s.run.clock.origin + day * DAY * 1000).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
/** Seconds since the start of a day shown in a diagram, or before it if the simulation is on another day. */
const nowOn = (day: number) => (today.value === day ? s.second.value - day * DAY : -1)

/** An answer of the timetable. The last one stays until the next is there. */
function useAnswer<T>(get: () => Promise<T> | null, on: unknown[]) {
  const [answer, set] = useState<T | null>(null)
  useEffect(() => { let old = false; void get()?.then((a) => { if (!old) set(a) }); return () => { old = true } }, on)
  return answer
}

const Text = ({ lines }: { lines: string[] }) => <>{lines.map((l, i) => <p key={i} class="body">{l}</p>)}</>
const Show = ({ label, demo }: { label: string; demo: () => Demo | Promise<Demo | null> | null }) => <Button icon="play" label={label} class="wide strong show" onClick={() => { void Promise.resolve(demo()).then((d) => { if (d) return play(d) }) }}>{label}</Button>
/** What is on a page: the lead, the rest, and the button that stays in reach. */
const Page = ({ lead, children, show, day }: { lead: string; children?: ComponentChildren; show?: ComponentChildren; day?: number }) => {
  s.clockState.value
  const id = s.guide.value!.page as PageId, next = PAGES[(PAGES.indexOf(id) + 1) % PAGES.length]!, sources = SOURCES[id], live = s.run.clock.live
  return (
    <>
      <section class="scroll page" key={id}>
        <p class="lead">{lead}</p>
        {children}
        {day !== undefined && <p class="quiet small">{g().counted(dateOf(day))}</p>}
        {sources && <p class="quiet small">{g().sources}: {sources.map(([name, link], i) => <span key={link}>{i > 0 && ', '}<a href={link} target="_blank" rel="noopener">{name}</a></span>)}</p>}
        <button type="button" class="nextpage" onClick={() => openGuide(next)}><span><small>{g().next}</small>{g().names[next][0]}</span><Icon name="forward" /></button>
      </section>
      {(show || !live) && <div class="actions">{show}{!live && <button type="button" class="button wide" title={t().liveTime} onClick={() => setClock((c) => c.goLive())}>{t().now}</button>}</div>}
    </>
  )
}
const Choice = ({ places, chosen, onChoose }: { places: Place[]; chosen: Place; onChoose: (p: Place) => void }) =>
  <div class="chips" role="group">{places.map((p) => <button key={p} type="button" aria-pressed={p === chosen} onClick={() => onChoose(p)}>{city(p, language.value)}</button>)}</div>

/** At the front of a train between Lucerne and Interlaken that is about to wait in a station until another one has come in beside it. */
async function oncoming(): Promise<Demo | null> {
  const day = usual.value, line = await ask('graph', UIC.lucerne, UIC.interlaken, day, 10 * 3600, 12 * 3600)
  for (const [sec, , key] of line.meets.sort((a, b) => a[0] - b[0])) {
    const time = day * DAY + Math.round(sec)
    if ((await ask('vehicle', key, time)).standing) return { time: time - 110, key, cab: true }
  }
  return null
}

function Using() {
  const own = g().use
  return <Page lead={own.lead} show={<Show label={own.show} demo={oncoming} />}><dl class="howto">{own.items.map(([name, what]) => <div key={name}><dt>{name}</dt><dd>{what}</dd></div>)}</dl><p class="notice">{own.note}</p></Page>
}

function Kinds() {
  const own = g().kinds, day = usual.value, n = useAnswer(() => ask('numbers', day), [day])
  return (
    <Page lead={own.lead} day={day} show={<Button label={own.show} class="wide strong show" onClick={() => { const h = stationOf(UIC.bern); if (h) openStation(h) }}>{own.show}</Button>}>
      <ul class="kinds">{['IC', 'IR', 'RE', 'S', 'R'].map((letters, i) => <li key={letters}><Line line={letters} cat="" group={i} /><p>{own.rows[i]}{n && <small>{number(n.groups[i]!)} {own.today}</small>}</p></li>)}</ul>
      <p class="body">{own.more}</p>
    </Page>
  )
}

const FROM = 6, TO = 21
function Reasons() {
  const own = g().why, l = language.value, day = usual.value, [at, choose] = useState<Place>('thun')
  const r = useAnswer(() => ask('rhythm', day), [day]), a = useAnswer(() => ask('leaving', UIC[at], day).then((trains) => ({ trains, place: at })), [at, day]), name = city(a?.place ?? at, l)
  const hours = (m: number) => new Set(a!.trains.filter((x) => x.time % 60 === m).map((x) => Math.floor(x.time / 60))).size
  const read = (m: number) => {
    const n = new Map<string, number>()
    for (const x of a!.trains) if (x.time % 60 === m) { const what = own.goes(x.line, x.to); n.set(what, (n.get(what) ?? 0) + 1) }
    return own.probe(String(m).padStart(2, '0'), [...n].sort((p, q) => q[1] - p[1]).slice(0, 2).map(([what]) => what).join(', '), hours(m), TO - FROM)
  }
  const steady = a?.trains.filter((x) => x.group <= 1).map((x) => x.time % 60).sort((p, q) => hours(q) - hours(p) || p - q)[0] ?? 0
  return (
    <Page lead={own.lead} day={day} show={<Button label={own.show(city(at, l))} class="wide strong show" onClick={() => { const h = stationOf(UIC[at]); if (h) openStation(h) }}>{own.show(city(at, l))}</Button>}>
      <Choice places={TOWNS} chosen={at} onChoose={choose} />
      {a && <Grid trains={a.trains} from={FROM} to={TO} now={nowOn(day) / 60} title={own.picture(name)} keys={[[own.far, 'loud'], [own.near, 'calm']]} read={read} rest={steady} />}
      {r && <ol class="reasons">{own.reasons({ again: percent(r.again * 100), stations: number(r.stations), steady: number(r.steady), km: number(3258), single: number(1344) }).map(([title, what, page]) => <li key={title}><h3>{title}</h3><p>{what}</p>{page && <button type="button" class="toward" onClick={() => openGuide(page)}>{g().names[page][0]}<Icon name="forward" /></button>}</li>)}</ol>}
    </Page>
  )
}

function Heartbeat() {
  const own = g().pulse, day = usual.value, [at, choose] = useState<Place>('bern'), p = useAnswer(() => ask('pulse', UIC[at], day), [at, day]), name = city(at, language.value)
  const minute = Math.floor((s.second.value % 3600) / 60), read = (m: number) => own.probe(String(m).padStart(2, '0'), p!.arrive[m]!, p!.leave[m]!)
  return (
    <Page lead={own.lead} day={day} show={<Show label={own.show(name, '07:48')} demo={() => ({ time: day * DAY + 7.8 * 3600, speed: 10, at: stationOf(UIC[at]), zoom: 11.8 })} />}>
      <Choice places={NODES} chosen={at} onChoose={choose} />
      {p && <><Dial arrive={p.arrive} leave={p.leave} minute={(s.second.value % 3600) / 60} title={own.picture} keys={[[own.arrive, 'calm'], [own.leave, 'loud']]} rest={read(minute)} read={read} />
        <Text lines={own.body({ station: name, ...p })} /></>}
    </Page>
  )
}

/** Outline of the country and where the hubs are, drawn once. */
const TALL = 236
let outline: Promise<{ path: string; put: (p: { x: number; y: number }) => { x: number; y: number } }> | null = null
const country = () => (outline ??= fetch(new URL(`${import.meta.env.BASE_URL}data/border.json`, location.href)).then((r) => r.json() as Promise<[number, number][]>).then((border) => {
  const l = border.map(([lon, lat]) => ({ x: lonToX(lon), y: latToY(lat) })), x0 = Math.min(...l.map((p) => p.x)), x1 = Math.max(...l.map((p) => p.x)), y0 = Math.min(...l.map((p) => p.y)), y1 = Math.max(...l.map((p) => p.y))
  const scale = Math.min((WIDTH - 8) / (x1 - x0), (TALL - 4) / (y1 - y0)), put = (p: { x: number; y: number }) => ({ x: WIDTH / 2 + (p.x - (x0 + x1) / 2) * scale, y: 4 + (p.y - y0) * scale })
  // points closer than a pixel say nothing at this size
  let last = { x: -9, y: -9 }
  const thin = l.map(put).filter((p) => { const far = Math.hypot(p.x - last.x, p.y - last.y) > 1.2; if (far) last = p; return far })
  return { path: `M${thin.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('L')}Z`, put }
}))
const SIDES: Partial<Record<Place, 'l' | 'r' | 't' | 'b'>> = { zurich: 't', bern: 'l', basel: 't', lucerne: 'b', lausanne: 'r', geneva: 'b', gallen: 't', chur: 'b', visp: 'b', lugano: 'l' }
function Knots() {
  const own = g().hubs, day = usual.value, map = useAnswer(country, []), l = language.value
  const links = useAnswer(() => ask('links', HUBS.map((h) => UIC[h]), LINKS.map(([a, b]) => [HUBS.indexOf(a), HUBS.indexOf(b)] as [number, number]), day), [day])
  const min = (i: number) => number(links?.[i]?.minutes ?? 0), read = (i: number) => own.probe(city(LINKS[i]![0], l), city(LINKS[i]![1], l), min(i))
  return (
    <Page lead={own.lead} day={day} show={<Show label={own.show} demo={() => ({ time: day * DAY + 7.75 * 3600, speed: 60 })} />}>
      {map && links && <><Hubs outline={map.path} links={links} title={own.picture} keys={[[own.within, 'line-loud'], [own.beyond, 'line-calm']]} points={HUBS.map((h) => ({ name: city(h, l), side: SIDES[h]!, ...map.put(stationOf(UIC[h])!) }))} rest={read(0)} read={read} />
        <Text lines={own.body({ zb: min(0), zs: min(1), bb: min(2) })} /></>}
    </Page>
  )
}

function Staggered() {
  const own = g().stagger, day = usual.value, from = 7 * 3600 + 50 * 60, to = 8 * 3600 + 15 * 60, [over, point] = useState(-1)
  const all = useAnswer(() => ask('stands', UIC.zurich, day, from, to), [day]), bins = useAnswer(() => ask('departureSeconds'), [])
  const rows = all?.filter((r) => r.group <= 1 && r.dep >= 8 * 3600 && r.dep < to) ?? [], at = (sec: number) => `${Math.min(100, Math.max(0, ((sec - from) / (to - from)) * 100))}%`, now = nowOn(day), told = rows[over] ?? rows[0]
  const exact = (sec: number) => clockText(sec / 60) + (sec % 60 ? `:${String(sec % 60).padStart(2, '0')}` : ''), total = bins?.reduce((a, b) => a + b, 0) ?? 0, peak = bins ? bins.indexOf(Math.max(...bins)) : 0, second = (i: number) => own.probeSecond(`${i * 6}–${i * 6 + 5}`, number(bins![i]!))
  return (
    <Page lead={own.lead} day={day} show={<Show label={own.show} demo={() => ({ time: day * DAY + 7 * 3600 + 59 * 60, speed: 10, at: stationOf(UIC.zurich), zoom: 13.8 })} />}>
      {all && <figure class="plot">
        <figcaption>{own.picture}</figcaption>
        <ul class="gantt" onPointerLeave={() => point(-1)}>
          {rows.map((r, i) => <li key={r.key} class={over >= 0 && over !== i ? 'dim' : ''} onPointerEnter={() => point(i)} onPointerDown={() => point(i)}>
            <Line line={r.line} cat="" group={r.group} /><span class="goes">{r.to}</span>
            <span class="lane-bar"><i style={{ left: at(r.arr), right: `calc(100% - ${at(r.dep)})`, background: colourOf(r.group, s.dark.value) }} />{now >= from && now <= to && <em style={{ left: at(now) }} />}</span>
            <time>{clockText(r.dep / 60)}</time>
          </li>)}
          <li class="scale" aria-hidden="true"><span /><span /><span class="lane-bar">{[0, 10, 20].map((m) => <b key={m} style={{ left: at(from + m * 60) }}>{clockText(from / 60 + m)}</b>)}</span><span /></li>
        </ul>
        <p class="readout" aria-live="polite">{told ? own.probe(told.line, told.to, told.track, exact(told.dep)) : '\u00a0'}</p>
      </figure>}
      {all && <Text lines={own.body({ station: city('zurich', language.value), trains: rows.length })} />}
      {bins && <><h3 class="more">{own.seconds}</h3>
        <Seconds bins={bins} title={own.secondsPicture} unit="s" rest={second(peak)} read={second} />
        <p class="body">{own.secondsBody({ share: number((1 - bins[0]! / total) * 100), count: number(total), peak: String(peak * 6) })}</p></>}
    </Page>
  )
}

function Meeting() {
  const own = g().meets, day = usual.value, from = 10 * 3600, to = 12 * 3600, now = nowOn(day)
  const line = useAnswer(() => ask('graph', UIC.lucerne, UIC.interlaken, day, from, to), [day]), first = line?.meets.reduce((a, b) => (b[0] < a[0] ? b : a), line.meets[0]!)
  const read = (i: number) => (line!.meets[i] ? own.probe(clockAt(line!.meets[i]![0]), near(line!.meets[i]![1])) : '')
  const near = (km: number) => line!.stops.reduce((a, b) => (Math.abs(b.km - km) < Math.abs(a.km - km) ? b : a)).name
  return (
    <Page lead={own.lead} day={day} show={first && <Show label={own.show(clockAt(first[0]))} demo={async () => { const v = await ask('vehicle', first[2], day * DAY + first[0]); return { time: day * DAY + Math.round(first[0]) - 150, speed: 10, at: v, zoom: 13.4, key: first[2] } }} />}>
      {line && (line.runs.length ? <Strokes {...line} from={from} to={to} now={now} title={own.picture} keys={[[own.down, 'line-loud'], [own.up, 'line-calm']]} rest={read(line.meets.indexOf(first!))} read={read} /> : <p class="notice">{g().noData}</p>)}
      <Text lines={own.body} />
    </Page>
  )
}

/** The morning moment when the most buses and boats leave shortly after a train has come in. */
function handover(arrivals: Event[], departures: Event[]) {
  const follows = (m: number) => arrivals.some((a) => m - a.time >= 3 && m - a.time <= 10), size = new Map<number, number>()
  for (const d of departures) if (d.time >= 600 && d.time < 720 && follows(d.time)) size.set(d.time, (size.get(d.time) ?? 0) + (d.mode === 3 ? 3 : 1))
  const at = [...size].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 600
  const bus = departures.filter((d) => d.mode === 2)
  return { at, trains: arrivals.filter((a) => at - a.time >= 1 && at - a.time <= 10), others: departures.filter((d) => d.time >= at && d.time <= at + 3), good: bus.filter((d) => follows(d.time)).length, all: bus.length }
}
function Waiting() {
  const own = g().waiting, day = summerday(s.run.clock.origin, days()), [at, choose] = useState<Place>('ilanz'), ready = s.busState.value === 'ready'
  const m = useAnswer(() => (ready ? ask('meeting', UIC[at], day, 7 * 3600, 19 * 3600 - 60).then((r) => ({ ...r, place: at })) : null), [at, day, ready]), name = city(m?.place ?? at, language.value)
  if (!m) return <Page lead={own.lead}><Choice places={VALLEYS} chosen={at} onChoose={choose} /><p class="quiet">{g().numbers.waiting}</p></Page>
  const h = handover(m.arrivals, m.departures), first = Math.min(...h.trains.map((e) => e.time), h.at), from = Math.floor((first - 6) / 15) * 15, to = from + 60, inside = (l: Event[]) => l.filter((e) => e.time >= from && e.time < to)
  const read = (minute: number) => own.probe(clockText(minute), [...m.arrivals, ...m.departures].filter((e) => e.time === minute).map((e) => `${e.line} ${e.place}`).join(', ') || own.nothing)
  const row = (e: Event, from: boolean) => <li key={e.key}><time>{clockText(e.time)}</time><Line line={e.line} cat="" group={e.group} /><span>{from && <i>{t().from} </i>}{e.place}</span></li>
  return (
    <Page lead={own.lead} day={day} show={<Show label={own.show(name, clockText(first - 2))} demo={() => ({ time: day * DAY + (first - 2) * 60, speed: 10, at: stationOf(UIC[m.place]), zoom: 15.4 })} />}>
      <Choice places={VALLEYS} chosen={at} onChoose={choose} />
      <Dots title={own.picture} lanes={[own.arrives, own.leaves]} above={inside(m.arrivals)} below={inside(m.departures)} from={from} to={to} now={nowOn(day) / 60}
        rest={read(first)} read={read} />
      <div class="handover"><h3>{own.arrives}</h3><ul>{h.trains.map((e) => row(e, true))}</ul><h3>{own.leaves}</h3><ul>{h.others.map((e) => row(e, false))}</ul></div>
      <Text lines={own.body({ place: name, good: h.good, all: h.all })} />
    </Page>
  )
}

function OnTime() {
  const own = g().ontime
  return (
    <Page lead={own.lead} show={<Show label={own.show} demo={() => ({})} />}>
      <figure class="plot"><figcaption>{own.picture}</figcaption><ul class="key"><li><i class="calm" />{own.on}</li><li><i class="loud" />{own.late}</li></ul><div class="pair"><Hundred on={94.1} share={percent(94.1)} label={own.swiss} /><Hundred on={60.1} share={percent(60.1)} label={own.german} /></div></figure>
      <Text lines={own.body} />
    </Page>
  )
}

const StationClock = () => { const own = g().clock; return <Page lead={own.lead}><Ring title={own.picture} going={own.going} waits={own.waits} minute={new Date().getMinutes()} /><Text lines={own.body} /></Page> }

/** Kramgasse with the clock tower, a few steps from the Einstein House. */
const OLD_TOWN = [7.4483, 46.948, 300, 100, 62]
function Einstein() {
  const own = g().einstein, day = usual.value
  return (
    <Page lead={own.lead} show={<Show label={own.show} demo={() => ({ time: day * DAY + 14 * 3600, speed: 1, look: OLD_TOWN })} />}>
      <ol class="years">{own.years.map(([year, what]) => <li key={year}><b>{year}</b><p>{what}</p></li>)}</ol>
      <Text lines={own.body} />
    </Page>
  )
}

/** The base tunnel from known points: both stations, the highest point and the south portal. Kilometres from Erstfeld. */
const BASE: [number, number][] = [[0, 472], [2, 465], [24, 549], [58, 312], [59.7, 293]]
function Alps() {
  const own = g().alps, day = usual.value, shown = today.value, base = new URL(import.meta.env.BASE_URL, location.href).href
  const p = useAnswer(() => ask('profile', base, UIC.erstfeld, UIC.biasca), []), n = useAnswer(() => ask('gotthard', day), [day])
  // the counts are those of the day on the clock, so the weeks of maintenance show
  const counts = useAnswer(() => ask('gotthard', shown).then((x) => ({ ...x, date: dateOf(shown) })), [shown])
  return (
    <Page lead={own.lead} day={shown} show={n && n.key > 0 && <Show label={own.show(clockText(n.time / 60))} demo={() => ({ time: day * DAY + n.time, speed: 10, key: n.key, zoom: 10.6, follow: true })} />}>
      {p && p.line.length > 0 && <Climb line={p.line} base={BASE} marks={p.stops.filter(([name]) => /^(Erstfeld|Göschenen|Airolo|Biasca)$/.test(name))} title={own.picture} names={[own.mountain, own.base]} rest={own.scheme} read={(i) => own.probe(number(p.line[i]![0]), number(p.line[i]![1]))} />}
      {counts && <Text lines={own.body(counts)} />}
    </Page>
  )
}

function InNumbers() {
  const own = g().numbers, day = today.value, ready = s.busState.value === 'ready', n = useAnswer(() => ask('numbers', day).then((x) => ({ ...x, day, ready })), [day, ready])
  const order = [2, 5, 0, 1, 4, 3], groups = [0, 5, 6, 7, 8, 8], sum = (l: number[]) => l.reduce((a, b) => a + b, 0), l = n?.longest
  return (
    <Page lead={own.lead(dateOf(day))} show={l && l.key > 0 && <Show label={own.show} demo={async () => { const v = await ask('vehicle', l.key, n.day * DAY + 43200), half = (v.stops[0]!.dep + v.stops[v.stops.length - 1]!.arr) / 2; return { time: n.day * DAY + half * 60, speed: 60, key: l.key, zoom: 10.4, follow: true } }} />}>
      {n && (n.ready ? <>
        <table class="figures"><thead><tr><th /><th>{own.services}</th><th>{own.km}</th></tr></thead>
          <tbody>{order.map((m) => <tr key={m}><th scope="row"><i style={{ background: colourOf(groups[m]!, s.dark.value) }} />{own.modes[m]}</th><td>{number(n.trips[m]!)}</td><td>{number(n.km[m]!)}</td></tr>)}</tbody>
          <tfoot><tr><th scope="row">{own.total}</th><td>{number(sum(n.trips))}</td><td>{number(sum(n.km))}</td></tr></tfoot></table>
        <Text lines={own.body({ km: number(sum(n.km)), times: number(sum(n.km) / 40075), from: n.longest.from, to: n.longest.to, line: n.longest.line, hours: decimal(n.longest.minutes / 60), stops: n.longest.stops })} />
      </> : <p class="quiet">{own.waiting}</p>)}
    </Page>
  )
}

const VIEWS: Record<PageId, () => ComponentChildren> = { use: Using, kinds: Kinds, why: Reasons, pulse: Heartbeat, hubs: Knots, stagger: Staggered, meets: Meeting, waiting: Waiting, ontime: OnTime, clock: StationClock, einstein: Einstein, alps: Alps, numbers: InNumbers }

export function Guide() {
  const page = s.guide.value?.page, id = PAGES.find((p) => p === page), View = id && VIEWS[id], title = useRef<HTMLHeadingElement>(null), first = useRef(true)
  // a new page is read from its title on
  useEffect(() => { if (first.current) first.current = false; else title.current?.focus({ preventScroll: true }) }, [id])
  return (
    <div class="guide">
      <div class="head">
        {id && <Button icon="back" label={g().all} onClick={() => openGuide()} class="square bare" />}
        <h2 ref={title} tabIndex={-1}>{id ? g().names[id][0] : g().title}</h2>
        <Button icon="close" label={g().close} onClick={closeGuide} class="square bare" />
      </div>
      {View ? <View key={id} /> : <Topics />}
    </div>
  )
}

const Topics = () => (
  <nav class="scroll topics" aria-label={g().title}>
    <p class="lead">{g().lead}</p>
    {GROUPED.map((ids, i) => <section key={i}><h3>{g().groups[i]}</h3><ul>{ids.map((id) => <li key={id}><button type="button" onClick={() => openGuide(id)}><span><b>{g().names[id][0]}</b>{g().names[id][1]}</span><Icon name="forward" /></button></li>)}</ul></section>)}
  </nav>
)
