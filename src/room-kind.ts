/**
 * Which kind of room an area is, from its name, id and icon, so a room without a picture of its own can show one
 * of the bundled ones. German and English names; HA's area ids drop the umlauts (kuche); the first kind that matches wins, so the more specific come first (a guest WC is a bathroom, an office in the basement an office).
 */
export type RoomKind =
  | 'kids' | 'guest' | 'dressing' | 'bedroom' | 'bathroom' | 'laundry' | 'kitchen' | 'dining' | 'living' | 'cinema' | 'office'
  | 'entrance' | 'hallway' | 'garage' | 'terrace' | 'garden' | 'attic' | 'gym' | 'basement'

const KINDS: [RoomKind, RegExp, RegExp?][] = [
  ['kids', /kinder|spiel|\bkids?\b|child|nursery|baby|playroom/, /teddy|baby|toy|horse/],
  ['bathroom', /bad\b|badezimmer|b(ä|ae|a)der|\bwc\b|water closet|toilet|dusche|shower|bath/, /shower|bathtub|toilet|bath/],
  // Not a plain "Garderobe": that is mostly the coat rack by the entrance
  ['dressing', /ankleide|garderobenzimmer|schrankzimmer|kleiderzimmer|dressing|closet|wardrobe/, /hanger|wardrobe/],
  ['guest', /gast|g(ä|ae|a)ste|guest/],
  ['bedroom', /schlaf|bedroom|\bbed\b|master/, /bed/],
  ['laundry', /wasch|laundry|utility|hauswirtschaft|\bhwr\b/, /washing-machine/],
  ['kitchen', /k(ü|ue|u)che|kitchen/, /stove|fridge|chef|pot-steam|kitchen/],
  ['dining', /ess(zimmer|bereich|ecke)|\bessen\b|dining/, /table-chair|silverware|food/],
  ['cinema', /kino|cinema|theat(er|re)|media|heimkino/, /theater|projector|movie/],
  ['living', /wohn|living|lounge|salon|family/, /sofa|couch|television/],
  ['office', /b(ü|ue|u)ro|office|arbeit|study|studio/, /desk|monitor|laptop|briefcase/],
  ['entrance', /eingang|entr(ance|y)|diele|windfang|foyer/, /door/],
  ['hallway', /flur|gang|hall|korridor|corridor|treppe|stair/, /stairs/],
  ['garage', /garage|carport|car\s?port/, /garage|car\b/],
  ['terrace', /terrass|balkon|balcony|patio|veranda|deck|loggia/, /balcony|deck/],
  ['garden', /garten|garden|yard|hof|au(ß|ss|s)en|outdoor|outside/, /flower|tree|grass|pine|nature/],
  ['attic', /dach|attic|loft|spitzboden/, /home-roof|roof/],
  ['gym', /fitness|gym|sport|trainings/, /dumbbell|weight|run/],
  ['basement', /keller|basement|cellar|lager|storage|hobby|werkstatt|workshop/, /stairs-down|tools|hammer|warehouse/],
]

/** Every kind, in the order a picker lists them; 'room' is the neutral picture */
export const ROOM_KINDS: (RoomKind | 'room')[] = [
  'living', 'kitchen', 'dining', 'bedroom', 'dressing', 'kids', 'guest', 'bathroom', 'office', 'hallway', 'entrance', 'laundry',
  'basement', 'garage', 'garden', 'terrace', 'cinema', 'attic', 'gym', 'room',
]
export const isRoomKind = (value: unknown): value is RoomKind | 'room' => ROOM_KINDS.includes(value as RoomKind)

export function roomKind(area: { area_id?: string; name?: string; icon?: string | null }): RoomKind | undefined {
  const words = `${area.name ?? ''} ${(area.area_id ?? '').replace(/_/g, ' ')}`.toLowerCase()
  const icon = (area.icon ?? '').toLowerCase().replace(/^mdi:/, '')
  return KINDS.find(([, name]) => name.test(words))?.[0] ?? (icon ? KINDS.find(([, , byIcon]) => byIcon?.test(icon))?.[0] : undefined)
}
