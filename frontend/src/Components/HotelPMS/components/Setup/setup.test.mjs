import test from 'node:test';
import assert from 'node:assert/strict';
import { isSettingUp, setupState } from './setup.js';

const user = { hotelSetup: true, roleCode: 'OWNER', tenantId: 'hotel' };
const tenant = { id: 'hotel', onboardingState: 'WAITING' };
test('only the owner of the waiting direct hotel sees setup', () => {
  assert.equal(isSettingUp(user, false, tenant), true);
  for (const change of [{ onboardingState: null }, { onboardingState: 'ACTIVE' }, { onboardingState: 'SUSPENDED' },
    { provisional: true }, { extranetKey: 'tl' }, { id: 'other' }]) {
    assert.equal(isSettingUp(user, false, { ...tenant, ...change }), false);
  }
  assert.equal(isSettingUp(user, true, tenant), false);
  assert.equal(isSettingUp({ ...user, roleCode: 'STAFF' }, false, tenant), false);
  assert.equal(isSettingUp({ ...user, hotelSetup: undefined }, false, tenant), false);
});

test('missing requirements, outage and review block submission, corrections allow resubmission', () => {
  const full = { owner: true, rooms: true, tariff: true, contract: true, activation: 'FILLING', revision: 'v1' };
  assert.equal(setupState(full).ready, true);
  assert.equal(setupState({ ...full, contract: false, tariff: false }).ready, true);
  for (const field of ['owner','rooms','activation','revision']) assert.equal(setupState({ ...full, [field]: null }).ready, false);
  assert.equal(setupState({ ...full, activation: 'REVIEW' }).ready, false);
  assert.equal(setupState({ ...full, note: 'Fix' }).returned, true);
  assert.equal(setupState(undefined).ready, false);
});
