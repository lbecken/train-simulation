import { computed, signal } from '@preact/signals'
import type { Clock } from './clock'
import type { BoardRow, Call, Hit, VehicleInfo } from './sim'

export type Theme = 'auto' | 'light' | 'dark'
export type Tab = 'departures' | 'arrivals' | 'local'
export const LAYERS = [{ id: 'trains', groups: [0, 1, 2, 3, 4] }, { id: 'buses', groups: [6] }, { id: 'trams', groups: [5] }, { id: 'boats', groups: [7] }, { id: 'cables', groups: [8] }] as const
export type LayerId = (typeof LAYERS)[number]['id']

export const ready = signal(false)
export const failed = signal(false)
export const progress = signal(0)
export const second = signal(0)
export const clockState = signal(0)
export const shown = signal<Record<LayerId, boolean>>({ trains: true, buses: true, trams: true, boats: true, cables: true })
export const tally = signal<number[]>([])
export const busState = signal<'none' | 'loading' | 'ready'>('none')
export const station = signal<Hit | null>(null)
export const tab = signal<Tab>('departures')
export const board = signal<BoardRow[] | null>(null)
export const vehicle = signal<VehicleInfo | null>(null)
export const follow = signal(false)
/** The camera sits at the front of the selected vehicle, and what it sees there. */
export const cab = signal(false)
export const cabView = signal<{ height: number; slope: number; turned: boolean } | null>(null)
/** Stops of the selected vehicle, and the one it stands at or comes to next. */
export const calls = signal<Call[]>([])
export const nextCall = computed(() => { const v = vehicle.value; return (v && calls.value.find((c) => c.index === v.next)) ?? null })
export const curve = signal<Int32Array | null>(null)
export const theme = signal<Theme>((typeof localStorage === 'undefined' ? null : (localStorage.getItem('theme') as Theme)) ?? 'auto')
export const dark = signal(false)
export const busiest = signal<Hit[]>([])
/** The guide and the page shown, null for the list of topics. `open` keeps it in front of what is selected on the map. */
export const guide = signal<{ page: string | null; open: boolean } | null>(null)
export const guideShown = computed(() => !!guide.value && (guide.value.open || (!vehicle.value && !station.value)))
/** The 3D view, and what stopped it if it did not open. */
export const three = signal<'off' | 'loading' | 'on' | 'failed'>('off')
export const run: { clock: Clock } = { clock: undefined as unknown as Clock }
