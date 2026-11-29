import assert from 'node:assert/strict';
import Module from 'node:module';
import { test } from 'node:test';

test('a release keeps one receipt through concurrent submissions, Instagram processing and a lost acknowledgement', async t => {
  const rows = new Map<string, any>();
  let role = 'ADMIN';
  const account = { key:'instagram/42', platform:'instagram', id:'42', label:'@neejee_fixture' };
  let hasConnection = true, published = false, loseReply = false;
  let submitted = 0, finalised = 0;
  const prisma = { adminAiTask: {
    createMany: async ({ data: [entry] }: any) => { if (rows.has(entry.id)) return {count:0}; rows.set(entry.id, {...entry,output:null}); return {count:1}; },
    updateMany: async ({ where, data }: any) => {
      if (rows.get(where.id)?.status !== where.status) return {count:0};
      rows.set(where.id,{...rows.get(where.id),...data}); return {count:1};
    },
    update: async ({ where, data }: any) => { const next = {...rows.get(where.id),...data}; rows.set(where.id,next); return next; },
    findUniqueOrThrow: async ({where}: any) => structuredClone(rows.get(where.id)),
  }};
  const fakeProvider = { destinations: async () => hasConnection ? [account] : [], getCreative: async (id: string) => ({id,contentType:'video/mp4'}),
    publishableUrl: async () => 'https://example.com/film.mp4', requireMetaId: String, ProviderRejection: class extends Error {},
    graph: async (_: unknown,path: string) => {
      if (path.endsWith('/media')) { submitted++; return {id:'103'}; }
      if (path.endsWith('/media_publish')) { finalised++; published = true; if (loseReply) throw Error('Response lost'); return {id:'104'}; }
      return {status_code:published ? 'PUBLISHED' : 'FINISHED'};
    }};
  const prototype = Module.prototype as any, original = prototype.require;
  t.mock.method(prototype,'require',function(this:Module,id:string){
    if (id === '@/lib/prisma') return {prisma};
    if (id === '@/lib/auth') return {getSession:async () => ({id:'staff',role})};
    if (id === '@/lib/social/publishing') return fakeProvider;
    return original.call(this,id);
  });
  const { POST } = await import('../../app/api/admin/marketing-studio/social/route');
  const call = (body: object) => POST(new Request('https://example.com/api/admin/marketing-studio/social',{method:'POST',body:JSON.stringify(body)}));
  const publish = {action:'publish',target:account.key,creative:'first-look',caption:'Follow for the first edit.'};
  role = 'MARKETING_OPERATOR'; assert.equal((await call(publish)).status,403); role='ADMIN';
  hasConnection=false; assert.equal((await call(publish)).status,409); hasConnection=true;
  const releases = await Promise.all([call(publish),call(publish)]); assert.equal(submitted,1);
  const id = (await releases[0].json()).job.id;
  const check = {action:'refresh',id};
  await Promise.all([call(check),call(check)]); assert.equal(finalised,1); assert.equal(rows.get(id).status,'PUBLISHED');
  await call(publish); assert.equal(submitted,1);
  published=false; loseReply=true;
  const id2 = (await (await call({...publish,creative:'another'})).json()).job.id;
  await call({...check,id:id2}); assert.equal(rows.get(id2).status,'CHECK_META');
  assert.equal((await call({action:'retry',id:id2})).status,409);
  await call({...check,id:id2}); assert.equal(rows.get(id2).status,'PUBLISHED'); assert.equal(finalised,2);
});
