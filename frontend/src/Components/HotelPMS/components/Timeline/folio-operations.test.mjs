import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoneyInput, chargeTotal, paymentPayload } from './folio-operations.js';
test('money accepts Russian decimal comma and refuses partial numbers or subkopecks',()=>{
  assert.equal(parseMoneyInput('1 250,50'),1250.5);
  for(const value of ['1.005','10руб','-1','Infinity','']) assert.throws(()=>parseMoneyInput(value));
});
test('charge total rounds half a kopeck up once',()=>assert.equal(chargeTotal('1,5','10,01'),15.02));
test('refund cannot exceed recorded receipts less refunds',()=>{
  assert.throws(()=>paymentPayload({amount:'51',method:'CASH',type:'REFUND',note:''},50,'id'));
  assert.deepEqual(paymentPayload({amount:'50',method:'CARD',type:'REFUND',note:' Возврат '},50,'id'),{amount:50,method:'CARD',type:'REFUND',note:'Возврат',requestId:'id'});
});
