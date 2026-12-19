import SectionToolbar from '../SectionToolbar';
/* eslint-disable react/prop-types */
import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addDays, format, parseISO, subDays } from 'date-fns';
import { ru } from 'date-fns/locale';
import { useDashboard } from '../../../../hooks/useDashboard';
import { useMealsForDay } from '../../../../hooks/api/useMeals';
import { BOOKING_STATUS, BOOKING_SOURCE, HK_STATUS } from '../../constants';
import { byArrival, stayLine } from '../Timeline/stayTimes';
import { occupancySeries } from './dashboard-view';
import s from './DashboardEfferd.module.css';

const shades = ['#4785f7','#6d9ff9','#9cbdff','#cbdcfc'];
const money = n => n == null ? '—' : `${Number(n).toLocaleString('ru-RU')} ₽`;
const shortDate = value => format(parseISO(value), 'd MMM', {locale:ru});

function OccupancyChart({ series }) {
  const gradient = useId().replace(/:/g,'');
  const points = series.map((p,i) => [42+i*610/(series.length-1), 185-p.percent*1.45]);
  const line = points.map(([x,y],i) => `${i?'L':'M'} ${x} ${y}`).join(' ');
  return <svg className={s.chart} viewBox="0 0 680 225" role="img" aria-label="Загрузка по датам бронирований, от 0 до 100 процентов">
    <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--pms-accent)" stopOpacity=".19"/><stop offset="100%" stopColor="var(--pms-accent)" stopOpacity="0"/></linearGradient></defs>
    {[0,25,50,75,100].map(p=><g key={p}><line x1="42" x2="652" y1={185-p*1.45} y2={185-p*1.45} stroke="#eaeaea" strokeDasharray="3 4"/><text x="30" y={189-p*1.45} textAnchor="end" fill="#929292" fontSize="10">{p}%</text></g>)}
    <path d={`${line} L 652 185 L 42 185 Z`} fill={`url(#${gradient})`}/>
    <path d={line} stroke="var(--pms-accent)" strokeWidth="2" strokeLinejoin="round" fill="none"/>
    {series.map((p,i) => <g key={p.date}>
      <circle cx={points[i][0]} cy={points[i][1]} r="3" fill="#fafafa" stroke="var(--pms-accent)">
        <title>{`${shortDate(p.date)} · загрузка ${p.percent}% · занято номеров ${p.occupied}`}</title>
      </circle>
      {(i % Math.ceil(series.length / 6) === 0 || i === series.length - 1) &&
        <text x={points[i][0]} y="214" textAnchor="middle" fill="#8b8b8b" fontSize="10">{shortDate(p.date)}</text>}
    </g>)}
  </svg>;
}

