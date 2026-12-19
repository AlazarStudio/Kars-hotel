import SectionToolbar from '../SectionToolbar';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import s from './Settings.module.css';
import f from '../../shared/Form.module.css';
import { useTenantSettings, useUpdateTenantSettings } from '../../../../hooks/api/useTenantSettings';
import { addGalleryPhoto, updateGallery } from '../../../../api/tenant';
import {
  FACILITY_ITEMS,
  INFRASTRUCTURE_ITEMS,
  ROOM_GROUPS,
  aboutLocationLine,
  buildHotelAboutText,
  infrastructureTags,
  parseHotelAbout,
} from './hotelAbout';
import NumberInput from '../../shared/NumberInput.jsx';
import Select from '../../shared/Select';
import TimeInput from '../../shared/TimeInput';

// ─── Nav sections ─────────────────────────────────────────────────────────────

const NAV_SECTIONS = [
  {
    id: 'general',
    label: 'Основная информация',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9,22 9,12 15,12 15,22" />
      </svg>
    ),
  },
  /* Описание по разделам со словарями (перенос из старой системы, сверка
     01.10.2026): вместо одного свободного поля — отметки и уточнения. */
  {
    id: 'about',
    label: 'Описание',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14,2 14,8 20,8" />
        <line x1="8" y1="13" x2="16" y2="13" />
        <line x1="8" y1="17" x2="13" y2="17" />
      </svg>
    ),
  },
  {
    id: 'region',
    label: 'Регион и валюта',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <line x1="2" y1="12" x2="22" y2="12" />
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      </svg>
    ),
  },
  {
    id: 'taxes',
    label: 'Налоги и сборы',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <line x1="12" y1="1" x2="12" y2="23" />
        <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      </svg>
    ),
  },
  {
    id: 'policies',
    label: 'Политики заезда',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
      </svg>
    ),
  },
  {
    id: 'features',
    label: 'Функции',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14" />
      </svg>
    ),
  },
];

const COUNTRIES = [
  { value: 'RU', label: 'Россия' },
  { value: 'KZ', label: 'Казахстан' },
  { value: 'UZ', label: 'Узбекистан' },
  { value: 'OTHER', label: 'Другая' },
];

const TIMEZONES = [
  { value: 'Europe/Kaliningrad', label: 'Калининград (UTC+2)' },
  { value: 'Europe/Moscow', label: 'Москва (UTC+3)' },
  { value: 'Europe/Samara', label: 'Самара (UTC+4)' },
  { value: 'Asia/Yekaterinburg', label: 'Екатеринбург (UTC+5)' },
  { value: 'Asia/Omsk', label: 'Омск (UTC+6)' },
  { value: 'Asia/Krasnoyarsk', label: 'Красноярск (UTC+7)' },
  { value: 'Asia/Irkutsk', label: 'Иркутск (UTC+8)' },
  { value: 'Asia/Yakutsk', label: 'Якутск (UTC+9)' },
  { value: 'Asia/Vladivostok', label: 'Владивосток (UTC+10)' },
  { value: 'Asia/Magadan', label: 'Магадан (UTC+11)' },
  { value: 'Asia/Kamchatka', label: 'Камчатка (UTC+12)' },
  { value: 'Asia/Almaty', label: 'Алматы (UTC+6)' },
  { value: 'Asia/Tashkent', label: 'Ташкент (UTC+5)' },
];

const CURRENCIES = [
  { value: 'RUB', label: 'RUB — Российский рубль' },
  { value: 'USD', label: 'USD — Доллар США' },
  { value: 'EUR', label: 'EUR — Евро' },
  { value: 'KZT', label: 'KZT — Казахстанский тенге' },
  { value: 'UZS', label: 'UZS — Узбекский сум' },
];

/* Окно питания PMS хранит одной строкой «07:00–10:00» (так его и показывает
   карточка Kars Avia), а правится двумя полями времени. */
function splitMeal(v) {
  const [start = '', end = ''] = String(v ?? '').split(/\s*[–-]\s*/);
  return { start, end };
}
function joinMeal({ start, end }) {
  if (!start && !end) return null;
  return start && end ? `${start}–${end}` : (start || end);
}
// Пустое поле — «не указано» (null), а не «оставить как было».
const numOrNull = (v) => (v === '' || v == null ? null : Number(v));

// ─── Toggle component ──────────────────────────────────────────────────────────

function Toggle({ checked, onChange }) {
  return (
    <label className={s.toggle}>
      <input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} />
      <span className={s.toggleSlider} />
    </label>
  );
}

