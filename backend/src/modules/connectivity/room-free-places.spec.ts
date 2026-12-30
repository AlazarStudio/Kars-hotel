import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ConnectivityService } from './connectivity.service';
import { ConnectRoomAvailabilityDto } from './dto/connect-room-availability.dto';

/* Свободен ли номер для партнёра — правилом мест (room-places.ts), а не
 * суммой людей всех пересекающихся броней (23.10.2026). Случай из жизни:
 * «Апартаменты сети Карс Авиа», № 22 Партсъезда 64 кв 46, два места.
 *   место 1 — Смирнов 21–24.10;
 *   место 2 — Кулигин 21–27.10, затем Сидоров 28.10–13.11.
 * Новый гость 24.10–08.11 помещается на место 1. Сумма людей давала «2 из 2»
 * и прятала номер как занятый. */

type Res = {
  id?: string;
  partner_id?: string | null;
  channel_managed?: boolean;
  room_id: string;
  place_number: number;
  adults: number;
  children: number | null;
  check_in: string;
  check_out: string;
};

const ROOM = {
  id: 'r46',
  room_type_id: 'rt',
  number: '22 Партсъезда 64 кв 46',
  floor: 1,
  capacity: 2,
  bed_type: 'TWIN',
  view: 'NONE',
  partner_hold: 'NONE',
};
const ROOM_FUND = {
  id: ROOM.id,
  number: ROOM.number,
  floor: ROOM.floor,
  capacity: ROOM.capacity,
  bedType: ROOM.bed_type,
  singleBeds: 2,
  doubleBeds: 0,
  sofas: 0,
  extraBeds: 0,
  roomType: { id: ROOM.room_type_id, code: 'TWN', name: 'Двухместный' },
};
const RES: Res[] = [
  { room_id: 'r46', place_number: 1, adults: 1, children: 0, check_in: '2026-10-21', check_out: '2026-10-24' },
  { room_id: 'r46', place_number: 2, adults: 1, children: 0, check_in: '2026-10-21', check_out: '2026-10-27' },
  { room_id: 'r46', place_number: 2, adults: 1, children: 0, check_in: '2026-10-28', check_out: '2026-11-13' },
];

function make(multiPlace: boolean, reservations: Res[] = RES, rooms = [ROOM], inventory = 16) {
  const svc = Object.create(ConnectivityService.prototype) as ConnectivityService;
  /* $queryRaw — тег шаблона: первый аргумент — части строки, дальше значения.
     Запрос номеров отдаёт ROOM, запрос броней — пересекающиеся с периодом. */
  const queryRaw = jest.fn(async (parts: TemplateStringsArray, ...values: unknown[]) => {
    const sql = parts.join('?');
    if (sql.includes('FROM reservation')) {
      const [roomIds, checkOut, checkIn, excluded = [], partner] = values as [
        string[],
        string,
        string,
        string[]?,
        (string | null)?,
      ];
      if (excluded.length > 0) {
        expect(sql).toContain('res.id = ANY(');
        expect(sql).toContain('res.channel_managed');
        expect(sql).toContain('res.partner_id = ');
      }
      return reservations.filter(
        (r) =>
          roomIds.includes(r.room_id) &&
          r.check_in < checkOut &&
          r.check_out > checkIn &&
          !(r.id && excluded.includes(r.id) && r.partner_id === partner && r.channel_managed),
      );
    }
    return rooms;
  });
  const tx = {
    $queryRaw: queryRaw,
    room: { findMany: async () => [ROOM_FUND] },
    roomType: { findMany: async () => [{ ...ROOM_FUND.roomType, maxOccupancy: 2 }] },
  };
  const prisma = {
    forTenantExplicit: jest.fn(async (_id: string, cb: (t: typeof tx) => unknown) => cb(tx)),
    admin: {
      tenant: {
        findUnique: jest.fn(async () => ({
          id: 't',
          slug: 'hotel',
          name: 'Гостиница',
          isActive: true,
          multiPlaceEnabled: multiPlace,
        })),
      },
    },
  };
  Object.assign(svc, {
    prisma,
    partnerQuery: async () => ({}),
    ratePlans: { partnerPlans: async () => [] },
    availability: {
      check: async () => ({ nights: 1, days: [{ available: inventory }], bookable: inventory > 0 }),
      priceByPlan: async () => [],
    },
  });
  return svc as unknown as {
    availabilityFor: ConnectivityService['availabilityFor'];
    listRooms: ConnectivityService['listRooms'];
    roomAvailability: ConnectivityService['roomAvailability'];
    listRoomsForCategory: (
      t: string,
      rt: string,
      i: string,
      o: string,
    ) => Promise<{ available: boolean }[]>;
    pickAvailableRoom: (
      t: string,
      rt: string,
      i: string,
      o: string,
      g?: number,
    ) => Promise<string | null>;
    resolvePinnedRoom: (
      t: string,
      r: string,
      rt: string,
      i: string,
      o: string,
      g?: number,
    ) => Promise<string>;
  };
}

