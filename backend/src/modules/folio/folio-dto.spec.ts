import { validate } from 'class-validator';
import { AddPaymentDto, AddChargeDto } from './dto/folio.dto';

describe('Folio DTO money validation',()=>{
  it('refuses fractional kopecks, zero payment and invalid retry key',async()=>{
    for(const extra of [{amount:0.001},{amount:0},{requestId:'not-a-uuid'}]) {
      expect((await validate(Object.assign(new AddPaymentDto(),{method:'CASH',amount:1,...extra}))).length).toBeGreaterThan(0);
    }
  });
  it('accepts exact cents and the optional legacy payment form',async()=>{
    expect(await validate(Object.assign(new AddPaymentDto(),{method:'BANK_TRANSFER',amount:0.01}))).toEqual([]);
  });
  it('refuses excessive quantity or subkopeck prices',async()=>{
    for(const extra of [{quantity:1000000},{unitPrice:1.005}]) {
      expect((await validate(Object.assign(new AddChargeDto(),{type:'MEAL',description:'Завтрак',quantity:1,unitPrice:10,...extra}))).length).toBeGreaterThan(0);
    }
  });
});
