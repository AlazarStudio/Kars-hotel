/* Массовая правка кроватей (17.12.2026, запрос заказчицы).
 * Чистые функции: какие кровати у номера, одинаковы ли они у выбранных,
 * проверка значений и текст итога. UI — RoomBedsModal.jsx. */

import { numberList, plural } from './room-range.js';

export const ROOM_BEDS = [
  ['singleBeds', 'Односпальных'],
  ['doubleBeds', 'Двуспальных'],
  ['sofas', 'Диванов'],
  ['extraBeds', 'Доп. кроватей'],
];

export const EMPTY_BEDS = { singleBeds: 0, doubleBeds: 1, sofas: 0, extraBeds: 0 };

/** Кровати номера числами; старые записи без чисел считаем как 0/1. */
export function bedsOf(room) {
  return {
    singleBeds: Number(room?.singleBeds ?? 0) || 0,
    doubleBeds: Number(room?.doubleBeds ?? 0) || 0,
    sofas: Number(room?.sofas ?? 0) || 0,
    extraBeds: Number(room?.extraBeds ?? 0) || 0,
  };
}

/** Что подставить в окно правки: общие значения или первого номера + mixed. */
export function commonBeds(rooms) {
  if (!rooms?.length) return { values: { ...EMPTY_BEDS }, mixed: false };
  const values = bedsOf(rooms[0]);
  const mixed = rooms.some((r) => ROOM_BEDS.some(([key]) => bedsOf(r)[key] !== values[key]));
  return { values: { ...values }, mixed };
}

/** Проверка как в RoomFormModal: целые 0..20 и хотя бы одно спальное место. */
export function validateBeds(values) {
  const nums = ROOM_BEDS.map(([key]) => Number(values?.[key]));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 20)) return 'Целое число от 0 до 20';
  if (nums[0] + nums[1] + nums[2] === 0) return 'Укажите хотя бы одну кровать или диван';
  return null;
}

/** Текст после применения: сколько обновлено, что пропущено. */
export function bedsNotice(result) {
  const updated = result?.updated?.length ?? 0;
  const parts = [];
  parts.push(
    updated > 0
      ? `Кровати обновлены у ${updated} ${plural(updated, 'номера', 'номеров', 'номеров')}`
      : 'Номера не изменены',
  );
  if (result?.skippedArchived?.length) {
    parts.push(`В архиве пропущены: ${numberList(result.skippedArchived.map((r) => r.number))}`);
  }
  if (result?.notFound?.length) {
    parts.push(`Не найдены: ${result.notFound.length}`);
  }
  return parts.join('. ');
}
