// Colours of the simple shapes that stand for the vehicles far away, taken from their detailed models.
import { DESIGNS } from './town'

export interface Coat { body: string; accent: string; band: string; roof: string }
const BUILT = [...new Set(DESIGNS.map((d) => d.livery))]
export const COATS: Coat[] = BUILT.map(({ colours: c }) => ({ body: c.body, accent: c.door ?? c.body, band: c.band ?? '#1d2126', roof: c.roof ?? '#83888c' }))
/** The colours of every design. */
export const COAT_OF = DESIGNS.map((d) => BUILT.indexOf(d.livery))
