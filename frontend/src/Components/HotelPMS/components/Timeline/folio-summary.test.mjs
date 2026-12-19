import { test } from 'node:test';
import assert from 'node:assert/strict';
import { folioSummary } from './folio-summary.js';

test('оплаты, авансы и возвраты показываются отдельно; долг считается по чистой оплате', () => {
  const summary = folioSummary({ totalCharged: '15000.00', payments: [
    { type: 'DEPOSIT', amount: '5000.00' },
    { type: 'PAYMENT', amount: '10000.00' },
    { type: 'REFUND', amount: '1000.00' },
  ] });
  assert.deepEqual(summary, { charged: 15000, received: 15000, refunded: 1000, paid: 14000, balance: 1000, balanceLabel: 'К оплате', balanceAmount: 1000 });
});

test('переплата после сокращения проживания не выглядит отрицательным долгом', () => {
  const summary = folioSummary({ totalCharged: 10000, totalReceived: 15000, totalRefunded: 0, totalPaid: 15000, balance: -5000 });
  assert.equal(summary.balanceLabel, 'К возврату / переплата');
  assert.equal(summary.balanceAmount, 5000);
});

test('суммы в копейках не оставляют мнимый долг из-за floating point', () => {
  const summary = folioSummary({ totalCharged: '0.30', payments: [{ type: 'PAYMENT', amount: '0.10' }, { type: 'PAYMENT', amount: '0.20' }] });
  assert.equal(summary.balance, 0);
  assert.equal(summary.balanceLabel, 'Расчёт завершён');
});
