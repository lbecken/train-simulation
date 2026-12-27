import { signal } from '@preact/signals'
import type { ComponentType } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { closeGuide, closeStation, closeVehicle, openGuide, openStation, openVehicle, ride } from '../app'
import { clockText } from '../clock'
import { ask } from '../engine'
import { LANGUAGES, language, locale, setLanguage, t, type Language } from '../i18n'
import type { BoardRow, VehicleInfo } from '../sim'
import * as s from '../store'
import { setTheme } from '../app'
import { Button, Icon, Line } from './parts'
import { Search } from './Search'

const number = (n: number, digits = 0) => n.toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits })

/** The guide comes with the first visit to it. */
const guidePanel = signal<ComponentType | null>(null)

export function Panel() {
  const shown = s.guideShown.value, Guide = guidePanel.value
  useEffect(() => { if (shown && !guidePanel.value) void import('../guide/Guide').then((m) => { guidePanel.value = m.Guide }) }, [shown])
  const next: Record<s.Theme, s.Theme> = { auto: 'light', light: 'dark', dark: 'auto' }, theme = s.theme.value
  return (
    <aside class="panel">
      <header class="bar">
        <Search />
        <Button icon={theme} label={`${t().theme}: ${t().themes[theme]}`} onClick={() => setTheme(next[theme])} class="square" />
        <Button icon="book" label={t().guide} pressed={shown} onClick={() => { if (shown) closeGuide(); else openGuide(s.guide.value?.page) }} class={shown ? 'square on' : 'square'} />
        <select aria-label={t().language} value={language.value} onChange={(e) => setLanguage(e.currentTarget.value as Language)}>{LANGUAGES.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}</select>
      </header>
      {s.guide.value && !shown && <button type="button" class="toguide" onClick={() => openGuide(s.guide.value?.page)}><Icon name="back" />{t().backToGuide}</button>}
      {shown ? Guide && <Guide /> : s.vehicle.value ? <Vehicle v={s.vehicle.value} /> : s.station.value ? <Station /> : <Home />}
    </aside>
  )
}

function Home() {
  return (
    <section class="scroll">
      <p class="lead">{t().hint}</p>
      <button type="button" class="toguide big" onClick={() => openGuide()}><Icon name="book" /><span><b>{t().guide}</b>{t().guideHint}</span><Icon name="forward" /></button>
      <h3>{t().busiest}</h3>
      <ul class="plain">{s.busiest.value.map((h) => <li key={h.station}><button type="button" onClick={() => openStation(h)}>{h.name}</button></li>)}</ul>
      <p class="quiet small">{t().unofficial}</p>
    </section>
  )
}

function Station() {
  const h = s.station.value!, rows = s.board.value, tab = s.tab.value, buses = s.busState.value
  const tabs: s.Tab[] = h.pack ? ['local'] : ['departures', 'arrivals', 'local']
  return (
    <>
      <div class="head"><h2>{h.name}</h2><Button icon="close" label={t().close} onClick={closeStation} class="square bare" /></div>
      <div class="tabs" role="tablist">{tabs.map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { s.board.value = null; s.tab.value = k }}>{t()[k]}</button>)}</div>
      <section class="scroll" role="tabpanel">
        {tab === 'local' && buses === 'loading' && <p class="quiet">{t().busLoading}</p>}
        {rows && (rows.length ? <ul class="board">{rows.map((r) => <Row key={r.key} r={r} tab={tab} here={h.name} />)}</ul> : buses !== 'loading' && <p class="quiet">{t().noBoard}</p>)}
      </section>
    </>
  )
}

function Row({ r, tab, here }: { r: BoardRow; tab: s.Tab; here: string }) {
  const detail = tab === 'local' ? (r.stop === here ? '' : r.stop) : r.via.join(' · ')
  return (
    <li><button type="button" onClick={() => void openVehicle(r.key)}>
      <time>{clockText(r.time)}</time><Line line={r.line} cat={r.cat} group={r.group} />
      <span class="to"><span>{tab === 'arrivals' && <i>{t().from} </i>}{r.place}</span>{detail && <small>{detail}</small>}</span>
      <span class="track" aria-label={r.platform && `${t().track} ${r.platform}`}>{r.platform}</span>
    </button></li>
  )
}

