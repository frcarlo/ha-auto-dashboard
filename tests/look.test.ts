import { describe, expect, it } from 'vitest'
import { isDark, styleAccent } from '../src/styles/accents'
import { applyPalette, cardPalette, haGlassVars, haThemeVars, lookBackground, noirBackground, paletteVars, paperBackground } from '../src/styles/palette'
import { personalDiff, withPersonal } from '../src/personal'

describe('look colors', () => {
  it.each([
    ['harmony', '#4f46e5', '#6366f1'],
    ['paper', '#2a5bd7', '#7fa2f5'],
    ['noir', '#05654c', '#34e8c8'],
  ] as const)('shows the %s defaults in light and dark', (look, light, dark) => {
    expect(styleAccent(look, isDark('light', true))).toBe(light)
    expect(styleAccent(look, isDark('dark', false))).toBe(dark)
    expect(styleAccent(look, isDark('auto', true))).toBe(dark)
  })

  it.each(['paper', 'noir'] as const)('keeps %s surfaces with an accent, including glass', look => {
    for (const dark of [true, false]) {
      const theme = dark ? 'dark' : 'light'
      const primary_color = '#123456'
      const base = look === 'paper' ? paperBackground(theme) : noirBackground(theme)
      expect(lookBackground({ look, theme, primary_color })).toBe(base)
      expect(lookBackground({ look, theme, primary_color, glass: true })).toBe(lookBackground({ look, theme, glass: true }))
      expect(cardPalette(primary_color, dark, look)).toEqual({ '--ad-primary': '18, 52, 86', '--ad-on-primary': '255, 255, 255' })
      expect(cardPalette('#fff', dark, look)?.['--ad-on-primary']).toBe('0, 0, 0')
      const ha = haThemeVars(primary_color, dark, look)!
      expect(ha['--primary-color']).toBe('rgb(18, 52, 86)')
      expect(Object.keys(ha).some(key => key.includes('background'))).toBe(false)
      expect(haGlassVars(primary_color, dark, look)).toEqual(haGlassVars(undefined, dark, look))
    }
  })

  it('removes stale HArmony overrides when changing looks', () => {
    const vars = new Map<string, string>()
    const el = { style: { setProperty: vars.set.bind(vars), removeProperty: vars.delete.bind(vars) } } as unknown as HTMLElement
    applyPalette(el, cardPalette('#123', true))
    expect(Object.fromEntries(vars)).toEqual(paletteVars('#123', true))
    applyPalette(el, cardPalette('#123', true, 'noir'))
    expect([...vars.keys()]).toEqual(['--ad-primary', '--ad-on-primary'])
    applyPalette(el, undefined)
    expect(vars.size).toBe(0)
  })

  it('persists the style default over a dashboard accent through JSON', () => {
    const base = { type: 'custom:harmony-strategy', primary_color: '#123456' }
    const saved = JSON.parse(JSON.stringify(personalDiff({ primary_color: undefined }, base)))
    expect(withPersonal(base, saved).primary_color).toBeUndefined()
  })
})
