import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession, requireRole } from '@/lib/auth';
import { refreshCarrierStatus, scheduleCarrierPickup } from '@/lib/shipping/pickup-status';

export const dynamic='force-dynamic';
export async function POST(request:Request,props:{params:Promise<{id:string}>}) {
  if(!requireRole(await getSession(),['ADMIN','SUPER_ADMIN'])) return NextResponse.json({error:'Unauthorized'},{status:401});
  const {id}=await props.params;
  const order=await prisma.order.findFirst({where:{OR:[{id},{orderNumber:id}]},select:{id:true}});
  if(!order) return NextResponse.json({error:'Order not found'},{status:404});
  const body=await request.json().catch(()=>null);
  if(!['refresh','request'].includes(body?.action)) return NextResponse.json({error:'Choose a pickup action.'},{status:400});
  try {
    await (body.action==='refresh'?refreshCarrierStatus(order.id):scheduleCarrierPickup(order.id));
    return NextResponse.json({message:body.action==='refresh'?'Carrier status updated.':'Pickup request recorded.'});
  } catch(error) { return NextResponse.json({error:error instanceof Error?error.message:'Carrier status unavailable.'},{status:409}); }
}