function Vehicle({ v }: { v: VehicleInfo }) {
  const next = v.stops[v.next]!, last = v.next === v.stops.length - 1 && v.standing, list = useRef<HTMLOListElement>(null)
  useEffect(() => { const row = list.current?.children[Math.max(0, v.next - 2)] as HTMLElement | undefined; if (row && list.current) list.current.scrollTop = row.offsetTop - list.current.offsetTop }, [v.key])
  const status = !v.standing ? t().nextStop : last ? t().arrived : v.next === 0 ? t().starts : t().atStop
  const open = async (station: number) => openStation(await ask('place', v.key, station))
  return (
    <>
      <div class="head">
        {s.station.value && <Button icon="back" label={`${t().back}: ${s.station.value.name}`} onClick={closeVehicle} class="square bare" />}
        <Line line={v.line} cat={v.cat} group={v.group} big /><h2>{v.to}</h2>
        <Button icon="close" label={t().close} onClick={() => { closeVehicle(); if (!s.station.value) closeStation() }} class="square bare" />
      </div>
      <p class="sub">{v.number ? `${t().service} ${v.number}, ` : ''}{t().from} {v.from}<br />{v.operator}</p>
      {v.visible ? <dl class="facts">
        <div><dt>{t().kmh}</dt><dd>{number(v.speed)}</dd></div>
        <div><dt>{status} {next.name}{next.platform && (v.mode === 0 ? `, ${t().track} ${next.platform}` : `, ${next.platform}`)}</dt><dd>{clockText(v.standing && !last ? next.dep : next.arr)}</dd></div>
        {v.toNext > 0 && <div><dt>{t().toGo}</dt><dd>{number(v.toNext / 1000, 1)}</dd></div>}
      </dl> : <p class="notice">{t().offMap}</p>}
      <Formation v={v} />
      <div class="row">
        <Button label={t().follow} pressed={s.follow.value && !s.cab.value} class={s.follow.value && !s.cab.value ? 'wide on' : 'wide'} onClick={() => { if (s.cab.value) s.cab.value = false; else s.follow.value = !s.follow.value }}>{s.follow.value && !s.cab.value ? t().following : t().follow}</Button>
        {v.out && <Button icon="cab" label={t().ride} pressed={s.cab.value} class={s.cab.value ? 'wide on' : 'wide'} onClick={() => void ride(!s.cab.value)}>{t().ride}</Button>}
      </div>
      <ol class="stops scroll" ref={list}>
        {v.stops.map((stop, i) => {
          const done = Math.min(1, Math.max(0, v.progress - i))
          return (
            <li key={i} class={i < v.next ? 'passed' : i === v.next ? 'next' : ''} style={{ '--done': `${done * 100}%` }}>
              <button type="button" onClick={() => void open(stop.station)}>
                <time>{clockText(i === v.stops.length - 1 ? stop.arr : stop.dep)}</time><i class="dot" /><span class="to">{stop.name}</span><span class="track">{stop.platform}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </>
  )
}

function Formation({ v }: { v: VehicleInfo }) {
  if (v.group > 4) return null
  const f = v.formation
  if (!f) return <p class="quiet small gap">{t().typical}</p>
  const cars = [...f.cars.matchAll(/([A-Z0-9])('?)/g)].map((m) => ({ kind: m[1]!, deck: !!m[2] })), kinds = [...new Set(cars.map((c) => c.kind))], names = kinds.map((k) => t().coaches[k]).filter(Boolean)
  return (
    <figure class="formation">
      <div class="cars" role="img" aria-label={cars.map((c) => t().coaches[c.kind]).join(', ')}>{cars.map((c, i) => <span key={i} class={`car k${c.kind}${c.deck ? ' deck' : ''}`} title={t().coaches[c.kind]}>{c.kind === 'M' || c.kind === 'L' ? '' : c.kind === 'X' ? '1 2' : c.kind}</span>)}</div>
      <figcaption>{t().planned}: {f.name && `${f.name}, `}{number(f.length)} m<br />{names.join(', ')}</figcaption>
    </figure>
  )
}
