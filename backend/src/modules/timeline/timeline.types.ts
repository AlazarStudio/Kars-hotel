// Timeline domain types — defined manually because Prisma client
// hasn't been regenerated yet (DLL locked by OS at dev time).

export type ReservationStatus =
  | 'NEW'
  | 'CONFIRMED'
  | 'CHECKED_IN'
  | 'CHECKED_OUT'
  | 'CANCELLED'
  | 'NO_SHOW';

export type ReservationSource = 'DIRECT' | 'PHONE' | 'ONLINE' | 'OTA' | 'CORPORATE';

export type RoomStatus =
  | 'DIRTY'
  | 'CLEANING'
  | 'INSPECTED'
  | 'CLEAN'
  | 'READY'
  | 'OUT_OF_ORDER'
  | 'OUT_OF_SERVICE';

/** One reservation as returned by the CTE query. */
export interface TimelineReservation {
  id: string;
  roomId: string;
  guestName: string;
  channelGuests?: { fullName: string; category: string; occupiesPlace: boolean; adultIndex?: number }[];
  upgradeWish: boolean;
  upgradeOffer: { category: string; surcharge: number } | null;
  phone: string | null;
  email: string | null;
  checkIn: string; // ISO date 'YYYY-MM-DD'
  checkOut: string;
  status: ReservationStatus;
  adults: number;
  children: number;
  notes: string | null;
  totalPrice: string | null;
  source: ReservationSource;
  /** Owned by an external partner channel (Kars Avia) — cannot be cancelled from the PMS. */
  channelManaged: boolean;
  /** Вид брони партнёра: экипаж (эстафета) или сбойный рейс; null — не указан. */
  guestKind: 'CREW' | 'DISRUPTION' | null;
  ratePlanId: string | null;
  version: number;
  placeNumber: number;
  /** Прилёт и отъезд по заявке партнёра и рейс — местное время «ГГГГ-ММ-ДДTЧЧ:ММ»; null — неизвестно. */
  arrivalAt: string | null;
  departureAt: string | null;
  flight: string | null;
  /** Факт заезда и выезда — местное время гостиницы «ГГГГ-ММ-ДДTЧЧ:ММ»; null — не было. */
  checkedInAt: string | null;
  checkedOutAt: string | null;
}

/** One room row in the timeline grid. */
export interface TimelineRoom {
  id: string;
  number: string;
  floor: number;
  status: RoomStatus;
  capacity: number;
  /* А3 · договорный блок за партнёром. В шахматке он нужен ровно там, где
   * администратор решает, кого селить: увидеть договорённость надо ДО того,
   * как номер продан, а не в отчёте на следующий день. */
  partnerHold: 'NONE' | 'QUOTA' | 'RESERVE';
  reservations: TimelineReservation[];
}

/** One room-type group containing its rooms. */
export interface TimelineRoomType {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  basePrice: string;
  rooms: TimelineRoom[];
}

/** Full timeline response. */
export interface TimelineResponse {
  from: string;
  to: string;
  roomTypes: TimelineRoomType[];
  /** Seconds remaining before cache expires (0 = fresh). */
  cacheTtl: number;
}
