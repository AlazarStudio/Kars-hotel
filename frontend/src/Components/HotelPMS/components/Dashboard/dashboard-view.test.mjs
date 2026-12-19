import test from 'node:test';
import assert from 'node:assert/strict';
import { occupancySeries } from './dashboard-view.js';

test('occupancy counts rooms once, excludes cancellations and checkout date',()=>{
  const bookings=[
    {roomId:'a',checkIn:'2026-11-05',checkOut:'2026-11-07',status:'confirmed'},
    {roomId:'a',checkIn:'2026-11-05',checkOut:'2026-11-06',status:'checked_in'},
    {roomId:'b',checkIn:'2026-11-05',checkOut:'2026-11-07',status:'cancelled'},
    {roomId:'c',checkIn:'2026-11-05',checkOut:'2026-11-07',status:'no_show'},
  ];
  assert.deepEqual(occupancySeries(bookings,2,new Date(2026,10,5),3).map(p=>p.percent),[50,50,0]);
});
test('no rooms yields zero rather than NaN, and dates cross month boundary',()=>{
  const result=occupancySeries([],0,new Date(2026,9,31),2);
  assert.deepEqual(result.map(p=>p.date),['2026-10-31','2026-11-01']);
  assert.ok(result.every(p=>p.percent===0));
});