describe('предложение партнёру и проверка при брони', () => {
  const dates = { checkIn: '2026-10-24', checkOut: '2026-10-25' };
  const rooms = [ROOM, { ...ROOM, id: 'empty', number: '47' }, { ...ROOM, id: 'full', number: '48' }];
  const reservations = [...RES, { ...RES[1], room_id: 'full', place_number: 1, adults: 2 }];

  it.each([
    [true, 1, 2, 1, true],
    [true, 2, 1, 1, false],
    [false, 1, 1, 0, false],
  ] as const)('по местам %s, гостей %i — считает только подходящие номера', async (multi, guests, count, free, fits) => {
    const svc = make(multi, reservations, rooms);
    const { offers } = await svc.availabilityFor('hotel', { ...dates, guests }, 'partner');
    expect(offers).toHaveLength(1);
    expect(offers[0].roomsAvailable).toBe(count);
    expect(offers[0].rooms).toMatchObject([
      { freePlaces: free, available: fits, capacity: 2 },
      { freePlaces: 2, available: true },
      { freePlaces: 0, available: false },
    ]);
  });

  it('сохраняет меньший лимит продаж и не предлагает категорию без подходящих номеров', async () => {
    const limited = await make(true, [], rooms, 1).availabilityFor('hotel', dates, 'partner');
    expect(limited.offers[0].roomsAvailable).toBe(1);
    const full = await make(true).availabilityFor('hotel', { ...dates, guests: 2 }, 'partner');
    expect(full.offers).toEqual([]);
  });

  it('называет номер и остаток мест при конфликте перед созданием брони', async () => {
    await expect(make(true).resolvePinnedRoom('t', ROOM.id, 'rt', dates.checkIn, dates.checkOut, 2))
      .rejects.toMatchObject({ response: expect.objectContaining({
        reason: 'ROOM_UNAVAILABLE', roomNumber: ROOM.number, freePlaces: 1, requestedPlaces: 2,
      }) });
  });
});

