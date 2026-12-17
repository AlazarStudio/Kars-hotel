/* Массовая правка кроватей: чистые функции. Запуск: npm test. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bedsNotice, commonBeds, validateBeds } from './room-beds-bulk.js';

test('общие кровати: одинаковые у всех — без пометки mixed, разные — с ней', () => {
  const a = { singleBeds: 0, doubleBeds: 1, sofas: 0, extraBeds: 0 };
  assert.deepEqual(commonBeds([a, { ...a }]), { values: a, mixed: false });
  const b = { ...a, extraBeds: 2 };
  assert.equal(commonBeds([a, b]).mixed, true);
  assert.deepEqual(commonBeds([b, a]).values, b);
});

test('проверка кроватей: целые 0..20 и хотя бы одно спальное место', () => {
  assert.equal(validateBeds({ singleBeds: 0, doubleBeds: 1, sofas: 0, extraBeds: 0 }), null);
  assert.equal(validateBeds({ singleBeds: 2, doubleBeds: 0, sofas: 1, extraBeds: 5 }), null);
  assert.ok(validateBeds({ singleBeds: 0, doubleBeds: 0, sofas: 0, extraBeds: 2 }));
  assert.ok(validateBeds({ singleBeds: -1, doubleBeds: 1, sofas: 0, extraBeds: 0 }));
  assert.ok(validateBeds({ singleBeds: 0, doubleBeds: 21, sofas: 0, extraBeds: 0 }));
  assert.ok(validateBeds({ singleBeds: 0, doubleBeds: 1.5, sofas: 0, extraBeds: 0 }));
});

test('итог: сколько обновлено, архивные и неизвестные названы отдельно', () => {
  assert.equal(
    bedsNotice({ updated: [{ number: '101' }, { number: '102' }], skippedArchived: [], notFound: [] }),
    'Кровати обновлены у 2 номеров',
  );
  assert.equal(
    bedsNotice({ updated: [], skippedArchived: [{ number: '105' }], notFound: ['x'] }),
    'Номера не изменены. В архиве пропущены: №105. Не найдены: 1',
  );
});
