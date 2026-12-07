import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCodReport, allowedReportUrl } from '../../lib/finance/cod-report';
test('the scheduled carrier sample records due without implying remittance',()=>{
  const [row]=parseCodReport('"Tracking Number","Courier Name","Delivered Date","Order ID","Total COD Due"\r\n001234,"Courier, Surface",2023-03-10,4321,"1,300.05"');
  assert.deepEqual(row,{awb:'001234',orderRef:'4321',due:130005,paid:null,utr:''});
});
test('a paid line needs its actual transfer reference and preserves paise',()=>{
  assert.equal(parseCodReport('AWB,Remitted Amount,UTR\n001234,0.05,UTR00001')[0].paid,5);
  assert.throws(()=>parseCodReport('AWB,Remitted Amount,UTR\n001234,0.05,PENDING'));
  assert.throws(()=>parseCodReport('AWB,Total COD Due\n1.2E+12,14'));
  assert.throws(()=>parseCodReport('AWB,Total COD Due\n001234,invalid'));
  assert.equal(parseCodReport('AWB,Total COD Due\n001234,0')[0].due,0);
});
test('report downloads must be on carrier infrastructure',()=>{
  assert.ok(allowedReportUrl('https://s3-ap-southeast-1.amazonaws.com/kr-multichannel/file.csv'));
  assert.ok(allowedReportUrl('https://sr-cdn-1.shiprocket.in/file.csv'));
  for(const u of ['https://shiprocket.in.example.com/a','https://s3.amazonaws.com/other/file','http://shiprocket.in/a','https://other.example.com/a']) assert.equal(allowedReportUrl(u),null);
});
import { parseTransfers } from '../../lib/finance/cod-report';
test('carrier payout exports preserve fees, method, status and zero values separately',()=>{
  const parsed=parseTransfers('Date,CRF,UTR,COD Available,Deductions,Remitted Amount,Remittance Method,Status\n07/12/2026,CRF45,UTR12,1000,25,975,Bank,Remitted');
  assert.equal(parsed?.[0].net,97500);assert.equal(parsed?.[0].fees,2500);
  assert.equal(parseTransfers('Tracking Number,Total COD Due\n12345,45'),null);
});
