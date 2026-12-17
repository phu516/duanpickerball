import test from 'node:test';
import assert from 'node:assert/strict';
import { noticeCounts, newlyArrived } from './adminNotifications.js';
test('loan badge counts receipts rather than individual racket or ball lines',()=>{
  assert.deepEqual(noticeCounts([{kind:'loans',id:1,groupId:10,version:1},{kind:'loans',id:2,groupId:10,version:1},{kind:'orders',id:3,groupId:3,version:1}]),{bookings:0,orders:1,loans:1});
});
test('same snapshot does not notify twice while an additional borrowed quantity does',()=>{
  const old=[{kind:'loans',id:1,groupId:10,version:1}];
  assert.deepEqual(newlyArrived(old,[...old]),[]);
  assert.equal(newlyArrived(old,[{...old[0],version:2}]).length,1);
});
