import { NextResponse } from 'next/server';
import { createHash, randomInt } from 'node:crypto';
import { z } from 'zod';
import { getSakhiGuestName, getSession, rememberSakhiGuest } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { normalizePhone } from '@/lib/phone';
import { monthDay, welcomeFor } from '@/lib/sakhi-profile';

export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) => NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}});
const introduction = z.object({
  requestId:z.string().uuid(), name:z.string().trim().min(1).max(100), email:z.string().trim().email().max(254),
  phone:z.string().trim().regex(/^\+?[\d\s()-]{8,24}$/), remember:z.literal(true),
});
async function readAccount(id:string) {
  const user = await prisma.user.findUnique({where:{id},select:{name:true,email:true,phone:true,dateOfBirth:true,anniversaryAt:true,customer:{select:{displayName:true,primaryEmail:true,primaryPhone:true}}}});
  if (!user) return null;
  const [prefs] = await prisma.$queryRaw<{birthday:string|null;anniversary:string|null}[]>`
    select birthday, anniversary from private.sakhi_preferences where user_id = ${id}`;
  return welcomeFor(user,prefs,new Date(),user.customer);
}
export async function GET() {
  const session=await getSession();
  if (!session) return json({guest:true, firstName:await getSakhiGuestName()});
  try {const profile=await readAccount(session.id);return profile ? json(profile) : json({error:'Please sign in again.'},401);}
  catch {return json({error:'Your profile is unavailable right now.'},503);}
}
export async function POST(request:Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json') || Number(request.headers.get('content-length'))>4096)
    return json({error:'Please check the details.'},400);
  const body=await request.json().catch(()=>null);
  const session=await getSession();
  try {
    if (body?.action==='introduce' && !session) {
      const parsed=introduction.safeParse(body);
      const phone=parsed.success ? normalizePhone(parsed.data.phone) : null;
      if (!parsed.success || !phone || !/^\+[1-9]\d{7,14}$/.test(phone)) return json({error:'Please check your name, email and mobile number.'},400);
      const {requestId,name,email}=parsed.data;
      const ip=request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'local';
      const key=createHash('sha256').update('sakhi-intro:'+ip).digest('hex');
      const [limit]=await prisma.$queryRaw<{allowed:boolean}[]>`select allowed from private.record_auth_login_failure(${key},16,900,900)`;
      if (!limit?.allowed) return json({error:'Please try again in 15 minutes or sign in to chat.'},429);
      const saved=await prisma.$executeRaw`insert into private.sakhi_guest_contacts as contact(request_id,name,email,phone)
        values(${requestId}::uuid,${name},${email.toLowerCase()},${phone}) on conflict(request_id) do update set name=excluded.name
        where (contact.name,contact.email,contact.phone)=(excluded.name,excluded.email,excluded.phone)`;
      if (!saved) return json({error:'These details changed during the save. Please submit again.'},409);
      const firstName=name.split(/\s+/)[0];
      await rememberSakhiGuest(firstName);
      return json({saved:true, firstName});
    }
    if (!session) return json({error:'Please sign in first.'},401);
    const current=await readAccount(session.id);
    if (!current) return json({error:'Please sign in again.'},401);
    if (body?.action==='invite') {
      if (!current.missing.length || current.wish) return json({field:null});
      const claimed=await prisma.$executeRaw`insert into private.sakhi_preferences(user_id,last_invited_at)
        values(${session.id},now()) on conflict(user_id) do update set last_invited_at=now()
        where private.sakhi_preferences.last_invited_at is null or private.sakhi_preferences.last_invited_at < now()-interval '30 days'`;
      const basics=current.missing.find(f=>f==='name'||f==='email'||f==='phone');
      return json({field:claimed ? (basics || current.missing[randomInt(current.missing.length)]) : null});
    }
    const field=body?.field, value=monthDay(body?.value);
    if (body?.action!=='remember' || (field!=='birthday' && field!=='anniversary') || !value)
      return json({error:'Choose a valid day and month.'},400);
    if (!current.missing.includes(field)) return json({error:'That occasion is already on your profile.'},409);
    const saved=field==='birthday'
      ? await prisma.$executeRaw`insert into private.sakhi_preferences(user_id,birthday) values(${session.id},${value})
          on conflict(user_id) do update set birthday=excluded.birthday where private.sakhi_preferences.birthday is null`
      : await prisma.$executeRaw`insert into private.sakhi_preferences(user_id,anniversary) values(${session.id},${value})
          on conflict(user_id) do update set anniversary=excluded.anniversary where private.sakhi_preferences.anniversary is null`;
    if (!saved) return json({error:'That occasion is already on your profile.'},409);
    return json(await readAccount(session.id));
  } catch {return json({error:'I couldn’t save that just now. Please try again.'},503);}
}
