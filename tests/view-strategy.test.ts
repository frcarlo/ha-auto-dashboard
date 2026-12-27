import { describe, expect, it } from 'vitest'
import { asViewStrategies, carriedView } from '../src/view-strategy'

describe('pages as view strategies', () => {
  const page = { title: 'Küche', path: 'area-kuche', icon: 'mdi:stove', subview: true, type: 'sections', sections: [{ type: 'grid', cards: [] }], badges: [], header: { card: {} } }

  it('keeps what the tabs read outside and carries the whole page', () => {
    const [view] = asViewStrategies([page])
    expect(view).toEqual({
      title: 'Küche', path: 'area-kuche', icon: 'mdi:stove', subview: true, type: 'sections',
      strategy: { type: 'custom:harmony-strategy-view', view: page },
    })
  })

  it('hands back the page it carries, and an empty one without', () => {
    const [view] = asViewStrategies([page])
    expect(carriedView((view!.strategy as { view: Record<string, unknown> }))).toBe(page)
    expect(carriedView(undefined)).toEqual({ cards: [] })
  })
})
