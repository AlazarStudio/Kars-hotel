import { useRef, useState } from 'react';
import { useAuth } from '../../../../auth/AuthContext';
import { useFolio, useAddPayment, useAddCharge, useDeleteCharge } from '../../../../hooks/api/useFolio';
import { folioSummary } from './folio-summary';
import { chargeTotal, parseMoneyInput, paymentPayload } from './folio-operations';
import styles from './FolioTab.module.css';

const METHODS = { CASH: 'Наличные', CARD: 'Карта', BANK_TRANSFER: 'Банковский перевод', OTA_PASSTHRU: 'Через канал продаж' };
const TYPES = { PAYMENT: 'Оплата', DEPOSIT: 'Предоплата', REFUND: 'Возврат' };
const CHARGES = { ANCILLARY: 'Дополнительная услуга', MEAL: 'Питание', PENALTY: 'Штраф', MANUAL: 'Прочее', ROOM: 'Проживание' };
const ACTIONS = { 'payment.add': 'Зарегистрирована операция', 'charge.add': 'Добавлено начисление', 'charge.delete': 'Удалено начисление', 'accommodation.sync': 'Пересчитано проживание' };
const money = value => `${Number(value).toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽`;
const time = value => value ? new Date(value).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : '';
const message = error => {
  const value = error?.response?.data?.message;
  return (Array.isArray(value) ? value.join(' ') : value) || error?.message || 'Не удалось сохранить операцию';
};

