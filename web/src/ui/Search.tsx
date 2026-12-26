import { useEffect, useRef, useState } from 'preact/hooks'
import { openStation } from '../app'
import { ask } from '../engine'
import { t } from '../i18n'
import type { Hit } from '../sim'
import { busState } from '../store'
import { Icon } from './parts'

export function Search() {
  const [text, setText] = useState(''), [hits, setHits] = useState<Hit[] | null>(null), [active, setActive] = useState(0), input = useRef<HTMLInputElement>(null)
  const buses = busState.value
  useEffect(() => {
    if (!text.trim()) return setHits(null)
    let current = true
    void ask('search', text, 8).then((h) => { if (current) { setHits(h); setActive(0) } })
    return () => { current = false }
  }, [text, buses])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); input.current?.focus() } }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  const choose = (h?: Hit) => { if (!h) return; setText(''); setHits(null); input.current?.blur(); openStation(h) }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, (hits?.length ?? 1) - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
    else if (e.key === 'Enter') choose(hits?.[active])
    else if (e.key === 'Escape') { setText(''); input.current?.blur() }
  }
  return (
    <div class="search">
      <Icon name="search" />
      <input ref={input} type="text" role="combobox" aria-expanded={!!hits} aria-controls="hits" aria-autocomplete="list" aria-activedescendant={hits?.length ? `hit-${active}` : undefined}
        aria-label={t().search} placeholder={t().search} autocomplete="off" spellcheck={false} value={text} onInput={(e) => setText(e.currentTarget.value)} onKeyDown={key} />
      {hits && <ul id="hits" role="listbox" class="hits">
        {hits.length ? hits.map((h, i) => <li key={`${h.pack}-${h.station}`} id={`hit-${i}`} role="option" aria-selected={i === active} onPointerDown={(e) => { e.preventDefault(); choose(h) }} onPointerEnter={() => setActive(i)}>{h.name}</li>) : <li class="quiet">{t().noResults}</li>}
      </ul>}
    </div>
  )
}
