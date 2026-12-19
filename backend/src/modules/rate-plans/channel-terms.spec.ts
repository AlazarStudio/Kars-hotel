import { agreedRate, channelStatus } from './channel-terms';

const terms = { number: '1', from: '2026-01-01', until: '2026-12-31', mealPlan: 'NONE', vatRate: null,
  cells: [{ categoryId: 's', occupancy: 1, price: 350050 }] };
const doc = { contractNumber: '1', partnerId: 'avia', service: 'ACCOMMODATION', validFrom: terms.from,
  validTo: terms.until, amendmentNumber: null, vatRate: null, rows: [],
  fill: [{ from: terms.from, slices: [{ guestKind: 'CREW', mealPlan: 'NONE', cells: terms.cells }] }] };
it('only enables agreed prices for the same partner, document and grid', () => {
  const on = (x: unknown, p = 'avia', d = '2026-02-01') => channelStatus(x, [doc], p, d).applies;
  expect(on(terms)).toBe(true);
  expect(on(terms, 'other')).toBe(false);
  expect(on(terms, 'avia', '2027-01-01')).toBe(false);
  expect(on({ ...terms, cells: [{ ...terms.cells[0], price: 1 }] })).toBe(false);
  expect(on({ ...terms, mealPlan: 'BB' })).toBe(false);
});
it('keeps kopecks, occupancy and period exact', () => {
  expect(agreedRate(terms, 's', 1, '2026-12-31')).toBe(3500.5);
  expect(agreedRate(terms, 's', 2, '2026-12-31')).toBeNull();
  expect(agreedRate(terms, 's', 1, '2027-01-01')).toBeNull();
});