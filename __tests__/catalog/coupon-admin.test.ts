import test from 'node:test';
import assert from 'node:assert/strict';
import {couponLocalTime,couponStatus,parseCouponTime} from '../../lib/coupon-schedule';
import {couponChanges} from '../../lib/coupon-admin';

const start=parseCouponTime('2026-12-06T23:15');
const end=parseCouponTime('2026-12-07T23:19');
const offer={code:'TEST',type:'FLAT',value:1099800,minCart:0,maxDiscount:null,maxUses:1,usedCount:0,validFrom:start,validTo:end,active:true};
test('store dates round-trip in IST, including a different UTC calendar day',()=>{
  assert.equal(start.toISOString(),'2026-12-06T17:45:00.000Z');
  assert.equal(couponLocalTime('2026-12-06T23:15:00Z'),'2026-12-07T04:45');
  assert.equal(parseCouponTime('2026-12-06T17:45:00Z').getTime(),+start);
  assert.throws(()=>parseCouponTime('2026-02-30T10:00'));
});
test('schedule, expiry and redemption limits have distinct states and inclusive endpoints',()=>{
  assert.equal(couponStatus(offer,+start-1),'Scheduled');assert.equal(couponStatus(offer,+start),'Live');
  assert.equal(couponStatus(offer,+end),'Live');assert.equal(couponStatus(offer,+end+1),'Expired');
  assert.equal(couponStatus({...offer,active:false},+start),'Paused');assert.equal(couponStatus({...offer,usedCount:1},+start),'Exhausted');
});
test('partial edits retain untouched terms and explicitly clear optional limits or the end date',()=>{
  assert.deepEqual(couponChanges({active:false},offer),{active:false});
  assert.deepEqual(couponChanges({maxUses:null,validTo:null},offer),{maxUses:null,validTo:null});
  assert.throws(()=>couponChanges({validTo:'2026-12-05T12:00'},offer));
  assert.throws(()=>couponChanges({value:101,type:'PERCENT'},offer));
  assert.throws(()=>couponChanges({maxUses:-1},offer));
  assert.deepEqual(couponChanges({usedCount:0,userId:null},offer),{});
});
