import { useEffect, useState } from 'react';
import Modal from '../../shared/Modal';
import formClasses from '../../shared/Form.module.css';
import NumberInput from '../../shared/NumberInput.jsx';
import { ROOM_BEDS, validateBeds } from './room-beds-bulk';
import { plural } from './room-range';
import classes from './RoomBedsModal.module.css';

/* Простые монохромные пиктограммы кроватей: одна краска, без эмодзи. */
const BED_ICONS = {
  singleBeds: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7v11" /><path d="M3 13h18v5" /><path d="M21 18v-4a2 2 0 0 0-2-2h-8v3" /><circle cx="7" cy="9" r="1.5" />
    </svg>
  ),
  doubleBeds: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7v11" /><path d="M21 7v11" /><path d="M3 13h18v5" /><circle cx="8" cy="9" r="1.5" /><circle cx="16" cy="9" r="1.5" />
    </svg>
  ),
  sofas: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3" /><path d="M3 12a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  ),
  extraBeds: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8v9" /><path d="M3 14h18v3" /><path d="M12 12V8" /><path d="M9 10l3-2 3 2" /><circle cx="7" cy="10" r="1.4" />
    </svg>
  ),
};

function SummaryIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7v11" /><path d="M21 7v11" /><path d="M3 13h18v5" /><path d="M7 13v-2h5v2" /><path d="M12 13v-2h5v2" />
    </svg>
  );
}

function WarningIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4" /><path d="M12 17h.01" />
    </svg>
  );
}

/**
 * Массовая правка кроватей (17.12.2026, запрос заказчицы).
 * Значения одни на все выбранные номера и применяются сразу после «Применить» —
 * без отдельного экрана проверки, как попросила заказчица.
 */
export default function RoomBedsModal({ open, count, numbers, initial, mixed, onClose, onSubmit }) {
  const [values, setValues] = useState(initial ?? {});
  const [error, setError] = useState(null);
  const [serverError, setServerError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValues(initial ?? {});
    setError(null);
    setServerError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (k, v) => setValues((p) => ({ ...p, [k]: v == null ? '' : String(v) }));

  const handleSubmit = async (ev) => {
    ev.preventDefault();
    const err = validateBeds(values);
    setError(err);
    if (err) return;
    setBusy(true);
    setServerError(null);
    try {
      const payload = {};
      for (const [key] of ROOM_BEDS) payload[key] = Number(values[key]);
      await onSubmit(payload);
      onClose?.();
    } catch (e) {
      const msg = e?.response?.data?.message || e?.message || 'Не удалось сохранить';
      setServerError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setBusy(false);
    }
  };

  const shown = (numbers ?? []).slice(0, 12);
  const rest = Math.max(0, (numbers?.length ?? 0) - shown.length);
  const countText =
    count === 1 ? 'Выбран 1 номер' : `Выбрано ${count} ${plural(count, 'номер', 'номера', 'номеров')}`;

  return (
    <Modal
      open={open}
      title="Кровати"
      width="md"
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <button type="button" className={formClasses.btnSecondary} onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button type="submit" form="room-beds-form" className={formClasses.btnPrimary} disabled={busy}>
            {busy ? 'Применяем…' : 'Применить'}
          </button>
        </>
      }
    >
      <form id="room-beds-form" onSubmit={handleSubmit} noValidate>
        {serverError && <div className={formClasses.alert}>{serverError}</div>}
        <div className={classes.summary}>
          <span className={classes.summaryIcon}><SummaryIcon /></span>
          <div className={classes.summaryText}>
            <div className={classes.summaryTitle}>{countText}</div>
            {numbers?.length > 0 && (
              <div className={classes.numbers}>
                {shown.map((n) => (
                  <span key={n} className={classes.numberChip}>№{n}</span>
                ))}
                {rest > 0 && <span className={classes.more}>и ещё {rest}</span>}
              </div>
            )}
          </div>
        </div>

        {mixed && (
          <div className={classes.warning}>
            <WarningIcon />
            <span>У выбранных номеров сейчас разные кровати — проверьте значения, они станут одинаковыми у всех.</span>
          </div>
        )}

        <p className={classes.caption}>
          Одинаковые значения применятся сразу ко всем выбранным номерам.
        </p>

        <div className={classes.grid}>
          {ROOM_BEDS.map(([k, label]) => (
            <label key={k} className={classes.card}>
              <span className={classes.cardHead}>
                <span className={classes.cardIcon}>{BED_ICONS[k]}</span>
                <span className={classes.cardLabel}>{label}</span>
              </span>
              <NumberInput
                decimal={false}
                className={classes.input}
                min={0}
                max={20}
                value={values[k]}
                onChange={(v) => set(k, v)}
                aria-invalid={error ? 'true' : 'false'}
              />
            </label>
          ))}
        </div>

        {error && (
          <div className={classes.error}>
            <WarningIcon />
            <span>{error}</span>
          </div>
        )}
      </form>
    </Modal>
  );
}
