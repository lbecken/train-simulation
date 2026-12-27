// Map style: swisstopo's light base map, toned down so that the vehicles are the only strong colour.
import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl'

const BASE = 'https://vectortiles.geo.admin.ch/styles/ch.swisstopo.lightbasemap.vt/style.json'
export const INK = { light: { field: '#e4e9ec', water: '#b4ccd9', label: '#12181d', halo: 'rgba(247,249,250,.94)', quiet: '#56636c', rail: '#3d4b55', tram: '#7a6a88', boat: '#5b93a3', station: '#ffffff' },
  dark: { field: '#1a2229', water: '#24404f', label: '#eef2f4', halo: 'rgba(13,18,22,.92)', quiet: '#8f9ea8', rail: '#6d7f8c', tram: '#7e6c90', boat: '#33606d', station: '#11171c' } }

// left out: detail that competes with the network, and the base map's own railway lines, which ours replace
const DROP = /^(contour|spot_|road_number|poi_|peaks_rank2|park|hazard|area_name|pattern_|scree|hachure|road_via|hillshade_yellow|public_transport|tunnel_public|l\d_public|landuse_parking|aerodrome|place_country|place_town|place_other|place_city|boundary_disputed|building_ln)/

type Hsl = [number, number, number, number]
function read(text: string): Hsl | null {
  let r = 0, g = 0, b = 0, a = 1
  const s = text.trim(), hsl = /^hsla?\(\s*([\d.]+)[ ,]+([\d.]+)%[ ,]+([\d.]+)%(?:[ ,/]+([\d.]+))?/.exec(s)
  if (hsl) return [+hsl[1]!, +hsl[2]! / 100, +hsl[3]! / 100, hsl[4] ? +hsl[4] : 1]
  const m = /^rgba?\(([^)]+)\)/.exec(s), hex = /^#([\da-f]{3,8})$/i.exec(s)
  if (m) [r = 0, g = 0, b = 0, a = 1] = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number)
  else if (hex) { const h = hex[1]!.length < 6 ? [...hex[1]!].map((c) => c + c).join('') : hex[1]!; [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number] }
  else return null
  r /= 255; g /= 255; b /= 255
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo
  if (!d) return [0, 0, l, a]
  const sat = d / (1 - Math.abs(2 * l - 1)), h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, sat, l, a]
}

function tint(value: unknown, change: (c: Hsl) => Hsl): unknown {
  if (typeof value === 'string') { const c = read(value); if (!c) return value; const [h, s, l, a] = change(c); return `hsla(${h.toFixed(0)},${(s * 100).toFixed(1)}%,${(l * 100).toFixed(1)}%,${a})` }
  if (Array.isArray(value)) return value.map((v) => tint(v, change))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, tint(v, change)]))
  return value
}