export default function DashboardEfferd() {
  const { data, loading, error } = useDashboard();
  const navigate = useNavigate();
  const [period,setPeriod] = useState(14);
  const [list,setList] = useState('arrivals');
  const [mealDay,setMealDay] = useState('tomorrow');
  const today = new Date();
  const date = format(today,'yyyy-MM-dd');
  const mealDate = format(addDays(today,mealDay==='tomorrow'?1:0),'yyyy-MM-dd');
  const meals = useMealsForDay(mealDate);
  const bookings = data?.bookings ?? [];
  const rooms = data?.rooms ?? [];
  const categories = data?.categories ?? [];
  const valid = bookings.filter(b=>!['cancelled','no_show'].includes(b.status));
  const arrivals = valid.filter(b=>b.checkIn===date).sort(byArrival);
  const departures = valid.filter(b=>b.checkOut===date);
  const inHouse = valid.filter(b=>b.status==='checked_in');
  const occupiedIds = new Set(inHouse.map(b=>b.roomId));
  const occupied = occupiedIds.size;
  const available = Math.max(0,rooms.length-occupied);
  const percent = rooms.length ? Math.round(occupied/rooms.length*100) : 0;
  const hk = Object.keys(HK_STATUS).map(key=>({key,...HK_STATUS[key],count:rooms.filter(r=>r.hk===key).length}));
  const series = occupancySeries(bookings,rooms.length,subDays(today,Math.floor(period/2)),period);
  const activeRows = list==='arrivals'?arrivals:list==='departures'?departures:inHouse;
  const mealTotals = meals.data?.totals ?? {breakfast:0,lunch:0,dinner:0};
  const mealRows = meals.data?.rows ?? [];
  const portions = mealTotals.breakfast+mealTotals.lunch+mealTotals.dinner;
  const selectedTabs = [['arrivals','Заезды',arrivals.length],['departures','Выезды',departures.length],['inHouse','Проживают',inHouse.length]];

  if (error) return <div className={s.empty} role="alert">Не удалось загрузить данные гостиницы. Обновите страницу.</div>;
  if (loading && !data) return <div className={s.empty} role="status">Загружаем обзор гостиницы…</div>;

  return <div className={s.root}>
    <SectionToolbar>
      <span>{format(new Date(), 'd MMMM yyyy', { locale: ru })}</span>
      <button type="button" className={s.headerCreate} onClick={() => navigate('/bookings', { state: { createBooking: true } })}>+ Бронирование</button>
    </SectionToolbar>
    <div className={s.stats}>
      {[
        ['Загрузка сейчас',`${percent}%`,`${occupied} из ${rooms.length} номеров занято`,'occupancy'],
        ['Заезды сегодня',arrivals.length,'Бронирования на сегодня','arrivals'],
        ['Выезды сегодня',departures.length,'По датам бронирований','departures'],
        ['Свободные номера',available,`Готовы к заселению: ${hk.find(h=>h.key==='ready')?.count??0}`,'available'],
      ].map(([title,value,note,key])=><div key={key} className={s.stat}><div className={s.statLabel}>{title}<span>{key==='occupancy'?'◷':key==='arrivals'?'↘':key==='departures'?'↗':'⌑'}</span></div><strong>{value}</strong><small>{note}</small></div>)}
    </div>

    <div className={s.chartRow}>
      <section className={s.card}>
        <div className={s.cardHead}><div><h2>Загрузка по бронированиям</h2><p>Распределение занятых номеров по дням</p></div><label className={s.period}><span className={s.srOnly}>Период графика</span><select value={period} onChange={e=>setPeriod(Number(e.target.value))}><option value={7}>7 дней</option><option value={14}>14 дней</option><option value={30}>30 дней</option></select></label></div>
        <OccupancyChart series={series}/>
        <div className={s.chartFoot}><span><i/>Занято по брони</span><span>{shortDate(series[0].date)} — {shortDate(series.at(-1).date)}</span></div>
      </section>
      <section className={`${s.card} ${s.availability}`}>
        <div className={s.cardHead}><div><h2>Номерной фонд</h2><p>Текущее размещение</p></div></div>
        <div className={s.ring} style={{'--occupied':`${percent}%`}}><div><strong>{rooms.length}</strong><span>номеров всего</span></div></div>
        <div className={s.legend}><div><span><i/>Занято</span><strong>{occupied}</strong></div><div><span><i/>Свободно</span><strong>{available}</strong></div></div>
        <button className={s.textButton} onClick={()=>navigate('/rooms')}>Открыть номерной фонд <span>↗</span></button>
      </section>
    </div>

    <div className={s.operationsRow}>
      <section className={s.card}>
        <div className={s.cardHead}><div><h2>Гости и бронирования</h2><p>Сегодня, {format(today,'d MMMM',{locale:ru})}</p></div><button className={s.outline} onClick={()=>navigate('/bookings')}>Все брони <span>↗</span></button></div>
        <div className={s.tabs} role="tablist" aria-label="Гости сегодня">{selectedTabs.map(([key,label,count])=><button role="tab" aria-selected={list===key} key={key} onClick={()=>setList(key)}>{label}<span>{count}</span></button>)}</div>
        <div className={s.tableWrap} key={list}><table><thead><tr><th>Гость</th><th>Номер</th><th>Статус</th><th>Стоимость брони</th></tr></thead><tbody>{activeRows.map(b=>{
          const room=rooms.find(r=>r.id===b.roomId);
          const travel = stayLine(b);
          return <tr key={b.id}>
            <td><div className={s.guest}>
              <span className={s.avatar}>{b.guestName.split(' ').slice(0,2).map(p=>p[0]).join('')}</span>
              <div>
                <strong title={b.guestName}>{b.guestName}</strong>
                <small>{BOOKING_SOURCE[b.source] ?? b.source} · {b.adults} взр.{b.children > 0 && `, ${b.children} дет.`}</small>
                <small>{shortDate(b.checkIn)} – {shortDate(b.checkOut)}{list === 'departures' && !b.departureAt && ' · выезд до 12:00'}</small>
                {travel && <small>{travel}</small>}
              </div>
            </div></td>
            <td>№ {room?.number ?? '—'}</td>
            <td><span className={s.status} data-status={b.status}>{BOOKING_STATUS[b.status]?.label ?? b.status}</span></td>
            <td>{money(b.totalPrice)}</td>
          </tr>;
        })}</tbody></table>{!activeRows.length&&<div className={s.empty}>На сегодня записей нет</div>}</div>
        <div className={s.tableFoot}>Всего бронирований {activeRows.length}<button className={s.textButton} onClick={()=>navigate('/bookings')}>Открыть бронирования ↗</button></div>
      </section>
      <section className={s.card}>
        <div className={s.cardHead}><div><h2>Готовность номеров</h2><p>Работа службы уборки</p></div></div>
        <div className={s.hkList}>{hk.map((item,i)=><div key={item.key}><span><i style={{background:shades[Math.min(i,3)]}}/>{item.label}</span><strong>{item.count}</strong></div>)}</div>
        <button className={s.textButton} onClick={()=>navigate('/housekeeping')}>Перейти к уборке <span>↗</span></button>
      </section>
    </div>

    <div className={s.bottomRow}>
      <section className={s.card}>
        <div className={s.cardHead}><div><h2>Категории номеров</h2><p>Занято сейчас</p></div></div>
        <div className={s.categoryList}>{categories.map((cat,i)=>{
          const catRooms=rooms.filter(r=>r.categoryId===cat.id);const n=catRooms.filter(r=>occupiedIds.has(r.id)).length;const p=catRooms.length?Math.round(n/catRooms.length*100):0;
          return <div key={cat.id}><span>{cat.name}</span><div className={s.track}><i style={{width:`${p}%`,background:shades[i%shades.length]}}/></div><strong>{p}% <small>({n} / {catRooms.length})</small></strong></div>;
        })}</div>
      </section>
      <section className={s.card}>
        <div className={s.cardHead}><div><h2>Питание</h2><p>Заказанные порции на {shortDate(mealDate)}</p></div><div className={s.mealTabs}><button aria-pressed={mealDay==='today'} onClick={()=>setMealDay('today')}>Сегодня</button><button aria-pressed={mealDay==='tomorrow'} onClick={()=>setMealDay('tomorrow')}>Завтра</button></div></div>
        {meals.isError?<p className={s.empty} role="alert">Не удалось загрузить питание</p>:meals.isLoading?<p className={s.empty}>Загружаем питание…</p>:<><div className={s.mealStats}>{[['Завтраки',mealTotals.breakfast],['Обеды',mealTotals.lunch],['Ужины',mealTotals.dinner]].map(([label,n])=><div key={label}><strong>{n}</strong><span>{label}</span></div>)}</div><div className={s.mealFoot}>{portions?'Всего порций: '+portions:'На выбранный день питание не заказано'}</div></>}
        {!meals.isError && mealRows.length > 0 && <div className={s.tableWrap}>
          <table aria-label="Заказанные порции по гостям">
            <thead><tr><th>Гость и номер</th><th>Завтрак</th><th>Обед</th><th>Ужин</th></tr></thead>
            <tbody>{mealRows.map(row => <tr key={row.reservationId}>
              <td>{row.guestName}<br />№ {row.roomNumber} · {row.guests} чел.</td>
              <td>{row.breakfast || '—'}</td><td>{row.lunch || '—'}</td><td>{row.dinner || '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>
    </div>
  </div>;
}
