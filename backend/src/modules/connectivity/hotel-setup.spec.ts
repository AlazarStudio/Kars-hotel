import { createHmac } from 'node:crypto';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { HotelSetupController } from './hotel-setup.controller';

const owner = { tenantId: 'hotel', roleCode: 'OWNER', userId: 'owner' } as never;
const status = { owner: true, rooms: true, tariff: true, state: 'WAITING', hotelId: 'kh-test' };
const old = { ...process.env };
const fetchMock = jest.fn();
const originalFetch = global.fetch;

function setup() {
  const findFirst = jest.fn().mockResolvedValue({ slug: 'kh-test', onboardingKey: JSON.stringify(['partner', 'app']) });
  const onboardingStatus = jest.fn().mockResolvedValue([status]);
  const controller = new HotelSetupController({ admin: { tenant: { findFirst } } } as never, { onboardingStatus } as never);
  return { findFirst, controller, onboardingStatus };
}

beforeEach(() => {
  process.env.HOTEL_SETUP_URL = 'https://avia.invalid/api/partners/hotel-setup';
  process.env.HOTEL_SETUP_SECRET = 'test'.repeat(10);
  global.fetch = fetchMock.mockReset();
});
afterEach(() => { global.fetch = originalFetch; process.env = { ...old }; });

it('requires a current owner in a new direct hotel, never a dispatcher or provisional hotel', async () => {
  const { controller, findFirst } = setup();
  for (const patch of [{ isDispatcher: true }, { impersonatedBy: 'staff' }, { roleCode: 'STAFF' }]) {
    await expect(controller.status(Object.assign({}, owner, patch))).rejects.toThrow(ForbiddenException);
  }
  expect(findFirst).not.toHaveBeenCalled();
  findFirst.mockResolvedValue(null);
  await expect(controller.submit(owner, 'r')).rejects.toThrow(NotFoundException);
  expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
    id: 'hotel', provisional: false, extranetKey: null, onboardingState: 'WAITING',
  }) }));
  expect(fetchMock).not.toHaveBeenCalled();
});

it('does not contact Avia for incomplete or stale submissions', async () => {
  const { controller, onboardingStatus } = setup();
  onboardingStatus.mockResolvedValueOnce([{ ...status, rooms: false }]);
  await expect(controller.submit(owner, 'r')).rejects.toThrow(ConflictException);
  onboardingStatus.mockResolvedValueOnce([{ ...status, hotelId: 'other' }]);
  await expect(controller.submit(owner, 'r')).rejects.toThrow(NotFoundException);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('keeps local progress during an outage, displays feedback, signs submission and waits for review', async () => {
  const { controller } = setup();
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  await expect(controller.status(owner)).resolves.toMatchObject({ rooms: true, activation: null, contract: null });
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ activation: 'FILLING', note: 'Fix', revision: 'r', contract: true }) });
  await expect(controller.status(owner)).resolves.toMatchObject({ note: 'Fix', revision: 'r', contract: true });
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ activation: 'REVIEW' }) });
  await expect(controller.submit(owner, 'r')).resolves.toEqual({ activation: 'REVIEW' });
  const [url, { headers }] = fetchMock.mock.calls[2];
  expect(url).toBe('https://avia.invalid/api/partners/hotel-setup/app/kh-test/submit');
  expect(headers['X-Setup-Signature']).toBe(createHmac('sha256', 'test'.repeat(10))
    .update(JSON.stringify(['hotel-setup-v1', 'app', 'kh-test', 'submit', headers['X-Setup-Time'], 'r'])).digest('hex'));
});
