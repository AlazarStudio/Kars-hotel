const toCents = (value) => Math.round(Number(value ?? 0) * 100);

/** Старые счета ещё не возвращают раздельные итоги поступлений и возвратов. */
export function folioSummary(folio) {
  const payments = folio.payments ?? [];
  const charged = toCents(folio.totalCharged);
  const received = folio.totalReceived != null
    ? toCents(folio.totalReceived)
    : payments.filter((p) => p.type !== 'REFUND').reduce((sum, p) => sum + toCents(p.amount), 0);
  const refunded = folio.totalRefunded != null
    ? toCents(folio.totalRefunded)
    : payments.filter((p) => p.type === 'REFUND').reduce((sum, p) => sum + toCents(p.amount), 0);
  const paid = folio.totalPaid != null ? toCents(folio.totalPaid) : received - refunded;
  const balance = folio.balance != null ? toCents(folio.balance) : charged - paid;
  return {
    charged: charged / 100,
    received: received / 100,
    refunded: refunded / 100,
    paid: paid / 100,
    balance: balance / 100,
    balanceLabel: balance < 0 ? 'К возврату / переплата' : balance > 0 ? 'К оплате' : 'Расчёт завершён',
    balanceAmount: Math.abs(balance) / 100,
  };
}
