// Colours of the vehicles, by operator. Plain colour schemes only: no names, logos or lettering.
import { Mode } from '../sim'
import { DESIGNS } from './stock'

export interface Livery { body: string; accent: string; band: string; roof: string }
const paint = (body: string, accent: string, band = '#1d2126', roof = '#83888c'): Livery => ({ body, accent, band, roof })

/** The first word that is found in the operator's name decides. */
const TOWNS: [string, Livery][] = [
  ['Verkehrsbetriebe Zürich', paint('#1f63b0', '#eff1f2')],
  ['Glattal', paint('#eef0f1', '#1f63b0')],
  ['Basler', paint('#1f8a43', '#e8ebe6')],
  ['Baselland', paint('#f2c318', '#c5232c')],
  ['Bern', paint('#c9202b', '#ecebe7')],
  ['Genevois', paint('#eff0f0', '#ee7a17')],
  ['Lausannoise', paint('#eef1f3', '#1f74b7')],
  ['Luzern', paint('#eef1f3', '#1b69ae')],
  ['Aargau', paint('#eceeee', '#0f62a6')],
  ['PostAuto', paint('#fcc700', '#c9202b', '#1d2126', '#d9ab00')],
  ['CarPostal', paint('#fcc700', '#c9202b', '#1d2126', '#d9ab00')],
]
const PLAIN = paint('#e9ebec', '#5b7285'), SHIP = paint('#f6f6f3', '#22466e', '#26303a', '#e8e8e4'), CABIN = paint('#c9252c', '#e9e9e6')

const TRAINS = [...new Set(DESIGNS.map((d) => d.livery))]
/** All colour schemes, those of the trains last. */
export const LIVERIES: Livery[] = [PLAIN, SHIP, CABIN, ...TOWNS.map((x) => x[1]), ...TRAINS.map((l) => paint(l.colours.body, l.colours.door ?? l.colours.body, l.colours.band, l.colours.roof))]
/** Colours of a train's car, for the simple shape that stands for it far away. */
export const DESIGNED = DESIGNS.map((d) => LIVERIES.length - TRAINS.length + TRAINS.indexOf(d.livery))

export function liveryOf(mode: number, operator: string): number {
  if (mode === Mode.Boat) return LIVERIES.indexOf(SHIP)
  if (mode === Mode.Cable) return LIVERIES.indexOf(CABIN)
  const known = TOWNS.find(([word]) => operator.includes(word))
  return LIVERIES.indexOf(known ? known[1] : mode === Mode.Funicular ? CABIN : PLAIN)
}
