import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmedReceipt } from '../../lib/checkout/confirmed-receipt';
import { validStockQuantity } from '../../lib/catalog/variant-stock';

test('a purchase receipt requires a matching, active order with a valid payment state', () => {
  const cod = {orderNumber:'NJ-TEST',status:'CONFIRMED',paymentMethod:'COD',paymentStatus:'PENDING'};
  assert.ok(confirmedReceipt(cod, 'NJ-TEST'));
  assert.equal(confirmedReceipt(cod, 'other'), false);
  for (const status of ['CANCELLED_BUG','CANCELLED','RETURNED','REFUNDED','UNKNOWN']) {
    assert.equal(confirmedReceipt({...cod,status}, 'NJ-TEST'), false);
  }
  for (const paymentStatus of ['FAILED','REFUNDED']) {
    assert.equal(confirmedReceipt({...cod,paymentStatus}, 'NJ-TEST'), false);
  }
  const card = {...cod,paymentMethod:'RAZORPAY'};
  assert.equal(confirmedReceipt(card, 'NJ-TEST'), false);
  assert.ok(confirmedReceipt({...card,paymentStatus:'PAID'}, 'NJ-TEST'));
});

test('variant stock accepts whole nonnegative quantities within the database range', () => {
  for (const value of [0, '0', 5, '12', 2147483647]) assert.ok(validStockQuantity(value));
  for (const value of [-1, 1.9, '1.2', '7shirts', '', null, false, 2147483648]) {
    assert.equal(validStockQuantity(value), false);
  }
});
