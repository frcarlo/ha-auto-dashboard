import { describe, expect, it } from 'vitest'
import { isRoomKind, ROOM_KINDS, roomKind } from '../src/room-kind'
import { defaultRoomPicture, PICTURES } from '../src/room-pictures'

describe('roomKind', () => {
  it('reads German and English names', () => {
    const cases: [string, string | undefined][] = [
      ['Wohnzimmer', 'living'], ['Living Room', 'living'], ['Küche', 'kitchen'], ['Wohnküche', 'kitchen'],
      ['Esszimmer', 'dining'], ['Schlafzimmer', 'bedroom'], ['Kinderzimmer', 'kids'], ['Spielzimmer', 'kids'],
      ['Bad', 'bathroom'], ['Badezimmer', 'bathroom'], ['Gäste-WC', 'bathroom'], ['Gästebad', 'bathroom'],
      ['Gästezimmer', 'guest'], ['Büro', 'office'], ['Büro Keller', 'office'], ['Arbeitszimmer', 'office'],
      ['Flur', 'hallway'], ['Eingangstür', 'entrance'], ['Waschkeller', 'laundry'], ['Keller', 'basement'],
      ['Garage', 'garage'], ['Garten', 'garden'], ['Dachterrasse', 'terrace'], ['Balkon', 'terrace'],
      ['Dachboden', 'attic'], ['Fitnessraum', 'gym'], ['Heimkino', 'cinema'], ['Zimmer 3', undefined],
      ['Ankleidezimmer', 'dressing'], ['Dressing Room', 'dressing'], ['Walk-in Closet', 'dressing'], ['Ankleide Schlafzimmer', 'dressing'],
      ['Garderobe', undefined], ['Water Closet', 'bathroom'],
    ]
    for (const [name, kind] of cases) expect([name, roomKind({ name })]).toEqual([name, kind])
  })

  it('falls back to the area id and then the icon', () => {
    expect(roomKind({ name: 'Raum A', area_id: 'kuche' })).toBe('kitchen')
    expect(roomKind({ name: 'Raum B', icon: 'mdi:sofa' })).toBe('living')
    expect(roomKind({ name: 'Raum C', icon: 'mdi:bed-king' })).toBe('bedroom')
    expect(roomKind({ name: 'Raum E', icon: 'mdi:hanger' })).toBe('dressing')
    expect(roomKind({ name: 'Raum D', icon: 'mdi:texture-box' })).toBeUndefined()
  })

  it('has a bundled picture for every room, a neutral one when the kind is unknown', () => {
    const kitchen = defaultRoomPicture({ name: 'Küche' })
    const other = defaultRoomPicture({ name: 'Zimmer 3' })
    expect(kitchen).toMatch(/^data:image\/webp;base64,/)
    expect(other).toMatch(/^data:image\/webp;base64,/)
    expect(other).not.toBe(kitchen)
  })

  it('lists every bundled picture for the picker', () => {
    expect([...ROOM_KINDS].sort()).toEqual(Object.keys(PICTURES).sort())
    expect([isRoomKind('room'), isRoomKind('kitchen'), isRoomKind('pool'), isRoomKind(undefined)]).toEqual([true, true, false, false])
  })
})
