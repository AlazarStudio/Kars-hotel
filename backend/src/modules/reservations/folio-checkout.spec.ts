import { TenantContext } from '../../common/context/tenant-context';
import { FolioService } from '../folio/folio.service';
import { ReservationsService } from './reservations.service';

// Exercise the real checkout and folio services together, including the order
// of the balance check relative to pricing, housekeeping and Avia events.
function checkoutFixture(channelManaged: boolean) {
  const reservation = {
    id: 'r1', version: 1, status: 'CHECKED_IN', channel_managed: channelManaged,
    room_id: 'room1', room_type_id: 'type1', place_number: 1, adults: 1, children: 0,
    check_in: new Date(2026, 11, 10), check_out: new Date(2026, 11, 11), total_price: '100',
  };
  const folio = {
    id: 'f1', automaticRoomCharges: !channelManaged,
    charges: [{ total: 100, serviceDate: new Date('2026-12-10') }],
    payments: [{ type: 'PAYMENT', amount: 100 }],
  };
  const tx = {
    $queryRaw: jest.fn(async (sql: TemplateStringsArray) => sql.join('?').includes('UPDATE reservation')
      ? [{ id: 'r1', version: 2, status: 'CHECKED_OUT' }]
      : [reservation]),
    $executeRaw: jest.fn(),
    folio: { findUnique: jest.fn(async () => folio) },
    folioCharge: {
      findMany: jest.fn(async () => folio.charges),
      deleteMany: jest.fn(),
      upsert: jest.fn(async ({ update }) => { folio.charges[0].total = update.total; }),
    },
    auditLog: { create: jest.fn() },
  };
  const prisma = {
    forTenant: (cb: (client: typeof tx) => unknown) => cb(tx),
    admin: { $queryRaw: jest.fn(async () => [reservation]) },
    writeAuditLog: jest.fn(),
  };
  const webhooks = { emitForReservation: jest.fn(), emitReservationChanged: jest.fn() };
  const housekeeping = { autoCreateOnCheckout: jest.fn(async () => undefined) };
  const service = new ReservationsService(
    prisma as never, { invalidate: jest.fn() } as never, { notifyUpdate: jest.fn() } as never,
    new FolioService(prisma as never), housekeeping as never, webhooks as never,
  );
  const checkout = (totalPrice: number) => TenantContext.run(
    { tenantId: 't1', userId: 'user1', roleCode: 'OWNER', permissions: [] },
    () => service.update('r1', { version: 1, status: 'CHECKED_OUT', totalPrice }),
  );
  return { checkout, folio, tx, webhooks, housekeeping };
}

describe('checkout with a simultaneous price change', () => {
  it('blocks checkout on a new one-kopeck debt before marking the room dirty or notifying Avia', async () => {
    const { checkout, tx, webhooks, housekeeping } = checkoutFixture(false);
    await expect(checkout(100.01)).rejects.toMatchObject({ status: 409 });
    expect(tx.folioCharge.upsert).toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(housekeeping.autoCreateOnCheckout).not.toHaveBeenCalled();
    expect(webhooks.emitForReservation).not.toHaveBeenCalled();
    expect(webhooks.emitReservationChanged).not.toHaveBeenCalled();
  });

  it('accepts a zero price after recalculation without losing a deposit', async () => {
    const { checkout, folio, housekeeping } = checkoutFixture(false);
    folio.payments = [{ type: 'DEPOSIT', amount: 20 }];
    await expect(checkout(0)).resolves.toMatchObject({ status: 'CHECKED_OUT' });
    expect(folio.charges[0].total).toBe(0);
    expect(folio.payments).toEqual([{ type: 'DEPOSIT', amount: 20 }]);
    expect(housekeeping.autoCreateOnCheckout).toHaveBeenCalledTimes(1);
  });

  it('keeps Avia charges manual and sends guest counts with checkout', async () => {
    const { checkout, tx, webhooks } = checkoutFixture(true);
    await expect(checkout(250)).resolves.toMatchObject({ status: 'CHECKED_OUT' });
    expect(tx.folioCharge.findMany).not.toHaveBeenCalled();
    expect(tx.folioCharge.upsert).not.toHaveBeenCalled();
    expect(webhooks.emitForReservation).toHaveBeenCalledWith(
      'guest.checked_out', 'r1', expect.objectContaining({ guestsBooked: 1, guestsArrived: 1 }),
    );
    expect(webhooks.emitReservationChanged).toHaveBeenCalledWith('r1');
  });

  it('retains the existing pre-update balance check for Avia', async () => {
    const { checkout, folio, tx } = checkoutFixture(true);
    folio.payments = [];
    await expect(checkout(0)).rejects.toMatchObject({ status: 409 });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.folioCharge.upsert).not.toHaveBeenCalled();
  });
});
