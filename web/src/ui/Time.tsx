import { useRef } from 'preact/hooks'
import { secondsOfDay, setClock } from '../app'
import { clockText, DAY, dayOf } from '../clock'
import { locale, t } from '../i18n'
import * as s from '../store'
import { Button } from './parts'

export function ClockFace() {
  s.clockState.value
  const sec = Math.floor(secondsOfDay()), clock = s.run.clock, date = new Date(clock.origin + s.second.value * 1000), input = useRef<HTMLInputElement>(null)
  const iso = date.toISOString().slice(0, 10), day = (n: number) => new Date(clock.origin + n * DAY * 1000).toISOString().slice(0, 10)
  return (
    <div class="clock">
      <div class="time" role="timer" aria-label={clockText(sec / 60)}>{clockText(sec / 60)}<i>:{String(sec % 60).padStart(2, '0')}</i></div>
      <label class="date"><span>{date.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</span>
        <input ref={input} type="date" aria-label={t().date} value={iso} min={iso.slice(0, 0) + day(0)} max={day(Math.floor(clock.end / DAY))} onClick={() => { try { input.current?.showPicker() } catch { /* not available */ } }}
          onChange={(e) => { const d = Date.parse(e.currentTarget.value + 'T00:00:00Z'); if (Number.isFinite(d)) setClock((c) => c.jump((d - c.origin) / 1000 + (c.now() % DAY))) }} />
      </label>
      {clock.live && !clock.inTimetable() && <p class="notice">{t().outside}</p>}
    </div>
  )
}

export function TimeBar() {
  s.clockState.value
  const clock = s.run.clock, sec = secondsOfDay(), still = clock.paused && !clock.live, x = (sec / DAY) * 1000, c = s.curve.value
  const top = c ? Math.max(1, ...c) : 1, area = c ? `M0,44L${Array.from(c, (v, i) => `${((i / 287) * 1000).toFixed(1)},${(44 - (v / top) * 38).toFixed(1)}`).join('L')}L1000,44Z` : ''
  const speeds = [1, 10, 60]
  return (
    <div class="timebar">
      <Button icon={still ? 'play' : 'pause'} label={still ? t().play : t().pause} class="square strong" onClick={() => setClock((k) => k.pause(!still))} />
      <div class="segments" role="group" aria-label={t().speed}>
        <button type="button" aria-pressed={clock.live} title={t().liveTime} onClick={() => setClock((k) => k.goLive())}>{t().now}</button>
        {speeds.map((v) => <button key={v} type="button" disabled={s.cab.value && v > 10} title={s.cab.value && v > 10 ? t().tooFast : undefined} aria-pressed={!clock.live && !still && clock.speed === v} onClick={() => setClock((k) => k.setSpeed(v))}>{v}×</button>)}
      </div>
      <div class="day">
        <svg viewBox="0 0 1000 44" preserveAspectRatio="none" aria-hidden="true">
          <path d={area} class="later" /><clipPath id="until"><rect width={x} height="44" /></clipPath><path d={area} class="earlier" clip-path="url(#until)" />
        </svg>
        <i class="hand" style={{ left: `${x / 10}%` }} />
        <input type="range" min="0" max="1439" step="1" aria-label={t().time} aria-valuetext={clockText(sec / 60)} value={Math.floor(sec / 60)} onInput={(e) => { const m = +e.currentTarget.value; setClock((k) => k.jump(dayOf(k.now()) * DAY + m * 60)) }} />
        <div class="hours" aria-hidden="true">{[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => <span key={h}>{String(h).padStart(2, '0')}</span>)}</div>
      </div>
    </div>
  )
}
