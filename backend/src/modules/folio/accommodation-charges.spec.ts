import { buildRoomCharges, syncRoomCharges } from './accommodation-charges';

const booking = { id: 'r1', tenantId: 't1', checkIn: '2026-10-28', checkOut: '2026-10-31', totalPrice: 15000, status: 'CONFIRMED', channelManaged: false };
function fixture(automatic = true) {
  let rows: any[] = [];
  const folio = { id: 'f1', automaticRoomCharges: automatic };
  const tx: any = {
    folio: { findUnique: jest.fn(async () => folio), upsert: jest.fn(async () => folio) },
    folioCharge: {
      findMany: jest.fn(async () => rows),
      deleteMany: jest.fn(async ({ where }) => { rows = rows.filter(r => where.serviceDate.notIn.some((d: Date) => +d === +r.serviceDate)); }),
      upsert: jest.fn(async ({ create, update }) => {
        const row = rows.find(r => +r.serviceDate === +create.serviceDate);
        if (row) Object.assign(row, update); else rows.push({ id: 'c'+rows.length, ...create });
      }),
    },
    auditLog: { create: jest.fn() },
  };
  return { tx, rows: () => rows };
}

describe('посуточные начисления', () => {
  it('распределяет итог точно, включая остаток копеек', () => {
    expect(buildRoomCharges('2026-10-28','2026-10-31',100).map(r=>r.amount)).toEqual([33.34,33.33,33.33]);
    expect(buildRoomCharges('2026-10-28','2026-10-31',15000).map(r=>r.date)).toEqual(['2026-10-28','2026-10-29','2026-10-30']);
  });
  it('работает с нулевой ценой и переходом года', () => {
    expect(buildRoomCharges('2026-12-31','2027-01-02',0)).toEqual([{date:'2026-12-31',amount:0},{date:'2027-01-01',amount:0}]);
  });
  it('отвергает ошибочные даты, отрицательную цену и дробные копейки', () => {
    expect(()=>buildRoomCharges('2026-02-30','2026-03-02',100)).toThrow();
    expect(()=>buildRoomCharges('2026-10-28','2026-10-28',1)).toThrow();
    expect(()=>buildRoomCharges('2026-10-28','2026-10-29',-1)).toThrow();
    expect(()=>buildRoomCharges('2026-10-28','2026-10-29',1.001)).toThrow();
  });
  it('повтор синхронизации не дублирует строки и аудит', async () => {
    const {tx,rows}=fixture(); await syncRoomCharges(tx,booking); await syncRoomCharges(tx,booking);
    expect(rows()).toHaveLength(3); expect(tx.folioCharge.upsert).toHaveBeenCalledTimes(3); expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  });
  it('сокращение сохраняет остающиеся ночи и пересчитывает их сумму', async () => {
    const {tx,rows}=fixture(); await syncRoomCharges(tx,booking);
    await syncRoomCharges(tx,{...booking,checkOut:'2026-10-30',totalPrice:10000});
    expect(rows()).toHaveLength(2); expect(rows().reduce((n,r)=>n+Number(r.total),0)).toBe(10000);
    expect(tx.folioCharge.deleteMany).toHaveBeenLastCalledWith({where:{folioId:'f1',serviceDate:{not:null,notIn:[new Date('2026-10-28'),new Date('2026-10-29')]}}});
  });
  it.each(['CANCELLED','NO_SHOW'])('%s снимает автоматическое проживание, не трогая платежи', async status => {
    const {tx,rows}=fixture(); await syncRoomCharges(tx,booking); await syncRoomCharges(tx,{...booking,status}); expect(rows()).toHaveLength(0);
  });
  it('старый ручной счёт не переводится в авто-режим при правке', async () => {
    const {tx}=fixture(false); await syncRoomCharges(tx,booking); expect(tx.folioCharge.findMany).not.toHaveBeenCalled();
  });
  it('партнёрская бронь не затрагивает финансовый контур', async () => {
    const {tx}=fixture(); await syncRoomCharges(tx,{...booking,channelManaged:true},{initialise:true});
    expect(tx.folio.findUnique).not.toHaveBeenCalled(); expect(tx.folio.upsert).not.toHaveBeenCalled();
  });
  it('без известной цены новый счёт не включается автоматически', async () => {
    const {tx}=fixture(); await syncRoomCharges(tx,{...booking,totalPrice:null},{initialise:true}); expect(tx.folio.upsert).not.toHaveBeenCalled();
  });
});
