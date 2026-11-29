import assert from 'node:assert/strict';
import test from 'node:test';

test('finance downloads require finance access and only read a file within the dedicated bucket', async t => {
  const Module = require('node:module');
  let role: string | null = null;
  const paths: string[] = [];
  const original = Module.prototype.require;
  t.mock.method(Module.prototype, 'require', function(this: unknown, id: string) {
    if (id === '@/lib/auth') return { getSession: async () => role ? {role} : null };
    if (id === '@/lib/storage') return { fetchPrivateFinanceFile: async (path: string) => {
      paths.push(path);
      return new Response('test document', {headers: {'Content-Type':'application/pdf'}});
    }};
    return original.call(this, id);
  });
  const {GET} = require('../../app/api/admin/finance/files/[...path]/route');
  const lookup = (path = ['finance-bills','fixture.pdf']) => GET(new Request('https://example.test/'), {params: Promise.resolve({path})});
  assert.equal((await lookup()).status,401);
  role = 'CONTENT_EDITOR';
  assert.equal((await lookup()).status,403);
  role = 'FINANCE_OPERATOR';
  assert.equal((await lookup(['finance','..','file'])).status,400);
  assert.equal(paths.length,0);
  const result = await lookup();
  assert.match(result.headers.get('content-disposition'), /^attachment/);
  assert.match(result.headers.get('cache-control'), /private, no-store/);
  assert.deepEqual(paths,['finance-bills/fixture.pdf']);
});
