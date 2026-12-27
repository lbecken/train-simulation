// What a driver reads off the desk: speed, slope, height and the next stop.
import { ride } from '../app'
import { clockText } from '../clock'
import { locale, t } from '../i18n'
import { Mode } from '../sim'
import * as s from '../store'
import { lookAhead } from '../view'
import { Button } from './parts'

export function Cab() {
  const v = s.vehicle.value, seen = s.cabView.value
  if (!s.cab.value || !v || !seen) return null
  const next = v.stops[v.next]!, last = v.next === v.stops.length - 1 && v.standing, number = (n: number, digits = 0) => n.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })
  // railways count the slope per thousand, roads per hundred
  const rail = v.mode !== Mode.Bus && v.mode !== Mode.Funicular, steep = Math.round(seen.slope * (rail ? 1000 : 100)), slopes = v.mode !== Mode.Boat && v.mode !== Mode.Cable
  return (
    <section class="cab" aria-label={t().ride}>
      <dl>
        <div class="fast"><dd>{number(v.speed)}</dd><dt>km/h</dt></div>
        <div class="stop"><dd>{next.name}</dd><dt>{clockText(v.standing && !last ? next.dep : next.arr)}{v.toNext > 0 && !v.standing && `, ${number(v.toNext / 1000, 1)} km`}</dt></div>
        {slopes && <div><dd>{steep > 0 ? '+' : steep < 0 ? '−' : ''}{Math.abs(steep)} {rail ? '‰' : '%'}</dd><dt>{t().slope}</dt></div>}
        <div><dd>{number(seen.height)}</dd><dt>{t().sea}</dt></div>
      </dl>
      <div class="ways">
        {seen.turned ? <Button label={t().lookAhead} class="wide" onClick={lookAhead}>{t().lookAhead}</Button> : <p class="quiet small">{t().lookAround}</p>}
        <Button icon="close" label={t().outsideView} class="square" onClick={() => void ride(false)} />
      </div>
    </section>
  )
}
