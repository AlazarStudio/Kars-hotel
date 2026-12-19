import { addDays, format } from 'date-fns';

/** Booked room availability, independent of payment amounts or actual stay facts. */
export function occupancySeries(bookings, roomCount, start, count) {
  return Array.from({ length: count }, (_, index) => {
    const date = format(addDays(start, index), 'yyyy-MM-dd');
    const occupied = new Set(bookings.filter(booking =>
      !['cancelled', 'no_show'].includes(booking.status) && booking.checkIn <= date && booking.checkOut > date,
    ).map(booking => booking.roomId)).size;
    return { date, occupied, percent: roomCount ? Math.min(100, Math.round(occupied / roomCount * 100)) : 0 };
  });
}
