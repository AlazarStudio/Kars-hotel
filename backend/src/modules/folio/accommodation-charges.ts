import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TenantContext } from '../../common/context/tenant-context';

interface RoomCharge { date: string; amount: number }
interface BookingCharges {
  id: string;
  tenantId: string;
  checkIn: string;
  checkOut: string;
  totalPrice: number | null;
  status: string;
  channelManaged: boolean;
}

/** Делим согласованный итог, а не переоцениваем его по текущему тарифу. */
export function buildRoomCharges(checkIn: string, checkOut: string, total: number): RoomCharge[] {
  const date = (s: string) => {
    const d = new Date(`${s}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(+d) || d.toISOString().slice(0, 10) !== s) {
      throw new BadRequestException('Некорректная дата проживания');
    }
    return +d;
  };
  const start = date(checkIn);
  const nights = (date(checkOut) - start) / 86_400_000;
  const cents = Math.round(total * 100);
  if (nights < 1 || !Number.isFinite(total) || total < 0 || !Number.isSafeInteger(cents) || Math.abs(total * 100 - cents) > 0.0001) {
    throw new BadRequestException('Укажите срок проживания и стоимость с точностью до копейки');
  }
  const base = Math.floor(cents / nights);
  const remainder = cents % nights;
  return Array.from({ length: nights }, (_, i) => ({
    date: new Date(start + i * 86_400_000).toISOString().slice(0, 10),
    amount: (base + (i < remainder ? 1 : 0)) / 100,
  }));
}

/** Вызывается в транзакции, уже владеющей блокировкой изменяемой брони. */
export async function syncRoomCharges(
  tx: Prisma.TransactionClient,
  booking: BookingCharges,
  opts: { initialise?: boolean } = {},
): Promise<void> {
  if (booking.channelManaged) return;
  if (opts.initialise && (booking.totalPrice == null || ['CANCELLED', 'NO_SHOW', 'CHECKED_OUT'].includes(booking.status))) return;
  const folio = opts.initialise
    ? await tx.folio.upsert({
        where: { reservationId: booking.id },
        create: { tenantId: booking.tenantId, reservationId: booking.id, automaticRoomCharges: true },
        update: {},
      })
    : await tx.folio.findUnique({ where: { reservationId: booking.id } });
  if (!folio?.automaticRoomCharges) return;
  const cancelled = ['CANCELLED', 'NO_SHOW'].includes(booking.status);
  if (!cancelled && booking.totalPrice == null) throw new BadRequestException('Укажите стоимость проживания');
  const expected = cancelled ? [] : buildRoomCharges(booking.checkIn, booking.checkOut, booking.totalPrice!);
  const existing = await tx.folioCharge.findMany({ where: { folioId: folio.id, serviceDate: { not: null } }, orderBy: { serviceDate: 'asc' } });
  const before = existing.map(c => ({ date: c.serviceDate!.toISOString().slice(0, 10), amount: Number(c.total) }));
  if (JSON.stringify(before) === JSON.stringify(expected)) return;
  const context = TenantContext.get();
  const userId = context?.userId || null;
  await tx.folioCharge.deleteMany({ where: { folioId: folio.id, serviceDate: { not: null, notIn: expected.map(c => new Date(c.date)) } } });
  for (const charge of expected) {
    const serviceDate = new Date(charge.date);
    const values = { type: 'ROOM' as const, description: `Проживание · ${charge.date.split('-').reverse().join('.')}`, quantity: 1, unitPrice: charge.amount, total: charge.amount };
    await tx.folioCharge.upsert({
      where: { folioId_serviceDate: { folioId: folio.id, serviceDate } },
      create: { ...values, tenantId: booking.tenantId, folioId: folio.id, serviceDate, addedBy: userId },
      update: values,
    });
  }
  await tx.auditLog.create({ data: {
    tenantId: booking.tenantId, userId, ip: context?.ip ?? null, userAgent: context?.userAgent ?? null,
    entity: 'folio', entityId: booking.id, action: 'accommodation.sync',
    diff: { before, after: expected.map(c => ({ date: c.date, amount: c.amount })) },
  } });
}
