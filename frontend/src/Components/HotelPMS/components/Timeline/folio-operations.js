export function parseMoneyInput(value, allowZero = false) {
  const text = String(value).trim().replace(/[\s\u00a0]/g, '').replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw new Error('Укажите сумму с точностью до копейки');
  const amount = Number(text);
  if (!Number.isFinite(amount) || amount > 9999999999.99 || (allowZero ? amount < 0 : amount <= 0)) {
    throw new Error('Укажите допустимую сумму');
  }
  return amount;
}
export function chargeTotal(quantity, price) {
  const q = Math.round(parseMoneyInput(quantity) * 100);
  const p = Math.round(parseMoneyInput(price, true) * 100);
  const cents = (BigInt(q) * BigInt(p) + 50n) / 100n;
  if (cents > 999999999999n) throw new Error('Сумма начисления слишком велика');
  return Number(cents) / 100;
}
export function paymentPayload(form, refundable, requestId) {
  const amount = parseMoneyInput(form.amount);
  if (form.type === 'REFUND' && Math.round(amount * 100) > Math.round(refundable * 100)) {
    throw new Error('Возврат превышает доступную сумму');
  }
  return { amount, type: form.type, method: form.method, note: form.note.trim() || undefined, requestId };
}