// ─── Skeleton ──────────────────────────────────────────────────────────────────

function Skeleton() {
  return (
    <>
      {[80, 55, 70, 90, 40].map((w, i) => (
        <div key={i} className={s.skeleton}>
          <div className={s.skeletonLine} style={{ width: `${w}%` }} />
          <div className={s.skeletonLine} style={{ width: '100%', height: 40 }} />
          <div className={s.skeletonLine} style={{ width: '60%' }} />
        </div>
      ))}
    </>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function Settings() {
  const { data: settings, isLoading } = useTenantSettings();
  const updateMutation = useUpdateTenantSettings();
  const qc = useQueryClient();

  const [activeSection, setActiveSection] = useState('general');
  const [form, setForm] = useState(null);
  const [savedSection, setSavedSection] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [galleryError, setGalleryError] = useState(null);
  const galleryRef = useRef(null);
  /* Описание по разделам: состояние редактора разбирается из сохранённого
     текста один раз. Текст пересобирается ТОЛЬКО если редактор трогали —
     иначе правка телефона молча переписала бы описание в новый вид. */
  const [about, setAbout] = useState(null);
  const [aboutDirty, setAboutDirty] = useState(false);

  // Populate form from loaded settings
  useEffect(() => {
    if (settings && !form) {
      setForm({
        name:              settings.name              ?? '',
        address:           settings.address           ?? '',
        city:              settings.city              ?? '',
        country:           settings.country           ?? 'RU',
        phone:             settings.phone             ?? '',
        website:           settings.website           ?? '',
        email:             settings.email             ?? '',
        stars:             settings.stars             ?? null,
        description:       settings.description       ?? '',
        logoUrl:           settings.logoUrl           ?? '',
        galleryPhotos:     Array.isArray(settings.galleryPhotos) ? settings.galleryPhotos : [],
        timezone:          settings.timezone          ?? 'Europe/Moscow',
        currency:          settings.currency          ?? 'RUB',
        vatPayer:          settings.vatPayer          ?? false,
        vatRate:           settings.vatRate           ?? 20,
        touristTax:        settings.touristTax        ?? false,
        touristTaxAmount:  settings.touristTaxAmount  ?? '',
        checkInTime:       settings.checkInTime       ?? '14:00',
        checkOutTime:      settings.checkOutTime      ?? '12:00',
        cancellationHours: settings.cancellationHours ?? 24,
        multiPlaceEnabled: settings.multiPlaceEnabled ?? false,
        guestRating:       settings.guestRating       ?? '',
        capacity:          settings.capacity          ?? '',
        airportCode:       settings.airportCode       ?? '',
        airportMinutes:    settings.airportMinutes    ?? '',
        mealBreakfast:     splitMeal(settings.mealBreakfast),
        mealLunch:         splitMeal(settings.mealLunch),
        mealDinner:        splitMeal(settings.mealDinner),
        partnerVisible:    settings.partnerVisible    ?? true,
        retentionCancelledDays: settings.retentionCancelledDays ?? '',
        retentionContactsDays:  settings.retentionContactsDays  ?? '',
      });
      setAbout(parseHotelAbout(settings.description ?? ''));
    }
  }, [settings, form]);

  const setAboutPart = useCallback((key, patch) => {
    setAbout((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
    setAboutDirty(true);
  }, []);
  const toggleAboutItem = useCallback((key, itemKey) => {
    setAbout((prev) => {
      const checked = prev[key].checked.includes(itemKey)
        ? prev[key].checked.filter((k) => k !== itemKey)
        : [...prev[key].checked, itemKey];
      return { ...prev, [key]: { ...prev[key], checked } };
    });
    setAboutDirty(true);
  }, []);
  const aboutText = about && form
    ? buildHotelAboutText(about, { name: form.name, location: aboutLocationLine(form) })
    : '';
  // Что увидят: пока редактор не трогали, сохранённый текст остаётся как есть.
  const shownDescription = aboutDirty ? aboutText : (form?.description ?? '');

  const set = useCallback((field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
  }, []);

  // Gallery photos are uploaded straight to our object storage and saved
  // immediately (they don't wait for the "Сохранить" button), so every URL we
  // store is one we host ourselves — never an external link. The first photo in
  // the list is the cover / main image shown to partners (Kars Avia slider).
  const syncTenant = useCallback((tenant) => {
    set('galleryPhotos', Array.isArray(tenant.galleryPhotos) ? tenant.galleryPhotos : []);
    qc.setQueryData(['tenantSettings'], tenant);
  }, [qc, set]);

  const handleGalleryPick = useCallback(async (ev) => {
    const files = Array.from(ev.target.files ?? []);
    if (galleryRef.current) galleryRef.current.value = ''; // allow re-picking
    if (!files.length) return;
    setGalleryBusy(true);
    setGalleryError(null);
    try {
      let tenant;
      for (const file of files) {
        tenant = await addGalleryPhoto(file); // append one at a time
      }
      if (tenant) syncTenant(tenant);
    } catch (e) {
      const msg = e?.response?.data?.message || e?.message || 'Не удалось загрузить изображение';
      setGalleryError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setGalleryBusy(false);
    }
  }, [syncTenant]);

  const mutateGallery = useCallback(async (nextPhotos, failMsg) => {
    setGalleryBusy(true);
    setGalleryError(null);
    try {
      const tenant = await updateGallery(nextPhotos);
      syncTenant(tenant);
    } catch (e) {
      const msg = e?.response?.data?.message || e?.message || failMsg;
      setGalleryError(Array.isArray(msg) ? msg.join(', ') : msg);
    } finally {
      setGalleryBusy(false);
    }
  }, [syncTenant]);

  const handleGalleryRemove = useCallback((url) => {
    const next = (form?.galleryPhotos ?? []).filter((p) => p !== url);
    return mutateGallery(next, 'Не удалось удалить изображение');
  }, [form, mutateGallery]);

  const handleSetCover = useCallback((url) => {
    const rest = (form?.galleryPhotos ?? []).filter((p) => p !== url);
    return mutateGallery([url, ...rest], 'Не удалось назначить главное изображение');
  }, [form, mutateGallery]);

  const handleSave = useCallback(async () => {
    if (!form) return;
    setSaveError(null);
    try {
      const payload = {
        name:              form.name              || undefined,
        address:           form.address           || undefined,
        city:              form.city              || undefined,
        country:           form.country           || undefined,
        phone:             form.phone             || undefined,
        website:           form.website           || undefined,
        email:             form.email             || undefined,
        stars:             form.stars             ? Number(form.stars) : null,
        description:       aboutDirty ? aboutText : (form.description || undefined),
        // Отмеченная инфраструктура — теги «рядом» в карточке Kars Avia.
        ...(aboutDirty ? { infrastructure: infrastructureTags(about) } : {}),
        logoUrl:           form.logoUrl           || undefined,
        timezone:          form.timezone          || undefined,
        currency:          form.currency          || undefined,
        vatPayer:          form.vatPayer,
        vatRate:           form.vatPayer ? Number(form.vatRate) : undefined,
        touristTax:        form.touristTax,
        touristTaxAmount:  form.touristTax && form.touristTaxAmount !== ''
                             ? Number(form.touristTaxAmount)
                             : undefined,
        checkInTime:       form.checkInTime       || undefined,
        checkOutTime:      form.checkOutTime      || undefined,
        cancellationHours: Number(form.cancellationHours),
        multiPlaceEnabled: form.multiPlaceEnabled,
        // Профиль для диспетчеров Kars Avia: его они видят в карточке гостиницы.
        guestRating:       numOrNull(form.guestRating),
        capacity:          numOrNull(form.capacity),
        airportCode:       form.airportCode.trim().toUpperCase() || null,
        airportMinutes:    numOrNull(form.airportMinutes),
        mealBreakfast:     joinMeal(form.mealBreakfast),
        mealLunch:         joinMeal(form.mealLunch),
        mealDinner:        joinMeal(form.mealDinner),
        partnerVisible:    form.partnerVisible,
        retentionCancelledDays: numOrNull(form.retentionCancelledDays),
        retentionContactsDays:  numOrNull(form.retentionContactsDays),
      };
      await updateMutation.mutateAsync(payload);
      if (aboutDirty) {
        set('description', aboutText);
        setAboutDirty(false);
      }
      setSavedSection(activeSection);
      setTimeout(() => setSavedSection(null), 3000);
    } catch (err) {
      const msg = err?.response?.data?.message ?? err.message ?? 'Ошибка сохранения';
      setSaveError(Array.isArray(msg) ? msg.join('; ') : msg);
    }
  }, [form, activeSection, updateMutation, aboutDirty, aboutText, about, set]);

  if (isLoading || !form || !about) {
    return (
      <div className={s.root}>
        <aside className={s.nav}>
          <div className={s.navHeader}>Настройки</div>
          {NAV_SECTIONS.map(sec => (
            <div key={sec.id} className={`${s.navItem} ${activeSection === sec.id ? s.active : ''}`} onClick={() => setActiveSection(sec.id)}>
              <span className={s.navIcon}>{sec.icon}</span>
              {sec.label}
            </div>
          ))}
        </aside>
        <div className={s.content}><Skeleton /></div>
      </div>
    );
  }

  const isSaving = updateMutation.isPending;

  return (
    <div className={s.root}>
      {/* Left nav */}
      <aside className={s.nav}>
        <div className={s.navHeader}>Настройки</div>
        {NAV_SECTIONS.map(sec => (
          <div
            key={sec.id}
            className={`${s.navItem} ${activeSection === sec.id ? s.active : ''}`}
            onClick={() => setActiveSection(sec.id)}
          >
            <span className={s.navIcon}>{sec.icon}</span>
            {sec.label}
          </div>
        ))}
      </aside>

      {/* Main content */}
      <div className={s.content}>
        <SectionToolbar>
          <div className={s.pageTitle}>
            {NAV_SECTIONS.find(x => x.id === activeSection)?.label}
          </div>
          <div className={s.saveBar}>
            {savedSection === activeSection && (
              <span className={s.successMsg}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                Сохранено
              </span>
            )}
            <button
              className={f.btnPrimary}
              onClick={handleSave}
              disabled={isSaving}
            >
              {isSaving ? 'Сохранение...' : 'Сохранить'}
            </button>
          </div>
        </SectionToolbar>

        {saveError && (
          <div className={s.errorBanner}>{saveError}</div>
        )}

        {/* ── General ── */}
        {activeSection === 'general' && (
          <>
            <div className={s.section}>
              <div className={s.sectionHeader}>
                <div className={s.sectionTitle}>Основные данные</div>
                <div className={s.sectionDesc}>Название отеля, контактная информация и категория</div>
              </div>
              <div className={s.sectionBody}>
                <div className={f.field}>
                  <label className={f.label}>Название отеля *</label>
                  <input
                    className={f.input}
                    value={form.name}
                    onChange={e => set('name', e.target.value)}
                    placeholder="Гостиница «Центральная»"
                  />
                </div>
                <div className={f.row}>
                  <div className={f.field}>
                    <label className={f.label}>Телефон</label>
                    <input
                      className={f.input}
                      value={form.phone}
                      onChange={e => set('phone', e.target.value)}
                      placeholder="+7 (800) 000-00-00"
                    />
                  </div>
                  <div className={f.field}>
                    <label className={f.label}>Email</label>
                    <input
                      className={f.input}
                      type="email"
                      value={form.email}
                      onChange={e => set('email', e.target.value)}
                      placeholder="info@hotel.ru"
                    />
                  </div>
                </div>
                <div className={f.field}>
                  <label className={f.label}>Сайт</label>
                  <input
                    className={f.input}
                    value={form.website}
                    onChange={e => set('website', e.target.value)}
                    placeholder="https://hotel.ru"
                  />
                </div>
                <div className={f.field}>
                  <label className={f.label}>Категория (звёзды)</label>
                  <div className={s.starsRow}>
                    {[1, 2, 3, 4, 5].map(n => (
                      <button
                        key={n}
                        type="button"
                        className={`${s.starBtn} ${form.stars >= n ? s.starActive : ''}`}
                        onClick={() => set('stars', form.stars === n ? null : n)}
                        title={`${n} звезд${n === 1 ? 'а' : n < 5 ? 'ы' : ''}`}
                      >
                        ★
                      </button>
                    ))}
                    {form.stars && (
                      <span style={{ fontSize: 12, color: '#6B7280', marginLeft: 4 }}>
                        {form.stars} звезд{form.stars === 1 ? 'а' : form.stars < 5 ? 'ы' : ''}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className={s.section}>
              <div className={s.sectionHeader}>
                <div className={s.sectionTitle}>Адрес</div>
                <div className={s.sectionDesc}>Расположение объекта</div>
              </div>
              <div className={s.sectionBody}>
                <div className={f.row}>
                  <div className={f.field}>
                    <label className={f.label}>Город</label>
                    <input
                      className={f.input}
                      value={form.city}
                      onChange={e => set('city', e.target.value)}
                      placeholder="Москва"
                    />
                  </div>
                  <div className={f.field}>
                    <label className={f.label}>Страна</label>
                    <Select
                      className={f.select}
                      value={form.country}
                      onChange={e => set('country', e.target.value)}
                    >
                      {COUNTRIES.map(c => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                      ))}
                    </Select>
                  </div>
                </div>
                <div className={f.field}>
                  <label className={f.label}>Адрес</label>
                  <input
                    className={f.input}
                    value={form.address}
                    onChange={e => set('address', e.target.value)}
                    placeholder="ул. Тверская, д. 1"
                  />
                </div>
              </div>
            </div>

            {/* Всё, что Kars Avia показывает в карточке гостиницы, правится
                здесь же: поля без редактора приходили только переносом из
                старой системы, и изменить их было негде. */}
            <div className={s.section}>
              <div className={s.sectionHeader}>
                <div className={s.sectionTitle}>Для диспетчеров Kars Avia</div>
                <div className={s.sectionDesc}>Это видят диспетчеры, когда выбирают, куда селить экипаж и пассажиров</div>
              </div>
              <div className={s.sectionBody}>
                <div className={f.row}>
                  <div className={f.field}>
                    <label className={f.label}>Рейтинг гостей (0–5)</label>
                    <NumberInput
                      className={f.input}
                      min="0"
                      max="5"
                      step="0.1"
                      value={form.guestRating}
                      onChange={(v) => set('guestRating', (v == null ? '' : String(v)))}
                      placeholder="4.5"
                    />
                  </div>
                  <div className={f.field}>
                    <label className={f.label}>Вместимость, мест</label>
                    <NumberInput decimal={false}
                      className={f.input}
                      min="0"
                      step="1"
                      value={form.capacity}
                      onChange={(v) => set('capacity', (v == null ? '' : String(v)))}
                      placeholder="37"
                    />
                  </div>
                </div>
                <div className={f.row}>
                  <div className={f.field}>
                    <label className={f.label}>Аэропорт (код IATA)</label>
                    <input
                      className={f.input}
                      value={form.airportCode}
                      maxLength={8}
                      onChange={e => set('airportCode', e.target.value)}
                      placeholder="VOG"
                    />
                    <div className={f.hint}>По этому коду диспетчер находит гостиницу под аэропорт заявки</div>
                  </div>
                  <div className={f.field}>
                    <label className={f.label}>До аэропорта, минут</label>
                    <NumberInput decimal={false}
                      className={f.input}
                      min="0"
                      step="1"
                      value={form.airportMinutes}
                      onChange={(v) => set('airportMinutes', (v == null ? '' : String(v)))}
                      placeholder="28"
                    />
                  </div>
                </div>
                {[
                  ['mealBreakfast', 'Завтрак'],
                  ['mealLunch', 'Обед'],
                  ['mealDinner', 'Ужин'],
                ].map(([key, label]) => (
                  <div className={f.row} key={key}>
                    <div className={f.field}>
                      <label className={f.label}>{label} — с</label>
                      <TimeInput
                        className={f.input}
                        value={form[key].start}
                        onChange={e => set(key, { ...form[key], start: e.target.value })}
                      />
                    </div>
                    <div className={f.field}>
                      <label className={f.label}>{label} — до</label>
                      <TimeInput
                        className={f.input}
                        value={form[key].end}
                        onChange={e => set(key, { ...form[key], end: e.target.value })}
                      />
                    </div>
                  </div>
                ))}
                <div className={s.toggleRow}>
                  <div className={s.toggleInfo}>
                    <div className={s.toggleLabel}>Показывать в каталоге Kars Avia</div>
                    <div className={s.toggleDesc}>
                      Выключение не закрывает гостиницу: диспетчеры Kars Avia её видят и селят, авиакомпаниям она не показывается
                    </div>
                  </div>
                  <Toggle checked={form.partnerVisible} onChange={v => set('partnerVisible', v)} />
                </div>
              </div>
            </div>

            <div className={s.section}>
              <div className={s.sectionHeader}>
                <div className={s.sectionTitle}>Дополнительно</div>
                <div className={s.sectionDesc}>Описание и галерея фотографий</div>
              </div>
              <div className={s.sectionBody}>
                {/* Описание правится по разделам — одно поле с двумя
                    редакторами разошлось бы с самим собой. */}
                <div className={f.field}>
                  <label className={f.label}>Описание</label>
                  <pre className={s.aboutPreview}>{shownDescription || 'Описание пусто'}</pre>
                  <button type="button" className={f.btnSecondary} onClick={() => setActiveSection('about')}>
                    Редактировать по разделам
                  </button>
                </div>
                <div className={f.field}>
                  <label className={f.label}>Галерея фотографий</label>
                  <div style={galleryGridStyle}>
                    {(form.galleryPhotos ?? []).map((url, i) => (
                      <div key={url} style={galleryTileStyle}>
                        <img src={url} alt={`Фото ${i + 1}`} style={logoImgStyle} />
                        {i === 0 && <span style={coverBadgeStyle}>Главная</span>}
                        <div style={tileActionsStyle}>
                          {i !== 0 && (
                            <button
                              type="button"
                              style={tileBtnStyle}
                              title="Сделать главной"
                              onClick={() => handleSetCover(url)}
                              disabled={galleryBusy}
                            >
                              ★
                            </button>
                          )}
                          <button
                            type="button"
                            style={tileBtnStyle}
                            title="Удалить"
                            onClick={() => handleGalleryRemove(url)}
                            disabled={galleryBusy}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      style={galleryAddTileStyle}
                      onClick={() => galleryRef.current?.click()}
                      disabled={galleryBusy}
                    >
                      <span style={{ fontSize: 26, lineHeight: 1 }}>＋</span>
                      <span style={{ fontSize: 12 }}>{galleryBusy ? 'Загрузка…' : 'Добавить'}</span>
                    </button>
                  </div>
                  <input
                    ref={galleryRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    multiple
                    onChange={handleGalleryPick}
                    style={{ display: 'none' }}
                  />
                  <div className={f.hint}>
                    JPEG, PNG, WebP или GIF, до 5 МБ. Можно выбрать несколько. Первая фотография —
                    главная (обложка), её видят партнёры в слайдере. Хранится на нашем сервере.
                  </div>
                  {galleryError && <div className={f.fieldError}>{galleryError}</div>}
                </div>
              </div>
            </div>
          </>
        )}

        {/* ── Описание по разделам ── */}
        {activeSection === 'about' && (
          <>
            <div className={s.section}>
              <div className={s.sectionHeader}>
                <div className={s.sectionTitle}>Описание по разделам</div>
                <div className={s.sectionDesc}>
                  Отметьте, что есть в гостинице и рядом. Название и локация берутся из «Основной
                  информации». Описание видят диспетчеры Kars Avia, отмеченная инфраструктура —
                  тегами в карточке гостиницы.
                </div>
              </div>
            </div>
            {[
              ['infrastructure', 'Инфраструктура', 'Что рядом с гостиницей', [{ title: null, items: INFRASTRUCTURE_ITEMS }]],
              ['facility', 'Оснащение объекта', 'Что есть в самой гостинице', [{ title: null, items: FACILITY_ITEMS }]],
              ['rooms', 'Оснащение номерного фонда', 'Что есть в номерах', ROOM_GROUPS],
            ].map(([key, title, desc, groups]) => (
              <div className={s.section} key={key}>
                <div className={s.sectionHeader}>
                  <div className={s.sectionTitle}>{title}</div>
                  <div className={s.sectionDesc}>{desc}</div>
                </div>
                <div className={s.sectionBody}>
                  {groups.map((g) => (
                    <div key={g.title ?? key}>
                      {g.title && <div className={s.aboutGroupTitle}>{g.title}</div>}
                      <div className={s.aboutChips}>
                        {g.items.map((it) => {
                          const on = about[key].checked.includes(it.key);
                          return (
                            <button
                              key={it.key}
                              type="button"
                              className={`${s.aboutChip} ${on ? s.aboutChipOn : ''}`}
                              aria-pressed={on}
                              onClick={() => toggleAboutItem(key, it.key)}
                            >
                              {it.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <div className={f.field} style={{ marginTop: 14, marginBottom: 0 }}>
                    <label className={f.label}>Другое</label>
                    <input
                      className={f.input}
                      value={about[key].extra}
                      onChange={(e) => setAboutPart(key, { extra: e.target.value })}
                      placeholder="Чего нет в списке — через запятую"
                    />
                  </div>
                </div>
              </div>
            ))}
            <div className={s.section}>
              <div className={s.sectionHeader}>
                <div className={s.sectionTitle}>Услуги прачечной и глажки</div>
              </div>
              <div className={s.sectionBody}>
                <div className={s.toggleRow}>
                  <div className={s.toggleInfo}>
                    <div className={s.toggleLabel}>Прачечная</div>
                  </div>
                  <Toggle checked={about.laundry.laundry} onChange={(v) => setAboutPart('laundry', { laundry: v })} />
                </div>
                <div className={s.toggleRow}>
                  <div className={s.toggleInfo}>
                    <div className={s.toggleLabel}>Глажка</div>
                  </div>
                  <Toggle checked={about.laundry.ironing} onChange={(v) => setAboutPart('laundry', { ironing: v })} />
                </div>
                <div className={f.field} style={{ marginTop: 14, marginBottom: 0 }}>
                  <label className={f.label}>Уточнение</label>
                  <input
                    className={f.input}
                    value={about.laundry.extra}
                    onChange={(e) => setAboutPart('laundry', { extra: e.target.value })}
                    placeholder="Например: согласно договору"
                  />
                </div>
              </div>
            </div>
            <div className={s.section}>
              <div className={s.sectionHeader}>
                <div className={s.sectionTitle}>Прочее</div>
                <div className={s.sectionDesc}>Свободный текст — идёт в конце описания отдельным абзацем</div>
              </div>
              <div className={s.sectionBody}>
                <textarea
                  className={f.textarea}
                  value={about.other}
                  onChange={(e) => setAbout((prev) => ({ ...prev, other: e.target.value }))}
                  rows={5}
                />
              </div>
            </div>
            <div className={s.section}>
              <div className={s.sectionHeader}>
                <div className={s.sectionTitle}>Как увидят</div>
                <div className={s.sectionDesc}>Текст описания после сохранения</div>
              </div>
              <div className={s.sectionBody}>
                <pre className={s.aboutPreview}>{shownDescription || 'Описание пусто'}</pre>
              </div>
            </div>
          </>
        )}

        {/* ── Region ── */}
        {activeSection === 'region' && (
          <div className={s.section}>
            <div className={s.sectionHeader}>
              <div className={s.sectionTitle}>Регион и валюта</div>
              <div className={s.sectionDesc}>Часовой пояс и основная валюта расчётов</div>
            </div>
            <div className={s.sectionBody}>
              <div className={f.field}>
                <label className={f.label}>Часовой пояс</label>
                <Select
                  className={f.select}
                  value={form.timezone}
                  onChange={e => set('timezone', e.target.value)}
                >
                  {TIMEZONES.map(tz => (
                    <option key={tz.value} value={tz.value}>{tz.label}</option>
                  ))}
                </Select>
              </div>
              <div className={f.field}>
                <label className={f.label}>Валюта</label>
                <Select
                  className={f.select}
                  value={form.currency}
                  onChange={e => set('currency', e.target.value)}
                >
                  {CURRENCIES.map(c => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </Select>
              </div>
            </div>
          </div>
        )}

        {/* ── Taxes ── */}
        {activeSection === 'taxes' && (
          <div className={s.section}>
            <div className={s.sectionHeader}>
              <div className={s.sectionTitle}>Налоги и сборы</div>
              <div className={s.sectionDesc}>Настройка НДС и туристического налога</div>
            </div>
            <div className={s.sectionBody}>
              <div className={s.toggleRow}>
                <div className={s.toggleInfo}>
                  <div className={s.toggleLabel}>Плательщик НДС</div>
                  <div className={s.toggleDesc}>Отель является плательщиком НДС — налог будет включён в стоимость</div>
                </div>
                <Toggle checked={form.vatPayer} onChange={v => set('vatPayer', v)} />
              </div>
              {form.vatPayer && (
                <div className={s.subField}>
                  <div className={f.field} style={{ marginBottom: 0 }}>
                    <label className={f.label}>Ставка НДС (%)</label>
                    <NumberInput
                      className={f.input}
                      min="0"
                      max="100"
                      step="0.1"
                      value={form.vatRate}
                      onChange={(v) => set('vatRate', (v == null ? '' : String(v)))}
                    />
                  </div>
                </div>
              )}

              <div className={s.toggleRow}>
                <div className={s.toggleInfo}>
                  <div className={s.toggleLabel}>Туристический налог</div>
                  <div className={s.toggleDesc}>Курортный или туристический сбор с гостей</div>
                </div>
                <Toggle checked={form.touristTax} onChange={v => set('touristTax', v)} />
              </div>
              {form.touristTax && (
                <div className={s.subField}>
                  <div className={f.field} style={{ marginBottom: 0 }}>
                    <label className={f.label}>Сумма сбора с гостя (₽/ночь)</label>
                    <NumberInput
                      className={f.input}
                      min="0"
                      step="0.01"
                      value={form.touristTaxAmount}
                      onChange={(v) => set('touristTaxAmount', (v == null ? '' : String(v)))}
                      placeholder="0.00"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Policies ── */}
        {activeSection === 'policies' && (
          <div className={s.section}>
            <div className={s.sectionHeader}>
              <div className={s.sectionTitle}>Политики заезда и отмены</div>
              <div className={s.sectionDesc}>Стандартное время заезда/выезда и условия отмены</div>
            </div>
            <div className={s.sectionBody}>
              <div className={f.row}>
                <div className={f.field}>
                  <label className={f.label}>Время заезда (check-in)</label>
                  <TimeInput
                    className={f.input}
                    value={form.checkInTime}
                    onChange={e => set('checkInTime', e.target.value)}
                  />
                </div>
                <div className={f.field}>
                  <label className={f.label}>Время выезда (check-out)</label>
                  <TimeInput
                    className={f.input}
                    value={form.checkOutTime}
                    onChange={e => set('checkOutTime', e.target.value)}
                  />
                </div>
              </div>
              <div className={f.field}>
                <label className={f.label}>Бесплатная отмена до (часов)</label>
                <NumberInput decimal={false}
                  className={f.input}
                  min="0"
                  value={form.cancellationHours}
                  onChange={(v) => set('cancellationHours', (v == null ? '' : String(v)))}
                />
                <div className={f.hint}>0 = невозвратная бронь</div>
              </div>
              <div className={f.row}>
                <div className={f.field}>
                  <label className={f.label}>Хранить отменённые и неявки, дней (1–30)</label>
                  <NumberInput decimal={false}
                    className={f.input}
                    min="1"
                    max="30"
                    value={form.retentionCancelledDays}
                    onChange={(v) => set('retentionCancelledDays', (v == null ? '' : String(v)))}
                    placeholder="30"
                  />
                </div>
                <div className={f.field}>
                  <label className={f.label}>Хранить телефон и почту гостя, дней (1–92)</label>
                  <NumberInput decimal={false}
                    className={f.input}
                    min="1"
                    max="92"
                    value={form.retentionContactsDays}
                    onChange={(v) => set('retentionContactsDays', (v == null ? '' : String(v)))}
                    placeholder="92"
                  />
                </div>
              </div>
              <div className={f.hint}>Пусто — системный срок. Сократить можно, удлинить нельзя.</div>
            </div>
          </div>
        )}

        {/* ── Features ── */}
        {activeSection === 'features' && (
          <div className={s.section}>
            <div className={s.sectionHeader}>
              <div className={s.sectionTitle}>Функции системы</div>
              <div className={s.sectionDesc}>Дополнительные возможности</div>
            </div>
            <div className={s.sectionBody}>
              <div className={s.toggleRow}>
                <div className={s.toggleInfo}>
                  <div className={s.toggleLabel}>Многоместные номера</div>
                  <div className={s.toggleDesc}>
                    Позволяет расселять гостей по местам внутри одного номера.
                    При включении в шахматке появятся места (Место 1, Место 2…) и кнопка разворачивания номера.
                  </div>
                </div>
                <Toggle
                  checked={form.multiPlaceEnabled}
                  onChange={v => set('multiPlaceEnabled', v)}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const galleryGridStyle = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
  gap: 12,
};
const galleryTileStyle = {
  position: 'relative',
  aspectRatio: '4 / 3',
  borderRadius: 12,
  overflow: 'hidden',
  border: '1px solid var(--border, #d0d5dd)',
  background: 'var(--surface-2, #f5f6f8)',
};
const logoImgStyle = { width: '100%', height: '100%', objectFit: 'cover', display: 'block' };
const galleryAddTileStyle = {
  aspectRatio: '4 / 3',
  borderRadius: 12,
  border: '1.5px dashed var(--border, #d0d5dd)',
  background: 'var(--surface-2, #f5f6f8)',
  color: 'var(--text-muted, #667085)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  cursor: 'pointer',
};
const coverBadgeStyle = {
  position: 'absolute',
  top: 8,
  left: 8,
  padding: '2px 8px',
  borderRadius: 6,
  fontSize: 11,
  fontWeight: 600,
  color: '#fff',
  background: 'rgba(17, 24, 39, 0.78)',
};
const tileActionsStyle = {
  position: 'absolute',
  top: 6,
  right: 6,
  display: 'flex',
  gap: 6,
};
const tileBtnStyle = {
  width: 26,
  height: 26,
  borderRadius: 6,
  border: 'none',
  background: 'rgba(17, 24, 39, 0.78)',
  color: '#fff',
  fontSize: 13,
  lineHeight: 1,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};
