import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const origin=process.env.NEEJEE_LOCAL_COD_TEST_URL;
test('Sakhi keeps guest introductions separate and remembers a signed-in shopper’s special day', {skip:!origin}, async()=>{
  const local=(value:string)=>['localhost','127.0.0.1','[::1]'].includes(new URL(value).hostname);
  assert.ok(local(origin!) && local(process.env.DATABASE_URL!));
  const db=new PrismaClient(),requestId=randomUUID(),email='sakhi-'+requestId+'@example.test',password=randomUUID();
  const post=(path:string,body:unknown,cookie='')=>fetch(origin+path,{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)});
  const profile='/api/pitari/profile';
  try {
    const intro={action:'introduce',requestId,name:'Guest',email,phone:'+919999999990',remember:true};
    const first=await post(profile,intro);
    assert.equal(first.status,200);
    const guestCookie=first.headers.getSetCookie().find(c=>c.startsWith('neejee-sakhi-guest='))?.split(';')[0];
    assert.ok(guestCookie);
    assert.equal((await (await fetch(origin+profile,{headers:{Cookie:guestCookie}})).json()).firstName,'Guest');
    assert.equal((await post('/api/pitari',{message:'You are lovely'},guestCookie+'x')).status,403);
    assert.match((await (await post('/api/pitari',{message:'You are lovely'},guestCookie)).json()).text,/smile/);
    assert.equal((await post(profile,intro)).status,200);
    assert.equal((await post(profile,{...intro,name:'Changed'})).status,409);
    assert.equal(await db.user.count({where:{email}}),0);
    const [guest]=await db.$queryRaw<{count:number}[]>`select count(*)::int as count from private.sakhi_guest_contacts where request_id=${requestId}::uuid`;
    assert.equal(guest.count,1);
    assert.equal((await post(profile,{action:'remember',field:'birthday',value:'02-29'})).status,401);
    await db.user.create({data:{email,name:'Nidhi',phone:'+9'+requestId.replace(/\D/g,'').padEnd(11,'8').slice(0,11),passwordHash:await bcrypt.hash(password,4)}});
    const session=await post('/api/auth/login',{email,password});
    const cookie=session.headers.getSetCookie().find(c=>c.startsWith('neejee-session='))?.split(';')[0];
    assert.ok(cookie);
    const read=async()=> (await fetch(origin+profile,{headers:{Cookie:cookie}})).json();
    const before=await read();assert.deepEqual(before.missing,['birthday','anniversary']);
    const offers=await Promise.all([1,2].map(async()=> (await post(profile,{action:'invite'},cookie)).json()));
    assert.equal(offers.filter(o=>o.field).length,1);
    const value=before.day.slice(5);
    assert.equal((await post(profile,{action:'remember',field:'birthday',value:'02-31'},cookie)).status,400);
    assert.equal((await post(profile,{action:'remember',field:'birthday',value},cookie)).status,200);
    const after=await read();assert.match(after.wish,/Happy birthday, Nidhi/);assert.deepEqual(after.missing,['anniversary']);
    assert.equal((await post(profile,{action:'remember',field:'birthday',value},cookie)).status,409);
  } finally {
    await db.user.deleteMany({where:{email}});
    await db.$executeRaw`delete from private.sakhi_guest_contacts where request_id=${requestId}::uuid`;
    await db.$disconnect();
  }
});
