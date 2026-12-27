// Which days, stations and moments the guide uses as examples.
import type { Language } from '../i18n'

const DAY_MS = 864e5
/** An ordinary working day at or after a given day: Tuesday or Wednesday, not around Christmas and not in January, when the Gotthard Base Tunnel is maintained. */
export function workday(origin: number, days: number, from: number) {
  const ok = (day: number) => { const d = new Date(origin + day * DAY_MS), md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); return (d.getUTCDay() === 2 || d.getUTCDay() === 3) && md > 124 && md < 1224 }
  for (let day = Math.max(0, from); day < days; day++) if (ok(day)) return day
  for (let day = Math.min(days - 1, from); day >= 0; day--) if (ok(day)) return day
  return 0
}
/** A Tuesday in the middle of June, when boats and mountain buses run. */
export function summerday(origin: number, days: number) {
  const year = new Date(origin + (days / 2) * DAY_MS).getUTCFullYear(), day = Math.round((Date.UTC(year, 5, 14) - origin) / DAY_MS)
  return day < 0 || day >= days ? workday(origin, days, 0) : workday(origin, days, day)
}

export const UIC = { zurich: 8503000, bern: 8507000, basel: 8500010, lucerne: 8505000, olten: 8500218, lausanne: 8501120, geneva: 8501008, winterthur: 8506000, gallen: 8506302, chur: 8509000, visp: 8501605, lugano: 8505300, interlaken: 8507492, erstfeld: 8505114, biasca: 8505209, ilanz: 8509171, brienz: 8508305, affoltern: 8502224, frick: 8500305, thun: 8507100, wil: 8506206, yverdon: 8504200, bellinzona: 8505213 }
export type Place = keyof typeof UIC
/** Cities as people call them in each language. The boards keep the official names of the stations. */
const CITY: Record<Language, Partial<Record<Place, string>>> = {
  en: { zurich: 'Zürich', bern: 'Bern', basel: 'Basel', lucerne: 'Lucerne', olten: 'Olten', lausanne: 'Lausanne', geneva: 'Geneva', winterthur: 'Winterthur', gallen: 'St. Gallen', chur: 'Chur', visp: 'Visp', lugano: 'Lugano', ilanz: 'Ilanz', brienz: 'Brienz', affoltern: 'Affoltern am Albis', frick: 'Frick', thun: 'Thun', wil: 'Wil', yverdon: 'Yverdon-les-Bains', bellinzona: 'Bellinzona' },
  de: { lucerne: 'Luzern', geneva: 'Genf' },
  fr: { zurich: 'Zurich', bern: 'Berne', basel: 'Bâle', geneva: 'Genève', winterthur: 'Winterthour', gallen: 'Saint-Gall', chur: 'Coire', visp: 'Viège', thun: 'Thoune' },
  it: { zurich: 'Zurigo', bern: 'Berna', basel: 'Basilea', lucerne: 'Lucerna', lausanne: 'Losanna', geneva: 'Ginevra', gallen: 'San Gallo', chur: 'Coira' },
}
export const city = (p: Place, l: Language) => CITY[l][p] ?? CITY.en[p] ?? p

export const NODES: Place[] = ['bern', 'zurich', 'basel', 'olten', 'winterthur', 'gallen']
export const HUBS: Place[] = ['zurich', 'bern', 'basel', 'lucerne', 'lausanne', 'geneva', 'gallen', 'chur', 'visp', 'lugano']
export const LINKS: [Place, Place][] = [['zurich', 'bern'], ['basel', 'zurich'], ['bern', 'basel'], ['zurich', 'lucerne'], ['bern', 'lucerne'], ['bern', 'lausanne'], ['lausanne', 'geneva'], ['zurich', 'gallen'], ['zurich', 'chur'], ['bern', 'visp'], ['zurich', 'lugano']]
/** Towns in four regions where every train of the day fits into one picture. */
export const TOWNS: Place[] = ['thun', 'wil', 'yverdon', 'bellinzona']
/** Places where buses wait for the train, with the hour that is drawn. */
export const VALLEYS: Place[] = ['ilanz', 'brienz', 'affoltern', 'frick']
