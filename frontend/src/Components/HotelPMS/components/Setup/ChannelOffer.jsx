/* eslint-disable react/prop-types */
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { sendOffer } from '../../../../api/tenant';
import s from './HotelSetup.module.css';

const meals = { NONE: 'Без питания', BB: 'Завтрак', HB: 'Полупансион', FB: 'Полный пансион' };
const rub = price => (price / 100).toLocaleString('ru-RU') + ' ₽';

function Editor({ data, refresh, contract }) {
  const { categories, proposal, mapped, offers, cabinet, version, agreed } = data;
  const accepted = offers.find(o => o.key === data.accepted);
  const [values, setValues] = useState({});
  const [classes, setClasses] = useState({});
  const [mealPlan, setMeal] = useState(proposal?.mealPlan || 'NONE');
  const [note, setNote] = useState(proposal?.note || '');
  const [message, setMessage] = useState('');
  const save = useMutation({
    mutationFn: sendOffer,
    onSuccess: async () => { await refresh(); setValues({}); setClasses({}); setMessage('Условия отправлены в Kars Avia'); },
    onError: async () => { setMessage('Условия могли измениться. Проверьте предложение и отправьте ещё раз.'); await refresh(); },
  });
  const mapping = categories.map(c => ({ categoryId: c.id, classCode: classes[c.id] ??
    proposal?.mapping.find(m => m.categoryId === c.id)?.classCode ?? '' }));
  const rows = categories.flatMap(c => Array.from({ length: c.capacity }, (_, i) => {
    const key = c.id + '/' + i;
    const old = proposal?.cells.find(x => x.categoryId === c.id && x.occupancy === i+1);
    const value = values[key] ?? (old ? String(old.price/100) : '');
    return { key, categoryId: c.id, occupancy: i+1, name: c.name, value };
  }));
  const cells = rows.filter(r => r.value !== '').map(r => ({
    categoryId: r.categoryId, occupancy: r.occupancy, price: Math.round(Number(r.value)*100),
  }));
  const incomplete = !categories.length || mapping.some(m => !m.classCode) ||
    (cells.length > 0 && categories.some(c => !cells.some(x => x.categoryId === c.id)));
  const dirty = Object.keys(classes).length > 0 || Object.keys(values).length > 0 || mealPlan !== (proposal?.mealPlan || 'NONE') || note !== (proposal?.note || '');
  function submit(e) {
    e.preventDefault();
    if (incomplete || save.isPending) return;
    save.mutate({ action: 'propose', version, proposal: { mapping, mealPlan, note, cells } });
  }
  return <section className={s.sheet}>
    <header><div><h3>Условия Kars Avia · экипажи</h3>
      <p>{contract ? 'Договор подписан' : 'Ожидается договор'} · {agreed ? 'Цены согласованы' : data.reason ? 'Нужны исправления' :
        accepted ? 'Вы подтвердили цены Авии' : proposal?.cells.length ? 'Предложение отправлено' : mapped ? 'Категории отправлены' : 'Сопоставьте категории'}</p>
    </div><div className={s.actions}><button type="button" onClick={refresh}>Обновить условия</button></div></header>
    <div className={s.terms}>
      {data.reason && <p className={s.warning}>Комментарий менеджера · {data.reason}</p>}
      {!agreed && <p>Укажите класс каждой категории. Цены оставьте пустыми, если их вносит менеджер. После подтверждения кабинета проверьте предложение Авии ниже.</p>}
      {accepted && <p>Выбраны цены Авии по договору № {accepted.number} · {meals[accepted.mealPlan]}. Ниже сохранено ваше исходное предложение.</p>}
      {cabinet && data.accepted && !accepted && <p className={s.warning}>Условия изменились. Проверьте цены повторно.</p>}
      <form onSubmit={submit}>
        <label>Питание в цене <select disabled={!!agreed} value={mealPlan} onChange={e => setMeal(e.target.value)}>
          {Object.entries(meals).map(([v,n]) => <option key={v} value={v}>{n}</option>)}
        </select></label>
        {categories.map((c,i) => <div key={c.id} className={s.prices}>
          <label>{c.name}<select disabled={!!agreed} required value={mapping[i].classCode}
            onChange={e => setClasses({ ...classes, [c.id]: e.target.value })}>
            <option value="">Класс КАРС</option>
            {data.classes.map(v => <option key={v.code} value={v.code}>{v.name}</option>)}
          </select></label>
          {rows.filter(r => r.categoryId === c.id).map(r => <label key={r.key}>{r.occupancy} чел. · ₽ за ночь
            <input disabled={!!agreed} type="number" step="0.01" min="0.01" max="21474836.47" placeholder="Без НДС" value={r.value}
              onChange={e => setValues({ ...values, [r.key]: e.target.value })}/></label>)}
        </div>)}
        {!agreed && <><label>Комментарий к предложению<input value={note} maxLength={500}
          placeholder="Например, условия питания или дополнительных услуг" onChange={e => setNote(e.target.value)} /></label>
          <div className={s.actions}>
            <button type="submit" className={s.primary} disabled={incomplete || save.isPending || (mapped && !dirty && !data.reason)}>
              {cells.length ? 'Отправить предложение' : 'Отправить сопоставление'}</button>
          </div></>}
      </form>
      {message && <p role="status">{message}</p>}
      {cabinet && !offers.length && <p>Пока нет действующих цен Авии для этих категорий.</p>}
      {offers.map(o => <article key={o.key}>
        <h3>Договор № {o.number} · {meals[o.mealPlan]}</h3>
        <p>{o.account?.name && o.account.name + ' · '}с {o.from} {o.until && 'по ' + o.until} · {o.vatRate == null ? 'Без НДС' : 'НДС ' + o.vatRate + '%'}</p>
        {o.cells.map(c => {
          const own = proposal?.cells.find(x => x.categoryId === c.categoryId && x.occupancy === c.occupancy);
          return <p key={c.categoryId + c.occupancy}>{categories.find(x => x.id === c.categoryId)?.name} · {c.occupancy} чел. · <strong>{rub(c.price)}</strong>
            {own && own.price !== c.price && <span className={accepted?.key === o.key ? undefined : s.warning}> · Вы предлагали {rub(own.price)}</span>}</p>;
        })}
        {!o.complete ? <p className={s.warning}>Нет договорной цены для части категорий. Проверьте сопоставление.</p>
          : !agreed && <div className={s.actions}><button type="button" className={s.primary}
            disabled={save.isPending || !mapped || dirty || data.accepted === o.key}
            onClick={() => save.mutate({ action:'accept', version, key:o.key })}>
            {data.accepted === o.key ? 'Подтверждено' : 'Подтвердить цены Авии'}</button></div>}
      </article>)}
    </div>
  </section>;
}

export default function ChannelOffer({ terms, contract }) {
  if (terms.isError) return <p role="alert">Не удалось загрузить условия. <button onClick={() => terms.refetch()}>Повторить</button></p>;
  if (!terms.data) return <p>Загружаем условия…</p>;
  return <Editor data={terms.data} refresh={() => terms.refetch()} contract={contract} />;
}
