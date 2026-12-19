import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../auth/AuthContext';
import { ROLE_LABELS } from '../role-labels';
import s from './AccountMenu.module.css';

export default function AccountMenu() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState('');
  const container = useRef(null);
  const trigger = useRef(null);
  const panel = useRef(null);
  const id = useId();
  const name = user?.fullName || user?.email || 'Пользователь';
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector('[role="menuitem"]')?.focus();
    const outside = event => { if (!container.current?.contains(event.target)) setOpen(false); };
    const escape = event => {
      if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  function navigateMenu(event) {
    const items = [...panel.current.querySelectorAll('[role="menuitem"]:not(:disabled)')];
    const index = items.indexOf(document.activeElement);
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    }
    if (event.key === 'Tab') setOpen(false);
  }

  async function leave() {
    setLeaving(true);
    setError('');
    try { await logout(); }
    catch { setError('Не удалось выйти. Попробуйте ещё раз.'); }
    finally { setLeaving(false); }
  }

  return <div className={s.root} ref={container} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <button ref={trigger} className={s.avatar} type="button" aria-label={`Профиль: ${name}`}
      aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => setOpen(value => !value)} onKeyDown={event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); }
      }} title="Меню профиля">{initials}</button>
    {open && <div ref={panel} id={id} className={s.menu} role="menu" aria-label="Меню профиля" onKeyDown={navigateMenu}>
      <div className={s.identity} role="presentation"><strong>{name}</strong><span>{user?.email}</span>
        <small>{user?.isDispatcher ? 'Администратор (диспетчер)' : ROLE_LABELS[user?.roleCode] || user?.roleCode}</small></div>
      <button role="menuitem" type="button" onClick={() => { setOpen(false); navigate('/settings'); }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.5 5.5l2 2m9 9 2 2m-13 0 2-2m9-9 2-2"/></svg>
        Настройки гостиницы
      </button>
      <div className={s.divider} role="separator"/>
      <button role="menuitem" type="button" disabled={leaving} onClick={leave}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M9 4H4v16h5m5-12 4 4-4 4m-6-4h10"/></svg>
        {leaving ? 'Выходим…' : 'Выйти'}
      </button>
      {error && <p className={s.error} role="alert">{error}</p>}
    </div>}
  </div>;
}