let original: Promise<StyleSpecification | null> | undefined
/** The base map, or a plain field if it cannot be reached. The simulation itself does not depend on it. */
export async function baseStyle(dark: boolean): Promise<StyleSpecification> {
  original ??= fetch(BASE).then((r) => (r.ok ? (r.json() as Promise<StyleSpecification>) : null)).catch(() => null)
  const source = await original, ink = dark ? INK.dark : INK.light
  if (!source) return { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': ink.field } }] }
  const layers = source.layers.filter((l) => !DROP.test(l.id)).map((l) => {
    const text = l.type === 'symbol'
    const change = (c: Hsl): Hsl => (dark ? [205, Math.min(c[1], 0.16) * 0.8, text ? 0.62 : 0.08 + (1 - c[2]) * 0.34, c[3]] : [c[0], c[1] * (text ? 0.2 : 0.42), c[2], c[3]])
    const paint = Object.fromEntries(Object.entries(l.paint ?? {}).map(([k, v]) => [k, k.endsWith('color') ? tint(v, k.includes('halo') ? (c) => (dark ? [205, 0.2, 0.08, c[3]] : c) : change) : v]))
    if (l.id === 'background') paint['background-color'] = ink.field
    if (l.id === 'water') paint['fill-color'] = ink.water
    if (l.id === 'water_line' || l.id === 'water_line_intermittent') paint['line-color'] = ink.water
    if (l.id === 'water_outline') paint['line-color'] = ink.water
    if (l.id === 'boundary') paint['line-opacity'] = 0 // the national border is drawn by us, cantons stay out
    if (/^(road|tunnel_road|bridge_road|path|track)/.test(l.id) && l.type === 'line') paint['line-opacity'] = /casing/.test(l.id) ? 0.3 : 0.6
    if (l.id === 'hillshade_grey') paint['fill-color'] = relief(dark)
    const layout = { ...l.layout } as Record<string, unknown>
    if (l.id.startsWith('water_name')) delete layout['text-rotate'] // sometimes empty in the source
    return { ...l, paint, ...(l.layout ? { layout } : {}) } as LayerSpecification
  })
  return { ...source, layers }
}

/** Stronger relief than the base map's own, in the manner of Swiss school maps. */
function relief(dark: boolean): ExpressionSpecification {
  const out: unknown[] = ['match', ['get', 'luminosity']]
  for (let i = -15; i < 0; i++) out.push(i, dark ? `hsl(205,24%,${(12.6 + i * 0.52).toFixed(1)}%)` : `hsl(203,${(9 - i * 0.35).toFixed(1)}%,${(91.5 + i * 1.75).toFixed(1)}%)`)
  return [...out, 'rgba(0,0,0,0)'] as unknown as ExpressionSpecification
}

const LINE = 1, TRAM = 2, BOAT = 8
const busy = (steps: number[]) => ['step', ['zoom'], ...steps] as unknown as ExpressionSpecification
export function ownLayers(dark: boolean): { below: LayerSpecification[]; above: LayerSpecification[] } {
  const ink = dark ? INK.dark : INK.light, font = ['Frutiger Neue Regular'], bold = ['Frutiger Neue Condensed Bold']
  const kind = (k: number) => ['==', ['get', 'kind'], k] as unknown as ExpressionSpecification
  const width = (a: number, b: number, c: number) => ['interpolate', ['exponential', 1.6], ['zoom'], 7, a, 12, b, 18, c] as unknown as ExpressionSpecification
  // the dot and the name of a stop give way to the ones drawn for the selected service
  const unless = (state: string) => ['case', ['boolean', ['feature-state', state], false], 0, 1] as unknown as ExpressionSpecification
  const give = { 'circle-opacity': unless('called'), 'circle-stroke-opacity': unless('called') }
  return {
    below: [
      { id: 'abroad', type: 'fill', source: 'abroad', paint: { 'fill-color': ink.field, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.72, 12, 0.35] } },
      { id: 'border', type: 'line', source: 'abroad', layout: { 'line-join': 'round' }, paint: { 'line-color': dark ? '#5c6d79' : '#8596a0', 'line-width': 1.2 } },
      { id: 'line-boat', type: 'line', source: 'network', filter: kind(BOAT), minzoom: 8.5, paint: { 'line-color': ink.boat, 'line-width': width(0.4, 1, 1.6), 'line-dasharray': [3, 3], 'line-opacity': 0.7 } },
      { id: 'line-tram', type: 'line', source: 'network', filter: kind(TRAM), minzoom: 9.5, paint: { 'line-color': ink.tram, 'line-width': width(0.4, 0.9, 2.4), 'line-opacity': 0.8 } },
      { id: 'line-rail', type: 'line', source: 'network', filter: kind(LINE), layout: { 'line-join': 'round' }, paint: { 'line-color': ink.rail, 'line-width': width(0.8, 1.3, 3), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 10, 0.85] } },
      { id: 'route-edge', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': dark ? '#0d1216' : '#ffffff', 'line-width': width(5, 7, 11) } },
      { id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'colour'], 'line-width': width(2.4, 3.6, 6) } },
      { id: 'halt-dot', type: 'circle', source: 'halts', minzoom: 13.5, paint: { 'circle-radius': 2.6, 'circle-color': ink.station, 'circle-stroke-color': ink.quiet, 'circle-stroke-width': 1.2, ...give } },
      { id: 'station-dot', type: 'circle', source: 'stations', filter: ['>=', ['get', 'visits'], busy([1000, 7, 700, 7.4, 500, 8.4, 380, 9, 170, 10.3, 0])], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 1.8, 10, 2.8, 14, 4.5], 'circle-color': ink.station, 'circle-stroke-color': ink.label, 'circle-stroke-width': 1.3, ...give } },
      { id: 'call-dot', type: 'circle', source: 'calls', filter: ['>=', ['zoom'], ['get', 'from']], paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 1.9, 12, 2.7, 16, 4.6], 'circle-color': ink.station, 'circle-stroke-color': ['get', 'colour'], 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 7, 1, 16, 2] } },
      { id: 'next-dot', type: 'circle', source: 'next', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 3.4, 12, 4.4, 16, 6.4], 'circle-color': ink.station, 'circle-stroke-color': ink.label, 'circle-stroke-width': 2 } },
    ],
    above: [
      { id: 'halt-name', type: 'symbol', source: 'halts', minzoom: 14.6, layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 11, 'text-offset': [0, 0.9], 'text-anchor': 'top', 'symbol-sort-key': ['-', 0, ['get', 'visits']], 'text-padding': 6 }, paint: { 'text-color': ink.quiet, 'text-halo-color': ink.halo, 'text-halo-width': 1.4, 'text-opacity': unless('named') } },
      { id: 'station-name', type: 'symbol', source: 'stations', filter: ['>=', ['get', 'visits'], busy([1500, 7, 700, 7.4, 500, 8.4, 380, 9, 200, 10, 90, 11, 0])],
        layout: { 'text-field': ['get', 'name'], 'text-font': bold, 'text-size': ['interpolate', ['linear'], ['zoom'], 6, ['interpolate', ['linear'], ['get', 'visits'], 500, 11.5, 3000, 15.5], 12, ['interpolate', ['linear'], ['get', 'visits'], 50, 12.5, 3000, 19]], 'text-variable-anchor': ['bottom', 'top', 'left', 'right'], 'text-radial-offset': 0.75, 'text-justify': 'auto', 'symbol-sort-key': ['-', 0, ['get', 'visits']], 'text-padding': 5 },
        paint: { 'text-color': ink.label, 'text-halo-color': ink.halo, 'text-halo-width': 1.7, 'text-opacity': unless('named') } },
      // beside the line, on the side that its direction leaves free, and never above, where the tag of the vehicle is
      { id: 'next-name', type: 'symbol', source: 'next', layout: { 'text-field': ['get', 'name'], 'text-font': bold, 'text-size': ['interpolate', ['linear'], ['zoom'], 7, 13.5, 14, 15.5], 'text-allow-overlap': true, 'text-anchor': ['get', 'anchor'], 'text-justify': 'auto', 'text-max-width': 14,
        'text-offset': ['match', ['get', 'anchor'], 'top', ['literal', [0, 0.75]], 'left', ['literal', [0.85, 0]], 'top-left', ['literal', [0.55, 0.5]], ['literal', [-0.55, 0.5]]] },
        paint: { 'text-color': ink.label, 'text-halo-color': ink.halo, 'text-halo-width': 2 } },
    ],
  }
}