// eslint-disable-next-line react/prop-types
export default function FolioTab({ reservationId, channelManaged }) {
  const { hasPermission } = useAuth();
  const query = useFolio(reservationId);
  const payment = useAddPayment(reservationId);
  const charge = useAddCharge(reservationId);
  const removal = useDeleteCharge(reservationId);
  const [paymentForm, setPaymentForm] = useState({ type: 'PAYMENT', method: 'CASH', amount: '', note: '' });
  const [chargeForm, setChargeForm] = useState({ type: 'ANCILLARY', description: '', quantity: '1', unitPrice: '' });
  const [paymentError, setPaymentError] = useState('');
  const [chargeError, setChargeError] = useState('');
  const [removeId, setRemoveId] = useState(null);
  const attempt = useRef(null);
  const folio = query.data;
  const busy = payment.isPending || charge.isPending || removal.isPending || query.isFetching;
  const totals = folioSummary(folio ?? {});
  const refundable = Math.max(0, totals.paid);
  const canPay = hasPermission('payment.create');
  const canCharge = hasPermission('folio.update');
  const editPayment = (name, value) => {
    setPaymentForm(current => ({ ...current, [name]: value }));
    setPaymentError('');
    attempt.current = null;
  };

  async function recordPayment(event, form = paymentForm) {
    event.preventDefault();
    if (busy) return;
    try {
      // Replay the already validated payload: a committed refund may lower the
      // refreshed refundable balance before its lost response is retried.
      const payload = attempt.current ?? paymentPayload(form, refundable, crypto.randomUUID());
      attempt.current = payload;
      await payment.mutateAsync(payload);
      attempt.current = null;
      setPaymentForm(current => ({ ...current, amount: '', note: '' }));
      setPaymentError('');
    } catch (error) { setPaymentError(`${message(error)}. Перед повтором проверьте журнал операций.`); }
  }
  async function recordCharge(event) {
    event.preventDefault();
    if (busy) return;
    try {
      chargeTotal(chargeForm.quantity, chargeForm.unitPrice);
      if (!chargeForm.description.trim()) throw new Error('Укажите название услуги');
      await charge.mutateAsync({ ...chargeForm, description: chargeForm.description.trim(),
        quantity: parseMoneyInput(chargeForm.quantity), unitPrice: parseMoneyInput(chargeForm.unitPrice, true) });
      setChargeForm({ type: 'ANCILLARY', description: '', quantity: '1', unitPrice: '' });
      setChargeError('');
    } catch (error) { setChargeError(`${message(error)}. Проверьте список начислений перед повтором.`); }
  }
  async function removeCharge() {
    if (busy) return;
    try { await removal.mutateAsync(removeId); setRemoveId(null); setChargeError(''); }
    catch (error) { setChargeError(message(error)); }
  }

  if (query.isLoading) return <p className={styles.note}>Загрузка счёта…</p>;
  if (query.isError) return <div role="alert">Не удалось загрузить счёт. <button type="button" onClick={() => query.refetch()}>Повторить</button></div>;
  if (!folio) return null;

  return <div className={styles.root} aria-busy={busy}>
    <p className={styles.note}>{folio.automaticRoomCharges
      ? 'Проживание начисляется автоматически по ночам. Для пересчёта измените даты или стоимость брони.'
      : channelManaged ? 'Партнёрский счёт ведётся вручную. Обмен с каналом не меняется.'
        : 'Счёт ведётся вручную. Существующие начисления сохранены.'}</p>
    <div className={styles.summary}>
      {[[ 'Начислено', totals.charged ],[ 'Получено', totals.received ],[ 'Возвращено', totals.refunded ],[ 'Оплачено с учётом возвратов', totals.paid ]].map(([label, value]) =>
        <div key={label}><span>{label}</span><strong>{money(value)}</strong></div>)}
      <div className={styles.balance} data-debt={totals.balance > 0}><span>{totals.balanceLabel}</span><strong>{money(totals.balanceAmount)}</strong></div>
    </div>
    {query.isFetching && <p className={styles.note} role="status">Обновляем счёт…</p>}

    {canPay && <section className={styles.section}>
      <h3>Оплата и возврат</h3>
      {totals.balance > 0 && paymentForm.type === 'PAYMENT' && paymentForm.method === 'CASH' &&
        !paymentForm.amount && !paymentForm.note && !paymentError && (
          <button type="button" className={styles.quickPay} disabled={busy}
            onClick={event => {
              const form = { ...paymentForm, amount: String(totals.balance) };
              setPaymentForm(form);
              recordPayment(event, form);
            }}>
            Принять {money(totals.balance)} наличными
          </button>
        )}
      <form onSubmit={recordPayment} className={styles.form}>
        <fieldset disabled={busy}>
          <div className={styles.grid}>
            <label>Операция<select value={paymentForm.type} onChange={e => editPayment('type', e.target.value)}>{Object.entries(TYPES).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label>Способ<select value={paymentForm.method} onChange={e => editPayment('method', e.target.value)}>{Object.entries(METHODS).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          </div>
          <label>Сумма, ₽<input required inputMode="decimal" value={paymentForm.amount} onChange={e => editPayment('amount', e.target.value)} placeholder="0,00" /></label>
          {paymentForm.type !== 'REFUND' && totals.balance > 0 && <button className={styles.link} type="button" onClick={() => editPayment('amount', String(totals.balance))}>Весь остаток: {money(totals.balance)}</button>}
          {paymentForm.type === 'REFUND' && <p className={styles.note}>Доступно к возврату: {money(refundable)}. Операция фиксирует возврат, деньги необходимо вернуть отдельно.</p>}
          <label>Комментарий<input maxLength={1000} value={paymentForm.note} onChange={e => editPayment('note', e.target.value)} placeholder="Основание или реквизиты операции" /></label>
          <button className={styles.primary} type="submit">{payment.isPending ? 'Сохраняем…' : paymentForm.type === 'REFUND' ? 'Зарегистрировать возврат' : 'Зарегистрировать оплату'}</button>
        </fieldset>
      </form>
      <p className={styles.note}>Запись в PMS не выполняет списание с карты и не формирует кассовый чек.</p>
      {paymentError && <p role="alert" className={styles.error}>{paymentError}</p>}
    </section>}

    <section className={styles.section}>
      <h3>Начисления</h3>
      {!folio.charges?.length && <p className={styles.note}>Начислений нет</p>}
      {folio.charges?.map(item => <div key={item.id} className={styles.row}>
        <div><strong>{item.description}</strong><small>{item.serviceDate ? `${item.serviceDate.slice(0,10).split('-').reverse().join('.')} · Автоматически` : CHARGES[item.type]} · {item.quantity} × {money(item.unitPrice)}</small></div>
        <div className={styles.amount}><strong>{money(item.total)}</strong>{canCharge && !item.serviceDate && <button type="button" className={styles.link} disabled={busy} onClick={() => setRemoveId(item.id)}>Удалить</button>}</div>
      </div>)}
      {removeId && <div className={styles.confirm} role="group" aria-label="Подтверждение удаления начисления">
        <p>Удалить выбранное ручное начисление? Оплаты сохранятся, действие останется в журнале.</p>
        <button type="button" disabled={busy} onClick={removeCharge}>Удалить начисление</button>{' '}
        <button type="button" disabled={busy} onClick={() => setRemoveId(null)}>Оставить</button>
      </div>}
      {canCharge && <details className={styles.details}>
        <summary>Добавить услугу или начисление</summary>
        <form onSubmit={recordCharge} className={styles.form}><fieldset disabled={busy}>
          <label>Вид<select value={chargeForm.type} onChange={e => setChargeForm({ ...chargeForm, type:e.target.value })}>{Object.entries(CHARGES).filter(([key]) => key !== 'ROOM' || !folio.automaticRoomCharges).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label>Название<input required maxLength={500} value={chargeForm.description} onChange={e => setChargeForm({ ...chargeForm, description:e.target.value })} placeholder="Например, завтрак" /></label>
          <div className={styles.grid}>
            <label>Количество<input required inputMode="decimal" value={chargeForm.quantity} onChange={e => setChargeForm({ ...chargeForm, quantity:e.target.value })} /></label>
            <label>Цена, ₽<input required inputMode="decimal" value={chargeForm.unitPrice} onChange={e => setChargeForm({ ...chargeForm, unitPrice:e.target.value })} placeholder="0,00" /></label>
          </div>
          <button type="submit" className={styles.primary}>Добавить начисление</button>
        </fieldset></form>
      </details>}
      {chargeError && <p role="alert" className={styles.error}>{chargeError}</p>}
    </section>

    <section className={styles.section}>
      <h3>Платежи и возвраты</h3>
      {!folio.payments?.length && <p className={styles.note}>Операций пока нет</p>}
      {folio.payments?.map(item => <div className={styles.row} key={item.id}>
        <div><strong>{TYPES[item.type]} · {METHODS[item.method] ?? item.method}</strong><small>{time(item.receivedAt)}{item.note ? ` · ${item.note}` : ''}</small></div>
        <strong>{item.type === 'REFUND' ? '−' : '+'}{money(item.amount)}</strong>
      </div>)}
    </section>
    <details className={styles.details}>
      <summary>Журнал изменений счёта · последние 100 записей</summary>
      {!folio.history?.length && <p className={styles.note}>Записей пока нет</p>}
      {folio.history?.map(item => {
        const data = item.action === 'charge.delete' ? item.diff?.before : item.diff?.after;
        return <div className={styles.row} key={item.id}><div><strong>{ACTIONS[item.action] ?? item.action}</strong><small>{time(item.createdAt)} · {item.user?.fullName ?? (item.userId ? 'Сотрудник' : 'Система')}{data?.description ? ` · ${data.description}` : ''}{data?.type && TYPES[data.type] ? ` · ${TYPES[data.type]}` : ''}</small></div>{(data?.amount ?? data?.total) != null && <strong>{money(data.amount ?? data.total)}</strong>}</div>;
      })}
    </details>
  </div>;
}
