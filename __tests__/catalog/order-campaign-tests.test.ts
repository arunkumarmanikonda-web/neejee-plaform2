import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Module from 'node:module';
import { test } from 'node:test';
import { orderWhatsAppCampaigns } from '../../lib/notifications/order-whatsapp-campaigns';

test('Store Settings sends only the selected order campaign and protects separate sends', async t => {
  const testEnv = { AISENSY_API_KEY: 'fixture', AISENSY_API_URL: '', WHATSAPP_ENABLED: 'true' };
  const originalEnv = { ...process.env };
  Object.assign(process.env, testEnv);
  t.after(() => {
    for (const key of Object.keys(testEnv)) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  });

  const rows: Array<{ id: string; status: string; templateName: string }> = [];
  const dispatch = {
    findMany: async () => [...rows].reverse(),
    create: async ({ data }: any) => { rows.push({ ...data }); },
    update: async ({ where, data }: any) => Object.assign(rows.find(row => row.id === where.id)!, data),
  };
  const tx = { notificationDispatch: dispatch, $queryRaw: async () => [] };
  const db = { notificationDispatch: dispatch, $transaction: async (callback: any) => callback(tx) };
  const modules: Record<string, unknown> = {
    '@/lib/prisma': { prisma: db },
    '@/lib/auth': { getSession: async () => ({}), requireRole: () => true },
  };
  const proto = Module.prototype as unknown as { require: (name: string) => any };
  const requireModule = proto.require;
  t.mock.method(proto, 'require', function (this: Module, name: string) {
    return Object.hasOwn(modules, name) ? modules[name] : requireModule.call(this, name);
  });
  const payloads: { campaignName: string; templateParams: string[] }[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
    payloads.push(JSON.parse(String(init.body)));
    return Response.json({ success: true, submitted_message_id: 'provider-' + payloads.length });
  });

  const { POST } = require('../../app/api/admin/settings/integrations/whatsapp/route');
  const send = (body: Record<string, unknown>) => POST(new Request('https://store.test', {
    method: 'POST', headers: { origin: 'https://store.test' },
    body: JSON.stringify({ phone: '9990000000', requestId: randomUUID(), ...body }),
  }));
  for (const event of ['CART_T24H', 'toString', null]) assert.equal((await send({ event })).status, 400);
  assert.equal(payloads.length, 0);

  for (const [event, campaign] of Object.entries(orderWhatsAppCampaigns)) {
    const last = rows.at(-1);
    const body = { event: event === 'ORDER_PLACED' ? undefined : event, requestId: randomUUID() };
    if (last) {
      const blocked = await send(body);
      assert.equal(blocked.status, 409);
      assert.equal((await blocked.json()).confirmId, last.id);
    }
    const accepted = await send({ ...body, confirmedDeliveryId: last?.id });
    assert.equal(accepted.status, 200);
    assert.match((await accepted.json()).message, new RegExp(campaign));
    assert.equal(rows.at(-1)?.templateName, campaign);
    assert.equal(payloads.at(-1)?.campaignName, campaign);
    assert.ok(payloads.at(-1)?.templateParams.includes('TEST-NEEJEE'));
    const count: number = payloads.length;
    await send(body);
    assert.equal(payloads.length, count);
  }
  assert.deepEqual(payloads.map(p => p.templateParams.length), [6, 6, 3, 3, 6]);
});
