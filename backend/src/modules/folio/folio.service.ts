import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TenantContext } from '../../common/context/tenant-context';
import { AddChargeDto, AddPaymentDto } from './dto/folio.dto';

/* Счёт брони (152-ФЗ, Р-09; план 13.1). Раньше всё шло суперпользователем
 * (prisma.admin) без сверки гостиницы: запрос счёта по чужой брони создавал
 * чужой счёт и давал в него писать, а 409 при выезде называл остаток чужого
 * счёта. Теперь только через forTenant (RLS по app.tenant_id), и сначала —
 * бронь своя ли: чужая неотличима от несуществующей (404), счёт не создаётся.
 * Начисление, платёж и удаление строки — в журнал. */
@Injectable()
export class FolioService {
  constructor(private readonly prisma: PrismaService) {}

  /** Get or create the folio for a reservation. Auto-creates on first access. */
  async getOrCreate(reservationId: string) {
    return this.prisma.forTenant(async (tx) => {
      const folio = await this.folioOf(tx, reservationId);
      const full = await tx.folio.findUniqueOrThrow({
        where: { id: folio.id },
        include: {
          charges: { orderBy: { addedAt: 'asc' } },
          payments: { orderBy: { receivedAt: 'asc' } },
        },
      });
      const history = await tx.auditLog.findMany({
        where: { entity: 'folio', entityId: reservationId },
        orderBy: { createdAt: 'desc' }, take: 100,
        select: { id: true, action: true, diff: true, createdAt: true, userId: true, user: { select: { fullName: true } } },
      });
      return { ...this.withBalance(full), history };
    });
  }

  async addCharge(reservationId: string, dto: AddChargeDto, userId: string) {
    const tenantId = TenantContext.getTenantIdOrThrow();
    // Decimal multiplication rounds once, avoiding binary floating-point ties.
    const total = new Prisma.Decimal(dto.quantity).mul(dto.unitPrice).toDecimalPlaces(2).toNumber();
    if (total > 9999999999.99) throw new BadRequestException('Сумма начисления слишком велика');
    return this.prisma.forTenant(async (tx) => {
      await this.lockReservation(tx, reservationId);
      const folio = await this.folioOf(tx, reservationId);
      if (folio.automaticRoomCharges && dto.type === 'ROOM') {
        throw new ConflictException('Проживание начисляется автоматически. Измените стоимость в брони.');
      }
      const charge = await tx.folioCharge.create({ data: {
        tenantId, folioId: folio.id, type: dto.type as any,
        description: dto.description, quantity: dto.quantity, unitPrice: dto.unitPrice,
        total, addedBy: userId,
      } });
      await this.audit(tx, reservationId, userId, 'charge.add', {}, {
        chargeId: charge.id, type: dto.type, description: dto.description, total,
      });
      return charge;
    });
  }

  async addPayment(reservationId: string, dto: AddPaymentDto, userId: string) {
    const tenantId = TenantContext.getTenantIdOrThrow();
    return this.prisma.forTenant(async (tx) => {
      // Same lock as reservation updates/checkout; serializes simultaneous refunds.
      await this.lockReservation(tx, reservationId);
      const folio = await this.folioOf(tx, reservationId);
      const type = dto.type ?? 'PAYMENT';
      if (dto.requestId) {
        const previous = await tx.payment.findFirst({ where: { folioId: folio.id, requestId: dto.requestId } });
        if (previous) {
          if (previous.type !== type || previous.method !== dto.method ||
              Number(previous.amount) !== dto.amount || (previous.note ?? null) !== (dto.note ?? null)) {
            throw new ConflictException('Эта операция уже зарегистрирована с другими данными');
          }
          return previous;
        }
      }
      if (type === 'REFUND') {
        const payments = await tx.payment.findMany({ where: { folioId: folio.id } });
        const available = payments.reduce((sum, p) => sum + (p.type === 'REFUND' ? -1 : 1) * Math.round(Number(p.amount) * 100), 0);
        if (Math.round(dto.amount * 100) > available) {
          throw new ConflictException(`Можно вернуть не более ${Math.max(0, available / 100).toFixed(2)} ₽`);
        }
      }
      const payment = await tx.payment.create({ data: {
        tenantId, folioId: folio.id, type: type as any, method: dto.method as any,
        amount: dto.amount, note: dto.note ?? null, receivedBy: userId,
        requestId: dto.requestId ?? null,
      } });
      await this.audit(tx, reservationId, userId, 'payment.add', {}, {
        paymentId: payment.id, type, method: dto.method, amount: dto.amount,
      });
      return payment;
    });
  }

