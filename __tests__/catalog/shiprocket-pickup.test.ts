import assert from 'node:assert/strict';
import test from 'node:test';
import { checkShiprocketPickup } from '../../lib/shiprocket';

test('provider check verifies the booking alias without booking or exposing addresses', async t => {
  const keys = ['SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD', 'SHIPROCKET_PICKUP_LOCATION'];
  const original = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key, i) => {
    if (original[i] === undefined) delete process.env[key];
    else process.env[key] = original[i];
  }));
  delete process.env.SHIPROCKET_PASSWORD;
  const replies = [
    Response.json({token: 'fixture'}),
    Response.json({data: {shipping_address: [{pickup_location: 'Studio', address: 'private pickup address'}]}}),
    Response.json({data: {shipping_address: []}}),
    Response.json({}, {status: 401}),
    Response.json({error: 'invalid login'}, {status: 403}),
  ];
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push((init.method || 'GET') + ' ' + new URL(url).pathname);
    const response = replies.shift();
    assert.ok(response);
    return response;
  });
  assert.match((await checkShiprocketPickup()).state, /Enter the Shiprocket API user/);
  assert.equal(calls.length, 0);
  process.env.SHIPROCKET_EMAIL = 'test@example.invalid';
  process.env.SHIPROCKET_PASSWORD = 'fixture';
  process.env.SHIPROCKET_PICKUP_LOCATION = ' Studio ';
  assert.equal((await checkShiprocketPickup()).state, 'API login and active pickup location verified.');
  assert.match((await checkShiprocketPickup()).state, /not found among active/);
  assert.match((await checkShiprocketPickup()).state, /HTTP 401/);
  assert.match((await checkShiprocketPickup()).state, /API login could not be confirmed/);
  assert.deepEqual(calls, [
    'POST /v1/external/auth/login',
    ...Array(3).fill('GET /v1/external/settings/company/pickup'),
    'POST /v1/external/auth/login',
  ]);
});
