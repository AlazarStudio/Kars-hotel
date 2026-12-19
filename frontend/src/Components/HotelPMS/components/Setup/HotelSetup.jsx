/* eslint-disable react/prop-types */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../../auth/AuthContext';
import { loadTerms, hotelSetupStatus, submitHotelSetup } from '../../../../api/tenant';
import { setupState } from './setup';
import ChannelOffer from './ChannelOffer';
import s from './HotelSetup.module.css';

function Step({ done, title, action, to, children }) {
  return <li className={s.step}>
    <span className={done ? s.checked : s.pending} aria-label={done ? 'Готово' : 'Требуется настройка'}>
      {done && <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 8l3 3 7-7" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>}
    </span>
    <div><h3>{title}</h3><p>{children}</p></div>
    <Link to={to}>{action} <span aria-hidden="true">→</span></Link>
  </li>;
}

export default function HotelSetup({ tenant }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const key = ['hotelSetup', user.tenantId, user.id];
  const status = useQuery({
    queryKey: key,
    queryFn: async () => {
      try { return await hotelSetupStatus(); }
      catch (error) {
        if (error.response?.status === 404) await cache.invalidateQueries({ queryKey: ['tenantSettings'] });
        throw error;
      }
    },
    refetchOnMount: 'always', refetchInterval: 30000, retry: false,
  });
  const send = useMutation({
    mutationFn: submitHotelSetup,
    onSuccess: async () => {
      await cache.cancelQueries({ queryKey: key });
      cache.setQueryData(key, old => ({ ...old, activation: 'REVIEW', note: null }));
    },
    onError: () => { void status.refetch(); },
  });
  const data = status.data;
  const { review, ready, completed, returned } = setupState(data);
  const offline = !data?.activation || status.isError;
  const location = [tenant?.city, tenant?.address].filter(Boolean).join(' · ');
  const terms = useQuery({ queryKey: ['hotelTerms', user.tenantId], queryFn: loadTerms,
    enabled: Boolean(data?.rooms), retry: false, refetchInterval: 30000 });
  const approved = terms.data?.cabinet && review;
  const title = approved ? 'Кабинет подтверждён' : review ? 'Кабинет на проверке' : returned ? 'Нужны исправления' : 'Настройка кабинета';
  return <div className={s.scroller}>
    <div className={s.page}>
      <div className={s.heading}>
        <div><h2>{title}</h2><p>{approved ? 'Проверьте условия сотрудничества. Размещения откроет менеджер Kars Avia.' : review ? 'Менеджер Kars Avia проверяет данные. Результат появится здесь.'
          : 'Проверьте карточку гостиницы и подготовьте номера для размещений Kars Avia.'}</p></div>
        <Link to="/dashboard?overview=1">Открыть дашборд</Link>
      </div>
      {returned && <section className={s.note}><strong>Комментарий менеджера</strong><p>{data.note}</p></section>}
      <section className={s.sheet} aria-label="Готовность к подключению">
        <header>
          <div><h3>{tenant?.name || 'Ваша гостиница'}</h3><p>{location}</p></div>
          {data && <div className={s.progress}><span>Готово {completed} из 2</span>
            <progress aria-label="Готовность кабинета" value={completed} max={2} /></div>}
        </header>
        {status.isPending ? <p className={s.notice} role="status">Проверяем данные…</p> : data && <ul>
          <Step title="Кабинет владельца" done={data.owner} action="Проверить данные" to="/settings">
            {user.fullName} · {user.email}
          </Step>
          <Step title="Номерной фонд" done={data.rooms} action={data.rooms ? 'Открыть номера' : 'Добавить номера'} to="/rooms">
            {data.rooms ? 'Есть действующая категория с активным номером.' : 'Создайте категорию и добавьте в неё хотя бы один номер.'}
          </Step>
        </ul>}
        <footer>
          <div aria-live="polite">
            {!status.isPending && offline ? <p className={s.warning}>Не удалось проверить статус в Kars Avia. Обновите его перед отправкой.</p>
              : review ? <p>Повторная отправка не требуется.</p>
              : <p>Кабинет можно отправить до оформления договора и цен.</p>}
            {send.isError && !review && <p className={s.warning} role="alert">{send.error?.response?.data?.message || 'Нет подтверждения отправки. Обновите статус.'}</p>}
          </div>
          <div className={s.actions}>
            <button type="button" disabled={status.isFetching || send.isPending} onClick={() => { send.reset(); void status.refetch(); }}>Обновить статус</button>
            {!review && <button className={s.primary} type="button" disabled={!ready || offline || status.isFetching || send.isPending}
              onClick={() => send.mutate(data.revision)}>{send.isPending ? 'Отправляем…' : returned ? 'Отправить повторно' : 'Отправить на проверку'}</button>}
          </div>
        </footer>
      </section>
      {data?.rooms && <ChannelOffer terms={terms} contract={data.contract} />}
    </div>
  </div>;
}
