import { FolioService } from './folio.service';
import { TenantContext } from '../../common/context/tenant-context';

function fixture(payments: any[] = []) {
  const tx: any = {
    $queryRaw: jest.fn(async () => [{ id:'r1' }]),
    reservation: { findUnique: jest.fn(async () => ({ id:'r1',tenantId:'t1' })) },
    folio: { findUnique: jest.fn(async () => ({ id:'f1',automaticRoomCharges:true })) },
    payment: {
      findMany: jest.fn(async () => payments),
      findFirst: jest.fn(async () => null),
      create: jest.fn(async ({data}) => ({ id:'p1',...data })),
    },
    folioCharge: { create:jest.fn(async ({data})=>data) },
    auditLog: {create:jest.fn()},
  };
  const prisma:any = { forTenant:async(cb:any)=>cb(tx),writeAuditLog:jest.fn() };
  return { tx,svc:new FolioService(prisma) };
}
const refund={type:'REFUND',method:'CASH',amount:60,note:'Возврат'};
describe('Folio financial operations',()=>{
  beforeEach(()=>jest.spyOn(TenantContext,'getTenantIdOrThrow').mockReturnValue('t1'));
  afterEach(()=>jest.restoreAllMocks());
  it('rejects refund beyond receipts less prior refunds',async()=>{
    const {svc,tx}=fixture([{type:'PAYMENT',amount:100},{type:'REFUND',amount:50}]);
    await expect(svc.addPayment('r1',refund,'u1')).rejects.toMatchObject({status:409});
    expect(tx.payment.create).not.toHaveBeenCalled();
  });
  it('allows exact remaining refund and writes audit within transaction',async()=>{
    const {svc,tx}=fixture([{type:'DEPOSIT',amount:100},{type:'REFUND',amount:40}]);
    await svc.addPayment('r1',refund,'u1');
    expect(tx.auditLog.create).toHaveBeenCalled();
    expect(tx.$queryRaw).toHaveBeenCalled();
  });
  it('returns existing operation on an identical retry',async()=>{
    const {svc,tx}=fixture();const existing={id:'p0',...refund,requestId:'key'};
    tx.payment.findFirst.mockResolvedValue(existing);
    expect(await svc.addPayment('r1',{...refund,requestId:'key'} as any,'u1')).toEqual(existing);
    expect(tx.payment.create).not.toHaveBeenCalled();expect(tx.auditLog.create).not.toHaveBeenCalled();
  });
  it('rejects a changed payload under the same retry key',async()=>{
    const {svc,tx}=fixture();tx.payment.findFirst.mockResolvedValue({...refund,amount:20});
    await expect(svc.addPayment('r1',{...refund,requestId:'key'} as any,'u1')).rejects.toMatchObject({status:409});
  });
  it('rounds quantity times unit price once to whole kopecks',async()=>{
    const {svc,tx}=fixture();await svc.addCharge('r1',{type:'ANCILLARY',description:'Услуга',quantity:1.5,unitPrice:10.01},'u1');
    expect(tx.folioCharge.create.mock.calls[0][0].data.total).toBe(15.02);
  });
  it('keeps automatic accommodation protected from manual duplication',async()=>{
    const {svc,tx}=fixture();await expect(svc.addCharge('r1',{type:'ROOM',description:'Ночь',quantity:1,unitPrice:100},'u1')).rejects.toMatchObject({status:409});
    expect(tx.folioCharge.create).not.toHaveBeenCalled();
  });
});
