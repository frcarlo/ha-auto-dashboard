import { describe, expect, it } from 'vitest'
import { cardList } from '../src/card-list'

describe('own cards from YAML', () => {
  it('reads an empty editor as no cards, also the empty object HA hands over', () => {
    expect(cardList({})).toEqual([])
    expect(cardList('')).toEqual([])
    expect(cardList(null)).toEqual([])
    expect(cardList(undefined)).toEqual([])
    expect(cardList([])).toEqual([])
  })

  it('takes one card or a list of cards, each with its type', () => {
    expect(cardList({ type: 'markdown', content: 'Hi' })).toEqual([{ type: 'markdown', content: 'Hi' }])
    expect(cardList([{ type: 'a' }, { type: 'b' }])).toHaveLength(2)
  })

  it('refuses anything that is not a card', () => {
    expect(cardList({ content: 'no type' })).toBeUndefined()
    expect(cardList([{ type: 'a' }, 'text'])).toBeUndefined()
    expect(cardList('just text')).toBeUndefined()
  })
})
