import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { BadRequestException } from '@nestjs/common';
import { TenantContext } from '../../common/context/tenant-context';
import { RoomsService } from './rooms.service';
import { UpdateRoomsBedsDto } from './dto/update-rooms-beds.dto';

/* Массовая правка кроватей (17.12.2026, запрос заказчицы): одинаковые
 * кровати всем выбранным номерам, архивные пропускаются, журнал — одна
 * запись на пачку. Проверяем отрицанием: без снальных мест и без id — отказ,
 * архивный номер не правится. */

type Room = { id: string; number: string; archivedAt: Date | null };

function setup(rooms: Room[]) {
  const tx = {
    room: {
      findMany: jest.fn(async () => rooms),
      updateMany: jest.fn(async () => ({ count: rooms.length })),
      update: jest.fn(),
    },
  };
  const prisma = {
    forTenant: jest.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
    writeAuditLog: jest.fn(async () => undefined),
  };
  const svc = Object.create(RoomsService.prototype) as RoomsService;
  Object.assign(svc, { prisma });
  return { svc, tx, prisma };
}

const room = (id: string, number: string, archivedAt: Date | null = null): Room => ({ id, number, archivedAt });
const BEDS = { singleBeds: 0, doubleBeds: 1, sofas: 0, extraBeds: 1 };

describe('Массовая правка кроватей', () => {
  beforeEach(() => {
    jest.spyOn(TenantContext, 'getTenantIdOrThrow').mockReturnValue('t1');
  });
  afterEach(() => jest.restoreAllMocks());

  it('ставит одинаковые кровати всем выбранным номерам одним обновлением', async () => {
    const { svc, tx, prisma } = setup([room('r1', '101'), room('r2', '102')]);
    const r = await svc.updateBedsMany(['r1', 'r2'], BEDS);
    expect(tx.room.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['r1', 'r2'] }, archivedAt: null },
      data: BEDS,
    });
    expect(r.updated).toEqual([{ id: 'r1', number: '101' }, { id: 'r2', number: '102' }]);
    expect(prisma.writeAuditLog).toHaveBeenCalledTimes(1);
    expect(prisma.writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'update_beds_many',
        diff: { before: {}, after: { beds: BEDS, rooms: ['101', '102'] } },
      }),
    );
  });

  it('архивные номера не правятся и попадают в skippedArchived, неизвестные — в notFound', async () => {
    const { svc, tx, prisma } = setup([room('r1', '101'), room('r2', '105', new Date('2026-10-25'))]);
    const r = await svc.updateBedsMany(['r1', 'r2', 'x'], BEDS);
    expect(tx.room.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['r1'] }, archivedAt: null },
      data: BEDS,
    });
    expect(r.updated).toEqual([{ id: 'r1', number: '101' }]);
    expect(r.skippedArchived).toEqual([{ id: 'r2', number: '105' }]);
    expect(r.notFound).toEqual(['x']);
    expect(prisma.writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ diff: expect.objectContaining({ after: expect.objectContaining({ rooms: ['101'] }) }) }),
    );
  });

  it('только архивные — не пишет журнал и не обновляет', async () => {
    const { svc, tx, prisma } = setup([room('r1', '101', new Date('2026-10-25'))]);
    const r = await svc.updateBedsMany(['r1'], BEDS);
    expect(tx.room.updateMany).not.toHaveBeenCalled();
    expect(prisma.writeAuditLog).not.toHaveBeenCalled();
    expect(r.updated).toEqual([]);
  });

  it('без спальных мест — отказ, номера не трогаются', async () => {
    const { svc, tx } = setup([room('r1', '101')]);
    await expect(
      svc.updateBedsMany(['r1'], { singleBeds: 0, doubleBeds: 0, sofas: 0, extraBeds: 2 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.room.updateMany).not.toHaveBeenCalled();
  });

  it('повторяющиеся id не удваиваются', async () => {
    const { svc, tx } = setup([room('r1', '101')]);
    await svc.updateBedsMany(['r1', 'r1'], BEDS);
    expect(tx.room.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ['r1'] } } }),
    );
  });
});

describe('UpdateRoomsBedsDto', () => {
  const uuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const valid = (over: Record<string, unknown> = {}) => ({
    ids: [uuid(1)],
    singleBeds: 0,
    doubleBeds: 1,
    sofas: 0,
    extraBeds: 0,
    ...over,
  });
  const errs = (obj: unknown) => validateSync(plainToInstance(UpdateRoomsBedsDto, obj));

  it('нормальная пачка и все поля 0..20 — можно', () => {
    expect(errs(valid())).toEqual([]);
    expect(errs(valid({ singleBeds: 20, extraBeds: 20 }))).toEqual([]);
    expect(errs(valid({ ids: Array.from({ length: 200 }, (_, i) => uuid(i)) }))).toEqual([]);
  });

  it('пустой список, больше 200, не-UUID, отрицательные и >20 — нельзя', () => {
    expect(errs(valid({ ids: [] }))).not.toEqual([]);
    expect(errs(valid({ ids: Array.from({ length: 201 }, (_, i) => uuid(i)) }))).not.toEqual([]);
    expect(errs(valid({ ids: ['101'] }))).not.toEqual([]);
    expect(errs(valid({ singleBeds: -1 }))).not.toEqual([]);
    expect(errs(valid({ doubleBeds: 21 }))).not.toEqual([]);
    expect(errs(valid({ sofas: 1.5 }))).not.toEqual([]);
  });
});
