import { useState } from 'react';
import { SectionToolbarContext } from './section-toolbar-context';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import HotelSetup from './components/Setup/HotelSetup';
import { isSettingUp } from './components/Setup/setup';
import classes from './HotelPMS.module.css';
import Sidebar from './components/Sidebar/Sidebar';
import OfferGate from './components/OfferGate/OfferGate';
import DashboardEfferd from './components/Dashboard/DashboardEfferd';
import { NAV_ITEMS } from './constants';
import AccountMenu from './components/AccountMenu';
import Timeline from './components/Timeline/Timeline';
import Bookings from './components/Bookings/Bookings';
import Rooms from './components/Rooms/Rooms';
import Housekeeping from './components/Housekeeping/Housekeeping';
import Tariffs from './components/Tariffs/Tariffs';
import Revenue from './components/Revenue/Revenue';
import Reports from './components/Reports/Reports';
import Settings from './components/Settings/Settings';
import Team from './components/Team/Team';
import { useTenantSettings } from '../../hooks/api/useTenantSettings';
import ImpersonationBanner from '../AdminPanel/ImpersonationBanner';

import { PMS_SECTIONS as SECTIONS } from './sections';

function HotelPMS() {
  const location = useLocation();
  const [toolbarTarget, setToolbarTarget] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem('kars-hotel.sidebar-collapsed');
      if (saved != null) return saved === 'true';
    } catch { /* Use the viewport default when storage is unavailable. */ }
    return window.matchMedia('(max-width: 650px)').matches;
  });
  const changeSidebar = value => {
    setSidebarCollapsed(value);
    try { localStorage.setItem('kars-hotel.sidebar-collapsed', String(value)); } catch { /* Local preference only. */ }
  };
  const pathSection = location.pathname.slice(1);
  const activeSection = SECTIONS.includes(pathSection) ? pathSection : 'dashboard';

  const { data: tenantSettings } = useTenantSettings();
  const { user, isImpersonating } = useAuth();
  const setup = isSettingUp(user, isImpersonating, tenantSettings);
  const showSetup = setup && activeSection === 'dashboard' && !new URLSearchParams(location.search).has('overview');

  const hotel = tenantSettings
    ? {
        name:    tenantSettings.name,
        city:    tenantSettings.city,
        address: tenantSettings.address,
        stars:   tenantSettings.stars,
      }
    : null;

  const renderContent = () => {
    if (showSetup) return <HotelSetup tenant={tenantSettings} />;
    switch (activeSection) {
      case 'dashboard':    return <DashboardEfferd />;
      case 'timeline':     return <Timeline multiPlaceEnabled={tenantSettings?.multiPlaceEnabled ?? false} />;
      case 'bookings':     return <Bookings />;
      case 'rooms':        return <Rooms />;
      case 'housekeeping': return <Housekeeping />;
      case 'tariffs':      return <Tariffs />;
      case 'revenue':      return <Revenue />;
      case 'reports':      return <Reports />;
      case 'team':         return <Team />;
      case 'settings':     return <Settings />;
      default:             return null;
    }
  };

  return (
    <SectionToolbarContext.Provider value={toolbarTarget}>
    <div className={`${classes.root} ${classes.efferd}`} data-pms-appearance="efferd">
      <Sidebar hotel={hotel} setup={setup} collapsed={sidebarCollapsed} onNavigate={() => {
        if (window.matchMedia('(max-width: 650px)').matches) changeSidebar(true);
      }} />
      {!sidebarCollapsed && <button type="button" className={classes.sidebarBackdrop} aria-label="Закрыть боковое меню" onClick={() => changeSidebar(true)} />}
      <div className={classes.body}>
        <ImpersonationBanner />
        <OfferGate />
        <header className={classes.topbar}>
          <div className={classes.breadcrumb}><button type="button" className={classes.sidebarToggle}
            aria-label={sidebarCollapsed ? 'Развернуть боковое меню' : 'Свернуть боковое меню'}
            aria-expanded={!sidebarCollapsed} aria-controls="pms-sidebar"
            onClick={() => changeSidebar(!sidebarCollapsed)} title={sidebarCollapsed ? 'Развернуть меню' : 'Свернуть меню'}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18"/></svg>
          </button><span className={classes.headerDivider}/><h1 className={classes.sectionTitle}>{showSetup ? 'Подключение' : NAV_ITEMS.find(item=>item.id===activeSection)?.label}</h1></div>
          <div ref={setToolbarTarget} className={classes.sectionTools} role="group" aria-label="Инструменты раздела" />
          <div className={classes.headerRight}><AccountMenu /></div>
        </header>
        {setup && !showSetup && <Link className={classes.setupLink} to="/dashboard">← Вернуться к настройке кабинета</Link>}
        <main className={classes.content}>
          {renderContent()}
        </main>
      </div>
    </div>
    </SectionToolbarContext.Provider>
  );
}

export default HotelPMS;
