// Typed calls into the worker.
import type { Calls } from './worker'

type Result<K extends keyof Calls> = Awaited<ReturnType<Calls[K]>>
const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
const waiting = new Map<number, { resolve: (v: never) => void; reject: (e: Error) => void }>()
let next = 1
export const onProgress = { call: (_pack: number, _share: number) => {} }

worker.addEventListener('message', (e: MessageEvent<{ id?: number; value?: never; error?: string; progress?: number; pack?: number }>) => {
  const m = e.data
  if (m.progress !== undefined) return onProgress.call(m.pack!, m.progress)
  const w = waiting.get(m.id!)
  waiting.delete(m.id!)
  if (m.error) w?.reject(new Error(m.error)); else w?.resolve(m.value!)
})

export function ask<K extends keyof Calls>(name: K, ...args: Parameters<Calls[K]>): Promise<Result<K>> {
  const id = next++
  return new Promise((resolve, reject) => { waiting.set(id, { resolve: resolve as (v: never) => void, reject }); worker.postMessage({ id, name, args }) })
}
