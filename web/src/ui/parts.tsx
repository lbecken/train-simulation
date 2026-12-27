import type { ComponentChildren } from 'preact'
import { colourOf } from '../palette'
import { dark } from '../store'

export function Line({ line, cat, group, big }: { line: string; cat: string; group: number; big?: boolean }) {
  return <span class={big ? 'line big' : 'line'} style={{ background: colourOf(group, dark.value) }}>{line || cat || '·'}</span>
}

const ICONS = {
  play: <path d="M4 2.5v11l9.5-5.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" fill="currentColor" stroke="none" />,
  close: <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />,
  back: <path d="M9.5 3L4.5 8l5 5" />,
  plus: <path d="M8 3v10M3 8h10" />,
  minus: <path d="M3 8h10" />,
  whole: <path d="M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3" />,
  search: <><circle cx="7" cy="7" r="4.2" /><path d="M10.2 10.2L14 14" /></>,
  auto: <><circle cx="8" cy="8" r="5.2" /><path d="M8 2.8a5.2 5.2 0 010 10.4z" fill="currentColor" /></>,
  light: <><circle cx="8" cy="8" r="3" /><path d="M8 1.2v1.6M8 13.2v1.6M1.2 8h1.6M13.2 8h1.6M3.2 3.2l1.1 1.1M11.7 11.7l1.1 1.1M12.8 3.2l-1.1 1.1M4.3 11.7l-1.1 1.1" /></>,
  dark: <path d="M13.2 9.6A5.7 5.7 0 016.4 2.8a5.7 5.7 0 106.8 6.8z" />,
  book: <path d="M8 4.2C6.6 3.1 4.6 2.7 2.2 2.8v9.4c2.4-.1 4.4.3 5.8 1.4 1.4-1.1 3.4-1.5 5.8-1.4V2.8C11.4 2.7 9.4 3.1 8 4.2zM8 4.2v9.4" />,
  cab: <><path d="M4.6 2.2h6.8c.9 0 1.6.7 1.7 1.6l.6 7.4c0 .8-.6 1.5-1.4 1.5H3.7c-.8 0-1.4-.7-1.4-1.5l.6-7.4c.1-.9.8-1.6 1.7-1.6z" /><path d="M3.1 7.8h9.8M5 14.6l.8-1.7M11 14.6l-.8-1.7M5 10.3h.4M10.6 10.3h.4" /></>,
  forward: <path d="M6.5 3l5 5-5 5" />,
  layers: <path d="M8 2.2l6 3.2-6 3.2-6-3.2zM2 8.4l6 3.2 6-3.2M2 11.2l6 3.2 6-3.2" />,
}
export type IconName = keyof typeof ICONS
export const Icon = ({ name }: { name: IconName }) => <svg class="icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">{ICONS[name]}</svg>

export const Button = ({ icon, label, onClick, class: c = '', children, ...rest }: { icon?: IconName; label: string; onClick: () => void; class?: string; children?: ComponentChildren; pressed?: boolean }) =>
  <button type="button" class={`button ${c}`} aria-label={label} title={children ? undefined : label} aria-pressed={rest.pressed} onClick={onClick}>{icon && <Icon name={icon} />}{children}</button>
