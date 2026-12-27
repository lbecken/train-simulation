import { useEffect, useRef } from 'preact/hooks'
import { useSignal } from '@preact/signals'
import { closeGuide, closeStation, closeVehicle, start } from '../app'
import { locale, t } from '../i18n'
import { hover, tag } from '../map'
import { colourOf } from '../palette'
import * as s from '../store'
import { enter3d, leave3d, place3d, showCountry, zoomBy } from '../view'
import { Cab } from './Cab'
import { Panel } from './Panel'
import { Button } from './parts'
import { ClockFace, TimeBar } from './Time'

export function App() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    void start(box.current!)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) { if (s.cab.value) s.cab.value = false; else if (s.guideShown.value) closeGuide(); else if (s.vehicle.value) closeVehicle(); else closeStation() } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const v = s.vehicle.value
  return (
    <main>
      <h1 class="hidden">{t().title}</h1>
      <div class="map" ref={box} />
      <div class="world" ref={place3d} hidden={s.three.value !== 'on'} />
      <div class="hovertag" ref={(e) => { hover.element = e }} hidden />
      <div class="tag" ref={(e) => { tag.element = e }} hidden>{v && <span><b>{v.line || v.cat}</b>{v.number ? ` ${v.number}` : ''}<em>{Math.round(v.speed)} km/h</em></span>}</div>
      {s.ready.value ? <>
        <div class="corner"><ClockFace /><Layers /></div>
        <Panel />
        <div class="tools">
          <button type="button" class="button square three" aria-label={s.three.value === 'on' ? t().flat : t().three} title={s.three.value === 'on' ? t().flat : t().three} aria-pressed={s.three.value === 'on'} onClick={() => { if (s.three.value === 'on') leave3d(); else void enter3d() }}>3D</button>
          <Button icon="plus" label={t().zoomIn} class="square" onClick={() => zoomBy(1)} /><Button icon="minus" label={t().zoomOut} class="square" onClick={() => zoomBy(-1)} /><Button icon="whole" label={t().whole} class="square" onClick={() => showCountry()} />
        </div>
        {(s.three.value === 'loading' || s.three.value === 'failed') && <p class="status" role="status">{s.three.value === 'failed' ? t().threeFailed : t().threeLoading}</p>}
        <Cab />
        <Credits />
        <TimeBar />
      </> : <Loading />}
    </main>
  )
}

function Loading() {
  return <div class="loading" role="status"><strong>{t().title}</strong>{s.failed.value ? <p>{t().failed}</p> : <><p>{t().loading}</p><progress max="1" value={s.progress.value} /></>}</div>
}

function Layers() {
  const open = useSignal(false), shown = s.shown.value, count = s.tally.value
  return (
    <div class={open.value ? 'layers open' : 'layers'}>
      <Button icon="layers" label={t().layers} class="square opener" onClick={() => { open.value = !open.value }} />
      <div class="list" role="group" aria-label={t().layers}>
        {s.LAYERS.map((l) => {
          const waiting = l.id === 'buses' && s.busState.value !== 'ready', n = l.groups.reduce((a: number, g) => a + (count[g] ?? 0), 0)
          return [<button key={l.id} type="button" role="switch" aria-checked={shown[l.id]} onClick={() => { s.shown.value = { ...shown, [l.id]: !shown[l.id] } }}><i style={{ background: shown[l.id] ? (l.id === 'trains' ? 'var(--on)' : colourOf(l.groups[0], s.dark.value)) : undefined }} />{t()[l.id]}<b>{waiting ? '…' : n.toLocaleString(locale())}</b></button>,
            l.id === 'trains' && shown.trains && <ul key="key" class="legend">{l.groups.map((g) => <li key={g}><i style={{ background: colourOf(g, s.dark.value) }} />{t().groups[g]}<b>{(count[g] ?? 0).toLocaleString(locale())}</b></li>)}</ul>]
        })}
      </div>
    </div>
  )
}

const Credits = () => <p class="credits"><a href="https://www.swisstopo.admin.ch" target="_blank" rel="noopener">© swisstopo</a>, <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>, <a href="https://opentransportdata.swiss" target="_blank" rel="noopener">opentransportdata.swiss</a>, <a href="https://data.sbb.ch" target="_blank" rel="noopener">data.sbb.ch</a>{s.three.value === 'on' && <>, <a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">© Mapterhorn</a></>}</p>
