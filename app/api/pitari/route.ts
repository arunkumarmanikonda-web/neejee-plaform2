import { NextResponse } from 'next/server';
import { getSakhiGuestName, getSession } from '@/lib/auth';
import { reply, respondToSakhi } from '@/lib/sakhi-reply';

export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  let body;
  if (Number(req.headers.get('content-length')) > 12000) return reply({text:'Please ask a shorter question.',links:[]},413);
  try { body=await req.json(); } catch { return reply({text:'Please enter a question.',links:[]},400); }
  if (typeof body?.message!=='string'||!body.message.trim()||body.message.length>320) return reply({text:'Ask a question of up to 320 characters.',links:[]},400);
  let customer,guestName;
  try {
    customer=await getSession();
    if (!customer) guestName=await getSakhiGuestName();
  } catch {
    return reply({text:'I couldn’t check your session just now. Please try again.',links:[]},503);
  }
  if (!customer && !guestName) return NextResponse.json({code:'INTRODUCTION_REQUIRED'}, {
    status:403, headers:{'Cache-Control':'private, no-store', Vary:'Cookie'},
  });
  return respondToSakhi(req,body,{userId:customer?.id, name:customer?.name || guestName});
}