  async deleteCharge(reservationId: string, chargeId: string, userId?: string) {
    return this.prisma.forTenant(async (tx) => {
      await this.lockReservation(tx, reservationId);
      const found = await tx.folioCharge.findFirst({ where: { id: chargeId, folio: { reservationId } } });
      if (!found) throw new NotFoundException('Charge not found');
      if (found.serviceDate) throw new ConflictException('Автоматическое начисление меняется через бронь');
      await tx.folioCharge.delete({ where: { id: chargeId } });
      await this.audit(tx, reservationId, userId, 'charge.delete', {
        chargeId, type: found.type, description: found.description, total: Number(found.total),
      }, {});
      return { deleted: true };
    });
  }

  private async lockReservation(tx: Prisma.TransactionClient, reservationId: string) {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM reservation WHERE id = ${reservationId}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundException('Reservation not found');
  }

  private async audit(tx: Prisma.TransactionClient, reservationId: string, userId: string | undefined,
    action: string, before: Record<string, string | number>, after: Record<string, string | number>) {
    const context = TenantContext.get();
    await tx.auditLog.create({ data: {
      tenantId: TenantContext.getTenantIdOrThrow(), userId, entity: 'folio', entityId: reservationId,
      action, diff: { before, after }, ip: context?.ip ?? null, userAgent: context?.userAgent ?? null,
    } });
  }

  /** Called on check-out. Throws 409 if balance > 0. Чужой счёт сюда не виден.
   *  `tx` — транзакция выселения, чтобы счёт сверялся в ней же. */
  async assertZeroBalance(reservationId: string, tx?: Prisma.TransactionClient): Promise<void> {
    const read = (t: Prisma.TransactionClient) =>
      t.folio.findUnique({
        where: { reservationId },
        include: {
          charges: { select: { total: true } },
          payments: { select: { amount: true, type: true } },
        },
      });
    const folio = await (tx ? read(tx) : this.prisma.forTenant(read));
    if (!folio) return; // No folio = nothing charged = balance is 0

    const { balance } = this.withBalance(folio);
    // Keep the existing checkout tolerance for legacy and partner folios.
    if (balance > (folio.automaticRoomCharges ? 0 : 0.01)) {
      throw new ConflictException(
        `Cannot check out: outstanding balance of ${balance.toFixed(2)} must be settled first`,
      );
    }
  }

  /** Счёт своей брони; создаётся при первом обращении. Чужая бронь — 404. */
  private async folioOf(tx: Prisma.TransactionClient, reservationId: string) {
    const reservation = await tx.reservation.findUnique({
      where: { id: reservationId },
      select: { id: true, tenantId: true },
    });
    if (!reservation) throw new NotFoundException('Reservation not found');
    const existing = await tx.folio.findUnique({ where: { reservationId } });
    if (existing) return existing;
    return tx.folio.create({ data: { tenantId: reservation.tenantId, reservationId } });
  }

  private withBalance(folio: any) {
    // Суммируем в копейках: 0.10 + 0.20 не должно давать ложный остаток.
    const cents = (v: unknown) => Math.round(Number(v) * 100);
    const charged = folio.charges.reduce((sum: number, c: any) => sum + cents(c.total), 0);
    const received = folio.payments.reduce((sum: number, p: any) => sum + (p.type === 'REFUND' ? 0 : cents(p.amount)), 0);
    const refunded = folio.payments.reduce((sum: number, p: any) => sum + (p.type === 'REFUND' ? cents(p.amount) : 0), 0);
    return { ...folio, totalCharged: charged / 100, totalReceived: received / 100,
      totalRefunded: refunded / 100, totalPaid: (received - refunded) / 100,
      balance: (charged - received + refunded) / 100 };
  }
}
