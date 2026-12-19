import type { LookStyle, ThemeMode } from '../types'

export const accents = {
  harmony: { light: '79, 70, 229', dark: '99, 102, 241' },
  paper: { light: '42, 91, 215', dark: '127, 162, 245' },
  noir: { light: '5, 101, 76', dark: '52, 232, 200' },
}

export const isDark = (theme: ThemeMode = 'auto', darkMode = false) => theme === 'dark' || (theme === 'auto' && darkMode)

export function styleAccent(look: LookStyle = 'harmony', dark: boolean) {
  const colors = look === 'paper' || look === 'noir' ? accents[look] : accents.harmony
  const rgb = colors[dark ? 'dark' : 'light']
  return '#' + rgb.split(',').map(v => Number(v).toString(16).padStart(2, '0')).join('')
}
