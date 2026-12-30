// AI-generated pictures for rooms that have none of their own (see assets/rooms/README.md)
import attic from '../assets/rooms/attic.webp?inline'
import basement from '../assets/rooms/basement.webp?inline'
import bathroom from '../assets/rooms/bathroom.webp?inline'
import bedroom from '../assets/rooms/bedroom.webp?inline'
import cinema from '../assets/rooms/cinema.webp?inline'
import dining from '../assets/rooms/dining.webp?inline'
import dressing from '../assets/rooms/dressing.webp?inline'
import entrance from '../assets/rooms/entrance.webp?inline'
import garage from '../assets/rooms/garage.webp?inline'
import garden from '../assets/rooms/garden.webp?inline'
import home from '../assets/rooms/home.webp?inline'
import guest from '../assets/rooms/guest.webp?inline'
import gym from '../assets/rooms/gym.webp?inline'
import hallway from '../assets/rooms/hallway.webp?inline'
import kids from '../assets/rooms/kids.webp?inline'
import kitchen from '../assets/rooms/kitchen.webp?inline'
import laundry from '../assets/rooms/laundry.webp?inline'
import living from '../assets/rooms/living.webp?inline'
import office from '../assets/rooms/office.webp?inline'
import room from '../assets/rooms/room.webp?inline'
import terrace from '../assets/rooms/terrace.webp?inline'
import { roomKind, type RoomKind } from './room-kind'

export const PICTURES: Record<RoomKind | 'room', string> = {
  room, attic, basement, bathroom, bedroom, cinema, dining, dressing, entrance, garage, garden, guest, gym, hallway, kids, kitchen,
  laundry, living, office, terrace,
}

/** The house from its garden at blue hour, behind Home with home_background */
export const HOME_PICTURE: string = home

/** A bundled picture for the area's kind of room, or a neutral room when its name and icon say nothing */
export function defaultRoomPicture(area: { area_id?: string; name?: string; icon?: string | null }): string {
  const kind = roomKind(area)
  return kind ? PICTURES[kind] : room
}