describe('номер свободен по местам, а не по сумме людей', () => {
  it('показывает свободные места на весь период и учитывает исключение только своей брони', async () => {
    const svc = make(true, [
      { ...RES[0], id: 'own', partner_id: 'partner', channel_managed: true },
      { ...RES[1], id: 'other', partner_id: 'another', channel_managed: true },
      RES[2],
    ]);
    const checkIn = '2026-10-22';
    const checkOut = '2026-10-23';
    const initial = await svc.roomAvailability('hotel', { checkIn, checkOut }, 'partner');
    expect(initial.rooms[0].freePlaces).toBe(0);
    const amended = await svc.roomAvailability(
      'hotel',
      { checkIn, checkOut, excludeReservationIds: ['own', 'other'] },
      'partner',
    );
    expect(amended.rooms[0].freePlaces).toBe(1);
    const later = await svc.roomAvailability(
      'hotel',
      { checkIn: '2026-10-24', checkOut: '2026-11-08' },
      'partner',
    );
    expect(later.rooms[0].freePlaces).toBe(1);
  });

  it.each([
    { partner_id: 'partner', channel_managed: false },
    { partner_id: null, channel_managed: true },
  ])('сохраняет занятость неподконтрольной брони: %j', async (owner) => {
    const svc = make(true, [{ ...RES[0], id: 'blocked', ...owner }]);
    const res = await svc.roomAvailability(
      'hotel',
      { checkIn: '2026-10-22', checkOut: '2026-10-23', excludeReservationIds: ['blocked'] },
      'partner',
    );
    expect(res.rooms[0].freePlaces).toBe(1);
  });

  it('в номерном фонде отдаёт всю вместимость пустого номера и ноль при брони целиком', async () => {
    const svc = make(false, [RES[0]]);
    const fund = await svc.listRooms('hotel');
    const occupied = await svc.roomAvailability(
      'hotel',
      { checkIn: '2026-10-22', checkOut: '2026-10-23' },
      'partner',
    );
    const free = await svc.roomAvailability(
      'hotel',
      { checkIn: '2026-10-24', checkOut: '2026-10-25' },
      'partner',
    );
    expect(occupied).toEqual({ hotel: fund.hotel, rooms: [{ ...fund.rooms[0], freePlaces: 0 }] });
    expect(free).toEqual({ hotel: fund.hotel, rooms: [{ ...fund.rooms[0], freePlaces: 2 }] });
  });

  it('возвращает ноль при занятой сверх вместимости комнате', async () => {
    const svc = make(true, [{ ...RES[0], adults: 2, children: 1 }]);
    const res = await svc.roomAvailability(
      'hotel',
      { checkIn: '2026-10-22', checkOut: '2026-10-23' },
      'partner',
    );
    expect(res.rooms[0].freePlaces).toBe(0);
  });

  it('отклоняет период без ночей', async () => {
    const svc = make(true);
    await expect(
      svc.roomAvailability('hotel', { checkIn: '2026-10-24', checkOut: '2026-10-24' }, 'partner'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('место 1 свободно с 24.10 — номер свободен, хотя на месте 2 двое по очереди', async () => {
    const svc = make(true);
    const [room] = await svc.listRoomsForCategory('t', 'rt', '2026-10-24', '2026-11-08');
    expect(room.available).toBe(true);
    expect(await svc.pickAvailableRoom('t', 'rt', '2026-10-24', '2026-11-08')).toBe('r46');
    await expect(svc.resolvePinnedRoom('t', 'r46', 'rt', '2026-10-24', '2026-11-08')).resolves.toBe('r46');
  });

  it('оба места заняты весь период — номер НЕ свободен', async () => {
    const svc = make(true);
    const [room] = await svc.listRoomsForCategory('t', 'rt', '2026-10-22', '2026-10-23');
    expect(room.available).toBe(false);
  });

  it('на двоих — НЕ помещается, если свободно одно место', async () => {
    const svc = make(true);
    expect(await svc.pickAvailableRoom('t', 'rt', '2026-10-24', '2026-11-08', 2)).toBeNull();
  });

  it('без продажи по местам номер занят целиком любой бронью', async () => {
    const svc = make(false);
    const [room] = await svc.listRoomsForCategory('t', 'rt', '2026-10-24', '2026-11-08');
    expect(room.available).toBe(false);
  });

  it('выезд 24-го и заезд 24-го не пересекаются', async () => {
    const svc = make(false, [RES[0]]);
    const [room] = await svc.listRoomsForCategory('t', 'rt', '2026-10-24', '2026-10-26');
    expect(room.available).toBe(true);
  });
});

describe('параметры запроса свободных мест', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true });
  const validate = (body: object) =>
    pipe.transform(body, { type: 'body', metatype: ConnectRoomAvailabilityDto });
  const period = { checkIn: '2026-10-24', checkOut: '2026-11-08' };

  it('принимает календарные даты и UUID исключаемой брони', async () => {
    const valid = { ...period, excludeReservationIds: ['7a002248-0c79-4cc7-a45a-6e8da0670332'] };
    await expect(validate(valid)).resolves.toMatchObject(valid);
  });

  it.each([
    { checkIn: '2026-02-30' },
    { checkIn: '0000-01-01' },
    { checkIn: '2026-10-24T12:00:00Z' },
    { excludeReservationIds: ['invalid'] },
    { excludeReservationIds: null },
  ])('отклоняет некорректный параметр: %j', async (invalid) => {
    await expect(validate({ ...period, ...invalid })).rejects.toBeInstanceOf(BadRequestException);
  });
});
