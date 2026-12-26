import { Group } from './sim'

/** Service colours, in Group order. Chosen to stay apart from each other in both themes. */
export const LIGHT = ['#d5001c', '#b4530a', '#7c6500', '#0b5cad', '#23744a', '#7a3f9d', '#4a5a66', '#00707f', '#8a5a44']
export const DARK = ['#ff5a63', '#f39a4a', '#d9bd3c', '#5aa9f5', '#5cc48d', '#c08be0', '#93a5b3', '#3fc1d0', '#cf9f86']
export const colourOf = (group: Group, dark: boolean) => (dark ? DARK : LIGHT)[group]!
