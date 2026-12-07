import test from 'node:test';
import assert from 'node:assert/strict';
import type { Prisma } from '@prisma/client';
import { changeCraftOption } from '../../lib/catalog/craft-option-membership';

function fixture() {
  const rows = ['A','B','C','D','E','F'].map((id,i) => ({id,craft:i === 3 ? 'Banarasi' : i === 2 ? ' chanderi ' : 'Chanderi',craftOptionGroup:null as string|null}));
  const byId = (id:string) => rows.find(p=>p.id===id)!;
  const group = (group:string) => rows.filter(p=>p.craftOptionGroup===group);
  const tx = {
    $executeRaw: async () => 0,
    $queryRaw: async (_sql:TemplateStringsArray,...ids:string[]) => rows.filter(row=>ids.includes(row.id)),
    product:{
      update:async ({where,data}:any)=>Object.assign(byId(where.id),data),
      updateMany:async ({where,data}:any)=>rows.filter(p=>where.id.in.includes(p.id)).forEach(p=>Object.assign(p,data)),
      count:async ({where}:any)=>group(where.craftOptionGroup).length,
      findMany:async ({where,take}:any)=>group(where.craftOptionGroup).slice(0,take),
    },
  } as unknown as Prisma.TransactionClient;
  return {byId, link:(a:string,b:string)=>changeCraftOption(tx,a,b,'link'), unlink:(a:string,b:string)=>changeCraftOption(tx,a,b,'unlink')};
}

test('only selected same-craft pieces join the reciprocal set; retries preserve membership', async()=>{
  const {byId,link,unlink}=fixture();
  await link('A','B'); const group=byId('A').craftOptionGroup;
  assert.ok(group); assert.equal(byId('B').craftOptionGroup,group); assert.equal(byId('C').craftOptionGroup,null);
  await link('B','C'); await link('A','B'); assert.equal(byId('C').craftOptionGroup,group);
  await assert.rejects(link('A','D'),/same saved craft/);
  await link('E','F'); await assert.rejects(link('A','E'),/another set/);
  await unlink('A','E'); assert.ok(byId('E').craftOptionGroup);
  await unlink('B','C'); await unlink('B','C'); assert.equal(byId('C').craftOptionGroup,null);
  await unlink('B','A'); assert.equal(byId('A').craftOptionGroup,null); assert.equal(byId('B').craftOptionGroup,null);
});
