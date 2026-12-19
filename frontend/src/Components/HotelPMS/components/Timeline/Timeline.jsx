import SectionToolbar from '../SectionToolbar';
import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import {
  addDays, subDays, startOfMonth, getDate, getMonth, getYear, setMonth, setYear,
  differenceInDays, parseISO, format, isSameDay, getDay,
} from 'date-fns';
import { ru } from 'date-fns/locale';
import classes from './Timeline.module.css';
import { DAY_WIDTH, LEFT_PANEL_WIDTH, BOOKING_STATUS, HK_STATUS } from '../../constants';
import BookingForm from './BookingForm';
import { stayRows } from './stayTimes';
import { PARTNER_HOLD_CONFIG } from '../../shared/status-config';
import { reservationErrorText } from '../../shared/reservation-errors';
import { useTimeline } from '../../../../hooks/useTimeline';
import { createReservation, updateReservation, swapReservations } from '../../../../api/reservations';
import { bookingMatches, matchRooms, roomsWithHits } from './timeline-search.js';

const TODAY = new Date();
TODAY.setHours(0, 0, 0, 0);

function Timeline({ multiPlaceEnabled = true }) {
  const [viewStart, setViewStart] = useState(subDays(TODAY, 7));
  const [daysCount, setDaysCount] = useState(30);

  // ── Real API data ─────────────────────────────────────────────────────────
  const { data: apiData, loading: apiLoading, error: apiError, reload } = useTimeline(viewStart, daysCount);

  const rooms      = apiData?.rooms      ?? [];
  const categories = apiData?.categories ?? [];
  const [bookings, setBookings] = useState([]);

  useEffect(() => {
    if (apiData?.bookings) setBookings(apiData.bookings);
    if (apiData?.rooms && !initialExpandDone.current) {
      initialExpandDone.current = true;
      if (multiPlaceEnabled) {
        const multiIds = apiData.rooms.filter(r => (r.capacity ?? 1) > 1).map(r => r.id);
        if (multiIds.length > 0) setExpandedRooms(new Set(multiIds));
      }
    }
  }, [apiData, multiPlaceEnabled]);

  const [expandedRooms, setExpandedRooms] = useState(new Set());
  const initialExpandDone = useRef(false);
  const toggleExpand = useCallback((roomId) => {
    setExpandedRooms(prev => {
      const next = new Set(prev);
      if (next.has(roomId)) next.delete(roomId); else next.add(roomId);
      return next;
    });
  }, []);


  const [search, setSearch] = useState('');
  /* А3 · режим «Резерв»: показать только номера, которые держатся за
   * партнёром по договору. Не отдельный экран, а фильтр той же шахматки —
   * администратор смотрит на ту же сетку и те же брони, просто суженные.
   * Второй экран означал бы вторую правду о занятости номеров. */
  const [holdOnly, setHoldOnly] = useState(false);
  const [tooltip, setTooltip] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState(null);
  const [showMonthPicker, setShowMonthPicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(getYear(TODAY));

  // Pending drag: waiting for user confirmation before API call
  const [pendingDrag, setPendingDrag] = useState(null);
  const [dragSaving, setDragSaving] = useState(false);
  const [dragError, setDragError] = useState(null);
  const [formError, setFormError] = useState(null);

  const [dayWidth, setDayWidth] = useState(DAY_WIDTH);
  const dayWidthRef = useRef(DAY_WIDTH);

  const dragRef = useRef(null);
  // Set to true when mouseup finalises a real drag (prevents subsequent click from opening form)
  const dragMovedRef = useRef(false);
  const [dragBookingId, setDragBookingId] = useState(null);
  const [ghostBooking, setGhostBooking] = useState(null);
  const [selection, setSelection] = useState(null);

  const containerRef = useRef(null);
  const hoveredRoomRef = useRef(null);
  // Tracks { roomId, placeNumber } when cursor is over an expanded place sub-row, else null
  const hoveredPlaceRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) {
        const effectiveDays = Math.min(daysCount, 30);
        const computed = Math.max(DAY_WIDTH, (w - LEFT_PANEL_WIDTH) / effectiveDays);
        dayWidthRef.current = computed;
        setDayWidth(computed);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [daysCount]);

  const days = useMemo(() => (
    Array.from({ length: daysCount }, (_, i) => addDays(viewStart, i))
  ), [viewStart, daysCount]);

  const gridWidth = LEFT_PANEL_WIDTH + daysCount * dayWidth;

  const availByDay = useMemo(() => {
    return days.map(day => {
      let free = 0;
      for (const room of rooms) {
        const effectiveCap = multiPlaceEnabled ? (room.capacity ?? 1) : 1;
        const occupiedPlaces = new Set(
          bookings.filter(b => {
            if (b.roomId !== room.id) return false;
            if (b.status === 'cancelled' || b.status === 'no_show') return false;
            const ci = parseISO(b.checkIn);
            const co = parseISO(b.checkOut);
            return day >= ci && day < co;
          }).map(b => multiPlaceEnabled ? b.placeNumber : 1)
        );
        free += effectiveCap - occupiedPlaces.size;
      }
      return free;
    });
  }, [days, bookings, rooms, multiPlaceEnabled]);

  // Поиск сужает шахматку, а не только брони — правило в timeline-search.js.
  const query = search.trim().toLowerCase();
  const matchedRoomIds = useMemo(
    () => matchRooms(query, apiData?.rooms ?? [], apiData?.categories ?? []),
    [query, apiData],
  );

  const visibleBookings = useMemo(() => {
    const end = addDays(viewStart, daysCount);
    return bookings.filter(b => {
      // Cancelled / no-show bookings are never shown on the chessboard —
      // they live only in the "Отменённые" list. Checked-out (archived) ones
      // stay visible but are rendered semi-transparent (see renderBooking).
      if (b.status === 'cancelled' || b.status === 'no_show') return false;
      if (query && !bookingMatches(query, b, matchedRoomIds)) return false;
      const ci = parseISO(b.checkIn);
      const co = parseISO(b.checkOut);
      return co > viewStart && ci < end;
    });
  }, [bookings, viewStart, daysCount, query, matchedRoomIds]);

  // Строки при поиске: найденные номера и номера, где есть бронь найденного гостя.
  const roomsWithHit = useMemo(() => roomsWithHits(matchedRoomIds, visibleBookings), [matchedRoomIds, visibleBookings]);

  // ── Geometry helpers ──────────────────────────────────────────
  const getBookingLeft = useCallback((checkIn) => {
    const d = differenceInDays(parseISO(checkIn), viewStart);
    return d * dayWidthRef.current;
  }, [viewStart]);

  const getBookingWidth = useCallback((checkIn, checkOut) => {
    const dw = dayWidthRef.current;
    return Math.max(dw, differenceInDays(parseISO(checkOut), parseISO(checkIn)) * dw) - 2;
  }, []);

  const getDayFromClientX = useCallback((clientX) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const scrollLeft = containerRef.current.scrollLeft;
    const x = clientX - rect.left + scrollLeft - LEFT_PANEL_WIDTH;
    return Math.floor(x / dayWidthRef.current);
  }, []);

  const dayToDate = useCallback((dayIndex) => (
    format(addDays(viewStart, dayIndex), 'yyyy-MM-dd')
  ), [viewStart]);

  // ── Mouse handlers ────────────────────────────────────────────
  const handleBookingMouseDown = useCallback((e, booking, type) => {
    e.stopPropagation();
    e.preventDefault();
    dragMovedRef.current = false;
    setTooltip(null);
    const dayIndex = getDayFromClientX(e.clientX);
    dragRef.current = {
      type,
      booking: { ...booking },
      startX: e.clientX,
      startDayIndex: dayIndex,
      origCheckIn: booking.checkIn,
      origCheckOut: booking.checkOut,
      origRoomId: booking.roomId,
    };
    setDragBookingId(booking.id);
    setGhostBooking({ ...booking });
  }, [getDayFromClientX]);

  const handleGridMouseDown = useCallback((e, roomId, dayIndex) => {
    e.preventDefault();
    const dw = dayWidthRef.current;
    dragRef.current = { type: 'create', roomId, startDayIndex: dayIndex, endDayIndex: dayIndex };
    setSelection({ roomId, left: dayIndex * dw, width: dw });
  }, []);

  const handleMouseMove = useCallback((e) => {
    const drag = dragRef.current;
    if (!drag) return;

    const curDayIndex = getDayFromClientX(e.clientX);
    const targetRoomId = hoveredRoomRef.current;

    if (drag.type === 'create') {
      const dw = dayWidthRef.current;
      drag.endDayIndex = curDayIndex;
      const startD = Math.min(drag.startDayIndex, drag.endDayIndex);
      const endD   = Math.max(drag.startDayIndex, drag.endDayIndex) + 1;
      setSelection({
        roomId: drag.roomId,
        left: startD * dw,
        width: (endD - startD) * dw,
      });
      return;
    }

    if (drag.type === 'move') {
      const delta = curDayIndex - drag.startDayIndex;
      const hoveredPlace = hoveredPlaceRef.current;
      const targetPlace = hoveredPlace?.roomId === (targetRoomId || drag.origRoomId)
        ? hoveredPlace.placeNumber
        : drag.booking.placeNumber;

      if (delta !== 0 || (targetRoomId && targetRoomId !== drag.origRoomId) || targetPlace !== drag.booking.placeNumber) {
        dragMovedRef.current = true;
      }
      const newCI = format(addDays(parseISO(drag.origCheckIn), delta), 'yyyy-MM-dd');
      const newCO = format(addDays(parseISO(drag.origCheckOut), delta), 'yyyy-MM-dd');
      setGhostBooking(prev => ({
        ...prev,
        checkIn: newCI,
        checkOut: newCO,
        roomId: targetRoomId || drag.origRoomId,
        placeNumber: targetPlace,
      }));
      return;
    }

    if (drag.type === 'resize-right') {
      const delta = curDayIndex - drag.startDayIndex;
      const newCO = format(addDays(parseISO(drag.origCheckOut), delta), 'yyyy-MM-dd');
      if (newCO > drag.origCheckIn) {
        if (delta !== 0) dragMovedRef.current = true;
        setGhostBooking(prev => ({ ...prev, checkOut: newCO }));
      }
      return;
    }

    if (drag.type === 'resize-left') {
      const delta = curDayIndex - drag.startDayIndex;
      const newCI = format(addDays(parseISO(drag.origCheckIn), delta), 'yyyy-MM-dd');
      if (newCI < drag.origCheckOut) {
        if (delta !== 0) dragMovedRef.current = true;
        setGhostBooking(prev => ({ ...prev, checkIn: newCI }));
      }
    }
  }, [getDayFromClientX]);

  const handleMouseUp = useCallback((e) => {
    const drag = dragRef.current;
    dragRef.current = null;

    if (!drag) return;

    if (drag.type === 'create') {
      const startD = Math.min(drag.startDayIndex, drag.endDayIndex);
      const endD   = Math.max(drag.startDayIndex, drag.endDayIndex) + 1;
      setSelection(null);
      setFormData({
        roomId: drag.roomId,
        checkIn: dayToDate(startD),
        checkOut: dayToDate(endD),
        adults: 1,
        children: 0,
        status: 'confirmed',
        source: 'direct',
      });
      setShowForm(true);
      return;
    }

    const ghost = ghostBooking;
    setDragBookingId(null);
    setGhostBooking(null);

    if (!ghost) return;

    // Determine what changed
    const targetRoomId = hoveredRoomRef.current || drag.origRoomId;
    const newCheckIn  = drag.type === 'resize-right' ? drag.origCheckIn : ghost.checkIn;
    const newCheckOut = drag.type === 'resize-left'  ? drag.origCheckOut : ghost.checkOut;
    const newRoomId   = drag.type === 'move' ? targetRoomId : drag.origRoomId;
    const newPlaceNumber = drag.type === 'move' ? (ghost.placeNumber ?? drag.booking.placeNumber) : drag.booking.placeNumber;

    // Check if the target place is occupied by another booking
    let effectivePlaceNumber = newPlaceNumber;
    let swapBooking = null;

    if (drag.type === 'move') {
      const targetRoom = rooms.find(r => r.id === newRoomId);
      const capacity   = targetRoom?.capacity ?? 1;

      // Bookings that occupy any place in the target room for the dragged date range
      const overlapping = bookings.filter(b => {
        if (b.id === drag.booking.id) return false;
        if (b.roomId !== newRoomId) return false;
        if (b.status === 'cancelled' || b.status === 'no_show') return false;
        return b.checkIn < newCheckOut && b.checkOut > newCheckIn;
      });

      const targetOccupant = overlapping.find(b => b.placeNumber === newPlaceNumber) ?? null;

      if (targetOccupant) {
        // Target place is taken — look for a free place in this room.
        // When staying in the same room, skip the booking's own current place
        // (it's vacating it, so redirecting back would be a no-op).
        const takenPlaces = new Set(overlapping.map(b => b.placeNumber));
        let freePlace = null;
        for (let p = 1; p <= capacity; p++) {
          const isOwnPlace = newRoomId === drag.origRoomId && p === drag.booking.placeNumber;
          if (!takenPlaces.has(p) && !isOwnPlace) { freePlace = p; break; }
        }

        if (freePlace !== null) {
          // Silently redirect to the free place — no swap needed
          effectivePlaceNumber = freePlace;
        } else if (newRoomId === drag.origRoomId && newPlaceNumber !== drag.booking.placeNumber) {
          // Same room, all places occupied — offer a swap
          swapBooking = targetOccupant;
        }
        // else: different room, all places occupied → backend will reject with 409
      }
    }

    // If nothing actually changed after place-conflict resolution — skip dialog
    const unchanged =
      newCheckIn           === drag.origCheckIn  &&
      newCheckOut          === drag.origCheckOut &&
      newRoomId            === drag.origRoomId   &&
      effectivePlaceNumber === drag.booking.placeNumber;

    if (unchanged) return;

    // Show confirmation dialog (booking stays at original position until confirmed)
    setPendingDrag({
      booking: drag.booking,
      newCheckIn,
      newCheckOut,
      newRoomId,
      newPlaceNumber: effectivePlaceNumber,
      swapBooking,
      type: drag.type,
    });
  }, [ghostBooking, dayToDate]);

  useEffect(() => {
    const onMove = (e) => handleMouseMove(e);
    const onUp   = (e) => handleMouseUp(e);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  // ── Confirm drag ──────────────────────────────────────────────
  const confirmDrag = useCallback(async () => {
    if (!pendingDrag) return;
    setDragSaving(true);
    setDragError(null);
    try {
      const { booking, newRoomId, newCheckIn, newCheckOut, newPlaceNumber, swapBooking } = pendingDrag;

      if (swapBooking) {
        // Atomic place swap
        await swapReservations(booking.id, booking.version, swapBooking.id, swapBooking.version);
      } else {
        await updateReservation(booking.id, {
          version:     booking.version,
          roomId:      newRoomId      !== booking.roomId      ? newRoomId      : undefined,
          checkIn:     newCheckIn     !== booking.checkIn     ? newCheckIn     : undefined,
          checkOut:    newCheckOut    !== booking.checkOut    ? newCheckOut    : undefined,
          placeNumber: newPlaceNumber !== booking.placeNumber ? newPlaceNumber : undefined,
        });
      }
      await reload();
      setPendingDrag(null);
    } catch (err) {
      setDragError(reservationErrorText(err, 'Ошибка сохранения'));
    } finally {
      setDragSaving(false);
    }
  }, [pendingDrag, reload]);

  const cancelDrag = useCallback(() => {
    setPendingDrag(null);
    setDragError(null);
  }, []);

  // ── Form handlers ─────────────────────────────────────────────
  const handleFormSave = useCallback(async (data) => {
    setFormError(null);
    try {
      if (data.id) {
        await updateReservation(data.id, {
          version:    data.version,
          guestName:  data.guestName,
          phone:      data.phone  || undefined,
          email:      data.email  || undefined,
          roomId:     data.roomId,
          checkIn:    data.checkIn,
          checkOut:   data.checkOut,
          adults:     data.adults,
          children:   data.children ?? 0,
          status:     data.status,
          source:     data.source  || 'DIRECT',
          notes:      data.notes   || undefined,
          totalPrice: data.totalPrice,
        });
      } else {
        await createReservation({
          roomId:     data.roomId,
          guestName:  data.guestName,
          phone:      data.phone  || undefined,
          checkIn:    data.checkIn,
          checkOut:   data.checkOut,
          adults:     data.adults,
          children:   data.children ?? 0,
          status:     data.status  || 'CONFIRMED',
          source:     data.source  || 'DIRECT',
          notes:      data.notes   || undefined,
          totalPrice: data.totalPrice,
          ratePlanId: data.ratePlanId || undefined,
        });
      }
      await reload();
      setShowForm(false);
      setFormData(null);
    } catch (err) {
      setFormError(reservationErrorText(err, 'Ошибка сохранения'));
    }
  }, [reload]);

  const openEditForm = useCallback((booking) => {
    // Prevent click that fires right after mouseup from opening the form
    if (dragRef.current || dragMovedRef.current) {
      dragMovedRef.current = false;
      return;
    }
    setFormError(null);
    setFormData({ ...booking });
    setShowForm(true);
  }, []);

  // ── Navigation ────────────────────────────────────────────────
  const goToday = () => setViewStart(subDays(TODAY, 7));
  const navStep = daysCount === 14 ? 7 : 14;
  const prevPeriod = () => setViewStart(v => subDays(v, navStep));
  const nextPeriod = () => setViewStart(v => addDays(v, navStep));

  const isDragging = !!dragRef.current || dragBookingId != null;

  const isWeekend = (date) => { const d = getDay(date); return d === 0 || d === 6; };
  const isToday   = (date) => isSameDay(date, TODAY);

  // ── Render booking block ──────────────────────────────────────
  const renderBooking = useCallback((b, isGhost = false, topOverride = null, heightOverride = null, hideText = false) => {
    const dw = dayWidthRef.current;
    const rawLeft  = differenceInDays(parseISO(b.checkIn),  viewStart) * dw;
    const rawRight = differenceInDays(parseISO(b.checkOut), viewStart) * dw;

    const clampedLeft  = Math.max(0, rawLeft);
    const clampedRight = Math.min(daysCount * dw, rawRight);

    if (clampedRight - clampedLeft <= 0) return null;

    const left  = clampedLeft;
    const width = Math.max(6, clampedRight - clampedLeft - 2);

    const cfg    = BOOKING_STATUS[b.status] || BOOKING_STATUS.new;
    const nights = differenceInDays(parseISO(b.checkOut), parseISO(b.checkIn));
    const isBeingDragged = b.id === dragBookingId && !isGhost;
    // Completed stays are archived: shown faded and view-only (no drag/resize).
    const isArchived = b.status === 'checked_out' && !isGhost;
    const interactive = !isGhost && !isArchived;

    return (
      <div
        key={isGhost ? `ghost-${b.id}` : b.id}
        className={`${classes.bookingBlock} ${isBeingDragged ? classes.isDragging : ''} ${isGhost ? classes.isGhost : ''} ${isArchived ? classes.isArchived : ''}`}
        style={{
          left, width, background: cfg.color,
          ...(topOverride !== null ? { top: topOverride } : {}),
          ...(heightOverride !== null ? { height: heightOverride } : {}),
        }}
        onMouseDown={interactive ? (e) => handleBookingMouseDown(e, b, 'move') : undefined}
        onClick={!isGhost ? (e) => { e.stopPropagation(); openEditForm(b); } : undefined}
        onMouseEnter={!isGhost ? (e) => {
          if (isDragging) return;
          setTooltip({ booking: b, x: e.clientX, y: e.clientY });
        } : undefined}
        onMouseMove={!isGhost ? (e) => {
          if (isDragging) return;
          setTooltip(prev => prev ? { ...prev, x: e.clientX, y: e.clientY } : null);
        } : undefined}
        onMouseLeave={!isGhost ? () => setTooltip(null) : undefined}
      >
        {interactive && (
          <div
            className={`${classes.resizeHandle} ${classes.resizeHandleLeft}`}
            onMouseDown={(e) => { e.stopPropagation(); handleBookingMouseDown(e, b, 'resize-left'); }}
          />
        )}
        {!hideText && (
          <div className={classes.bookingInner}>
            <div className={classes.bookingText}>
              {b.upgradeWish && <div title="Хочет номер выше" style={{ fontSize: 9, fontWeight: 700 }}>выше</div>}<div className={classes.bookingGuestName}>{b.guestName.split(' ')[0]} {b.guestName.split(' ')[1]?.[0]}.</div>
              <div className={classes.bookingNights}>{nights} н.</div>
            </div>
          </div>
        )}
        {interactive && (
          <div
            className={`${classes.resizeHandle} ${classes.resizeHandleRight}`}
            onMouseDown={(e) => { e.stopPropagation(); handleBookingMouseDown(e, b, 'resize-right'); }}
          />
        )}
      </div>
    );
  }, [viewStart, daysCount, handleBookingMouseDown, openEditForm, dragBookingId, isDragging]);

  // ── Main render ───────────────────────────────────────────────
  if (apiError) {
    return (
      <div className={classes.root} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#EF4444', padding: 48 }}>
        Ошибка загрузки шахматки: {apiError}
      </div>
    );
  }

  return (
    <div className={classes.root}>
      {apiLoading && (
        <div style={{ position: 'absolute', top: 8, right: 16, fontSize: 12, color: '#6B7280', zIndex: 10 }}>
          Загрузка...
        </div>
      )}

      <SectionToolbar>
        <div className={classes.monthNav}>
          <button className={classes.navBtn} aria-label="Предыдущий период" onClick={prevPeriod}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <div className={classes.monthLabelWrap}>
            <button
              className={classes.monthLabel}
              onClick={() => { setPickerYear(getYear(viewStart)); setShowMonthPicker(v => !v); }}
            >
              {(() => {
                const viewEnd = addDays(viewStart, daysCount - 1);
                const startLabel = format(viewStart, 'LLLL', { locale: ru }).replace(/^\w/, c => c.toUpperCase());
                if (getMonth(viewEnd) !== getMonth(viewStart)) {
                  return `${startLabel} – ${format(viewEnd, 'LLLL', { locale: ru })} ${format(viewEnd, 'yyyy')}`;
                }
                return `${startLabel} ${format(viewStart, 'yyyy')}`;
              })()}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 4 }}>
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
            {showMonthPicker && (
              <MonthPicker
                year={pickerYear}
                onYearChange={setPickerYear}
                onSelect={(year, month) => {
                  setViewStart(startOfMonth(setMonth(setYear(new Date(), year), month)));
                  setShowMonthPicker(false);
                }}
                onClose={() => setShowMonthPicker(false)}
              />
            )}
          </div>
          <button className={classes.navBtn} aria-label="Следующий период" onClick={nextPeriod}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
        <button className={classes.todayBtn} onClick={goToday}>Сегодня</button>
        <div className={classes.daysToggle}>
          {[14, 30].map(n => (
            <button
              key={n}
              className={`${classes.daysToggleBtn} ${daysCount === n ? classes.active : ''}`}
              onClick={() => setDaysCount(n)}
            >{n} дн</button>
          ))}
        </div>
        <button type="button" className={classes.headerCreate} onClick={() => {
          setFormError(null);
          setFormData({ adults: 1, children: 0, status: 'confirmed', source: 'direct' });
          setShowForm(true);
        }}>+ Бронирование</button>
      </SectionToolbar>

      {/* Controls */}
      <div className={classes.controls}>
        <input
          className={classes.searchInput}
          placeholder="Поиск: гость, номер или адрес..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        {/* А3 · режим «Резерв» — фильтр той же сетки, а не отдельный экран. */}
        <button
          type="button"
          className={`${classes.daysToggleBtn} ${holdOnly ? classes.active : ''}`}
          onClick={() => setHoldOnly(v => !v)}
          title="Показать только номера, которые держим за партнёром по договору"
        >
          Резерв
        </button>
        <div className={classes.legend}>
          {Object.entries(BOOKING_STATUS).map(([key, cfg]) => (
            <div key={key} className={classes.legendItem}>
              <div className={classes.legendDot} style={{ background: cfg.color }} />
              {cfg.label}
            </div>
          ))}
        </div>
      </div>

      {/* Timeline grid */}
      <div
        ref={containerRef}
        className={`${classes.timelineWrapper} ${isDragging ? classes.dragging : ''}`}
        onMouseLeave={() => { if (!dragRef.current) setTooltip(null); }}
      >
        <div className={classes.timelineInner} style={{ width: gridWidth, minWidth: gridWidth }}>
          {/* Sticky date header */}
          <div className={classes.stickyHeader}>
            <div className={classes.headerCorner}>
              <span className={classes.headerCornerLabel}>Номер</span>
            </div>
            <div className={classes.datesRow}>
              {days.map((day, i) => (
                <div
                  key={i}
                  className={`${classes.dayCell} ${isWeekend(day) ? classes.isWeekend : ''} ${isToday(day) ? classes.isToday : ''}`}
                  style={{ width: dayWidth }}
                >
                  <div className={classes.dayName}>{format(day, 'EE', { locale: ru })}</div>
                  <div className={classes.dayNum}>{format(day, 'd')}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Availability row */}
          <div className={classes.availRow}>
            <div className={classes.availCorner}>Своб.</div>
            <div style={{ display: 'flex' }}>
              {availByDay.map((count, i) => (
                <div
                  key={i}
                  className={classes.availCell}
                  style={{ width: dayWidth, color: count === 0 ? '#EF5350' : count <= 2 ? '#FB8C00' : '#43A047' }}
                >
                  {count}
                </div>
              ))}
            </div>
          </div>

          {/* Category groups */}
          {categories.map(cat => {
            const catRooms = rooms
              .filter(r => r.categoryId === cat.id)
              .filter(r => !holdOnly || (r.partnerHold && r.partnerHold !== 'NONE'))
              .filter(r => !roomsWithHit || roomsWithHit.has(r.id))
              .slice().sort((a, b) => (a.capacity ?? 1) - (b.capacity ?? 1));
            // В режиме «Резерв» категории без договорных номеров не показываем:
            // пустой заголовок категории — это шум, а не информация.
            if ((holdOnly || roomsWithHit) && catRooms.length === 0) return null;
            return (
              <div key={cat.id} className={classes.categoryGroup}>
                <div className={classes.categoryHeader} style={{ width: gridWidth }}>
                  <div className={classes.categoryLabel}>
                    <span className={classes.categoryName}>{cat.name}</span>
                    {/* Только число номеров: цена категории в шахматке не нужна (30.10.2026). */}
                    <span className={classes.categoryMeta}>{catRooms.length} ном.</span>
                  </div>
                  <div className={classes.categoryBgCells}>
                    {days.map((_, i) => <div key={i} className={classes.categoryBgCell} style={{ width: dayWidth }} />)}
                  </div>
                </div>

                {catRooms.map(room => {
                  const roomBookings = visibleBookings.filter(b => b.roomId === room.id);
                  const hkCfg = HK_STATUS[room.hk] || HK_STATUS.clean;
                  const cap = room.capacity ?? 1;
                  const isMulti = multiPlaceEnabled && cap > 1;
                  const isExpanded = isMulti && expandedRooms.has(room.id);

                  // Collapsed multi-place: stack bookings vertically by place number
                  const placeH = Math.floor((46 - (cap - 1) * 2) / cap);
                  const topForPlace = (placeN) => 3 + (placeN - 1) * (placeH + 2);

                  const renderCells = (targetRoomId) => days.map((day, di) => (
                    <div
                      key={di}
                      className={`${classes.gridCell} ${isWeekend(day) ? classes.isWeekend : ''} ${isToday(day) ? classes.isToday : ''}`}
                      style={{ width: dayWidth }}
                      onMouseDown={(e) => handleGridMouseDown(e, targetRoomId, di)}
                    />
                  ));

                  return (
                    <React.Fragment key={room.id}>
                      {/* ── Main room row ── */}
                      <div
                        className={`${classes.roomRow} ${isExpanded ? classes.roomRowExpanded : ''}`}
                        style={{ width: gridWidth }}
                        onMouseEnter={() => { hoveredRoomRef.current = room.id; hoveredPlaceRef.current = null; }}
                      >
                        <div className={classes.roomLabel}>
                          {isMulti && (
                            <button
                              className={classes.expandBtn}
                              onClick={() => toggleExpand(room.id)}
                              title={isExpanded ? 'Свернуть' : 'Развернуть места'}
                            >
                              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                                {isExpanded
                                  ? <polyline points="18 15 12 9 6 15" />
                                  : <polyline points="6 9 12 15 18 9" />}
                              </svg>
                            </button>
                          )}
                          <div className={classes.roomNumber} title={`№${room.number} · ${cat.name}`}>
                            №{room.number}
                          </div>
                          {/* Пометка видна ВСЕГДА, не только в режиме «Резерв»:
                              администратор селит из обычной шахматки, и узнать
                              о договорённости он должен там же. */}
                          {room.partnerHold && room.partnerHold !== 'NONE' && (
                            <span
                              className={classes.holdBadge}
                              style={{
                                background: PARTNER_HOLD_CONFIG[room.partnerHold]?.bg,
                                color: PARTNER_HOLD_CONFIG[room.partnerHold]?.color,
                              }}
                              title={PARTNER_HOLD_CONFIG[room.partnerHold]?.hint}
                            >
                              {PARTNER_HOLD_CONFIG[room.partnerHold]?.short}
                            </span>
                          )}
                          {isMulti && (
                            <span className={classes.capacityBadge}>{cap}м</span>
                          )}
                          <div className={classes.hkDotWrap}>
                            <div className={classes.hkDot} style={{ background: hkCfg.color }} />
                            <div className={classes.hkDotTooltip}>{hkCfg.label}</div>
                          </div>
                        </div>

                        {!isExpanded ? (
                          <div className={classes.roomCells}>
                            {renderCells(room.id)}

                            {roomBookings.map(b => isMulti
                              ? renderBooking(b, false, topForPlace(b.placeNumber), placeH, true)
                              : renderBooking(b)
                            )}

                            {ghostBooking && ghostBooking.roomId === room.id && dragBookingId &&
                              renderBooking({ ...ghostBooking, id: ghostBooking.id }, true)
                            }

                            {selection && selection.roomId === room.id && (
                              <div className={classes.selectionRect} style={{ left: selection.left, width: selection.width }} />
                            )}
                          </div>
                        ) : (
                          /* Expanded header — just background cells, no interactions */
                          <div className={classes.roomCells}>
                            {days.map((_, di) => (
                              <div key={di} className={classes.gridCellHeader} style={{ width: dayWidth }} />
                            ))}
                          </div>
                        )}
                      </div>

                      {/* ── Place sub-rows (expanded only) ── */}
                      {isExpanded && Array.from({ length: cap }, (_, i) => i + 1).map(place => {
                        const placeBookings = roomBookings.filter(b => b.placeNumber === place);
                        return (
                          <div
                            key={place}
                            className={classes.placeRow}
                            style={{ width: gridWidth }}
                            onMouseEnter={() => { hoveredRoomRef.current = room.id; hoveredPlaceRef.current = { roomId: room.id, placeNumber: place }; }}
                          >
                            <div className={classes.placeLabel}>Место {place}</div>
                            <div className={classes.roomCells}>
                              {renderCells(room.id)}

                              {placeBookings.map(b => renderBooking(b))}

                              {ghostBooking && ghostBooking.roomId === room.id &&
                               ghostBooking.placeNumber === place && dragBookingId &&
                                renderBooking({ ...ghostBooking, id: ghostBooking.id }, true)
                              }

                              {selection && selection.roomId === room.id && (
                                <div className={classes.selectionRect} style={{ left: selection.left, width: selection.width }} />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Tooltip */}
      {tooltip && !isDragging && (
        <Tooltip booking={tooltip.booking} x={tooltip.x} y={tooltip.y} rooms={rooms} multiPlaceEnabled={multiPlaceEnabled} />
      )}

      {/* Drag confirmation dialog */}
      {pendingDrag && (
        <DragConfirmDialog
          pending={pendingDrag}
          rooms={rooms}
          saving={dragSaving}
          error={dragError}
          onConfirm={confirmDrag}
          onCancel={cancelDrag}
        />
      )}

      {/* Booking form modal */}
      {showForm && formData && (
        <BookingForm
          booking={formData}
          rooms={rooms}
          categories={categories}
          bookings={bookings}
          onSave={handleFormSave}
          onCancelled={reload}
          onChanged={reload}
          onClose={() => { setShowForm(false); setFormData(null); setFormError(null); }}
          savingError={formError}
        />
      )}
    </div>
  );
}

// ── Drag confirmation dialog ──────────────────────────────────────────────────

function DragConfirmDialog({ pending, rooms, saving, error, onConfirm, onCancel }) {
  const { booking, newCheckIn, newCheckOut, newRoomId, newPlaceNumber, swapBooking } = pending;

  const oldRoom = rooms.find(r => r.id === booking.roomId);
  const newRoom = rooms.find(r => r.id === newRoomId);

  const fmtDate = (d) => format(parseISO(d), 'd MMM yyyy', { locale: ru });

  const roomChanged  = newRoomId      !== booking.roomId;
  const datesChanged = newCheckIn     !== booking.checkIn || newCheckOut !== booking.checkOut;
  const placeChanged = newPlaceNumber !== booking.placeNumber;

  const room = oldRoom ?? newRoom;
  const isMultiPlace = (room?.capacity ?? 1) > 1;

  return (
    <div className={classes.modalOverlay} onClick={onCancel}>
      <div className={classes.modal} style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
        <div className={classes.modalHeader}>
          <div className={classes.modalTitle}>
            {swapBooking ? 'Поменять места?' : 'Подтвердить изменение'}
          </div>
          <button className={classes.modalClose} onClick={onCancel}>×</button>
        </div>
        <div className={classes.modalBody}>
          {swapBooking ? (
            /* ── Swap confirmation ── */
            <div style={{ fontSize: 14, lineHeight: 1.6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <div style={{ flex: 1, background: '#F0F4FA', borderRadius: 8, padding: '8px 12px' }}>
                  <div style={{ fontSize: 11, color: '#8896AB', marginBottom: 2 }}>Место {booking.placeNumber} → Место {newPlaceNumber}</div>
                  <div style={{ fontWeight: 700, color: '#1B2A47' }}>{booking.guestName}</div>
                </div>
                <div style={{ fontSize: 18, color: '#8896AB' }}>⇄</div>
                <div style={{ flex: 1, background: '#F0F4FA', borderRadius: 8, padding: '8px 12px' }}>
                  <div style={{ fontSize: 11, color: '#8896AB', marginBottom: 2 }}>Место {swapBooking.placeNumber} → Место {booking.placeNumber}</div>
                  <div style={{ fontWeight: 700, color: '#1B2A47' }}>{swapBooking.guestName}</div>
                </div>
              </div>
              <div style={{ fontSize: 12, color: '#8896AB' }}>
                Номер №{room?.number} · места будут обменяны
              </div>
            </div>
          ) : (
            /* ── Regular move/resize confirmation ── */
            <>
              <p style={{ margin: '0 0 12px', color: '#374151', fontWeight: 600 }}>
                {booking.guestName}
              </p>
              {datesChanged && (
                <div style={{ display: 'flex', gap: 12, marginBottom: 8, fontSize: 14 }}>
                  <div style={{ color: '#9CA3AF' }}>
                    <div style={{ fontSize: 11, marginBottom: 2 }}>Было</div>
                    <div>{fmtDate(booking.checkIn)} — {fmtDate(booking.checkOut)}</div>
                  </div>
                  <div style={{ color: '#374151', fontWeight: 500 }}>
                    <div style={{ fontSize: 11, marginBottom: 2 }}>Станет</div>
                    <div>{fmtDate(newCheckIn)} — {fmtDate(newCheckOut)}</div>
                  </div>
                </div>
              )}
              {roomChanged && (
                <div style={{ display: 'flex', gap: 12, fontSize: 14, marginBottom: 8 }}>
                  <div style={{ color: '#9CA3AF' }}>
                    <div style={{ fontSize: 11, marginBottom: 2 }}>Номер (было)</div>
                    <div>№{oldRoom?.number ?? '?'}</div>
                  </div>
                  <div style={{ color: '#374151', fontWeight: 500 }}>
                    <div style={{ fontSize: 11, marginBottom: 2 }}>Номер (станет)</div>
                    <div>№{newRoom?.number ?? '?'}</div>
                  </div>
                </div>
              )}
              {placeChanged && isMultiPlace && !roomChanged && (
                <div style={{ display: 'flex', gap: 12, fontSize: 14 }}>
                  <div style={{ color: '#9CA3AF' }}>
                    <div style={{ fontSize: 11, marginBottom: 2 }}>Место (было)</div>
                    <div>Место {booking.placeNumber}</div>
                  </div>
                  <div style={{ color: '#374151', fontWeight: 500 }}>
                    <div style={{ fontSize: 11, marginBottom: 2 }}>Место (станет)</div>
                    <div>Место {newPlaceNumber}</div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
        {error && (
          <div style={{ padding: '10px 24px', background: '#FEF2F2', color: '#DC2626', fontSize: 13, borderTop: '1px solid #FECACA' }}>
            {error}
          </div>
        )}
        <div className={classes.modalFooter}>
          <button className={classes.btnSecondary} onClick={onCancel} disabled={saving}>Отменить</button>
          <button className={classes.btnPrimary} onClick={onConfirm} disabled={saving}>
            {saving ? 'Сохранение...' : swapBooking ? 'Поменять местами' : 'Подтвердить'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Tooltip ───────────────────────────────────────────────────────────────────

function Tooltip({ booking, x, y, rooms, multiPlaceEnabled = true }) {
  const room = rooms.find(r => r.id === booking.roomId);
  const nights = differenceInDays(parseISO(booking.checkOut), parseISO(booking.checkIn));
  const cfg = BOOKING_STATUS[booking.status] || BOOKING_STATUS.new;

  // Прилёт, отъезд и рейс брони из Kars Avia — по строке на каждое известное.
  const stay = stayRows(booking);
  const height = 180 + 22 * stay.length;
  const style = {
    left: Math.min(x + 14, window.innerWidth - 300),
    top: y + 14,
  };
  if (y + 14 + height > window.innerHeight) {
    style.top = y - height;
  }

  return (
    <div className={classes.tooltip} style={style}>
      <div className={classes.tooltipName}>{booking.guestName}</div>
      <div className={classes.tooltipRow}>
        <span className={classes.tooltipLabel}>Номер:</span>
        <span className={classes.tooltipValue}>№{room?.number}</span>
      </div>
      {multiPlaceEnabled && (room?.capacity ?? 1) > 1 && (
        <div className={classes.tooltipRow}>
          <span className={classes.tooltipLabel}>Место:</span>
          <span className={classes.tooltipValue}>{booking.placeNumber}</span>
        </div>
      )}
      <div className={classes.tooltipRow}>
        <span className={classes.tooltipLabel}>Заезд:</span>
        <span className={classes.tooltipValue}>{format(parseISO(booking.checkIn), 'd MMM yyyy', { locale: ru })}</span>
      </div>
      <div className={classes.tooltipRow}>
        <span className={classes.tooltipLabel}>Выезд:</span>
        <span className={classes.tooltipValue}>{format(parseISO(booking.checkOut), 'd MMM yyyy', { locale: ru })}</span>
      </div>
      {stay.map(([label, value]) => (
        <div key={label} className={classes.tooltipRow}>
          <span className={classes.tooltipLabel}>{label}</span>
          <span className={classes.tooltipValue}>{value}</span>
        </div>
      ))}
      <div className={classes.tooltipRow}>
        <span className={classes.tooltipLabel}>Ночей:</span>
        <span className={classes.tooltipValue}>{nights}</span>
      </div>
      <div className={classes.tooltipRow}>
        <span className={classes.tooltipLabel}>Статус:</span>
        <span className={classes.tooltipValue} style={{ color: cfg.color }}>{cfg.label}</span>
      </div>
      {booking.totalPrice > 0 && (
        <div className={classes.tooltipRow}>
          <span className={classes.tooltipLabel}>Сумма:</span>
          <span className={classes.tooltipValue}>{booking.totalPrice.toLocaleString('ru-RU')} ₽</span>
        </div>
      )}
      {booking.notes && (
        <div className={classes.tooltipRow}>
          <span className={classes.tooltipLabel}>Заметка:</span>
          <span className={classes.tooltipValue}>{booking.notes}</span>
        </div>
      )}
    </div>
  );
}

// ── Month picker ──────────────────────────────────────────────────────────────

const MONTHS_RU = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'];

function MonthPicker({ year, onYearChange, onSelect, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  return (
    <div ref={ref} className={classes.monthPicker}>
      <div className={classes.monthPickerYear}>
        <button className={classes.monthPickerYearBtn} onClick={() => onYearChange(y => y - 1)}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <span className={classes.monthPickerYearLabel}>{year}</span>
        <button className={classes.monthPickerYearBtn} onClick={() => onYearChange(y => y + 1)}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>
      <div className={classes.monthPickerGrid}>
        {MONTHS_RU.map((name, i) => (
          <button key={i} className={classes.monthPickerCell} onClick={() => onSelect(year, i)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

export default Timeline;
