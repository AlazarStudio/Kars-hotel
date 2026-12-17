import React, { useState, useMemo, useEffect } from 'react';
import { differenceInDays, parseISO } from 'date-fns';
import classes from './Timeline.module.css';
import { BOOKING_STATUS, BOOKING_SOURCE } from '../../constants';
import { anonymizeReservation, cancelReservation, checkOut, markReservationViewed } from '../../../../api/reservations';
import { formStatuses } from '../../shared/booking-statuses';
import { reservationErrorText } from '../../shared/reservation-errors';
import { useAuth } from '../../../../auth/AuthContext';
import { useFolio, useAddPayment } from '../../../../hooks/api/useFolio';
import { useReservationMeals } from '../../../../hooks/api/useMeals';
import { format } from 'date-fns';
import { ru } from 'date-fns/locale';
import { stayLine, stayFacts } from './stayTimes';
import NumberInput from '../../shared/NumberInput.jsx';
import Select from '../../shared/Select';
import DateInput from '../../shared/DateInput';

/* Месяц словом без точки — так дата пишется у партнёра («21 сен»), и так её
   читает диспетчер, который звонит на кухню. date-fns даёт «сент.». */
const MONTH_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const fmtMealDay = (iso) => {
  const d = parseISO(iso);
  return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
};
const MEALS = [
  { key: 'breakfast', label: 'Завтрак', plural: 'Завтраки' },
  { key: 'lunch', label: 'Обед', plural: 'Обеды' },
  { key: 'dinner', label: 'Ужин', plural: 'Ужины' },
];

/* Питание по дням — то, что заказал партнёр (Kars Avia) для этой брони.
   Гостиница здесь только читает: заказ — слово заказчика, и меняется он там же,
   где сделан. Ради этой таблицы всё и хранилось — чтобы кухня знала порции на
   каждый день, а не считала их второй раз по-своему. */
