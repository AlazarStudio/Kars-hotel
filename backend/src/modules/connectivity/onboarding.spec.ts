import { ConnectivityService } from './connectivity.service';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';

function fixture(state: string | null = 'WAITING') {
  const hotel = { id: '1', slug: 'kh-1', isActive: true, onboardingState: state,
    onboardingKey: state && JSON.stringify(['partner', 'app']), users: [{ id: 'owner' }], ownerInvites: [] };
  const tenant = {
    upsert: jest.fn(async ({ create }) => ({ ...create, isActive: true })),
    findUnique: jest.fn(async () => hotel),
    findMany: jest.fn(async () => [hotel]),
    updateMany: jest.fn(async () => ({ count: 1 })),
  };
  const room = { findMany: jest.fn(async () => [{ tenantId: '1', roomTypeId: 'suite' }]) };
  const ratePlan = { findMany: jest.fn(async () => [{ tenantId: '1', rates: [], standardRates: [{ roomTypeId: 'suite' }] }]) };
  const service = Object.create(ConnectivityService.prototype) as ConnectivityService;
  const reservations = { findChannelReservation: jest.fn(async () => ({ id: 'previous' })) };
  Object.assign(service, { prisma: { admin: { tenant, room, ratePlan } }, reservations });
  return { service, tenant, room, hotel, ratePlan };
}

it('registers only a hidden non-FAP card with a stable partner-specific key', async () => {
  const { service, tenant } = fixture();
  const register = (partner: string) => service.registerOnboarding('app', { name: 'Hotel', provisional: true }, partner);
  const a = await register('one');
  expect(await register('one')).toEqual(a);
  expect(await register('two')).not.toEqual(a);
  expect(tenant.upsert.mock.calls[0][0]).toMatchObject({ update: {}, create: {
    onboardingState: 'WAITING', provisional: false, partnerVisible: false,
  } });
});

it.each(['WAITING', 'SUSPENDED'])('blocks availability and new bookings in %s, preserves retries', async state => {
  const { service } = fixture(state);
  await expect(service.availabilityFor('kh-1', {} as never, 'partner')).rejects.toThrow(ForbiddenException);
  await expect(service.roomAvailability('kh-1', { checkIn: '2027-01-01', checkOut: '2027-01-02' } as never, 'partner')).rejects.toThrow(ForbiddenException);
  await expect(service.createReservation('kh-1', {} as never, 'partner')).rejects.toThrow(ForbiddenException);
  await expect(service.createReservation('kh-1', {} as never, 'partner', 'retry')).resolves.toMatchObject({ id: 'previous' });
  await expect(service.inviteOwner('kh-1', { email: 'test@example.org', fullName: 'Owner' }, 'partner')).rejects.toThrow(ForbiddenException);
});

it('does not admit a different hotel or a price unrelated to the room category', async () => {
  const { service, tenant, room } = fixture();
  await expect(service.setOnboardingState('app', 'partner', 'wrong', 'ACTIVE')).rejects.toThrow(NotFoundException);
  room.findMany.mockResolvedValueOnce([{ tenantId: '1', roomTypeId: 'other' }]);
  await expect(service.setOnboardingState('app', 'partner', 'kh-1', 'ACTIVE')).rejects.toThrow(ConflictException);
  expect(tenant.updateMany).not.toHaveBeenCalled();
  // A manually priced, unconfirmed plan is insufficient even when the category matches.
  await expect(service.setOnboardingState('app', 'partner', 'kh-1', 'ACTIVE')).rejects.toThrow(ConflictException);
  expect(tenant.updateMany).not.toHaveBeenCalled();
});

it('preserves resumption for a previously active hotel', async () => {
  const { service, tenant } = fixture('SUSPENDED');
  await service.setOnboardingState('app', 'partner', 'kh-1', 'ACTIVE');
  expect(tenant.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ onboardingKey: JSON.stringify(['partner', 'app']), slug: 'kh-1' }),
    data: { onboardingState: 'ACTIVE', partnerVisible: true },
  }));
});

it('suspends only channel access and leaves the hotel account enabled', async () => {
  const { service, tenant } = fixture('ACTIVE');
  await service.setOnboardingState('app', 'partner', 'kh-1', 'SUSPENDED');
  expect(tenant.updateMany.mock.calls[0]).toEqual([expect.objectContaining({
    data: { onboardingState: 'SUSPENDED', partnerVisible: false },
  })]);
});
