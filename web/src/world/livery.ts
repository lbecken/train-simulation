// Colours of the vehicles, by operator. Plain colour schemes only: no names, logos or lettering.
import { Group, Mode } from '../sim'

export interface Livery { body: string; accent: string; band: string; roof: string; narrow?: boolean }
const paint = (body: string, accent: string, band = '#1d2126', roof = '#83888c', narrow = false): Livery => ({ body, accent, band, roof, narrow })

/** The first word that is found in the operator's name decides. */
const TRAINS: [string, Livery][] = [
  ['BLS', paint('#c4c9cb', '#8fb800')],
  ['THURBO', paint('#eeefed', '#17929b')],
  ['Rhätische', paint('#bf1722', '#8d929a', '#24282d', '#8f9396', true)],
  ['Südostbahn', paint('#efeeea', '#a4653c')],
  ['Appenzeller', paint('#e4e4e0', '#c2212c', undefined, undefined, true)],
  ['Bern-Solothurn', paint('#dd5a1c', '#f0efe9', undefined, undefined, true)],
  ['Zentralbahn', paint('#ecedeb', '#c51f2b', undefined, undefined, true)],
  ['fribourgeois', paint('#eceded', '#b3202a')],
  ['Aargau Verkehr', paint('#eceeee', '#0f62a6', undefined, undefined, true)],
  ['du Chablais', paint('#e9ece8', '#4d983c', undefined, undefined, true)],
  ['Regionalps', paint('#eeeeec', '#c42230')],
  ['Matterhorn', paint('#b4212b', '#e9e8e3', '#24282d', '#8f9396', true)],
  ['Oberland Bernois', paint('#1d4272', '#d9c99c', undefined, undefined, true)],
  ['Uetliberg', paint('#cf2a26', '#ef8a1d')],
  ['Forchbahn', paint('#c9252c', '#eeeeea', undefined, undefined, true)],
  ['Echallens', paint('#ebeeea', '#2f8d4d', undefined, undefined, true)],
  ['Jura', paint('#c8242d', '#f0c93a', undefined, undefined, true)],
  ['Ticinesi', paint('#2c5fa3', '#eceff2', undefined, undefined, true)],
  ['St-Cergue', paint('#c62a2a', '#f1eee4', undefined, undefined, true)],
  ['Berner Oberland', paint('#1f4f9a', '#f0c526', undefined, undefined, true)],
  ['Wengernalp', paint('#2b6a3e', '#edc83f', undefined, undefined, true)],
  ['Aare Seeland', paint('#eb7a1c', '#f1efe8', undefined, undefined, true)],
  ['Bière', paint('#2c6f4a', '#eceee8', undefined, undefined, true)],
  ['Neuchâtelois', paint('#3f7f3f', '#f0e9cf', undefined, undefined, true)],
  ['Ponte Tresa', paint('#f0efec', '#e2761d', undefined, undefined, true)],
  ['Vevey', paint('#e9eef0', '#2d8fb5', undefined, undefined, true)],
  ['Rigi', paint('#c12a2c', '#e9e6dc', undefined, undefined, true)],
  ['Pilatus', paint('#c12a2c', '#e9e6dc', undefined, undefined, true)],
]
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
const LONG = paint('#ecedec', '#d3141f', '#15181c', '#8a8f93'), SUBURBAN = paint('#ecedec', '#1f3f86', '#15181c'), FREIGHT = paint('#c6202a', '#c6202a')
const EXPRESS = paint('#f0f0ee', '#c8202c', '#20242a', '#c8c9c7'), TGV = paint('#d9dde2', '#2b4470', '#1b2430', '#a9b0b8')
const PLAIN = paint('#e9ebec', '#5b7285'), SHIP = paint('#f6f6f3', '#22466e', '#26303a', '#e8e8e4'), CABIN = paint('#c9252c', '#e9e9e6')

export const LIVERIES: Livery[] = [LONG, SUBURBAN, FREIGHT, EXPRESS, TGV, PLAIN, SHIP, CABIN, ...TRAINS.map((x) => x[1]), ...TOWNS.map((x) => x[1])]
export const LOCOMOTIVE = LIVERIES.indexOf(FREIGHT)

export function liveryOf(mode: number, group: number, operator: string, model: string): number {
  if (mode === Mode.Boat) return LIVERIES.indexOf(SHIP)
  if (mode === Mode.Cable) return LIVERIES.indexOf(CABIN)
  const list = mode === Mode.Train ? TRAINS : TOWNS, known = list.find(([word]) => operator.includes(word))
  if (known) return LIVERIES.indexOf(known[1])
  if (mode === Mode.Funicular) return LIVERIES.indexOf(CABIN)
  if (mode !== Mode.Train) return LIVERIES.indexOf(PLAIN)
  if (model.startsWith('ICE')) return LIVERIES.indexOf(EXPRESS)
  if (model.startsWith('TGV')) return LIVERIES.indexOf(TGV)
  return LIVERIES.indexOf(group <= Group.RegioExpress ? LONG : SUBURBAN)
}