function MealsTab({ reservationId }) {
  const { data, isLoading } = useReservationMeals(reservationId);

  if (isLoading) return <div className={classes.mealsEmpty}>Загрузка питания…</div>;
  if (!data) return null;
  if (!data.days.length) {
    return <div className={classes.mealsEmpty}>Питание по этой брони не заказано</div>;
  }
  const cell = (n) => (n ? n : <span className={classes.mealsNone}>—</span>);

  return (
    <div>
      <div className={classes.mealsTiles}>
        {MEALS.map((m) => (
          <div key={m.key} className={classes.mealsTile}>
            <div className={classes.mealsTileLabel}>{m.plural}</div>
            <div className={classes.mealsTileValue}>{data.totals[m.key]}</div>
          </div>
        ))}
      </div>
      <div className={classes.mealsCard}>
        <table className={classes.mealsTable}>
          <thead>
            <tr>
              <th>День</th>
              {MEALS.map((m) => <th key={m.key}>{m.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.days.map((d) => (
              <tr key={d.date}>
                <td>
                  <span className={classes.mealsDay}>{fmtMealDay(d.date)}</span>
                  <span className={classes.mealsWeekday}>{format(parseISO(d.date), 'EEEEEE', { locale: ru })}</span>
                </td>
                {MEALS.map((m) => <td key={m.key}>{cell(d[m.key])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={classes.mealsNote}>Заказ ведёт партнёр — изменения приходят от него.</p>
    </div>
  );
}

function FolioTab({ reservationId }) {
  const { data: folio, isLoading } = useFolio(reservationId);
  const addPaymentMutation = useAddPayment(reservationId);

  if (isLoading) return <div className="p-4 text-sm text-gray-500">Загрузка счёта...</div>;
  if (!folio) return null;

  return (
    <div className="space-y-4 p-1">
      {/* Charges */}
      <div>
        <h3 className="font-medium text-sm mb-2">Начисления</h3>
        {folio.charges?.length === 0 && (
          <p className="text-sm text-gray-400">Начислений нет</p>
        )}
        <table className="w-full text-xs">
          <tbody>
            {folio.charges?.map((c) => (
              <tr key={c.id} className="border-b">
                <td className="py-1">{c.description}</td>
                <td className="py-1 text-right">{c.quantity} × {Number(c.unitPrice).toLocaleString('ru-RU')} ₽</td>
                <td className="py-1 text-right font-medium">{Number(c.total).toLocaleString('ru-RU')} ₽</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Payments */}
      <div>
        <h3 className="font-medium text-sm mb-2">Оплаты</h3>
        {folio.payments?.length === 0 && (
          <p className="text-sm text-gray-400">Оплат нет</p>
        )}
        {folio.payments?.map((p) => (
          <div key={p.id} className="flex justify-between text-xs py-1 border-b">
            <span>{p.method === 'CASH' ? 'Наличные' : p.method} ({p.type})</span>
            <span className="font-medium">{Number(p.amount).toLocaleString('ru-RU')} ₽</span>
          </div>
        ))}
      </div>

      {/* Balance */}
      <div className="border-t pt-2 space-y-1 text-sm">
        <div className="flex justify-between text-gray-600">
          <span>Начислено:</span>
          <span>{Number(folio.totalCharged ?? 0).toLocaleString('ru-RU')} ₽</span>
        </div>
        <div className="flex justify-between text-gray-600">
          <span>Оплачено:</span>
          <span>{Number(folio.totalPaid ?? 0).toLocaleString('ru-RU')} ₽</span>
        </div>
        <div className={`flex justify-between font-bold ${Number(folio.balance) > 0 ? 'text-red-600' : 'text-green-600'}`}>
          <span>Остаток:</span>
          <span>{Number(folio.balance ?? 0).toLocaleString('ru-RU')} ₽</span>
        </div>
      </div>

      {/* Quick pay button */}
      {Number(folio.balance) > 0 && (
        <button
          onClick={() => addPaymentMutation.mutate({ method: 'CASH', amount: Number(folio.balance) })}
          disabled={addPaymentMutation.isPending}
          className="w-full py-2 bg-green-600 text-white rounded-lg text-sm hover:bg-green-700 disabled:opacity-50"
        >
          {addPaymentMutation.isPending
            ? 'Обработка...'
            : `Принять ${Number(folio.balance).toLocaleString('ru-RU')} ₽ (наличные)`}
        </button>
      )}
    </div>
  );
}

/**
 * Check if ALL places in a room are occupied during [checkIn, checkOut).
 * For multi-place rooms: returns a conflict only if no free place exists.
 * For single-place rooms: original behaviour.
 */
function getConflict(bookings, roomId, checkIn, checkOut, excludeId, roomCapacity = 1) {
  if (!roomId || !checkIn || !checkOut || checkOut <= checkIn) return null;
  const overlapping = bookings.filter(b => {
    if (b.roomId !== roomId) return false;
    if (b.id === excludeId) return false;
    if (b.status === 'cancelled' || b.status === 'no_show') return false;
    return b.checkIn < checkOut && b.checkOut > checkIn;
  });
  // If the number of occupied places is less than capacity, there's a free place
  const occupiedPlaces = new Set(overlapping.map(b => b.placeNumber ?? 1));
  if (occupiedPlaces.size < roomCapacity) return null;
  return overlapping[0] ?? null;
}

function channelGuestLines(booking) {
  const guests = booking.channelGuests;
  if (!Array.isArray(guests)) return [];
  const labels = { ADULT: 'Взрослый', CHILD: 'Ребёнок', INFANT: 'Инфант' };
  return guests.map(guest => {
    const details = [guest.fullName, labels[guest.category]];
    if (!guest.occupiesPlace) details.push('Без места', guests[guest.adultIndex]?.fullName);
    return details.filter(Boolean).join(' · ');
  });
}

function bookingFormValues(booking) {
  return {
    guestName: booking.guestName || '', phone: booking.phone || '', email: booking.email || '',
    roomId: booking.roomId || '', checkIn: booking.checkIn || '', checkOut: booking.checkOut || '',
    adults: booking.adults || 1, children: booking.children || 0,
    status: booking.status || 'confirmed', source: booking.source || 'direct', notes: booking.notes || '',
  };
}

function BookingForm({ booking, rooms, categories, bookings = [], onSave, onCancelled, onChanged, onClose, savingError }) {
  const isNew = !booking.id;
  // Bookings owned by an external partner channel (Kars Avia) are managed there —
  // hotel staff can view them but cannot cancel them locally. The backend enforces
  // this too (403); we hide the action here so the user never hits that error.
  const isChannelManaged = !!booking?.channelManaged;
  const guestLines = isChannelManaged ? channelGuestLines(booking) : [];

  const initialForm = bookingFormValues(booking);
  const [form, setForm] = useState(initialForm);
  const formChanged = Object.keys(initialForm).some(key => String(form[key]) !== String(initialForm[key]));

  const [saving, setSaving] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);
  const [activeTab, setActiveTab] = useState('booking'); // 'booking' | 'folio' | 'meals'

  // Обезличить можно завершённую бронь (152-ФЗ, план 13.7).
  const { hasPermission } = useAuth();
  const actualStay = stayFacts(booking);
  const canRecordCheckout = !isNew && booking.status === 'checked_in' && hasPermission('reservation.checkout');
  const handleRecordCheckout = async () => {
    if (!canRecordCheckout || formChanged || saving) return;
    setSaving(true);
    setCheckoutError(null);
    try {
      // A fact operation sends only the id: unsaved booking dates and prices do not travel with it.
      await checkOut(booking.id);
      onClose?.();
      await onChanged?.();
    } catch (err) {
      setCheckoutError(reservationErrorText(err, 'Не удалось отметить выезд'));
    } finally {
      setSaving(false);
    }
  };
  const canAnonymize =
    !isNew && hasPermission('guest.anonymize') && ['checked_out', 'cancelled', 'no_show'].includes(booking?.status);
  const handleAnonymize = async () => {
    if (!window.confirm('Обезличить бронь? ФИО, телефон, почта и комментарий гостя будут стёрты безвозвратно — и в журнале тоже.')) return;
    try {
      await anonymizeReservation(booking.id);
      onClose();
    } catch (err) {
      window.alert(err?.response?.data?.message ?? 'Не удалось обезличить');
    }
  };

  // Открытие карточки — в журнал гостиницы (план 13.5). Не мешает работе.
  useEffect(() => {
    if (booking.id) markReservationViewed(booking.id).catch(() => {});
  }, [booking.id]);

  // In-app cancellation dialog (replaces native confirm/prompt)
  const [showCancel, setShowCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState(null);

  const nights = form.checkIn && form.checkOut
    ? Math.max(0, differenceInDays(parseISO(form.checkOut), parseISO(form.checkIn)))
    : 0;

  const room = rooms.find(r => r.id === form.roomId);
  const category = categories.find(c => c.id === room?.categoryId);
  const pricePerNight = category?.basePrice || 0;
  const computedTotal = nights * pricePerNight;

  // A partner/corporate booking is priced by its rate plan and stores that
  // total on the reservation; the category base price is just the rack rate.
  // Keep the stored total while the price-affecting fields (room + dates) are
  // untouched, and recompute from the base price only when they change — so
  // opening an existing booking shows its real tariff price and saving it does
  // not overwrite that with the rack rate.
  const storedTotal = booking.totalPrice != null ? Number(booking.totalPrice) : null;
  const priceUnchanged =
    !isNew &&
    form.roomId === booking.roomId &&
    form.checkIn === booking.checkIn &&
    form.checkOut === booking.checkOut;
  const totalPrice = priceUnchanged && storedTotal != null ? storedTotal : computedTotal;
  // Nightly figure shown next to the total — derived from the effective total
  // so the line stays consistent even for a stored rate-plan price.
  const displayNightly = nights > 0 ? Math.round(totalPrice / nights) : pricePerNight;

  // Availability check for the selected room
  const conflict = useMemo(() => {
    const cap = rooms.find(r => r.id === form.roomId)?.capacity ?? 1;
    return getConflict(bookings, form.roomId, form.checkIn, form.checkOut, booking.id, cap);
  }, [bookings, form.roomId, form.checkIn, form.checkOut, booking.id, rooms]);

  // Per-room availability for the dropdown
  const roomAvailability = useMemo(() => {
    if (!form.checkIn || !form.checkOut || form.checkOut <= form.checkIn) return {};
    const result = {};
    for (const r of rooms) {
      result[r.id] = !getConflict(bookings, r.id, form.checkIn, form.checkOut, booking.id, r.capacity ?? 1);
    }
    return result;
  }, [bookings, rooms, form.checkIn, form.checkOut, booking.id]);

  const set = (field) => (e) => setForm(prev => ({ ...prev, [field]: e.target.value }));

  const canSave = form.guestName.trim() && form.roomId && form.checkIn && form.checkOut && !conflict;

  const handleSave = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      await onSave({
        ...booking,
        ...form,
        adults: Number(form.adults),
        children: Number(form.children),
        totalPrice,
      });
    } finally {
      setSaving(false);
    }
  };

  const openCancel = () => {
    setCancelReason('');
    setCancelError(null);
    setShowCancel(true);
  };

  const confirmCancel = async () => {
    if (cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const reason = cancelReason.trim() || undefined;
      await cancelReservation(booking.id, reason);
      setShowCancel(false);
      onClose?.();
      onCancelled?.();
    } catch (err) {
      console.error('Cancel failed:', err);
      setCancelError('Не удалось отменить бронь. Попробуйте ещё раз.');
    } finally {
      setCancelling(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') onClose();
  };

  return (
    <div className={classes.modalOverlay} onClick={onClose} onKeyDown={handleKeyDown}>
      <div className={classes.modal} onClick={e => e.stopPropagation()}>
        <div className={classes.modalHeader}>
          <div className={classes.modalTitle}>
            {isNew ? 'Новое бронирование' : 'Редактировать бронь'}
          </div>
          <button className={classes.modalClose} onClick={onClose}>×</button>
        </div>

        <div className={classes.modalBody}>
          {!isNew && (
            <div style={{ display: 'flex', borderBottom: '1px solid #E5E7EB', marginBottom: 16 }}>
              <button
                onClick={() => setActiveTab('booking')}
                style={{
                  padding: '8px 16px',
                  fontSize: 14,
                  fontWeight: 500,
                  background: 'none',
                  border: 'none',
                  borderBottom: activeTab === 'booking' ? '2px solid #2563EB' : '2px solid transparent',
                  color: activeTab === 'booking' ? '#2563EB' : '#6B7280',
                  cursor: 'pointer',
                }}
              >
                Бронь
              </button>
              <button
                onClick={() => setActiveTab('folio')}
                style={{
                  padding: '8px 16px',
                  fontSize: 14,
                  fontWeight: 500,
                  background: 'none',
                  border: 'none',
                  borderBottom: activeTab === 'folio' ? '2px solid #2563EB' : '2px solid transparent',
                  color: activeTab === 'folio' ? '#2563EB' : '#6B7280',
                  cursor: 'pointer',
                }}
              >
                Счёт
              </button>
              <button
                onClick={() => setActiveTab('meals')}
                style={{
                  padding: '8px 16px',
                  fontSize: 14,
                  fontWeight: 500,
                  background: 'none',
                  border: 'none',
                  borderBottom: activeTab === 'meals' ? '2px solid #2563EB' : '2px solid transparent',
                  color: activeTab === 'meals' ? '#2563EB' : '#6B7280',
                  cursor: 'pointer',
                }}
              >
                Питание
              </button>
            </div>
          )}

          {activeTab === 'folio' && !isNew ? (
            <FolioTab reservationId={booking.id} />
          ) : activeTab === 'meals' && !isNew ? (
            <MealsTab reservationId={booking.id} />
          ) : (
          <div className={classes.formGrid}>
            <div className={`${classes.formGroup} ${classes.formFull}`}>
              <div className={classes.formLabel}>ФИО гостя *</div>
              <input className={classes.formInput} value={form.guestName} onChange={set('guestName')} placeholder="Фамилия Имя Отчество" />
            </div>

            <div className={classes.formGroup}>
              <div className={classes.formLabel}>Телефон</div>
              <input className={classes.formInput} value={form.phone} onChange={set('phone')} placeholder="+7 (___) ___-__-__" />
            </div>

            <div className={classes.formGroup}>
              <div className={classes.formLabel}>Email</div>
              <input className={classes.formInput} value={form.email} onChange={set('email')} placeholder="email@domain.ru" type="email" />
            </div>

            <div className={`${classes.formGroup} ${classes.formFull}`}>
              <div className={classes.formLabel}>Период бронирования</div>
              <p className={classes.stayHint}>По этим датам занят номер и рассчитывается стоимость. Фактический выезд отмечается отдельно.</p>
            </div>
            <div className={classes.formGroup}>
              <div className={classes.formLabel}>Заезд по брони *</div>
              <DateInput className={classes.formInput} value={form.checkIn} onChange={set('checkIn')} />
            </div>

            <div className={classes.formGroup}>
              <div className={classes.formLabel}>Выезд по брони *</div>
              <DateInput className={classes.formInput} value={form.checkOut} onChange={set('checkOut')} />
            </div>

            {!isNew && (
              <div className={`${classes.formGroup} ${classes.formFull}`}>
                <div className={classes.formLabel}>Фактическое проживание</div>
                <div className={`${classes.stayInfo} ${classes.stayFacts}`}>
                  <div>Заезд: <strong>{actualStay.checkIn ?? 'Не отмечен'}</strong></div>
                  <div>Выезд: <strong>{actualStay.checkOut ?? 'Не отмечен'}</strong></div>
                  <p className={classes.stayHint}>Заезд и выезд могут быть в один день. Отметка выезда сохраняет период бронирования.</p>
                  {canRecordCheckout && (
                    <button type="button" className={classes.btnPrimary} disabled={saving || formChanged} onClick={handleRecordCheckout}>
                      {saving ? 'Сохранение...' : 'Отметить выезд'}
                    </button>
                  )}
                  {canRecordCheckout && formChanged && <p className={classes.stayHint}>Сначала сохраните изменения брони или закройте и откройте карточку заново.</p>}
                  {checkoutError && <div role="alert">{checkoutError}</div>}
                </div>
              </div>
            )}

            {/* Прилёт, отъезд и рейс по заявке Kars Avia — здесь только видно:
                ведёт их заявка Авии, и с её правкой они приходят сами (24.10.2026). */}
            {isChannelManaged && stayLine(booking) && (
              <div className={`${classes.formGroup} ${classes.formFull}`}>
                <div className={classes.formLabel}>По заявке Kars Avia</div>
                <div className={classes.stayInfo}>{stayLine(booking)}</div>
              </div>
            )}

            <div className={`${classes.formGroup} ${classes.formFull}`}>
              <div className={classes.formLabel}>Номер *</div>
              <Select
                className={classes.formSelect}
                value={form.roomId}
                onChange={set('roomId')}
                style={conflict ? { borderColor: '#EF4444' } : undefined}
              >
                <option value="">— выберите —</option>
                {categories.map(cat => (
                  <optgroup key={cat.id} label={cat.name}>
                    {rooms.filter(r => r.categoryId === cat.id).map(r => {
                      const hasDates = form.checkIn && form.checkOut && form.checkOut > form.checkIn;
                      const isFree = roomAvailability[r.id];
                      const isOccupied = hasDates && isFree === false;
                      return (
                        <option key={r.id} value={r.id} disabled={isOccupied}>
                          {hasDates
                            ? `${isFree ? '✓' : '✗'} №${r.number} · ${cat.name}`
                            : `№${r.number} · ${cat.name}`}
                        </option>
                      );
                    })}
                  </optgroup>
                ))}
              </Select>
              {conflict && form.roomId && (
                <div style={{ fontSize: 12, color: '#EF4444', marginTop: 4 }}>
                  Номер занят: {conflict.guestName} ({conflict.checkIn} — {conflict.checkOut})
                </div>
              )}
              {!conflict && form.roomId && form.checkIn && form.checkOut && form.checkOut > form.checkIn && (
                <div style={{ fontSize: 12, color: '#22C55E', marginTop: 4 }}>
                  Номер свободен в выбранные даты
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, gridColumn: '1 / -1' }}>
              <div className={classes.formGroup}>
                <div className={classes.formLabel}>Источник</div>
                <Select className={classes.formSelect} value={form.source} onChange={set('source')}>
                  {Object.entries(BOOKING_SOURCE).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </Select>
              </div>
              {guestLines.length > 0 ? (
                <div className={classes.formGroup} style={{ gridColumn: '1 / -1' }}>
                  <div className={classes.formLabel}>Гостей {guestLines.length} · Занято мест {Number(form.adults) + Number(form.children)}</div>
                  {guestLines.map((line, index) => <div key={index}>{line}</div>)}
                </div>
              ) : <>
              {/* Число гостей брони из Kars Avia ведёт заявка Авии — здесь
                  только видно (сервер правку тоже не примет, 23.10.2026). */}
              <div className={classes.formGroup}>
                <div className={classes.formLabel}>Взрослых</div>
                <NumberInput decimal={false} className={classes.formInput} value={form.adults} onChange={(v) => set('adults')({ target: { value: v == null ? '' : String(v) } })} min="1" max="10"
                  readOnly={isChannelManaged} title={isChannelManaged ? 'Меняется в заявке Kars Avia' : undefined} />
              </div>
              <div className={classes.formGroup}>
                <div className={classes.formLabel}>Детей</div>
                <NumberInput decimal={false} className={classes.formInput} value={form.children} onChange={(v) => set('children')({ target: { value: v == null ? '' : String(v) } })} min="0" max="5"
                  readOnly={isChannelManaged} title={isChannelManaged ? 'Меняется в заявке Kars Avia' : undefined} />
              </div>
              </>}
              {isChannelManaged && (
                <div className={classes.formLabel} style={{ gridColumn: '1 / -1', textTransform: 'none', fontWeight: 400 }}>
                  Бронь из Kars Avia: число гостей меняется в заявке Kars Avia.
                </div>
              )}
            </div>

            <div className={`${classes.formGroup} ${classes.formFull}`}>
              <div className={classes.formLabel}>Статус</div>
              <div className={classes.statusGrid}>
                {formStatuses(booking).map(key => {
                  const cfg = BOOKING_STATUS[key];
                  return (
                    <div
                      key={key}
                      className={`${classes.statusOption} ${form.status === key ? classes.selected : ''}`}
                      style={form.status === key ? { background: cfg.color, borderColor: cfg.color, color: '#fff' } : {}}
                      onClick={() => setForm(prev => ({ ...prev, status: key }))}
                      title={cfg.hint}
                    >
                      {cfg.label}
                    </div>
                  );
                })}
              </div>
              {form.status && BOOKING_STATUS[form.status]?.hint && (
                <div style={{ fontSize: 11, color: '#8896AB', marginTop: 5, lineHeight: 1.4 }}>
                  ℹ️ {BOOKING_STATUS[form.status].hint}
                </div>
              )}
            </div>

            <div className={`${classes.formGroup} ${classes.formFull}`}>
              <div className={classes.formLabel}>Примечания</div>
              <textarea className={classes.formTextarea} value={form.notes} onChange={set('notes')} placeholder="Особые пожелания, комментарии..." />
            </div>

            {nights > 0 && (
              <div className={`${classes.priceRow} ${classes.formFull}`}>
                <div>
                  <div className={classes.priceLabel}>{nights} ноч. × {displayNightly.toLocaleString('ru-RU')} ₽</div>
                </div>
                <div className={classes.priceValue}>{totalPrice.toLocaleString('ru-RU')} ₽</div>
              </div>
            )}
          </div>
          )}
        </div>

        {savingError && (
          <div style={{ padding: '10px 24px', background: '#FEF2F2', color: '#DC2626', fontSize: 13, borderTop: '1px solid #FECACA' }}>
            {savingError}
          </div>
        )}

        <div className={classes.modalFooter}>
          {!isNew && isChannelManaged && (
            <div className={classes.channelNote}>
              {/* Вид брони — договоры требуют его в заявке, и цена своя. */}
              Бронь из Kars Avia
              {booking?.guestKind === 'CREW' && ' · экипаж (эстафета, командировка)'}
              {booking?.guestKind === 'DISRUPTION' && ' · сбойный рейс'}
              {' '}— отменить можно только на стороне партнёра.
            </div>
          )}
          {!isNew && !isChannelManaged && ['new', 'confirmed'].includes(booking?.status) && (
            <button className={classes.btnDanger} onClick={openCancel}>
              Отменить бронь
            </button>
          )}
          {canAnonymize && (
            <button className={classes.btnSecondary} onClick={handleAnonymize}>
              Обезличить
            </button>
          )}
          <button className={classes.btnSecondary} onClick={onClose}>Закрыть</button>
          <button
            className={classes.btnPrimary}
            onClick={handleSave}
            disabled={!canSave || saving}
            title={conflict ? 'Номер занят в выбранные даты' : undefined}
          >
            {saving ? 'Сохранение...' : isNew ? 'Создать бронь' : 'Сохранить'}
          </button>
        </div>
      </div>

      {showCancel && (
        <div
          className={classes.modalOverlay}
          style={{ zIndex: 60 }}
          onClick={() => !cancelling && setShowCancel(false)}
        >
          <div
            className={`${classes.modal} ${classes.confirmModal}`}
            onClick={e => e.stopPropagation()}
          >
            <div className={classes.modalHeader}>
              <div className={classes.modalTitle}>Отменить бронь?</div>
              <button
                className={classes.modalClose}
                onClick={() => setShowCancel(false)}
                disabled={cancelling}
              >
                ×
              </button>
            </div>

            <div className={classes.modalBody}>
              <div className={classes.confirmText}>
                Бронь гостя <strong>{form.guestName || '—'}</strong> будет отменена.
                Это действие нельзя отменить.
              </div>
              <div className={classes.formGroup} style={{ marginTop: 14 }}>
                <div className={classes.formLabel}>Причина отмены (необязательно)</div>
                <textarea
                  className={classes.formTextarea}
                  value={cancelReason}
                  onChange={e => setCancelReason(e.target.value)}
                  placeholder="Например: гость отменил, дубль брони…"
                  autoFocus
                />
              </div>
              {cancelError && <div className={classes.confirmError}>{cancelError}</div>}
            </div>

            <div className={classes.modalFooter}>
              <button
                className={classes.btnSecondary}
                onClick={() => setShowCancel(false)}
                disabled={cancelling}
              >
                Назад
              </button>
              <button
                className={classes.btnDangerSolid}
                onClick={confirmCancel}
                disabled={cancelling}
              >
                {cancelling ? 'Отмена…' : 'Отменить бронь'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default BookingForm;
