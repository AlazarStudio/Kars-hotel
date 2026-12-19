import { NotFoundException } from '@nestjs/common';
import { ConnectivityService } from './connectivity.service';

const dto = { propertyId: '123', name: 'Hotel', city: 'Town', address: 'Street 2',
  categories: [{ id: '1', name: 'Standard' }] };

function setup() {
  const tenant = {
    upsert: jest.fn().mockImplementation(({ create }) => ({ ...create, isActive: true })),
    findMany: jest.fn().mockResolvedValue([]),
    findUnique: jest.fn().mockResolvedValue({ extranetKey: 'key', isActive: true }),
  };
  const service = Object.assign(Object.create(ConnectivityService.prototype) as ConnectivityService, {});
  Object.assign(service, { prisma: { admin: { tenant, roomType: { groupBy: async () => [] } } } });
  return { tenant, service };
}

it('reuses the partner and property key without edit, inventory or owner creation', async () => {
  const { tenant, service } = setup();
  const first = await service.registerExtranet(dto, 'avia');
  const again = await service.registerExtranet(dto, 'avia');
  expect(again.id).toBe(first.id);
  expect((await service.registerExtranet(dto, 'other')).id).not.toBe(first.id);
  const { where, create, update } = tenant.upsert.mock.calls[0][0];
  expect(where.extranetKey).toBe(create.extranetKey);
  expect(create).toMatchObject({ partnerVisible: false, provisional: false,
    extranetContent: { provider: 'travelline', propertyId: '123', categories: dto.categories } });
  expect(update).toEqual({});
  expect(create).not.toHaveProperty('rooms');
  expect(create).not.toHaveProperty('users');
});

it('excludes the extranet even from the extended list and rejects direct activation and owner invites', async () => {
  const { service, tenant } = setup();
  await service.listHotels({ includeHidden: true, includeProvisional: true, includeInactive: true });
  expect(tenant.findMany.mock.calls[0][0].where.extranetKey).toBeNull();
  await expect(service.activateHotel('tl-123')).rejects.toThrow(NotFoundException);
  await expect(service.inviteOwner('tl-123', { email: 'demo@example.org', fullName: 'Demo' }, 'avia'))
    .rejects.toThrow(NotFoundException);
});
